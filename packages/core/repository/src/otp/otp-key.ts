/** Ключ HMAC для SMS-кодов и выданных после подтверждения токенов: AUTH_OTP_KEY, 32 байта в base64. */
export function otpKeyFromEnv(env: NodeJS.ProcessEnv = process.env): Buffer {
  const k = Buffer.from(env.AUTH_OTP_KEY ?? '', 'base64');
  if (k.length !== 32) throw new Error('AUTH_OTP_KEY must be 32 bytes in base64');
  return k;
}
