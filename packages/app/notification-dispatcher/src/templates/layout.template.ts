/**
 * Общий макет письма (design add-notifications, решение 5): шапка с названием, белая карточка на сером фоне (subtle), кнопка brand.
 * Цвета — значения токенов из core/ui/src/styles/tokens.css, инлайн-стилями (почтовые клиенты не читают CSS-переменные).
 * HTML и текстовая версия собираются из одних и тех же абзацев и ссылок (spec → Email format).
 */
import type { Locale } from '@ayon/types';
import { mt } from '@ayon/dictionary';

const C = { page: '#f5f5f5', surface: '#ffffff', line: '#e5e5e5', ink: '#0a0a0a', body: '#404040', muted: '#6b6b6b', brand: '#171717' };
const FONT = "Geist, 'Segoe UI', Arial, sans-serif";
export const SUBJECT_MAX = 60;

export interface RenderedMail { subject: string; html: string; text: string }
export interface MailBody { locale: Locale; heading: string; paragraphs: string[]; button: { label: string; url: string }; appUrl: string }

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Ссылка только на адрес кабинета или админки + путь из id; ничего из текста клиента (spec → Links only to AYON). */
export function link(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** Тема ≤ 60 символов: длинное значение (имя сервера) обрезается с «…», остальной текст темы сохраняется. */
export function fitSubject(build: (value: string) => string, value: string): string {
  if (build(value).length <= SUBJECT_MAX) return build(value);
  const room = SUBJECT_MAX - build('').length - 1;
  return build(`${value.slice(0, Math.max(room, 1))}…`);
}

export function renderLayout(subject: string, b: MailBody): RenderedMail {
  const footer = mt('footer', b.locale, { appUrl: b.appUrl });
  const paragraphs = [mt('greeting', b.locale), ...b.paragraphs];
  const p = (t: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:${C.body}">${escapeHtml(t)}</p>`;
  const html = `<!DOCTYPE html>
<html lang="${b.locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.page};font-family:${FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 16px;font-size:18px;font-weight:700;color:${C.brand}">AYON cloud</td></tr>
<tr><td style="background:${C.surface};border:1px solid ${C.line};border-radius:12px;padding:28px">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:${C.ink}">${escapeHtml(b.heading)}</h1>
${paragraphs.map(p).join('\n')}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:8px"><tr><td style="background:${C.brand};border-radius:8px">
<a href="${escapeHtml(b.button.url)}" style="display:inline-block;padding:12px 20px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${escapeHtml(b.button.label)}</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:16px 4px 0;font-size:12px;line-height:1.5;color:${C.muted}">${escapeHtml(footer)}</td></tr>
</table></td></tr></table>
</body></html>`;
  const text = [b.heading, '', ...paragraphs.flatMap((t) => [t, '']), `${b.button.label}: ${b.button.url}`, '', '—', footer].join('\n');
  return { subject, html, text };
}
