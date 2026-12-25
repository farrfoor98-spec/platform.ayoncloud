// Документы для регистрации в e2e (change add-identity-documents): загружает обязательные файлы и возвращает поле documents.
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('ayon test photo')]);
const FIELD = { passport_front: 'passportFront', passport_back: 'passportBack', company_certificate: 'companyCertificate' };
const REQUIRED = { person: ['passport_front', 'passport_back'], company: ['company_certificate'] };

/** Одна загрузка, как в браузере: до регистрации — phone и registrationToken, в кабинете — cookie. */
async function uploadDocument(base, { slot, bytes = JPG, name = 'passport.jpg', cookie, phone, registrationToken }) {
  const form = new FormData();
  form.append('slot', slot);
  if (phone) { form.append('phone', phone); form.append('registrationToken', registrationToken); }
  form.append('file', new Blob([bytes]), name);
  const res = await fetch(base + (cookie ? '/v1/accounts/documents' : '/v1/auth/register/documents'), { method: 'POST', headers: { 'x-requested-with': 'ayon', ...(cookie ? { cookie } : {}) }, body: form });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : undefined };
}

async function documentsFor(base, kind, who) {
  const out = {};
  for (const slot of REQUIRED[kind]) {
    const r = await uploadDocument(base, { slot, ...who });
    if (r.status !== 201) throw new Error(`upload ${slot}: ${r.status} ${JSON.stringify(r.json)}`);
    out[FIELD[slot]] = r.json.id;
  }
  return out;
}
module.exports = { uploadDocument, documentsFor, JPG };
