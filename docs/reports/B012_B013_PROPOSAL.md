# B012/B013 — отдельная предложенная редакция

Дата проверки: 2 декабря 2026. **PASS для проверенного proposal-сценария** по утверждённой развилке ADR-005. Это не заявление о готовности всего MVP, Codex или остальных B012-форматов.

## Реализовано

- В окне и панели доступен режим **«Предложенная редакция · отдельный новый файл»**; прежний Markdown-результат сохранён отдельным режимом и остаётся default для совместимости.
- Core один раз действительно читает каждый явно разрешённый источник. Ограниченные UTF-8 bytes до 1 MiB превращаются в неизменяемые снимки. Изменение размера/mtime/ctime во время извлечения отклоняется (`STALE_SOURCE`); новые provider rounds используют только захваченные bytes, без скрытого повторного чтения обновлённого текста.
- LM Studio выполняет настоящий двухшаговый цикл: `files_read` → результат инструмента с text/hash снимка → законченная редакция. Snapshot tool доступен только для точного выбранного файла. Содержимое источника не получает полномочий.
- Сохранение — через существующий **shared broker + Files service**, `files_write_text`, `expectedRevision: null`. Native helper публикует новый файл staged/no-replace, fsync/readback/hash. Имя `.md` в основной папке проекта задаётся явно либо Core создаёт уникальное; совпадение с источником и traversal запрещены. Ни один proposal-путь не вызывает замену, rename или запись оригинала.
- Изменившиеся после чтения **bytes того же исходного файла** допустимы: внешняя правка остаётся, редакция относится к старому снимку. Отзыв прав, изменение epochs/project/connection, root/source/ancestor identity, symlink, hardlink и неканонические пути по-прежнему проверяются перед provider requests и перед записью. Замена inode источника не считается обычной правкой bytes и отклоняется.
- `allow/ask/deny` используют существующую policy. `ask` вызывает native `showMessageBox` с точным текстом и action digest. Одобрение связано с hash всех создаваемых bytes, включая provenance. Отмена/отзыв до dispatch запрещают запись.
- Новый v1 `ProposalReceipt`: **«Создана предложенная редакция»**, sourcePath/sourceHash/sourceBindingId, resultPath/resultHash, projectId, runId/sessionId, model/connection и epochs. Миграция SQLite №5 добавляет `proposal_receipts`; запись receipt/event/успешного статуса — одна транзакция с привязкой к сохранённому Run. Ошибка durable journal после эффекта — `WRITE_UNKNOWN`, а не успех/безопасный retry.
- После restart UI показывает путь и SHA-256 исходного снимка, путь и SHA-256 результата, projectId и Run. Receipt означает подтверждённое создание на момент записи, а не утверждает неизменность файла навсегда.
- Видимы чтение снимка, подготовка у LM Studio, подготовленный результат, подтверждение и создание. Неполная completion (`length`) — **«Неполный ответ · файл не создан»**, доступный partial текст хранится отдельно от результата; ошибка, отмена, отказ и unknown не отображаются как success. Transport остаётся non-streaming; token-by-token streaming не заявляется.

## Выполненные проверки

| Проверка | Реальный результат |
|---|---|
| `npm test` | **115/115 PASS**, fail/cancelled/skipped = 0; полный stdout в `B012_B013_PROPOSAL_TESTS.txt` |
| `npm run package` | PASS, ARM64 macOS .app; ad-hoc codesign + deep strict verify; новый Core module включён в ASAR |
| `node tests/proposal-packaged.mjs` | **12/12 PASS** на настоящем пакете |
| `node tests/files-packaged.mjs` | **19/19 PASS**, сохранены прежние Files сценарии, включая отказ unsafe replace и UNKNOWN |
| `npm run smoke` | PASS, окно/панель, shared project и restart; Keychain opt-in не выполнялся |
| `node tests/proposal-native-confirm.mjs` + desktop AXPress | PASS: настоящая native sheet, реальная кнопка «Разрешить один раз», результат и hashes перечитаны с диска |
| `node tests/verify-proposal-evidence.mjs` | PASS, независимый полный разбор JSON/Base64/hash/Run/receipts/диска и package/source drift |

### Чёткое разделение real / injected

Модель: `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`, endpoint `http://127.0.0.1:1234/v1`. Финальный пакет: `dist/VardoAI-darwin-arm64/VardoAI.app`.

- **2 законченных live inference → tool → proposal**: неизменённый оригинал; controlled external writer после чтения и до save.
- **5 actual HTTP requests к LM Studio**: 4 завершены HTTP 200 с `tool_calls`/`stop`, 1 реально передан fetch и затем прерван UI cancellation. Серверное завершение генерации не подтверждено и не заявляется.
- **15 явно injected requests**: partial/error fixtures и replay точных ранее сохранённых live responses для permission/conflict ветвей. Эти responses не считаются дополнительными live inference.
- В основном 12-case harness picker/ответы native confirmation и удержание confirmation синтетические. **Дополнительный native probe** оставляет `dialog.showMessageBox` настоящим; одобрение нажато через Accessibility. Только provider response replay и picker там injected. Native screenshot: `B012_B013_PROPOSAL_NATIVE.png`.
- Основной harness создал **3 durable proposal receipts**: 2 live + 1 injected-inference `allow` без write-confirmation. Отдельный native probe имеет собственный receipt/profile, не смешан с этими totals.
- Покрыты occupied destination; policy deny; native deny; cancel во время approval; revoke через UI; actual in-flight provider cancel; restart; partial против error/success. Unit suite дополнительно проверяет inode/symlink/path нарушения, read deny до transport, revocation перед вторым round, concurrent extraction writer, failed durable receipt после реального эффекта.

### Фактические дисковые hashes

Profile/fixtures финального packaged-run: `/Users/apetrenko/.hermes/cache/scratch/b012-b013-proposal-d3eGP0`.

- Snapshot source SHA-256: `0e5882722a616c8be39aeae6b520535bdd4b977d8a0aa89c33b749d4e0fa6034`.
- SHA-256 внешней правки: `ba9644a7111b52e4251ffd4b38cd26a10c338af56167467b19d1d8c93071eca8`.
- SHA-256 оригинала непосредственно после proposal save: `ba9644a7111b52e4251ffd4b38cd26a10c338af56167467b19d1d8c93071eca8` — **совпадает с внешней правкой**, а не со snapshot hash. Последующие негативные тесты намеренно восстанавливают fixture; временная последовательность и точные bytes сохранены в evidence.

| Новый файл | Run | SHA-256 результата с диска |
|---|---|---|
| `external.md` | `6add7775-43f7-420c-94ea-d3307e3e3469` | `d1a8be3755b955285d7ef05949aa5f4b7cbf7ad2db4cb5b746dfbc5a37a7ca94` |
| `unchanged.md` | `cd9f74f0-eaf7-4114-8852-3ede6eb50301` | `a69229901012208cdd9527a84d4c74f573eee76475154b5d6dbe32921711cbd2` |
| `allowed.md` | `f62d3ffb-4e3f-479b-9bb2-f474cb7bbb35` | `b9ad4b22407976b434276b7c112d0e0b1234d022e71ebb94154a34f38dd7fce8` |

Native confirmation run: `7c75595e-75b6-452f-b124-4705102f27b4`; result SHA-256 `d5699f20dfb051eda0f3a2c7c9d312d44399d3f82124b45e96a3551bd0aab326`.

## Доказательства и воспроизведение

- `B012_B013_PROPOSAL_EVIDENCE.json`: полный provider wire capture **на fetch**, exact request/response UTF-8 bytes как Base64 + SHA-256, HTTP/abort outcome, synthetic маркировка, все cases, disk readback, dialogs, runs/events/receipts, hashes package/source.
- `B012_B013_PROPOSAL_VERIFICATION.json`: независимо вычисленные totals и результат перепроверки; screenshot `B012_B013_PROPOSAL_UI.png`.
- `B012_B013_PROPOSAL_NATIVE.json` / `.png`: отдельный реальный native consent и disk readback.
- `B012_B013_PROPOSAL_INITIAL_INCOMPLETE.json`: сохранена первая **реальная неуспешная** попытка — модель исчерпала 2048 tokens в reasoning (`length`, пустой final content), output не создан. Для завершённой проверки взят новый простой synthetic prompt; completion policy и token limit не ослаблялись.

Команды выполняются из `/Users/apetrenko/dev/VardoAI`:

```sh
npm test
npm run package
node tests/proposal-packaged.mjs
node tests/files-packaged.mjs
node tests/proposal-native-confirm.mjs # нажать native «Разрешить один раз»
node tests/verify-proposal-evidence.mjs
npm run smoke
```

UI: выбрать проект → явно подключить модель и источник → выбрать proposal-режим → поручение и другое новое `.md`-имя → начать → подтвердить точный preview при `ask`. Источник не заменяется. После restart найти provenance в карточке истории. Native и automated harness запускаются последовательно, с отдельными synthetic user-data-dir. Новые probe-файлы размещаются в Hermes scratch.

## Границы и встреченные проблемы

- Это application-scope + descriptor-relative native create, **не OS sandbox** и не глобальная транзакция с произвольным враждебным writer. Проверки identity/mtime относятся к проверенным моментам; снимок не выдаётся за APFS point-in-time filesystem snapshot. Безопасность оригинала обеспечивается отсутствием операции записи/замены оригинала.
- Existing-file atomic compare-and-replace по-прежнему не реализован и fail-closed. Proposal — утверждённая альтернативная операция, не незаметный downgrade in-place update.
- Первая полная suite застала параллельную SDK-разработку с одним временным `INVALID_CONTEXT`/`STALE_REVISION` failure. После её изменений финальная полная suite дала **115 PASS**. SDK-файлы этим исполнителем не редактировались.
- Native automation сначала попадала в скрытую panel/shadow window. Исправлен probe: явный main page; AXButton настоящей sheet найден через сохранённое AX-дерево main window. Финальный native run подтверждён диском. `osascript` Accessibility был недоступен; разрешения macOS не выдавались.
- Requirement/backlog/M0 документы оставлены родительскому агенту. Коммитов и публикации не было.

## Изменённые файлы

Core: `core/proposal.mjs` (новый), `core/run.mjs`, `core/contracts.mjs`, `core/files.mjs` (opt-in stable read, legacy default сохранён), `core/lmstudio.mjs` (отдельный incomplete callback).

Host/UI/storage: `desktop/main.cjs`, `desktop/index.html`, `desktop/ui.js`, `desktop/ui.css`, `desktop/store.cjs`, `desktop/storage-schema.cjs`; packaging: `scripts/package.mjs`.

Tests: `tests/proposal.test.mjs`, `tests/proposal-packaged.mjs`, `tests/proposal-native-confirm.mjs`, `tests/verify-proposal-evidence.mjs`. Прежние packaged Files evidence/screenshot обновлены реальным regression-run. Этот отчёт и перечисленные evidence созданы; README дополнен только инструкцией запуска proposal.
