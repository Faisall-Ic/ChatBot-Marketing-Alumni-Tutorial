import dns from 'node:dns';
import fs from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  makeWASocket,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { MessageDebouncer } from '../utils/messageDebouncer.js';
import { isAdminPhone } from '../utils/phone.js';
import { messageQueue } from './queueService.js';

dns.setDefaultResultOrder('ipv4first');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_DIR = path.resolve(__dirname, '../auth_info_baileys');
const RECONNECT_DELAY_MS = 3000;
const PRE_TYPING_MIN_MS = 800;
const PRE_TYPING_MAX_MS = 1500;
const TYPING_MIN_MS = 7000;
const TYPING_MAX_MS = 15000;
const TYPING_MS_PER_CHAR = 35;
const TYPING_JITTER_MS = 1000;
const TYPING_REFRESH_INTERVAL_MS = 3000;
const PROCESSED_MSG_TTL_MS = 10 * 60 * 1000;
const PROCESSED_MSG_MAX_SIZE = 2000;

const WRAPPER_KEYS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
];

const MEDIA_MESSAGE_KEYS = [
  'imageMessage',
  'videoMessage',
  'audioMessage',
  'stickerMessage',
  'documentMessage',
  'documentWithCaptionMessage',
  'contactMessage',
  'contactsArrayMessage',
  'locationMessage',
  'liveLocationMessage',
  'ptvMessage',
];

let activeSock = null;
let incomingMessageHandler = null;
let reconnectTimer = null;

/** @type {{ status: 'disconnected' | 'connecting' | 'qr' | 'connected', qr: string | null, botNumber: string | null }} */
let waState = {
  status: 'disconnected',
  qr: null,
  botNumber: null,
};

/**
 * Cache sementara mapping identifier `@lid` -> JID `@lid` asli ketika nomor HP asli
 * belum tersedia, agar balasan tetap dapat dikirim ke JID `@lid` tujuan.
 */
const lidJidMap = new Map();

/**
 * Menyimpan JID obrolan terakhir (termasuk `@lid`) untuk setiap nomor ter-normalisasi
 * agar presence "mengetik..." dikirim ke JID aktif yang benar di WhatsApp client user.
 */
const phoneToChatJid = new Map();

/**
 * Cache ID pesan masuk (`msg.key.id`) untuk mencegah pemrosesan ganda saat Baileys
 * melakukan retry dekripsi, reconnect, atau sinkronisasi multi-device.
 */
const processedMessageIds = new Map();

/**
 * Buffer burst chat per nomor (default 4.5 detik) agar chat double / ralat typo
 * digabung dan hanya menghasilkan satu balasan utuh.
 */
const incomingDebouncer = new MessageDebouncer();

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Mencatat `msgId` agar tidak diproses dua kali dalam jendela TTL.
 * Mengembalikan `true` jika pesan baru (boleh diproses), `false` jika duplikat.
 */
export function markMessageProcessed(msgId, now = Date.now()) {
  if (!msgId || typeof msgId !== 'string') return true;

  const existing = processedMessageIds.get(msgId);
  if (existing && now - existing < PROCESSED_MSG_TTL_MS) {
    return false;
  }

  processedMessageIds.set(msgId, now);

  if (processedMessageIds.size > PROCESSED_MSG_MAX_SIZE) {
    for (const [id, ts] of processedMessageIds.entries()) {
      if (now - ts >= PROCESSED_MSG_TTL_MS) {
        processedMessageIds.delete(id);
      }
    }
    while (processedMessageIds.size > PROCESSED_MSG_MAX_SIZE) {
      const oldestKey = processedMessageIds.keys().next().value;
      if (!oldestKey) break;
      processedMessageIds.delete(oldestKey);
    }
  }

  return true;
}

export function resetProcessedMessagesForTest() {
  processedMessageIds.clear();
  phoneToChatJid.clear();
}

/**
 * Menormalisasi nomor telepon atau JID WhatsApp menjadi digit murni berawalan 62 (jika diawali 08).
 * @param {string} rawPhone
 * @returns {string}
 */
export function normalizePhone(rawPhone) {
  if (!rawPhone) return '';
  const withoutJid = String(rawPhone).split('@')[0].split(':')[0];
  const digits = withoutJid.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('08')) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Mengembalikan salinan status koneksi WhatsApp terkini untuk monitoring & QR Dashboard.
 */
export function getWaStatus() {
  return { ...waState };
}

/**
 * Mengubah target (nomor HP, key mapping `@lid`, atau JID lengkap) menjadi JID WhatsApp valid.
 */
function resolveTargetJid(target) {
  const raw = String(target ?? '').trim();
  if (!raw) {
    throw new Error('Target penerima WhatsApp tidak boleh kosong.');
  }

  if (raw.includes('@')) {
    return raw;
  }

  if (lidJidMap.has(raw)) {
    return lidJidMap.get(raw);
  }

  if (raw.startsWith('lid:')) {
    return `${raw.slice('lid:'.length)}@lid`;
  }

  const normalized = normalizePhone(raw);
  if (!normalized) {
    throw new Error(`Nomor tujuan WhatsApp tidak valid: "${raw}"`);
  }

  if (lidJidMap.has(normalized)) {
    return lidJidMap.get(normalized);
  }

  return `${normalized}@s.whatsapp.net`;
}

/**
 * Menghitung durasi simulasi mengetik (ms) secara alami (7–15 detik) berdasarkan panjang pesan
 * dengan variasi acak agar balasan terasa seperti diketik langsung oleh admin manusia.
 */
export function calculateHumanTypingDelayMs(text = '', randomFn = Math.random) {
  const length = typeof text === 'string' ? text.trim().length : 0;
  const baseMs = Math.min(
    TYPING_MAX_MS,
    Math.max(TYPING_MIN_MS, length * TYPING_MS_PER_CHAR)
  );
  const jitter = Math.round((randomFn() * 2 - 1) * TYPING_JITTER_MS);
  return Math.min(TYPING_MAX_MS, Math.max(TYPING_MIN_MS, baseMs + jitter));
}

/**
 * Mengirim sinyal presence "mengetik..." secara berkala (refresh tiap ~3 detik)
 * agar indikator typing di WhatsApp tetap tampil stabil selama jeda mengetik alami.
 * Error presence diabaikan secara aman agar tidak menggagalkan pengiriman pesan utama.
 */
export async function simulateHumanTyping(sock, jids, typingMs, delayFn = delay) {
  const uniqueJids = [...new Set((Array.isArray(jids) ? jids : [jids]).filter(Boolean))];
  if (!sock || uniqueJids.length === 0) {
    await delayFn(typingMs);
    return;
  }

  const safePresence = async (state, targetJid) => {
    try {
      if (typeof sock.sendPresenceUpdate === 'function') {
        await sock.sendPresenceUpdate(state, targetJid);
      }
    } catch {
      // Abaikan error presence agar tidak memblokir pengiriman pesan teks utama.
    }
  };

  for (const targetJid of uniqueJids) {
    try {
      if (typeof sock.presenceSubscribe === 'function') {
        await sock.presenceSubscribe(targetJid);
      }
    } catch {
      // Abaikan jika subscribe presence gagal.
    }
    await safePresence('available', targetJid);
  }

  let remaining = Math.max(0, Number(typingMs) || 0);
  while (remaining > 0) {
    for (const targetJid of uniqueJids) {
      await safePresence('composing', targetJid);
    }
    const chunkMs = Math.min(TYPING_REFRESH_INTERVAL_MS, remaining);
    await delayFn(chunkMs);
    remaining -= chunkMs;
  }

  for (const targetJid of uniqueJids) {
    await safePresence('paused', targetJid);
  }
}

/**
 * Mengirim pesan teks WhatsApp dengan simulasi pengetikan alami
 * (jeda baca singkat -> available + composing berkala -> paused -> send).
 * @param {string} target Nomor HP, key LID, atau JID WhatsApp tujuan
 * @param {string} text Isi pesan teks
 */
export async function sendWhatsAppMessage(target, text) {
  if (waState.status !== 'connected' || !activeSock) {
    throw new Error('WhatsApp belum terhubung. Pastikan sesi WhatsApp sudah tersambung.');
  }

  const jid = resolveTargetJid(target);
  const normalizedKey = normalizePhone(target);
  const cachedChatJid =
    phoneToChatJid.get(target) || (normalizedKey ? phoneToChatJid.get(normalizedKey) : null);
  const presenceJids = cachedChatJid && cachedChatJid !== jid ? [cachedChatJid, jid] : [jid];

  const preTypingMs =
    PRE_TYPING_MIN_MS +
    Math.floor(Math.random() * (PRE_TYPING_MAX_MS - PRE_TYPING_MIN_MS + 1));
  const typingMs = calculateHumanTypingDelayMs(text);

  await delay(preTypingMs);
  await simulateHumanTyping(activeSock, presenceJids, typingMs);
  await activeSock.sendMessage(jid, { text });
}

/**
 * Membuka wrapper pesan WhatsApp (ephemeral / viewOnce) untuk mendapatkan konten utama.
 */
function unwrapMessageContent(message) {
  let current = message;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    const wrapperKey = WRAPPER_KEYS.find((key) => current[key]?.message);
    if (!wrapperKey) break;
    current = current[wrapperKey].message;
  }
  return current;
}

/**
 * Mengekstrak konten pesan menjadi teks murni atau penanda media non-teks (caption diabaikan).
 * Mengembalikan null untuk event sistem yang harus diabaikan.
 */
function extractMessagePayload(rawMessage) {
  const content = unwrapMessageContent(rawMessage);
  if (!content) return null;

  const isMedia = MEDIA_MESSAGE_KEYS.some((key) => Boolean(content[key]));
  if (isMedia) {
    return { text: '', isMedia: true };
  }

  const text = content.conversation || content.extendedTextMessage?.text || '';
  if (text.trim()) {
    return { text, isMedia: false };
  }

  return null;
}

/**
 * Menyelesaikan nomor pengirim yang ternormalisasi (atau key LID jika PN tidak tersedia).
 */
async function resolveSenderPhone(sock, msg, remoteJid) {
  if (remoteJid.endsWith('@s.whatsapp.net')) {
    return normalizePhone(remoteJid);
  }

  const altJid = msg.key?.remoteJidAlt;
  if (altJid && altJid.endsWith('@s.whatsapp.net')) {
    const normalizedAlt = normalizePhone(altJid);
    if (normalizedAlt) return normalizedAlt;
  }

  try {
    const mappedPn = await sock.signalRepository?.lidMapping?.getPNForLID(remoteJid);
    if (mappedPn) {
      const normalizedPn = normalizePhone(mappedPn);
      if (normalizedPn) return normalizedPn;
    }
  } catch (err) {
    console.warn('[WhatsApp] Gagal membaca lidMapping untuk', remoteJid, ':', err.message);
  }

  // Fallback jika nomor HP asli belum tersedia: simpan mapping JID @lid agar tetap bisa dibalas.
  const rawLidId = remoteJid.split('@')[0].split(':')[0];
  const lidKey = `lid:${rawLidId}`;
  lidJidMap.set(lidKey, remoteJid);
  lidJidMap.set(rawLidId, remoteJid);
  return lidKey;
}

/**
 * Memproses satu batch pesan (hasil gabungan burst/debounce) secara berurutan per nomor.
 */
async function processCombinedIncomingBatch({
  phone,
  text,
  isMedia,
  pushName,
  msgKeys = [],
  meta,
}) {
  if (typeof incomingMessageHandler !== 'function') return;

  const sock = meta?.sock || activeSock;

  await messageQueue.runSerialized(phone, async () => {
    let response;
    try {
      response = await incomingMessageHandler({
        phone,
        text,
        isMedia,
        pushName,
      });
    } catch (err) {
      console.error(
        `[WhatsApp] Gagal memproses pesan masuk dari ${phone}, ditahan diam-diam di antrian:`,
        err.message
      );
      messageQueue.enqueueInbound({
        phone,
        text,
        isMedia,
        pushName,
        error: err.message,
      });
      return;
    }

    if (!response) return;

    if (sock && typeof sock.readMessages === 'function' && msgKeys.length > 0) {
      sock.readMessages(msgKeys).catch(() => {});
    }

    await messageQueue.deliverResponse(phone, response);
  });
}

incomingDebouncer.setFlushHandler(processCombinedIncomingBatch);

/**
 * Memproses satu pesan masuk: melakukan deduplikasi ID pesan, lalu meneruskannya
 * ke debouncer (atau langsung eksekusi untuk perintah admin !aktif).
 */
async function handleSingleMessage(sock, msg) {
  if (sock !== activeSock) return;
  if (!msg?.message) return;
  if (msg.key?.fromMe === true) return;

  const msgId = msg.key?.id;
  if (msgId && !markMessageProcessed(msgId)) {
    return;
  }

  const remoteJid = msg.key?.remoteJid || '';
  const isAllowedChat =
    remoteJid.endsWith('@s.whatsapp.net') || remoteJid.endsWith('@lid');
  if (!isAllowedChat) return;

  const extracted = extractMessagePayload(msg.message);
  if (!extracted) return;

  const phone = await resolveSenderPhone(sock, msg, remoteJid);
  if (!phone) return;

  phoneToChatJid.set(phone, remoteJid);

  if (typeof incomingMessageHandler !== 'function') return;

  const isAdminCmd =
    !extracted.isMedia &&
    isAdminPhone(phone, process.env.ADMIN_PHONE || '') &&
    /^!aktif\b/i.test((extracted.text || '').trim());

  incomingDebouncer.push({
    phone,
    text: extracted.text,
    isMedia: extracted.isMedia,
    pushName: msg.pushName || '',
    msgKey: msg.key || null,
    meta: { sock },
    immediate: isAdminCmd,
  });
}

/**
 * Menjadwalkan reconnect tunggal setelah jeda untuk mencegah spam loop saat koneksi terputus.
 */
function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectSocket().catch((err) => {
      console.error('[WhatsApp] Gagal melakukan reconnect:', err.message);
      scheduleReconnect();
    });
  }, RECONNECT_DELAY_MS);
}

async function resolveWaVersion() {
  try {
    const webRes = await fetchLatestWaWebVersion({
      signal: AbortSignal.timeout(6000),
    });
    if (webRes?.isLatest && webRes?.version) {
      return webRes.version;
    }
  } catch {
    // Abaikan jika web.whatsapp.com timeout, lanjut fallback ke repo Baileys.
  }

  try {
    const repoRes = await fetchLatestBaileysVersion({
      signal: AbortSignal.timeout(5000),
    });
    if (repoRes?.version) {
      return repoRes.version;
    }
  } catch {
    // Biarkan Baileys memakai versi bawaan jika keduanya tidak terjangkau.
  }

  return undefined;
}

async function connectSocket() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const version = await resolveWaVersion();

  const sock = makeWASocket({
    auth: state,
    browser: Browsers.macOS('Chrome'),
    markOnlineOnConnect: true,
    logger: pino({ level: 'silent' }),
    ...(version ? { version } : {}),
  });

  activeSock = sock;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('\n[WhatsApp] Scan QR Code di bawah ini untuk menghubungkan bot:');
      qrcode.generate(qr, { small: true });
      waState = { status: 'qr', qr, botNumber: null };
    }

    if (connection === 'connecting') {
      waState = { status: 'connecting', qr: null, botNumber: null };
    }

    if (connection === 'open') {
      const botNumber = normalizePhone(sock.user?.id || '');
      waState = {
        status: 'connected',
        qr: null,
        botNumber: botNumber || null,
      };
      console.log(`[WhatsApp] Terhubung sebagai ${waState.botNumber || 'unknown'}`);
      messageQueue.notifyRecovered();
    }

    if (connection === 'close') {
      if (activeSock === sock) {
        activeSock = null;
      }
      waState = { status: 'disconnected', qr: null, botNumber: null };

      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        try {
          if (fs.existsSync(AUTH_DIR)) {
            for (const entry of fs.readdirSync(AUTH_DIR)) {
              fs.rmSync(path.join(AUTH_DIR, entry), {
                recursive: true,
                force: true,
              });
            }
          }
        } catch (err) {
          console.error('[WhatsApp] Gagal membersihkan sesi lama:', err.message);
        }

        console.warn(
          `[WhatsApp] Sesi WhatsApp telah logout. Sesi lama dibersihkan otomatis, menyiapkan QR baru dalam ${RECONNECT_DELAY_MS / 1000} detik...`
        );
        scheduleReconnect();
        return;
      }

      const errMsg = lastDisconnect?.error?.message;
      console.warn(
        `[WhatsApp] Koneksi terputus (kode: ${statusCode ?? 'unknown'}${errMsg ? ` - ${errMsg}` : ''}). Mencoba sambung ulang dalam ${RECONNECT_DELAY_MS / 1000} detik...`
      );
      scheduleReconnect();
    }
  });

  sock.ev.on('messages.upsert', async (upsert) => {
    if (sock !== activeSock) return;
    if (upsert.type !== 'notify') return;

    for (const msg of upsert.messages || []) {
      try {
        await handleSingleMessage(sock, msg);
      } catch (err) {
        console.error('[WhatsApp] Error saat memproses pesan masuk:', err);
      }
    }
  });
}

/**
 * Menginisialisasi koneksi gateway WhatsApp dan mendaftarkan callback pemroses pesan masuk.
 * @param {(payload: { phone: string, text: string, isMedia: boolean, pushName: string }) => Promise<{ replyText?: string, notifyAdminText?: string } | null | undefined>} onIncomingMessage
 */
export async function startWhatsApp(onIncomingMessage) {
  incomingMessageHandler = onIncomingMessage;
  messageQueue.configureHandlers({
    isWhatsAppReady: () => waState.status === 'connected' && Boolean(activeSock),
    processInbound: onIncomingMessage,
    sendOutbound: sendWhatsAppMessage,
  });
  messageQueue.start();
  await connectSocket();
}
