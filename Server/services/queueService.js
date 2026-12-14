import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { isNumericPhone, parseAdminPhones } from '../utils/phone.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_QUEUE_FILE = path.resolve(__dirname, '../queue_data/pending-queue.json');
const DEFAULT_TTL_MINUTES = 60;
const DEFAULT_POLL_INTERVAL_MS = 10_000;
const DEFAULT_BACKOFF_STEPS_MS = [15_000, 30_000, 60_000, 120_000];
const DEFAULT_RECENT_SENT_TTL_MS = 30_000;

export function getQueueTtlMs() {
  const raw = process.env.QUEUE_TTL_MINUTES;
  if (raw === undefined || raw === '') {
    return DEFAULT_TTL_MINUTES * 60 * 1000;
  }
  const minutes = Number(raw);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return DEFAULT_TTL_MINUTES * 60 * 1000;
  }
  return minutes * 60 * 1000;
}

function buildExpiredAdminAlert({ phone, previewText, kind }) {
  const waLink = isNumericPhone(phone)
    ? `https://wa.me/${phone}`
    : '(Akun WA @lid — cek melalui WA Web/Dashboard)';
  const snippet = (previewText || '').trim().slice(0, 200) || '(pesan non-teks)';
  const label =
    kind === 'outbound'
      ? 'Balasan bot gagal terkirim hingga melewati batas waktu antrian'
      : 'Pesan pengguna gagal diproses hingga melewati batas waktu antrian';

  return [
    '*[INFO ANTRIAN CHATBOT ALTO]*',
    label,
    `Pengguna: ${phone}`,
    `Link WA: ${waLink}`,
    `Cuplikan pesan: "${snippet}"`,
    '',
    'Bot tetap diam ke pengguna (tidak mengirim pesan error). Silakan tindak lanjuti manual bila diperlukan.',
  ].join('\n');
}

export class MessageQueue {
  constructor(options = {}) {
    this.filePath =
      options.filePath || process.env.QUEUE_FILE_PATH || DEFAULT_QUEUE_FILE;
    this.persist = options.persist !== false;
    this.ttlMs = options.ttlMs ?? null;
    this.backoffStepsMs =
      Array.isArray(options.backoffStepsMs) && options.backoffStepsMs.length > 0
        ? options.backoffStepsMs
        : DEFAULT_BACKOFF_STEPS_MS;
    this.pollIntervalMs = options.pollIntervalMs || DEFAULT_POLL_INTERVAL_MS;
    this.recentSentTtlMs = options.recentSentTtlMs ?? DEFAULT_RECENT_SENT_TTL_MS;
    this.nowFn = options.nowFn || (() => Date.now());

    this.state = {
      inbound: [],
      outbound: [],
    };
    this.phoneChains = new Map();
    this.activePhones = new Set();
    this.recentSent = new Map();
    this.isFlushing = false;
    this.timer = null;

    this.handlers = {
      isWhatsAppReady: () => true,
      processInbound: null,
      sendOutbound: null,
    };

    if (this.persist) {
      this.load();
    }
  }

  getEffectiveTtlMs() {
    return this.ttlMs ?? getQueueTtlMs();
  }

  getBackoffMs(retryCount) {
    const idx = Math.min(Math.max(0, retryCount), this.backoffStepsMs.length - 1);
    return this.backoffStepsMs[idx];
  }

  configureHandlers(handlers = {}) {
    this.handlers = {
      ...this.handlers,
      ...handlers,
    };
  }

  load() {
    if (!this.persist) return;
    try {
      if (!fs.existsSync(this.filePath)) {
        this.state = { inbound: [], outbound: [] };
        return;
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      this.state = {
        inbound: Array.isArray(parsed?.inbound) ? parsed.inbound : [],
        outbound: Array.isArray(parsed?.outbound) ? parsed.outbound : [],
      };
    } catch (err) {
      console.warn(
        `[Queue] Gagal membaca file antrian (${this.filePath}), mulai dengan antrian kosong:`,
        err.message
      );
      this.state = { inbound: [], outbound: [] };
    }
  }

  save() {
    if (!this.persist) return;
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error('[Queue] Gagal menyimpan antrian ke disk:', err.message);
    }
  }

  clear() {
    this.state = { inbound: [], outbound: [] };
    this.recentSent.clear();
    this.save();
  }

  buildSentKey(target, kind, text) {
    return `${target}|${kind}|${String(text || '').trim()}`;
  }

  isRecentlySent(target, kind, text) {
    const key = this.buildSentKey(target, kind, text);
    const ts = this.recentSent.get(key);
    if (!ts) return false;
    if (this.nowFn() - ts < this.recentSentTtlMs) {
      return true;
    }
    this.recentSent.delete(key);
    return false;
  }

  markRecentlySent(target, kind, text) {
    const now = this.nowFn();
    const key = this.buildSentKey(target, kind, text);
    this.recentSent.set(key, now);
    if (this.recentSent.size > 500) {
      for (const [k, ts] of this.recentSent.entries()) {
        if (now - ts >= this.recentSentTtlMs) {
          this.recentSent.delete(k);
        }
      }
    }
  }

  getStats() {
    return {
      inbound: this.state.inbound.length,
      outbound: this.state.outbound.length,
    };
  }

  hasPendingInbound(phone) {
    if (!phone) return false;
    return this.state.inbound.some((item) => item.phone === phone);
  }

  /**
   * Memastikan pemrosesan per nomor berjalan berurutan (FIFO per phone) agar tidak ada
   * race condition antara pesan live dan flush antrian.
   */
  async runSerialized(phone, fn) {
    if (!phone) return fn();

    const prev = this.phoneChains.get(phone) || Promise.resolve();
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const tail = prev.then(() => gate);
    this.phoneChains.set(phone, tail);

    await prev;
    this.activePhones.add(phone);
    try {
      return await fn();
    } finally {
      this.activePhones.delete(phone);
      release();
      if (this.phoneChains.get(phone) === tail) {
        this.phoneChains.delete(phone);
      }
    }
  }

  /**
   * Menyimpan pesan masuk yang gagal diproses (Gemini/DB/sinyal error) agar ditahan
   * secara diam-diam dan digabung bila user mengirim pesan susulan.
   */
  enqueueInbound({ phone, text = '', isMedia = false, pushName = '', error = '' }) {
    if (!phone) return null;

    const now = this.nowFn();
    const cleanText = typeof text === 'string' ? text.trim() : '';
    const existing = this.state.inbound.find((item) => item.phone === phone);

    if (existing) {
      if (cleanText) {
        existing.messages.push(cleanText);
        existing.isMedia = false;
      } else if (isMedia && existing.messages.length === 0) {
        existing.isMedia = true;
      }
      if (pushName) {
        existing.pushName = pushName;
      }
      existing.updatedAt = now;
      if (error) {
        existing.lastError = String(error);
      }
      this.save();
      console.warn(
        `[Queue] Pesan susulan dari ${phone} digabung ke antrian inbound (total ${existing.messages.length} pesan).`
      );
      return existing;
    }

    const entry = {
      id: crypto.randomUUID(),
      phone,
      messages: cleanText ? [cleanText] : [],
      isMedia: Boolean(isMedia && !cleanText),
      pushName: pushName || '',
      createdAt: now,
      updatedAt: now,
      retryCount: 0,
      nextRetryAt: now + this.getBackoffMs(0),
      lastError: error ? String(error) : '',
    };

    this.state.inbound.push(entry);
    this.save();
    console.warn(
      `[Queue] Pesan dari ${phone} ditahan di antrian inbound (diam ke user). Penyebab: ${entry.lastError || 'gangguan sistem'}`
    );
    return entry;
  }

  /**
   * Menyimpan balasan yang sudah jadi / notifikasi admin yang gagal dikirim lewat WA Gateway
   * agar langsung dikirim ulang saat koneksi WA pulih tanpa memanggil AI ulang.
   */
  enqueueOutbound({ target, text, kind = 'user_reply', error = '' }) {
    const cleanText = typeof text === 'string' ? text.trim() : '';
    if (!target || !cleanText) return null;

    const duplicate = this.state.outbound.find(
      (item) => item.target === target && item.kind === kind && item.text === cleanText
    );
    if (duplicate) {
      if (error) duplicate.lastError = String(error);
      this.save();
      return duplicate;
    }

    const now = this.nowFn();
    const entry = {
      id: crypto.randomUUID(),
      target,
      text: cleanText,
      kind,
      createdAt: now,
      retryCount: 0,
      nextRetryAt: now + this.getBackoffMs(0),
      lastError: error ? String(error) : '',
    };

    this.state.outbound.push(entry);
    this.save();
    console.warn(
      `[Queue] Pesan outbound (${kind}) ke ${target} ditahan di antrian kirim. Penyebab: ${entry.lastError || 'WA gateway gagal'}`
    );
    return entry;
  }

  enqueueAdminExpiredAlert(phone, previewText, kind) {
    const adminPhones = parseAdminPhones(process.env.ADMIN_PHONE || '');
    if (adminPhones.length === 0) return;

    const alertText = buildExpiredAdminAlert({ phone, previewText, kind });
    for (const adminPhone of adminPhones) {
      this.enqueueOutbound({
        target: adminPhone,
        text: alertText,
        kind: 'admin_notify',
        error: 'Menunggu pengiriman notifikasi antrian kedaluwarsa',
      });
    }
  }

  /**
   * Mengirim hasil balasan orchestrator ke user & admin; jika WA Gateway gagal,
   * otomatis menahan pesan di antrian outbound secara diam-diam.
   */
  async deliverResponse(phone, response) {
    if (!response) return;

    const sendFn = this.handlers.sendOutbound;

    if (typeof response.replyText === 'string' && response.replyText.trim()) {
      const replyText = response.replyText.trim();
      if (this.isRecentlySent(phone, 'user_reply', replyText)) {
        console.warn(`[Queue] Pengiriman duplikat ke ${phone} dicegah.`);
      } else if (typeof sendFn !== 'function') {
        this.enqueueOutbound({
          target: phone,
          text: replyText,
          kind: 'user_reply',
          error: 'Handler kirim WhatsApp belum tersedia',
        });
      } else {
        try {
          await sendFn(phone, replyText);
          this.markRecentlySent(phone, 'user_reply', replyText);
        } catch (err) {
          console.error(
            `[WhatsApp] Gagal mengirim balasan ke ${phone}, ditahan di antrian outbound:`,
            err.message
          );
          this.enqueueOutbound({
            target: phone,
            text: replyText,
            kind: 'user_reply',
            error: err.message,
          });
        }
      }
    }

    if (typeof response.notifyAdminText === 'string' && response.notifyAdminText.trim()) {
      const notifyText = response.notifyAdminText.trim();
      const adminPhones = parseAdminPhones(process.env.ADMIN_PHONE || '');
      if (adminPhones.length === 0) {
        console.warn('[WhatsApp] ADMIN_PHONE kosong/belum diisi; notifikasi admin dilewati.');
      } else {
        for (const adminPhone of adminPhones) {
          if (this.isRecentlySent(adminPhone, 'admin_notify', notifyText)) {
            continue;
          }
          if (typeof sendFn !== 'function') {
            this.enqueueOutbound({
              target: adminPhone,
              text: notifyText,
              kind: 'admin_notify',
              error: 'Handler kirim WhatsApp belum tersedia',
            });
            continue;
          }
          try {
            await sendFn(adminPhone, notifyText);
            this.markRecentlySent(adminPhone, 'admin_notify', notifyText);
          } catch (err) {
            console.error(
              `[WhatsApp] Gagal mengirim notifikasi ke admin (${adminPhone}), ditahan di antrian outbound:`,
              err.message
            );
            this.enqueueOutbound({
              target: adminPhone,
              text: notifyText,
              kind: 'admin_notify',
              error: err.message,
            });
          }
        }
      }
    }
  }

  /**
   * Dipanggil saat koneksi WhatsApp baru pulih (connection === 'open') agar seluruh
   * antrian segera dicoba ulang tanpa menunggu backoff lama.
   */
  notifyRecovered() {
    const now = this.nowFn();
    let touched = false;

    for (const item of this.state.outbound) {
      item.nextRetryAt = now;
      touched = true;
    }
    for (const item of this.state.inbound) {
      item.nextRetryAt = now;
      touched = true;
    }

    if (touched) {
      this.save();
      console.log(
        `[Queue] Koneksi pulih — memproses antrian (${this.state.outbound.length} outbound, ${this.state.inbound.length} inbound)...`
      );
      this.flush({ force: true }).catch((err) => {
        console.error('[Queue] Error saat flush pasca-pemulihan:', err.message);
      });
    }
  }

  /**
   * Memproses antrian outbound lalu inbound secara berurutan.
   */
  async flush({ force = false } = {}) {
    if (this.isFlushing) return { skipped: true };
    this.isFlushing = true;

    const summary = {
      outboundSent: 0,
      outboundExpired: 0,
      inboundProcessed: 0,
      inboundExpired: 0,
    };

    try {
      const ttlMs = this.getEffectiveTtlMs();
      const waReady =
        typeof this.handlers.isWhatsAppReady === 'function'
          ? Boolean(this.handlers.isWhatsAppReady())
          : true;

      // 1. Proses antrian outbound terlebih dahulu (balasan sudah jadi / notif admin)
      const outboundSnapshot = [...this.state.outbound];
      for (const item of outboundSnapshot) {
        const now = this.nowFn();
        if (now - item.createdAt > ttlMs) {
          this.state.outbound = this.state.outbound.filter((x) => x.id !== item.id);
          this.save();
          summary.outboundExpired += 1;
          console.warn(
            `[Queue] Outbound (${item.kind}) ke ${item.target} kedaluwarsa (> ${Math.round(ttlMs / 60000)} menit), dihapus diam-diam.`
          );
          if (item.kind === 'user_reply') {
            this.enqueueAdminExpiredAlert(item.target, item.text, 'outbound');
          }
          continue;
        }

        if (!waReady) continue;
        if (!force && now < item.nextRetryAt) continue;
        if (typeof this.handlers.sendOutbound !== 'function') continue;

        try {
          if (this.isRecentlySent(item.target, item.kind, item.text)) {
            this.state.outbound = this.state.outbound.filter((x) => x.id !== item.id);
            this.save();
            continue;
          }
          await this.handlers.sendOutbound(item.target, item.text);
          this.markRecentlySent(item.target, item.kind, item.text);
          this.state.outbound = this.state.outbound.filter((x) => x.id !== item.id);
          this.save();
          summary.outboundSent += 1;
        } catch (err) {
          item.retryCount += 1;
          item.lastError = err.message;
          item.nextRetryAt = this.nowFn() + this.getBackoffMs(item.retryCount);
          this.save();
          console.warn(
            `[Queue] Retry outbound #${item.retryCount} ke ${item.target} gagal: ${err.message}`
          );
        }
      }

      // 2. Proses antrian inbound (pesan masuk yang tertahan karena error AI / DB / sinyal)
      const inboundSnapshot = [...this.state.inbound];
      for (const item of inboundSnapshot) {
        const now = this.nowFn();
        if (now - item.createdAt > ttlMs) {
          this.state.inbound = this.state.inbound.filter((x) => x.id !== item.id);
          this.save();
          summary.inboundExpired += 1;
          console.warn(
            `[Queue] Inbound dari ${item.phone} kedaluwarsa (> ${Math.round(ttlMs / 60000)} menit), dihapus diam-diam.`
          );
          this.enqueueAdminExpiredAlert(
            item.phone,
            item.messages.join('\n'),
            'inbound'
          );
          continue;
        }

        if (!waReady) continue;
        if (!force && now < item.nextRetryAt) continue;
        if (typeof this.handlers.processInbound !== 'function') continue;
        if (this.activePhones.has(item.phone)) continue;

        await this.runSerialized(item.phone, async () => {
          const liveItem = this.state.inbound.find((x) => x.id === item.id);
          if (!liveItem) return;

          const snapshotCount = liveItem.messages.length;
          const combinedText = liveItem.messages.join('\n');
          const snapshotIsMedia = liveItem.isMedia && snapshotCount === 0;
          const snapshotPushName = liveItem.pushName;

          try {
            const response = await this.handlers.processInbound({
              phone: liveItem.phone,
              text: combinedText,
              isMedia: snapshotIsMedia,
              pushName: snapshotPushName,
              fromQueue: true,
            });

            if (liveItem.messages.length > snapshotCount) {
              liveItem.messages.splice(0, snapshotCount);
              liveItem.retryCount = 0;
              liveItem.createdAt = this.nowFn();
              liveItem.nextRetryAt = this.nowFn();
              liveItem.lastError = '';
            } else {
              this.state.inbound = this.state.inbound.filter((x) => x.id !== liveItem.id);
            }
            this.save();
            summary.inboundProcessed += 1;

            if (response) {
              await this.deliverResponse(liveItem.phone, response);
            }
          } catch (err) {
            liveItem.retryCount += 1;
            liveItem.lastError = err.message;
            liveItem.nextRetryAt = this.nowFn() + this.getBackoffMs(liveItem.retryCount);
            this.save();
            console.warn(
              `[Queue] Retry inbound #${liveItem.retryCount} untuk ${liveItem.phone} gagal (tetap ditahan diam-diam): ${err.message}`
            );
          }
        });
      }
    } finally {
      this.isFlushing = false;
    }

    return summary;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.state.inbound.length === 0 && this.state.outbound.length === 0) {
        return;
      }
      this.flush().catch((err) => {
        console.error('[Queue] Error pada background worker:', err.message);
      });
    }, this.pollIntervalMs);

    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}

export const messageQueue = new MessageQueue();
