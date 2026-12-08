/**
 * Menormalkan nomor telepon ke format digit standar Indonesia (628xxx),
 * sambil mempertahankan identifier non-standar seperti JID `@lid`.
 */
export function normalizePhone(rawPhone) {
  if (!rawPhone || typeof rawPhone !== 'string') return '';

  const trimmed = rawPhone.trim();
  if (trimmed.endsWith('@lid') || trimmed.startsWith('lid:')) {
    return trimmed;
  }

  const withoutDomain = trimmed.split('@')[0].split(':')[0];
  const digits = withoutDomain.replace(/\D/g, '');

  if (digits.startsWith('08')) {
    return `62${digits.slice(1)}`;
  }

  return digits;
}

/**
 * Mengecek apakah identifier adalah nomor telepon digit (bukan `@lid`).
 */
export function isNumericPhone(phone) {
  return /^\d{8,15}$/.test(phone);
}

/**
 * Mem-parse daftar nomor admin dari string env (mendukung satu atau beberapa nomor
 * yang dipisahkan koma, titik koma, atau baris baru) menjadi array nomor 628xxx unik.
 */
export function parseAdminPhones(rawAdminPhones) {
  if (!rawAdminPhones || typeof rawAdminPhones !== 'string') return [];

  const normalized = rawAdminPhones
    .split(/[,;\r\n]+/)
    .map((entry) => normalizePhone(entry))
    .filter(Boolean);

  return [...new Set(normalized)];
}

/**
 * Mengecek apakah nomor pengirim terdaftar sebagai salah satu nomor admin di env.
 */
export function isAdminPhone(senderPhone, rawAdminPhones) {
  const normalizedSender = normalizePhone(senderPhone);
  if (!normalizedSender) return false;
  return parseAdminPhones(rawAdminPhones).includes(normalizedSender);
}
