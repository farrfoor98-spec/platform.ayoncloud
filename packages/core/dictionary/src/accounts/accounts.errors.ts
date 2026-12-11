import type { AccountErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Профиль, аккаунты, SSH-ключи (change add-account-profile). Тексты — из specs/account-profile.
// {name} в ssh_key_duplicate — название ключа, который уже есть в аккаунте.

export const accountErrorText: Dict<AccountErrorCode> = {
  email_same: { ru: 'Это ваш текущий email', tg: 'Ин email-и ҳозираи шумост', en: 'This is your current email' },
  email_change_expired: { ru: 'Ссылка устарела. Запросите смену почты ещё раз', tg: 'Пайванд кӯҳна шудааст. Иваз кардани почтаро аз нав дархост кунед', en: 'The link has expired. Request the email change again' },
  ssh_key_private: { ru: 'Это закрытый ключ. Вставьте открытый — файл с расширением .pub', tg: 'Ин калиди пӯшида аст. Калиди кушодаро гузоред — файл бо пасванди .pub', en: 'This is a private key. Paste the public one — the file ending in .pub' },
  ssh_key_invalid: { ru: 'Не похоже на открытый SSH-ключ. Поддерживаются ed25519, ECDSA и RSA', tg: 'Ба калиди кушодаи SSH монанд нест. ed25519, ECDSA ва RSA дастгирӣ мешаванд', en: 'This does not look like a public SSH key. ed25519, ECDSA and RSA are supported' },
  ssh_key_weak: { ru: 'RSA-ключ должен быть не короче 2048 бит', tg: 'Калиди RSA бояд на камтар аз 2048 бит бошад', en: 'An RSA key must be at least 2048 bits' },
  ssh_key_duplicate: { ru: 'Этот ключ уже добавлен: «{name}»', tg: 'Ин калид аллакай илова шудааст: «{name}»', en: 'This key has already been added: “{name}”' },
  ssh_key_limit: { ru: 'Можно добавить не больше 50 ключей', tg: 'Беш аз 50 калид илова кардан мумкин нест', en: 'You can add up to 50 keys' },
};
