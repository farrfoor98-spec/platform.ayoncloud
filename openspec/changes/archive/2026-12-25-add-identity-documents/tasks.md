# Tasks

## 1. Основа и данные

- [x] 1.1 `core/types/src/accounts/account-document.types.ts` и `account-document.errors.ts` (виды, форматы, лимиты, коды), подписи и тексты ru/tg/en в `core/dictionary/src/accounts/`; проверка: `pnpm build` и проверка типов проходят
- [x] 1.2 `core/domain/src/accounts/account-document.rules.ts`: обязательные документы, формат, размер, чего не хватает; проверка: тесты в `core/domain/test/accounts.test.js` на JPG, PNG, PDF, переименованный файл и 10 МБ
- [x] 1.3 `encryptBytes` и `decryptBytes` в `lib/field-crypto`; проверка: тест — расшифровка возвращает те же байты, изменённый файл не расшифровывается
- [x] 1.4 Таблица `account_documents` в `core/db/src/schema/accounts.ts`, `pnpm db:generate`; проверка: `pnpm db:migrate` проходит на существующей базе
- [x] 1.5 `core/repository/src/accounts/account-documents.repository.ts`: создание, привязка и замена в транзакции, список, чтение с аудитом, лимит в час, очистка; `OtpRepository.checkToken`; проверка: тесты в `core/repository/test/accounts.db.test.js` на чужой документ, замену и очистку

## 2. API

- [x] 2.1 Схемы и маршруты загрузки и показа в `core/schema/src/accounts/`, поле `documents` в телах и ответах регистрации, компании и профиля; проверка: `contract.e2e.test.js` проходит
- [x] 2.2 `app/api/src/modules/accounts/account-documents.controller.ts` и `account-documents.service.ts`: загрузка до регистрации и из кабинета; проверка: e2e на истёкший токен, 413, 422 и 429
- [x] 2.3 Документы в регистрации, добавлении компании, изменении данных и повторной отправке; проверка: e2e в `auth.e2e.test.js`, `accounts.e2e.test.js`, `moderation.e2e.test.js` на успех и «Загрузите документ»
- [x] 2.4 Выдача файла сотруднику с аудитом, документы в карточке проверки, 409 при одобрении без документов; проверка: e2e — модератор получает файл и запись в аудите, бухгалтер получает 403
- [x] 2.5 Очистка в `notification-dispatcher/src/dispatch/overdue.loop.ts`; проверка: тест — файл старше 24 часов без аккаунта удалён из базы и хранилища

## 3. Экраны

- [x] 3.1 `DocumentField` в `core/ui/src/components/document-field.tsx` и пример в `/ui-kit`; проверка: все состояния видны на витрине при 360 px и на десктопе
- [x] 3.2 Кабинет: `app/web/app/register/page.tsx`; проверка: регистрация частного лица и компании в браузере, документы не теряются после повторного подтверждения номера
- [x] 3.3 Кабинет: «Добавить компанию» и `app/web/app/_lib/review.tsx`; проверка: замена фото после возврата и отправка на проверку в браузере
- [x] 3.4 Админка: документы в `reviews/page.tsx` и `clients/[id]/page.tsx`; проверка: фото открываются в полном размере, PDF скачивается, без документов «Одобрить» недоступна

- [x] 3.5 Номер паспорта: правило и код ошибки в `core/domain`, `core/types`, `core/dictionary`, проверка в `auth.service.ts`; без «Кем выдан» в `register/page.tsx` и `_lib/review.tsx`, в админке — только у прежних аккаунтов; проверка: тесты домена и e2e на «A9874532», «012345678» и «а 01234567», форма в браузере
- [x] 3.6 Просмотр своих документов: `GET /v1/accounts/:id/documents/:documentId/file` для владельца, «Открыть» в `DocumentField` и окно просмотра в `app/web/app/_lib/documents.tsx`; проверка: e2e — владелец получает файл, чужой клиент 404; в браузере фото открывается в форме регистрации и в профиле

## 4. Проверка

- [x] 4.1 `pnpm build` и `pnpm check` проходят, все сценарии из specs этого изменения пройдены локально
- [ ] 4.2 На телефоне (iPhone и Android): снимок паспорта камерой загружается из формы регистрации
