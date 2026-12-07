// ---- Телефон

/** «+992 93 123-45-67» → «+992931234567». Только таджикские номера; иначе null. */
export function normalizePhone(input: string): string | null {
  const s = input.replace(/[\s()\-]/g, '');
  const m = /^(?:\+?992)(\d{9})$/.exec(s);
  return m ? `+992${m[1]}` : null;
}

/** Номер для логов и SMS-провайдера разработки: +992******67. */
export function maskPhone(phone: string): string {
  return phone.length > 6 ? phone.slice(0, 4) + '*'.repeat(phone.length - 6) + phone.slice(-2) : '***';
}
