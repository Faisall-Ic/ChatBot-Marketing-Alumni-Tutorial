import mongoose from 'mongoose';
import BotSetting from '../models/BotSetting.js';
import ChatLog from '../models/ChatLog.js';
import Session from '../models/Session.js';
import { isEscalationExpired } from '../utils/escalation.js';
import { isAdminPhone, isNumericPhone, normalizePhone } from '../utils/phone.js';
import { generateMarketingReply } from './aiService.js';
import { messageQueue } from './queueService.js';

const MEDIA_FALLBACK_MESSAGE =
  'Halo Kak/Bapak/Ibu, mohon maaf saat ini asisten otomatis Alumni Tutorial hanya dapat memproses pesan berupa teks saja (belum dapat membaca gambar, stiker, audio, atau dokumen).\n\nSilakan ketik pertanyaan seputar program, biaya, jadwal, atau cara pendaftaran dalam bentuk teks agar bisa langsung dibantu ya!';

async function handleAdminCommand({ senderPhone, text }) {
  if (!isAdminPhone(senderPhone, process.env.ADMIN_PHONE || '')) {
    return { handled: false };
  }

  const trimmed = (text || '').trim();
  if (!/^!aktif\b/i.test(trimmed)) {
    return { handled: false };
  }

  const rawTarget = trimmed.replace(/^!aktif\b/i, '').trim();
  if (!rawTarget) {
    return {
      handled: true,
      result: {
        replyText:
          'Format perintah belum lengkap.\nGunakan: *!aktif <nomor_user>*\nContoh: !aktif 081234567890',
        notifyAdminText: null,
      },
    };
  }

  const targetPhone = normalizePhone(rawTarget);
  const session = await Session.findOne({ phone: targetPhone });

  if (!session) {
    return {
      handled: true,
      result: {
        replyText: `Sesi untuk nomor *${targetPhone}* tidak ditemukan di database.`,
        notifyAdminText: null,
      },
    };
  }

  const now = new Date();
  session.status = 'active';
  session.escalatedAt = null;
  session.contextResetAt = now;
  session.lastInteractionAt = now;
  await session.save();

  return {
    handled: true,
    result: {
      replyText: `Bot berhasil diaktifkan kembali (*active*) untuk nomor *${targetPhone}*.`,
      notifyAdminText: null,
    },
  };
}

function buildAdminEscalationNotification({
  phone,
  pushName,
  userMessage,
  reason,
}) {
  const displayName = pushName ? `${pushName} (${phone})` : phone;
  const waLink = isNumericPhone(phone)
    ? `https://wa.me/${phone}`
    : '(Akun WA @lid — balas melalui WA Web/Dashboard)';

  return [
    '*[ESKALASI CHATBOT ALTO]*',
    `Pengguna: ${displayName}`,
    `Link WA: ${waLink}`,
    `Alasan: ${reason || 'Memerlukan penanganan admin'}`,
    `Pesan terakhir: "${userMessage}"`,
    '',
    `Jika sudah selesai ditangani, balas ke bot: *!aktif ${phone}*`,
  ].join('\n');
}

/**
 * Orkestrator utama pesan WhatsApp masuk dari whatsappService atau worker antrian.
 * Mengembalikan { replyText, notifyAdminText } atau null jika bot harus diam.
 *
 * Jika terjadi gangguan (Gemini API + fallback error, MongoDB, atau sinyal):
 * - Pesan live (`fromQueue = false`) ditahan secara diam-diam di antrian inbound
 *   dan mengembalikan `null` (TIDAK pernah mengirim pesan error ke user).
 * - Pesan dari antrian (`fromQueue = true`) melempar error agar worker antrian
 *   menjadwalkan retry backoff otomatis.
 */
export async function handleIncomingMessage({
  phone,
  text = '',
  isMedia = false,
  pushName = '',
  fromQueue = false,
  queue = messageQueue,
}) {
  const senderPhone = normalizePhone(phone);
  if (!senderPhone) return null;

  if (!isMedia && !fromQueue) {
    try {
      const adminCheck = await handleAdminCommand({ senderPhone, text });
      if (adminCheck.handled) {
        return adminCheck.result;
      }
    } catch (error) {
      console.error('Gagal memproses perintah admin !aktif:', error.message);
      return null;
    }
  }

  const cleanText = typeof text === 'string' ? text.trim() : '';
  if (!isMedia && !cleanText) return null;

  // Jika nomor ini masih memiliki pesan tertahan di antrian, gabungkan pesan susulan
  // ke antrian yang sama agar urutan & konteks tetap rapi dan tidak membalas dobel.
  if (!fromQueue && queue?.hasPendingInbound?.(senderPhone)) {
    queue.enqueueInbound({
      phone: senderPhone,
      text: isMedia ? '' : cleanText,
      isMedia,
      pushName,
      error: 'Pesan susulan saat pesan sebelumnya masih dalam antrian pemulihan',
    });
    return null;
  }

  let session;
  const now = new Date();
  try {
    if (mongoose.connection.readyState === 1) {
      const botSetting = await BotSetting.findOne({ key: 'global' }).lean();
      if (botSetting && botSetting.isBotEnabled === false) {
        return null;
      }
    }

    session = await Session.findOneAndUpdate(
      { phone: senderPhone },
      {
        $set: { lastInteractionAt: now },
        $setOnInsert: { phone: senderPhone, status: 'active' },
      },
      { upsert: true, new: true }
    );

    if (session.status === 'escalated') {
      if (isEscalationExpired(session, now)) {
        session.status = 'active';
        session.escalatedAt = null;
        session.contextResetAt = now;
        await session.save();
      } else {
        const incomingLog = isMedia ? '[Media non-teks]' : cleanText;
        if (incomingLog) {
          await ChatLog.create({
            phone: senderPhone,
            role: 'user',
            message: incomingLog,
          });
        }
        return null;
      }
    }
  } catch (error) {
    console.error('Gagal mengakses database/sesi saat memproses pesan:', error.message);
    if (fromQueue) {
      throw error;
    }
    queue?.enqueueInbound?.({
      phone: senderPhone,
      text: isMedia ? '' : cleanText,
      isMedia,
      pushName,
      error: error.message,
    });
    return null;
  }

  if (isMedia) {
    return {
      replyText: MEDIA_FALLBACK_MESSAGE,
      notifyAdminText: null,
    };
  }

  let aiResult;
  try {
    aiResult = await generateMarketingReply({
      phone: senderPhone,
      userMessage: cleanText,
      pushName,
      contextResetAt: session.contextResetAt,
    });
  } catch (error) {
    console.error(
      'Gagal memproses pesan dengan Gemini API (ditahan diam-diam di antrian):',
      error.message
    );
    if (fromQueue) {
      throw error;
    }
    queue?.enqueueInbound?.({
      phone: senderPhone,
      text: cleanText,
      isMedia: false,
      pushName,
      error: error.message,
    });
    return null;
  }

  try {
    await ChatLog.insertMany([
      { phone: senderPhone, role: 'user', message: cleanText },
      { phone: senderPhone, role: 'model', message: aiResult.reply },
    ]);
  } catch (error) {
    console.warn('Gagal mencatat ChatLog ke MongoDB (balasan tetap dikirim):', error.message);
  }

  if (aiResult.intent === 'escalate') {
    try {
      const escalatedNow = new Date();
      session.status = 'escalated';
      session.escalatedAt = escalatedNow;
      session.lastInteractionAt = escalatedNow;
      await session.save();
    } catch (error) {
      console.warn('Gagal memperbarui status escalated ke MongoDB:', error.message);
    }

    return {
      replyText: aiResult.reply,
      notifyAdminText: buildAdminEscalationNotification({
        phone: senderPhone,
        pushName,
        userMessage: cleanText,
        reason: aiResult.escalationReason,
      }),
    };
  }

  return {
    replyText: aiResult.reply,
    notifyAdminText: null,
  };
}
