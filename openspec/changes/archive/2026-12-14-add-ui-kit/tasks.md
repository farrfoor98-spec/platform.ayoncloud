# Tasks

## 1. Пакет и токены

- [x] 1.1 Пакет `packages/core/ui` (`@ayon/ui`): React 19, Radix, cva, tailwind-merge; сборка `tsc`
- [x] 1.2 `styles/tokens.css`: цвета, шрифт Golos Text, шкала текста, отступы, радиусы, тени, фокус; `prefers-reduced-motion`
- [x] 1.3 Утилиты: `cn`, `formatMoney`, `useLocale` / `LocaleProvider`, подписи кита на ru/tg/en

## 2. Базовые компоненты

- [x] 2.1 Button (primary, secondary, ghost, danger; sm/md/lg; loading), IconButton
- [x] 2.2 Field, Input, Textarea, Select, Checkbox, Switch
- [x] 2.3 Badge и StatusPill (услуга, заказ, регион) с подписями из `@ayon/dictionary`
- [x] 2.4 Card / Section (серая подложка + белое содержимое), Table, Meter, Callout, EmptyState
- [x] 2.5 Tabs, SegmentedControl, RadioCardGroup, Dialog, Tooltip

## 3. Составные компоненты кабинета

- [x] 3.1 AppShell, Sidebar (группы, переключатель аккаунта, бейджи, мобильное меню), Breadcrumbs, PageHeader
- [x] 3.2 WizardFooter (шаг N из M, назад/далее), OrderProgress
- [x] 3.3 Money, SecretField (показать/скопировать), CodeLine (команда SSH)
- [x] 3.4 RegionMap (контур, точки, розетка, пунктир, легенда, текстовый список для программ чтения)

## 4. Витрина и подключение

- [x] 4.1 Подключить кит в `web` и `admin` (Tailwind 4, `@source`, шрифт)
- [x] 4.2 Страница `/ui-kit` в `web`: все компоненты во всех состояниях и на трёх языках
- [x] 4.3 ARCHITECTURE.md и AGENTS.md: пакет `core/ui`, сценарий «Добавить компонент»

## 5. Проверка

- [x] 5.1 Unit-тесты `formatMoney` по сценариям из spec
- [x] 5.2 `pnpm check`, сборка `web` (`next build`)
- [x] 5.3 Пройти сценарии spec на витрине: клавиатура, фокус, ширина 360 px, таджикский язык
