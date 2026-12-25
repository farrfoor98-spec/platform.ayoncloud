# Tasks

## 1. UI-кит

- [x] 1.1 `packages/core/ui/src/styles/tokens.css`: блок `[data-theme=dark]` из design.md, `color-scheme`, токены `brand-fill`, `bad-fill`, `scrim`. Проверка: пересчитать контраст всех пар в обеих темах
- [x] 1.2 `button`, `choice`, `overlay`, `region-map`, `secret`, `shell`, `switch`, `table`, `flow`, `ticket`: заливки на новые токены, убрать `bg-white` и `bg-ink/40` там, где цвет зависит от темы. Проверка: светлая тема не изменилась
- [x] 1.3 `lib/theme.ts` и `components/theme-switch.tsx`, место в `AppShell`, экспорт из `index.ts`; `logo.tsx`: вид для тёмной темы. Проверка: клавиатура, программа чтения объявляет «Тёмная тема, включено»
- [x] 1.4 `packages/core/dictionary/src/auth/auth.texts.ts`: `darkTheme` на ru/tg/en

## 2. Кабинет и админка

- [x] 2.1 `packages/app/web/app/layout.tsx` и `packages/app/admin/app/layout.tsx`: скрипт темы в `<head>`. Проверка: при перезагрузке нет светлой вспышки и предупреждений в консоли
- [x] 2.2 `(cabinet)/layout.tsx`, `(panel)/layout.tsx`, `ui-kit/showcase.tsx`: переключатель. Проверка: форма не теряет введённое, на телефоне меню остаётся открытым
- [x] 2.3 Пройти все экраны кабинета, входа и админки в тёмной теме, поправить оставшиеся светлые места

## 3. Проверка

- [x] 3.1 Сценарии `specs/ui-kit/spec.md` в браузере на временной базе, 1440 и 360 px, обе темы
- [x] 3.2 `pnpm build` и `pnpm check` проходят
- [x] 3.3 `git diff` не содержит изменений в API, схемах и маршрутах
