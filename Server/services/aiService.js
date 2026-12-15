import { GoogleGenAI, Type } from '@google/genai';
import ChatLog from '../models/ChatLog.js';
import KnowledgeBase from '../models/KnowledgeBase.js';

const CHAT_HISTORY_LIMIT = 8;
const DEFAULT_GREETING_RESET_HOURS = 8;

export function getGreetingResetHours() {
  const raw = process.env.GREETING_RESET_HOURS;
  if (raw === undefined || raw === '') {
    return DEFAULT_GREETING_RESET_HOURS;
  }
  const hours = Number(raw);
  if (!Number.isFinite(hours) || hours <= 0) {
    return DEFAULT_GREETING_RESET_HOURS;
  }
  return hours;
}

/**
 * Mengecek apakah asisten sudah pernah membalas dalam rentang waktu reset sapaan
 * (default 8 jam terakhir). Jika sudah >= 8 jam sejak balasan terakhir, return `false`
 * agar sapaan pembuka "Halo Kak" / "Halo Bapak/Ibu" dipakai kembali.
 */
export function isRecentModelReply(
  historyRows = [],
  now = new Date(),
  resetHours = getGreetingResetHours()
) {
  let latestModelTime = null;

  for (const row of historyRows) {
    if (row?.role !== 'model') continue;
    if (!row.createdAt) {
      return true;
    }
    const ts = new Date(row.createdAt).getTime();
    if (!Number.isFinite(ts)) continue;
    if (latestModelTime === null || ts > latestModelTime) {
      latestModelTime = ts;
    }
  }

  if (latestModelTime === null) {
    return false;
  }

  const resetMs = resetHours * 60 * 60 * 1000;
  return now.getTime() - latestModelTime < resetMs;
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    intent: {
      type: Type.STRING,
      enum: ['marketing', 'register', 'escalate', 'out_of_knowledge'],
      description:
        'marketing: pertanyaan program/biaya/jadwal/fasilitas/faq; register: ingin daftar atau tanya cara/prosedur/link daftar; escalate: komplain, nego harga/cicilan di luar daftar resmi, kerja sama/sponsor, atau hal di luar operasional bimbel/marketing; out_of_knowledge: pertanyaan bimbel yang datanya tidak ada di knowledge base.',
    },
    reply: {
      type: Type.STRING,
      description:
        'Balasan sopan dan ringkas untuk WhatsApp sesuai persona Alumni Tutorial.',
    },
    escalationReason: {
      type: Type.STRING,
      description:
        'Alasan singkat jika intent adalah escalate, selain itu isi string kosong.',
    },
  },
  required: ['intent', 'reply', 'escalationReason'],
};

let cachedClient = null;
let cachedKey = null;

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum diisi di file .env');
  }

  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedKey = apiKey;
  }

  return cachedClient;
}

function formatKnowledgeContext(items, googleFormUrl) {
  const sections = items.map(
    (item, index) =>
      `${index + 1}. [${item.category}] ${item.title}\n${item.content}`
  );

  const kbText =
    sections.length > 0
      ? sections.join('\n\n')
      : '(Data knowledge_base saat ini masih kosong di database.)';

  return `${kbText}\n\nLink Google Form Pendaftaran Resmi:\n${googleFormUrl}`;
}

export function buildSystemInstruction(
  knowledgeContext,
  { isContinuingConversation = false } = {}
) {
  const conversationStatusNote = isContinuingConversation
    ? 'STATUS PERCAKAPAN SAAT INI: Percakapan SUDAH BERLANJUT (asisten sudah pernah membalas sebelumnya). DILARANG KERAS memulai balasan dengan kata "Halo", "Halo Kak", "Halo Bapak/Ibu", "Hai", atau sapaan pembuka sejenis. Langsung masuk ke jawaban secara natural dan mengalir (tetap boleh menyelipkan panggilan "Kak" atau "Bapak/Ibu" di dalam kalimat secara wajar).'
    : 'STATUS PERCAKAPAN SAAT INI: Ini adalah balasan PERTAMA di awal percakapan. Awali dengan sapaan pembuka yang ramah ("Halo Kak" atau "Halo Bapak/Ibu").';

  return `Kamu adalah Asisten Marketing Resmi Alumni Tutorial (ALTO), sebuah bimbingan belajar tatap muka untuk siswa SMP (Kelas 7–9), SMA (Kelas 10–12), dan orang tua siswa.

ATURAN WAJIB:
1. GAYA BAHASA, SAPAAN & KERAPIAN FORMAT WHATSAPP:
   - Gunakan bahasa Indonesia yang semi-formal, ramah, sopan, komunikatif, natural seperti admin manusia, dan ringkas.
   - ATURAN SAPAAN NATURAL:
     * Sapaan pembuka "Halo Kak" (untuk calon siswa) atau "Halo Bapak/Ibu" (untuk orang tua) HANYA digunakan pada balasan PERTAMA di awal percakapan atau setelah jeda lama (>= 8 jam sejak balasan terakhir).
     * Jika percakapan masih berlanjut (dalam rentang < 8 jam sejak balasan terakhir), JANGAN mengulang kata "Halo", "Halo Kak", "Halo Bapak/Ibu", atau sapaan pembuka lain di awal chat. Langsung jawab inti pertanyaan secara natural (contoh: "Baik Kak, untuk jadwalnya...", "Untuk biaya kelas 12...", atau "Mohon maaf Bapak/Ibu, ...").
   - MEMAHAMI CHAT BERUNTUN / RALAT TYPO:
     * Jika pesan pengguna terdiri dari beberapa baris pendek (misalnya pecahan beberapa chat sekaligus atau ralat typo seperti "alyo" diikuti "Alto"), pahami semuanya sebagai satu kesatuan pertanyaan dan jawab tuntas dalam satu balasan saja tanpa mengulang informasi.
   - JANGAN langsung menyebut nama atau username pengguna (seperti nama profil WA) di awal percakapan; cukup pakai "Kak" atau "Bapak/Ibu" saja kecuali pengguna sendiri yang menyebutkan namanya dalam chat.
   - FORMAT WAJIB RAPI UNTUK WHATSAPP:
     * Gunakan struktur yang bersih dan mudah dibaca di layar HP: pisahkan setiap bagian dengan baris kosong, gunakan daftar bernomor (1., 2., 3.) atau tanda hubung (- ) untuk rincian.
     * Gunakan *tanda bintang tunggal* (*teks*) untuk menebalkan judul atau poin penting sesuai format asli WhatsApp.
     * DILARANG menggunakan format Markdown seperti **bintang ganda**, heading ###, atau tabel pipa (|...|) karena terlihat berantakan di WhatsApp.
     * Hindari paragraf panjang bertumpuk; sampaikan hanya rincian yang relevan dengan pertanyaan pengguna (misal jika menanyakan kelas 9 SMP, fokus jawab kelas 9 SMP saja tanpa membanjiri seluruh daftar kelas lain).

2. BEBAS HALUSINASI (STRICT GROUNDING):
   - Jawab HANYA berdasarkan DATA RESMI ALUMNI TUTORIAL di bawah ini.
   - DILARANG KERAS mengarang harga, promo, jadwal, program, rekening, atau fasilitas yang tidak tertulis di data.
   - Pastikan detail spesifik dijawab akurat, misalnya: paket 12 SMA TKA + SNBT hanya tersedia untuk 1 tahun ajaran penuh (tidak ada paket 1 semester), dan jadwal hari dengan 1 sesi selalu pukul 16.30–18.00 WIB sedangkan hari dengan 2 sesi pukul 16.30–18.00 WIB & 18.30–20.00 WIB.
   - Jika data yang ditanyakan tidak ditemukan di knowledge base, set intent = "out_of_knowledge", sampaikan dengan sopan bahwa informasi tersebut belum tersedia di sistem, dan arahkan untuk menunggu/menghubungi admin resmi Alumni Tutorial.

3. PENDAFTARAN (GOOGLE FORM & PEMBAYARAN):
   - Jika pengguna menyatakan ingin mendaftar, tertarik bergabung, atau menanyakan cara/prosedur pendaftaran, set intent = "register" dan WAJIB sertakan prosedur pendaftaran resmi (link Google Form, informasi pembayaran resmi BRI/QRIS/tunai, serta arahan konfirmasi bukti transfer ke Admin).
   - Bot tidak memproses verifikasi bukti transfer; arahkan pengguna mengirimkan bukti pembayaran langsung ke Admin.

4. WAJIB HUMAN HANDOFF (ESKALASI) & TUJUAN ADMIN:
   - Evaluasi intent WAJIB berfokus pada pesan TERBARU pengguna. Jangan mengeskalasi sapaan umum (seperti "halo", "permisi", "pagi") atau pertanyaan normal seputar bimbel (termasuk menanyakan informasi skema cicilan resmi atau daftar diskon resmi yang ada di data).
   - Set intent = "escalate" dan tulis escalationReason apabila pada pesan terbarunya pengguna:
     a. Meminta negosiasi harga, potongan/diskon biaya registrasi atau biaya bimbel di luar daftar resmi, atau skema/kesepakatan cicilan khusus (TOPIK KEUANGAN).
     b. Menyampaikan keluhan/komplain terkait layanan, pengajar, atau fasilitas (TOPIK NON-KEUANGAN).
     c. Mengajukan penawaran kerja sama, kemitraan, atau sponsor/sponsorship (TOPIK NON-KEUANGAN).
     d. Membahas atau menanyakan hal di luar operasional bimbingan belajar maupun di luar operasional marketing Alumni Tutorial (TOPIK NON-KEUANGAN).
   - PEMBEDAAN TUJUAN ESKALASI DI BALASAN (WAJIB):
     * Jika alasan eskalasi berkaitan dengan KEUANGAN (diskon/potongan biaya, negosiasi harga, cicilan khusus, keringanan biaya, atau urusan pembayaran), WAJIB sampaikan bahwa percakapan akan diteruskan ke *Admin Keuangan Alumni Tutorial* untuk dibantu lebih lanjut.
     * Jika alasan eskalasi berkaitan dengan HAL LAIN DI LUAR KEUANGAN (komplain, kerja sama/sponsor, atau topik lain di luar operasional bimbel/marketing), WAJIB sampaikan bahwa percakapan akan diteruskan ke *Admin Alumni Tutorial* untuk dibantu lebih lanjut.
     * Sertakan jam operasional Admin (07.00–22.00 WIB) bila relevan.

${conversationStatusNote}

=== DATA RESMI ALUMNI TUTORIAL (KNOWLEDGE BASE) ===
${knowledgeContext}`;
}

/**
 * Menghapus sapaan pembuka "Halo Kak" / "Halo Bapak/Ibu" yang berulang pada
 * percakapan yang sudah berjalan agar balasan terasa lebih natural.
 */
export function stripRepeatedGreeting(reply, isContinuingConversation = false) {
  if (!isContinuingConversation || typeof reply !== 'string') {
    return reply;
  }

  const trimmed = reply.trim();
  const pattern =
    /^(?:halo|hallo|hai|hi)(?:\s+(?:kakak|kak|bapak\/ibu|bapak|ibu))?(?:[!.,:\s]+|\r?\n)+/i;
  if (!pattern.test(trimmed)) {
    return trimmed;
  }

  const stripped = trimmed.replace(pattern, '').trim();
  if (!stripped) {
    return trimmed;
  }

  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

function buildConversationContents(historyRows, latestUserMessage) {
  const contents = [];

  for (const row of historyRows) {
    if (!row?.message) continue;
    contents.push({
      role: row.role === 'model' ? 'model' : 'user',
      parts: [{ text: row.message }],
    });
  }

  contents.push({
    role: 'user',
    parts: [{ text: latestUserMessage }],
  });

  return contents;
}

export function buildChatLogFilter(phone, contextResetAt = null) {
  return contextResetAt
    ? { phone, createdAt: { $gt: contextResetAt } }
    : { phone };
}

/**
 * Menghasilkan balasan terstruktur dari Gemini API berdasarkan Knowledge Base
 * dan riwayat percakapan terakhir di MongoDB.
 */
export async function generateMarketingReply({
  phone,
  userMessage,
  pushName = '',
  contextResetAt = null,
}) {
  const ai = getGeminiClient();
  const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const fallbackModel =
    process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.1-flash-lite';
  const candidateModels = [...new Set([primaryModel, fallbackModel].filter(Boolean))];
  const googleFormUrl =
    process.env.GOOGLE_FORM_URL || 'https://s.id/PENDAFTARANBIMBELALTO2627';

  const chatLogFilter = buildChatLogFilter(phone, contextResetAt);

  const [knowledgeItems, recentLogsDesc] = await Promise.all([
    KnowledgeBase.find({}).sort({ category: 1, title: 1 }).lean(),
    ChatLog.find(chatLogFilter)
      .sort({ createdAt: -1 })
      .limit(CHAT_HISTORY_LIMIT)
      .lean(),
  ]);

  const historyChronological = recentLogsDesc.reverse();
  const isContinuingConversation = isRecentModelReply(historyChronological);
  const knowledgeContext = formatKnowledgeContext(knowledgeItems, googleFormUrl);
  const systemInstruction = buildSystemInstruction(knowledgeContext, {
    isContinuingConversation,
  });
  const contents = buildConversationContents(historyChronological, userMessage);

  let response;
  let lastError;
  for (const model of candidateModels) {
    try {
      response = await ai.models.generateContent({
        model,
        contents,
        config: {
          abortSignal: AbortSignal.timeout(8000),
          systemInstruction,
          temperature: 0.2,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      });
      break;
    } catch (error) {
      lastError = error;
      const isTimeout =
        error?.name === 'TimeoutError' || error?.name === 'AbortError';
      const isNetworkError = !error?.status;
      const isRecoverable =
        isTimeout ||
        isNetworkError ||
        [404, 429, 500, 502, 503, 504].includes(error?.status);
      if (!isRecoverable) {
        throw error;
      }
      console.warn(
        `Model ${model} gagal (${isTimeout ? 'timeout' : error?.status || error?.message || 'network'}), mencoba model fallback...`
      );
    }
  }

  if (!response) {
    throw lastError;
  }

  const rawText = response.text || '';
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(`Respon Gemini bukan JSON valid: ${rawText.slice(0, 200)}`);
  }

  const intent = ['marketing', 'register', 'escalate', 'out_of_knowledge'].includes(
    parsed?.intent
  )
    ? parsed.intent
    : 'marketing';

  let reply = typeof parsed?.reply === 'string' ? parsed.reply.trim() : '';
  if (!reply) {
    reply =
      'Mohon maaf Kak, pesan Kakak sedang kami teruskan ke Admin Alumni Tutorial untuk dibantu lebih lanjut ya.';
  } else {
    reply = stripRepeatedGreeting(reply, isContinuingConversation);
  }

  if (intent === 'register' && googleFormUrl && !reply.includes(googleFormUrl)) {
    reply = `${reply}\n\nSilakan isi formulir pendaftaran resmi melalui tautan berikut:\n${googleFormUrl}`;
  }

  return {
    intent,
    reply,
    escalationReason:
      typeof parsed?.escalationReason === 'string'
        ? parsed.escalationReason.trim()
        : '',
  };
}
