## Карточка

Linear: ITFORCE-…
OpenSpec: `openspec/changes/<name>` (или «мелкая правка без OpenSpec»)

## Что сделано

- [ ] Задачи из `tasks.md` отмечены `[x]`

## Сценарии

| Сценарий из specs | Где проверен | Результат |
|---|---|---|
| … | локально / staging | ок |

## Проверка

- [ ] `pnpm ci:local` прошёл, статус `ci/local` у последнего коммита — зелёный
- [ ] Схема базы менялась → миграция сгенерирована `pnpm db:generate` и закоммичена, `EXPECTED_SCHEMA_VERSION` поднят
