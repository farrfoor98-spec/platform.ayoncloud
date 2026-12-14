import { createHmac, timingSafeEqual } from 'node:crypto';
import { TOTP_STEP_SECONDS, TOTP_WINDOW_STEPS } from '@ayon/types';

// ---- Код из приложения (RFC 6238: SHA-1, 6 цифр, шаг 30 с) и защита от повтора (change add-2fa, spec two-factor)

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Секрет из QR (base32, как отдаёт otplib) → байты ключа. */
export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/=+$/, '').replace(/\s/g, '');
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error('invalid base32');
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
}

export function totpStepAt(now: Date): number {
  return Math.floor(now.getTime() / 1000 / TOTP_STEP_SECONDS);
}

/** Код шага (RFC 4226, динамическое усечение). digits — 6 для приложений, 8 — для тестовых векторов RFC. */
export function totpCode(key: Buffer, step: number, digits = 6): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', key).update(counter).digest();
  const off = h[h.length - 1] & 0x0f;
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

/**
 * Номер шага, которому соответствует код, если он в окне ±1 шаг и новее последнего принятого; иначе null.
 * Принятый шаг сохраняется, поэтому тот же код (и более старые) второй раз не проходит.
 */
export function acceptTotpStep(key: Buffer, code: string, now: Date, lastStep: number | null): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = totpStepAt(now);
  for (let step = current - TOTP_WINDOW_STEPS; step <= current + TOTP_WINDOW_STEPS; step++) {
    if (lastStep !== null && step <= lastStep) continue;
    if (timingSafeEqual(Buffer.from(totpCode(key, step)), Buffer.from(code))) return step;
  }
  return null;
}
