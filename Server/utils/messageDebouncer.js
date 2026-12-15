const DEFAULT_DEBOUNCE_MS = 4500;
const DEFAULT_MAX_WAIT_MS = 12000;

export function getDebounceMs() {
  const raw = process.env.MESSAGE_DEBOUNCE_MS;
  if (raw === undefined || raw === '') return DEFAULT_DEBOUNCE_MS;
  const ms = Number(raw);
  if (!Number.isFinite(ms) || ms < 0) return DEFAULT_DEBOUNCE_MS;
  return ms;
}

export function getDebounceMaxWaitMs() {
  const raw = process.env.MESSAGE_DEBOUNCE_MAX_WAIT_MS;
  if (raw === undefined || raw === '') return DEFAULT_MAX_WAIT_MS;
  const ms = Number(raw);
  if (!Number.isFinite(ms) || ms <= 0) return DEFAULT_MAX_WAIT_MS;
  return ms;
}

/**
 * Menahan sementara pesan beruntun (burst / ralat typo) dari nomor yang sama selama
 * beberapa detik, lalu menggabungkannya menjadi satu input sebelum diproses AI.
 * Hasilnya: user yang kirim 2-3 bubble berurutan hanya menerima 1 balasan utuh.
 */
export class MessageDebouncer {
  constructor(options = {}) {
    this.debounceMs = options.debounceMs ?? null;
    this.maxWaitMs = options.maxWaitMs ?? null;
    this.nowFn = options.nowFn || (() => Date.now());
    this.onFlush = options.onFlush || null;
    this.buffers = new Map();
  }

  getEffectiveDebounceMs() {
    return this.debounceMs ?? getDebounceMs();
  }

  getEffectiveMaxWaitMs() {
    return this.maxWaitMs ?? getDebounceMaxWaitMs();
  }

  setFlushHandler(fn) {
    this.onFlush = fn;
  }

  push({
    phone,
    text = '',
    isMedia = false,
    pushName = '',
    msgKey = null,
    meta = null,
    immediate = false,
  }) {
    if (!phone) return;

    const cleanText = typeof text === 'string' ? text.trim() : '';

    // Perintah prioritas (seperti !aktif dari admin) atau debounce 0ms langsung dieksekusi
    const debounceMs = this.getEffectiveDebounceMs();
    if (immediate || debounceMs === 0) {
      if (typeof this.onFlush === 'function') {
        Promise.resolve(
          this.onFlush({
            phone,
            text: cleanText,
            isMedia: Boolean(isMedia && !cleanText),
            pushName: pushName || '',
            msgKeys: msgKey ? [msgKey] : [],
            meta,
          })
        ).catch((err) => {
          console.error('[Debouncer] Error saat flush langsung:', err.message);
        });
      }
      return;
    }

    const now = this.nowFn();
    let entry = this.buffers.get(phone);
    if (!entry) {
      entry = {
        phone,
        texts: [],
        hasMedia: false,
        pushName: pushName || '',
        msgKeys: [],
        meta,
        firstAt: now,
        timer: null,
      };
      this.buffers.set(phone, entry);
    }

    if (cleanText) {
      entry.texts.push(cleanText);
    }
    if (isMedia) {
      entry.hasMedia = true;
    }
    if (pushName) {
      entry.pushName = pushName;
    }
    if (msgKey) {
      entry.msgKeys.push(msgKey);
    }
    if (meta) {
      entry.meta = meta;
    }

    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }

    const maxWaitMs = Math.max(debounceMs, this.getEffectiveMaxWaitMs());
    const elapsed = Math.max(0, now - entry.firstAt);
    const remainingMax = Math.max(0, maxWaitMs - elapsed);
    const waitMs = Math.min(debounceMs, remainingMax);

    entry.timer = setTimeout(() => {
      this.flushPhone(phone);
    }, waitMs);

    if (typeof entry.timer.unref === 'function') {
      entry.timer.unref();
    }
  }

  flushPhone(phone) {
    const entry = this.buffers.get(phone);
    if (!entry) return;

    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    this.buffers.delete(phone);

    const combinedText = entry.texts.join('\n');
    const isMediaOnly = Boolean(entry.hasMedia && entry.texts.length === 0);

    if (typeof this.onFlush === 'function') {
      Promise.resolve(
        this.onFlush({
          phone: entry.phone,
          text: combinedText,
          isMedia: isMediaOnly,
          pushName: entry.pushName,
          msgKeys: entry.msgKeys,
          meta: entry.meta,
        })
      ).catch((err) => {
        console.error(`[Debouncer] Error saat memproses batch ${phone}:`, err.message);
      });
    }
  }

  clearAll() {
    for (const entry of this.buffers.values()) {
      if (entry.timer) clearTimeout(entry.timer);
    }
    this.buffers.clear();
  }
}
