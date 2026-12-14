/**
 * Регистрация webhook бота (change add-2fa): один раз после выкладки, не при старте API.
 * pnpm --filter @ayon/api telegram:webhook — setWebhook на API_URL/v1/telegram/webhook с secret_token = TELEGRAM_WEBHOOK_SECRET.
 * Токен бота и секрет не печатаются.
 */
async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const api = process.env.API_URL;
  if (!token || !secret || !api) throw new Error('Нужны TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET и API_URL');
  if (!api.startsWith('https://')) throw new Error('Telegram принимает webhook только по https: проверьте API_URL');
  const url = `${api.replace(/\/$/, '')}/v1/telegram/webhook`;
  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, secret_token: secret, allowed_updates: ['message'] }),
  });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
  if (!body.ok) throw new Error(`setWebhook ${res.status}: ${body.description ?? 'ошибка'}`);
  console.log(`Webhook установлен: ${url}`);
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
