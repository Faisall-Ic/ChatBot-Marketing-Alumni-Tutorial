import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createApp } from '../index.js';
import BotSetting from '../models/BotSetting.js';
import ChatLog from '../models/ChatLog.js';
import Session from '../models/Session.js';
import {
  buildChatLogFilter,
  buildSystemInstruction,
  isRecentModelReply,
  stripRepeatedGreeting,
} from '../services/aiService.js';
import { handleIncomingMessage } from '../services/orchestratorService.js';
import { MessageQueue } from '../services/queueService.js';
import {
  getEscalationTimeoutMs,
  isEscalationExpired,
} from '../utils/escalation.js';
import { MessageDebouncer } from '../utils/messageDebouncer.js';
import {
  calculateHumanTypingDelayMs,
  markMessageProcessed,
  resetProcessedMessagesForTest,
  simulateHumanTyping,
} from '../services/whatsappService.js';
import {
  isAdminPhone,
  isNumericPhone,
  normalizePhone,
  parseAdminPhones,
} from '../utils/phone.js';

describe('utils/phone', () => {
  it('menormalkan format 08xxx dan JID WhatsApp menjadi 628xxx', () => {
    assert.equal(normalizePhone('085794974290'), '6285794974290');
    assert.equal(normalizePhone('6285794974290@s.whatsapp.net'), '6285794974290');
    assert.equal(normalizePhone('628123456:12@s.whatsapp.net'), '628123456');
    assert.equal(normalizePhone('1234567890@lid'), '1234567890@lid');
    assert.equal(normalizePhone('lid:1234567890'), 'lid:1234567890');
  });

  it('membedakan nomor numerik valid dari JID @lid', () => {
    assert.equal(isNumericPhone('6285794974290'), true);
    assert.equal(isNumericPhone('1234567890@lid'), false);
    assert.equal(isNumericPhone('lid:1234567890'), false);
  });

  it('mem-parse beberapa nomor ADMIN_PHONE dipisah koma dengan normalisasi & deduplikasi', () => {
    const parsed = parseAdminPhones('0851-1321-0365, 0851-5888-5269, 6285113210365');
    assert.deepEqual(parsed, ['6285113210365', '6285158885269']);
    assert.deepEqual(parseAdminPhones(''), []);

    assert.equal(isAdminPhone('6285113210365', '0851-1321-0365,0851-5888-5269'), true);
    assert.equal(isAdminPhone('085158885269', '0851-1321-0365,0851-5888-5269'), true);
    assert.equal(isAdminPhone('081234567890', '0851-1321-0365,0851-5888-5269'), false);
  });
});

describe('Express REST API & middleware', () => {
  let server;
  let baseUrl;
  const savedEnv = {};
  const trackedKeys = [
    'DASHBOARD_API_KEY',
    'CLIENT_URL',
    'ADMIN_USERNAME',
    'ADMIN_PASSWORD',
    'JWT_SECRET',
  ];

  beforeEach(async () => {
    for (const key of trackedKeys) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    process.env.CLIENT_URL = 'http://localhost:5173';
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    for (const key of trackedKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }

    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /api/health dan /api/wa/status mengembalikan struktur JSON standar', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.success, true);
    assert.equal(healthBody.data.server, 'ok');
    assert.equal(healthBody.data.whatsapp, 'disconnected');

    const waRes = await fetch(`${baseUrl}/api/wa/status`);
    assert.equal(waRes.status, 200);
    const waBody = await waRes.json();
    assert.deepEqual(waBody, {
      success: true,
      data: { status: 'disconnected', qr: null, botNumber: null },
    });
  });

  it('mengaktifkan proteksi x-api-key ketika DASHBOARD_API_KEY diisi', async () => {
    process.env.DASHBOARD_API_KEY = 'rahasia-tim-alto';

    const unauthRes = await fetch(`${baseUrl}/api/wa/status`);
    assert.equal(unauthRes.status, 401);

    const authRes = await fetch(`${baseUrl}/api/wa/status`, {
      headers: { 'x-api-key': 'rahasia-tim-alto' },
    });
    assert.equal(authRes.status, 200);
  });

  it('memproses login admin (.env) dan melindungi endpoint dengan JWT Bearer token', async () => {
    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD = 'password-test-alto';
    process.env.JWT_SECRET = 'jwt-secret-test-alto-32-chars-min';

    const noTokenRes = await fetch(`${baseUrl}/api/wa/status`);
    assert.equal(noTokenRes.status, 401);

    const badPassRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'salah' }),
    });
    assert.equal(badPassRes.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin',
        password: 'password-test-alto',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    assert.equal(loginBody.success, true);
    assert.equal(loginBody.data.tokenType, 'Bearer');
    assert.ok(loginBody.data.token);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.data.token}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.deepEqual(meBody.data, { username: 'admin', role: 'admin' });

    const invalidTokenRes = await fetch(`${baseUrl}/api/wa/status`, {
      headers: { Authorization: `Bearer ${loginBody.data.token}x` },
    });
    assert.equal(invalidTokenRes.status, 401);
  });

  it('memvalidasi input buruk pada /api/knowledge dan /api/sessions', async () => {
    const badKbPost = await fetch(`${baseUrl}/api/knowledge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'biaya', title: '' }),
    });
    assert.equal(badKbPost.status, 400);

    const badKbPut = await fetch(`${baseUrl}/api/knowledge/bukan-objectid`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Update' }),
    });
    assert.equal(badKbPut.status, 400);

    const badStatus = await fetch(`${baseUrl}/api/sessions/08123456789/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'paused' }),
    });
    assert.equal(badStatus.status, 400);
  });
});

describe('orchestratorService', () => {
  const originalAdmin = process.env.ADMIN_PHONE;

  afterEach(() => {
    if (originalAdmin === undefined) delete process.env.ADMIN_PHONE;
    else process.env.ADMIN_PHONE = originalAdmin;
  });

  it('memproses perintah !aktif dari ADMIN_PHONE dan mengaktifkan sesi target', async (t) => {
    process.env.ADMIN_PHONE = '085794974290';
    let saved = false;
    const fakeSession = {
      phone: '6281234567890',
      status: 'escalated',
      lastInteractionAt: new Date(0),
      async save() {
        saved = true;
      },
    };

    t.mock.method(Session, 'findOne', async ({ phone }) =>
      phone === '6281234567890' ? fakeSession : null
    );

    const res = await handleIncomingMessage({
      phone: '6285794974290',
      text: '!aktif 081234567890',
      isMedia: false,
    });

    assert.equal(saved, true);
    assert.equal(fakeSession.status, 'active');
    assert.ok(fakeSession.contextResetAt instanceof Date);
    assert.match(res.replyText, /6281234567890/);
    assert.equal(res.notifyAdminText, null);
  });

  it('memproses perintah !aktif dari kedua nomor saat ADMIN_PHONE berisi multi-admin', async (t) => {
    process.env.ADMIN_PHONE = '0851-1321-0365, 0851-5888-5269';

    let saveCount = 0;
    const fakeSession = {
      phone: '6281234567890',
      status: 'escalated',
      lastInteractionAt: new Date(0),
      async save() {
        saveCount += 1;
      },
    };

    t.mock.method(Session, 'findOne', async ({ phone }) =>
      phone === '6281234567890' ? fakeSession : null
    );

    const resAdmin1 = await handleIncomingMessage({
      phone: '6285113210365',
      text: '!aktif 081234567890',
      isMedia: false,
    });
    assert.equal(saveCount, 1);
    assert.match(resAdmin1.replyText, /6281234567890/);

    fakeSession.status = 'escalated';
    const resAdmin2 = await handleIncomingMessage({
      phone: '6285158885269',
      text: '!aktif 081234567890',
      isMedia: false,
    });
    assert.equal(saveCount, 2);
    assert.equal(fakeSession.status, 'active');
    assert.match(resAdmin2.replyText, /6281234567890/);
  });

  it('menyertakan cakupan SMP-SMA, format WhatsApp rapi, dan aturan eskalasi lengkap di system prompt', () => {
    const prompt = buildSystemInstruction('1. [program] Contoh');
    assert.match(prompt, /SMP \(Kelas 7–9\), SMA \(Kelas 10–12\)/);
    assert.match(prompt, /kerja sama, kemitraan, atau sponsor/i);
    assert.match(prompt, /di luar operasional marketing/i);
    assert.match(prompt, /DILARANG menggunakan format Markdown/i);
  });

  it('mengabaikan pesan ketika sesi user berstatus escalated dan tetap mencatat log', async (t) => {
    process.env.ADMIN_PHONE = '6285794974290';
    const logged = [];

    t.mock.method(Session, 'findOneAndUpdate', async () => ({
      phone: '628111222333',
      status: 'escalated',
    }));
    t.mock.method(ChatLog, 'create', async (doc) => {
      logged.push(doc);
      return doc;
    });

    const res = await handleIncomingMessage({
      phone: '08111222333',
      text: 'halo admin masih nunggu nih',
      isMedia: false,
    });

    assert.equal(res, null);
    assert.equal(logged.length, 1);
    assert.equal(logged[0].role, 'user');
  });

  it('mengembalikan balasan standar untuk media non-teks pada sesi active', async (t) => {
    t.mock.method(Session, 'findOneAndUpdate', async () => ({
      phone: '628111222444',
      status: 'active',
    }));

    const res = await handleIncomingMessage({
      phone: '08111222444',
      text: '',
      isMedia: true,
    });

    assert.match(res.replyText, /pesan berupa teks saja/i);
    assert.equal(res.notifyAdminText, null);
  });

  it('membatasi riwayat chat AI hanya setelah contextResetAt saat sesi direset', () => {
    const resetAt = new Date('2026-11-27T07:36:00.000Z');
    assert.deepEqual(buildChatLogFilter('6285794974290', null), {
      phone: '6285794974290',
    });
    assert.deepEqual(buildChatLogFilter('6285794974290', resetAt), {
      phone: '6285794974290',
      createdAt: { $gt: resetAt },
    });
  });

  it('PATCH /api/sessions/:phone/status mengatur contextResetAt saat diubah ke active', async (t) => {
    let capturedUpdate = null;
    t.mock.method(Session, 'findOneAndUpdate', (_filter, update) => {
      capturedUpdate = update;
      return {
        lean: async () => ({
          phone: '6285794974290',
          status: 'active',
          contextResetAt: update.$set.contextResetAt,
        }),
      };
    });

    const app = createApp();
    const srv = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const savedEnv = {
      ADMIN_USERNAME: process.env.ADMIN_USERNAME,
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
      JWT_SECRET: process.env.JWT_SECRET,
      DASHBOARD_API_KEY: process.env.DASHBOARD_API_KEY,
    };

    try {
      delete process.env.ADMIN_USERNAME;
      delete process.env.ADMIN_PASSWORD;
      delete process.env.JWT_SECRET;
      delete process.env.DASHBOARD_API_KEY;

      const res = await fetch(
        `http://127.0.0.1:${srv.address().port}/api/sessions/085794974290/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'active' }),
        }
      );
      assert.equal(res.status, 200);
      assert.equal(capturedUpdate.$set.status, 'active');
      assert.equal(capturedUpdate.$set.escalatedAt, null);
      assert.ok(capturedUpdate.$set.contextResetAt instanceof Date);
    } finally {
      for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      await new Promise((resolve) => srv.close(resolve));
    }
  });

  it('mengaktifkan kembali sesi escalated secara otomatis setelah melewati batas waktu 12 jam', async (t) => {
    const savedTimeout = process.env.ESCALATION_TIMEOUT_HOURS;
    process.env.ESCALATION_TIMEOUT_HOURS = '12';

    try {
      assert.equal(getEscalationTimeoutMs(), 12 * 60 * 60 * 1000);

      const elevenHoursAgo = new Date(Date.now() - 11 * 60 * 60 * 1000);
      const thirteenHoursAgo = new Date(Date.now() - 13 * 60 * 60 * 1000);

      assert.equal(
        isEscalationExpired({ status: 'escalated', escalatedAt: elevenHoursAgo }),
        false
      );
      assert.equal(
        isEscalationExpired({ status: 'escalated', escalatedAt: thirteenHoursAgo }),
        true
      );

      let saved = false;
      const expiredSession = {
        phone: '628111222555',
        status: 'escalated',
        escalatedAt: thirteenHoursAgo,
        contextResetAt: null,
        async save() {
          saved = true;
        },
      };

      t.mock.method(Session, 'findOneAndUpdate', async () => expiredSession);

      const res = await handleIncomingMessage({
        phone: '08111222555',
        text: '',
        isMedia: true,
      });

      assert.equal(saved, true);
      assert.equal(expiredSession.status, 'active');
      assert.equal(expiredSession.escalatedAt, null);
      assert.ok(expiredSession.contextResetAt instanceof Date);
      assert.match(res.replyText, /pesan berupa teks saja/i);
    } finally {
      if (savedTimeout === undefined) delete process.env.ESCALATION_TIMEOUT_HOURS;
      else process.env.ESCALATION_TIMEOUT_HOURS = savedTimeout;
    }
  });

  it('menghitung jeda mengetik manusiawi proporsional terhadap panjang balasan', () => {
    const shortDelay = calculateHumanTypingDelayMs('Halo Kak!', () => 0.5);
    const mediumDelay = calculateHumanTypingDelayMs('a'.repeat(300), () => 0.5);
    const veryLongDelay = calculateHumanTypingDelayMs('a'.repeat(1000), () => 1);

    assert.equal(shortDelay, 7000);
    assert.equal(mediumDelay, 10500);
    assert.equal(veryLongDelay, 15000);
  });

  it('GET dan PATCH /api/bot/status mengelola Master Switch AI Bot', async (t) => {
    let currentEnabled = true;
    t.mock.method(BotSetting, 'findOne', () => ({
      lean: async () => ({
        key: 'global',
        isBotEnabled: currentEnabled,
        updatedBy: 'admin',
        updatedAt: new Date(),
      }),
    }));
    t.mock.method(BotSetting, 'findOneAndUpdate', (_f, update) => {
      currentEnabled = update.$set.isBotEnabled;
      return {
        lean: async () => ({
          key: 'global',
          isBotEnabled: currentEnabled,
          updatedBy: update.$set.updatedBy,
          updatedAt: update.$set.updatedAt,
        }),
      };
    });

    const saved = {
      ADMIN_USERNAME: process.env.ADMIN_USERNAME,
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
      JWT_SECRET: process.env.JWT_SECRET,
      DASHBOARD_API_KEY: process.env.DASHBOARD_API_KEY,
    };
    const app = createApp();
    const srv = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });

    try {
      delete process.env.ADMIN_USERNAME;
      delete process.env.ADMIN_PASSWORD;
      delete process.env.JWT_SECRET;
      delete process.env.DASHBOARD_API_KEY;

      const base = `http://127.0.0.1:${srv.address().port}`;
      const getRes = await (await fetch(`${base}/api/bot/status`)).json();
      assert.equal(getRes.data.isBotEnabled, true);

      const patchRes = await fetch(`${base}/api/bot/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isBotEnabled: false }),
      });
      assert.equal(patchRes.status, 200);
      assert.equal((await patchRes.json()).data.isBotEnabled, false);
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      await new Promise((resolve) => srv.close(resolve));
    }
  });
});

describe('queueService & silent hold recovery', () => {
  it('menahan pesan secara diam-diam di antrian inbound saat DB/AI error dan menggabungkan chat susulan', async (t) => {
    const queue = new MessageQueue({
      persist: false,
      backoffStepsMs: [1000, 2000],
      nowFn: () => 1_700_000_000_000,
    });

    t.mock.method(Session, 'findOneAndUpdate', async () => {
      throw new Error('MongoNetworkError: koneksi terputus');
    });

    const firstRes = await handleIncomingMessage({
      phone: '081234567890',
      text: 'Halo min',
      pushName: 'Raka',
      queue,
    });
    assert.equal(firstRes, null);
    assert.equal(queue.getStats().inbound, 1);

    const secondRes = await handleIncomingMessage({
      phone: '081234567890',
      text: 'Biaya kelas 12 berapa?',
      pushName: 'Raka',
      queue,
    });
    assert.equal(secondRes, null);
    assert.equal(queue.getStats().inbound, 1);
    assert.deepEqual(queue.state.inbound[0].messages, [
      'Halo min',
      'Biaya kelas 12 berapa?',
    ]);
  });

  it('memproses antrian inbound gabungan saat pulih dan menahan balasan ke outbound jika WA gagal kirim', async () => {
    let fakeNow = 1_700_000_000_000;
    let waConnected = false;
    let sendShouldFail = true;
    const processedPayloads = [];
    const sentMessages = [];

    const queue = new MessageQueue({
      persist: false,
      backoffStepsMs: [1000, 2000],
      nowFn: () => fakeNow,
    });

    queue.configureHandlers({
      isWhatsAppReady: () => waConnected,
      processInbound: async (payload) => {
        processedPayloads.push(payload);
        return {
          replyText: 'Halo Kak! Ini rincian biaya kelas 12.',
          notifyAdminText: null,
        };
      },
      sendOutbound: async (target, text) => {
        if (sendShouldFail) {
          throw new Error('Socket WA terputus');
        }
        sentMessages.push({ target, text });
      },
    });

    queue.enqueueInbound({
      phone: '6281234567890',
      text: 'Halo min',
      pushName: 'Raka',
      error: 'Gemini 503',
    });
    queue.enqueueInbound({
      phone: '6281234567890',
      text: 'Biaya kelas 12 berapa?',
      pushName: 'Raka',
    });

    // Saat WA belum connected, tidak memanggil AI terlebih dahulu
    fakeNow += 2000;
    await queue.flush();
    assert.equal(processedPayloads.length, 0);
    assert.equal(queue.getStats().inbound, 1);

    // WA pulih namun kirim gagal -> AI hanya dipanggil 1x, balasan masuk outbound queue
    waConnected = true;
    await queue.flush({ force: true });
    assert.equal(processedPayloads.length, 1);
    assert.equal(processedPayloads[0].text, 'Halo min\nBiaya kelas 12 berapa?');
    assert.equal(queue.getStats().inbound, 0);
    assert.equal(queue.getStats().outbound, 1);

    // Pengiriman WA pulih -> balasan outbound terkirim tanpa memanggil AI lagi
    sendShouldFail = false;
    fakeNow += 2000;
    await queue.flush();
    assert.equal(processedPayloads.length, 1);
    assert.equal(queue.getStats().outbound, 0);
    assert.deepEqual(sentMessages, [
      {
        target: '6281234567890',
        text: 'Halo Kak! Ini rincian biaya kelas 12.',
      },
    ]);
  });

  it('menyimpan dan memuat ulang antrian secara persisten di disk', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alto-queue-test-'));
    const queueFile = path.join(tmpDir, 'pending-queue.json');

    try {
      const q1 = new MessageQueue({ filePath: queueFile, persist: true });
      q1.enqueueInbound({
        phone: '628999888777',
        text: 'Jadwal kelas 9 kapan?',
        error: 'fetch failed',
      });
      q1.enqueueOutbound({
        target: '628999888777',
        text: 'Balasan tertunda',
        kind: 'user_reply',
        error: 'WA disconnected',
      });

      const q2 = new MessageQueue({ filePath: queueFile, persist: true });
      assert.equal(q2.getStats().inbound, 1);
      assert.equal(q2.getStats().outbound, 1);
      assert.deepEqual(q2.state.inbound[0].messages, ['Jadwal kelas 9 kapan?']);
      assert.equal(q2.state.outbound[0].text, 'Balasan tertunda');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('menghapus antrian kedaluwarsa secara diam-diam ke user dan membuat alert internal ke admin', async () => {
    const savedAdmin = process.env.ADMIN_PHONE;
    process.env.ADMIN_PHONE = '0851-1321-0365,0851-5888-5269';

    try {
      let fakeNow = 1_700_000_000_000;
      const queue = new MessageQueue({
        persist: false,
        ttlMs: 60 * 60 * 1000,
        nowFn: () => fakeNow,
      });

      queue.enqueueInbound({
        phone: '628111222333',
        text: 'Halo kak mau tanya biaya',
        error: 'Sinyal mati',
      });

      // Lewat 61 menit
      fakeNow += 61 * 60 * 1000;
      const summary = await queue.flush();

      assert.equal(summary.inboundExpired, 1);
      assert.equal(queue.getStats().inbound, 0);
      // 2 alert internal untuk 2 nomor admin, tidak ada pesan ke nomor user
      assert.equal(queue.getStats().outbound, 2);
      assert.equal(
        queue.state.outbound.every((item) => item.kind === 'admin_notify'),
        true
      );
      assert.equal(
        queue.state.outbound.some((item) => item.target === '628111222333'),
        false
      );
    } finally {
      if (savedAdmin === undefined) delete process.env.ADMIN_PHONE;
      else process.env.ADMIN_PHONE = savedAdmin;
    }
  });

  it('mencegah pengiriman duplikat pada pesan masuk (msg.key.id) maupun balasan outbound berdekatan', async () => {
    resetProcessedMessagesForTest();
    assert.equal(markMessageProcessed('BAE5-MSG-001', 1000), true);
    assert.equal(markMessageProcessed('BAE5-MSG-001', 2000), false);
    assert.equal(markMessageProcessed('BAE5-MSG-002', 2000), true);

    let sendCount = 0;
    const queue = new MessageQueue({
      persist: false,
      nowFn: () => 1_700_000_000_000,
    });
    queue.configureHandlers({
      sendOutbound: async () => {
        sendCount += 1;
      },
    });

    await queue.deliverResponse('6281234567890', {
      replyText: 'Halo Kak! Selamat datang di ALTO.',
      notifyAdminText: null,
    });
    await queue.deliverResponse('6281234567890', {
      replyText: 'Halo Kak! Selamat datang di ALTO.',
      notifyAdminText: null,
    });

    assert.equal(sendCount, 1);
  });

  it('mengirim presence composing secara berkala selama simulasi mengetik lalu paused', async () => {
    const events = [];
    const fakeSock = {
      async presenceSubscribe(jid) {
        events.push(`subscribe:${jid}`);
      },
      async sendPresenceUpdate(state, jid) {
        events.push(`${state}:${jid}`);
      },
    };

    const slept = [];
    await simulateHumanTyping(
      fakeSock,
      ['6281234567890@s.whatsapp.net'],
      7500,
      async (ms) => {
        slept.push(ms);
      }
    );

    assert.deepEqual(slept, [3000, 3000, 1500]);
    assert.deepEqual(events, [
      'subscribe:6281234567890@s.whatsapp.net',
      'available:6281234567890@s.whatsapp.net',
      'composing:6281234567890@s.whatsapp.net',
      'composing:6281234567890@s.whatsapp.net',
      'composing:6281234567890@s.whatsapp.net',
      'paused:6281234567890@s.whatsapp.net',
    ]);
  });

  it('menghapus sapaan Halo berulang pada chat lanjutan dan membedakan eskalasi Admin Keuangan vs Admin ALTO', () => {
    assert.equal(
      stripRepeatedGreeting('Halo Bapak/Ibu, mohon maaf untuk potongan biaya...', true),
      'Mohon maaf untuk potongan biaya...'
    );
    assert.equal(
      stripRepeatedGreeting('Halo Kak!\n\nUntuk jadwal kelas 9...', true),
      'Untuk jadwal kelas 9...'
    );
    assert.equal(
      stripRepeatedGreeting('Halo Kak! Selamat datang di ALTO.', false),
      'Halo Kak! Selamat datang di ALTO.'
    );
    assert.equal(
      stripRepeatedGreeting('Baik Kak, berikut rincian biayanya:', true),
      'Baik Kak, berikut rincian biayanya:'
    );

    const promptContinuing = buildSystemInstruction('1. [promo] Diskon', {
      isContinuingConversation: true,
    });
    assert.match(promptContinuing, /SUDAH BERLANJUT/);
    assert.match(promptContinuing, /Admin Keuangan Alumni Tutorial/);
    assert.match(promptContinuing, /Admin Alumni Tutorial/);
  });

  it('mereset penggunaan sapaan Halo Kak otomatis setelah jeda 8 jam sejak balasan terakhir', () => {
    const t0700 = new Date('2026-12-15T07:00:00+07:00');
    const t0730 = new Date('2026-12-15T07:30:00+07:00');
    const t1459 = new Date('2026-12-15T14:59:00+07:00');
    const t1500 = new Date('2026-12-15T15:00:00+07:00');
    const t2000 = new Date('2026-12-15T20:00:00+07:00');

    // Belum pernah dibalas -> pakai Halo Kak (isRecent = false)
    assert.equal(isRecentModelReply([], t0700, 8), false);

    const logsFrom0700 = [
      { role: 'user', message: 'Halo', createdAt: t0700 },
      { role: 'model', message: 'Halo Kak!', createdAt: t0700 },
    ];

    // 30 menit & 7 jam 59 menit kemudian -> masih berlanjut (tanpa Halo Kak)
    assert.equal(isRecentModelReply(logsFrom0700, t0730, 8), true);
    assert.equal(isRecentModelReply(logsFrom0700, t1459, 8), true);

    // Tepat 8 jam (15:00) & jam 20:00 (13 jam kemudian) -> reset, pakai Halo Kak lagi
    assert.equal(isRecentModelReply(logsFrom0700, t1500, 8), false);
    assert.equal(isRecentModelReply(logsFrom0700, t2000, 8), false);
  });

  it('menggabungkan chat beruntun/ralat typo dalam satu batch via MessageDebouncer', async () => {
    const flushed = [];
    const debouncer = new MessageDebouncer({
      debounceMs: 40,
      maxWaitMs: 200,
      onFlush: async (batch) => {
        flushed.push(batch);
      },
    });

    try {
      debouncer.push({
        phone: '6281234567890',
        text: 'Ada program apa saja di alyo',
        pushName: 'Dina',
        msgKey: { id: 'm1' },
      });
      debouncer.push({
        phone: '6281234567890',
        text: 'Alto',
        pushName: 'Dina',
        msgKey: { id: 'm2' },
      });

      // Belum langsung diproses sebelum jeda debounce selesai
      assert.equal(flushed.length, 0);

      await new Promise((resolve) => setTimeout(resolve, 90));

      assert.equal(flushed.length, 1);
      assert.equal(flushed[0].text, 'Ada program apa saja di alyo\nAlto');
      assert.equal(flushed[0].isMedia, false);
      assert.deepEqual(flushed[0].msgKeys, [{ id: 'm1' }, { id: 'm2' }]);

      // Mode immediate (untuk perintah admin !aktif) langsung flush tanpa menunggu
      debouncer.push({
        phone: '6285113210365',
        text: '!aktif 6281234567890',
        immediate: true,
      });
      await new Promise((resolve) => setTimeout(resolve, 10));
      assert.equal(flushed.length, 2);
      assert.equal(flushed[1].text, '!aktif 6281234567890');
    } finally {
      debouncer.clearAll();
    }
  });
});
