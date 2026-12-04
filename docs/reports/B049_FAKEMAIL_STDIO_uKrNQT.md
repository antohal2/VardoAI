# Codex — B049: Mail MCP 2.0.0, штатный FakeMail

**PASS:** полный каталог, выбор только `list_mailboxes` из MCP, deny/allow 0/1, квитанция, структурированная карточка и завершение разрешённого Run. **B049 остаётся IN_PROGRESS.** Почтовые данные — только `new FakeMail()` из неизменённого `tests/stdio-fixture.ts`, запущенного с `FIXTURE_WRITE=0` в синтетическом окружении через stdio; прямого обращения к Mail.app нет. Настоящие IPC, Core, stdio и локальная LM Studio `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`. Ответы на нативные диалоги доверия и разового согласия автоматизированы. Зафиксированная версия протокола `2025-11-25`, auth:none, SDK 1.32.1. Entry SHA-256 `6b8c90760205662338fc4ad3b8fdfdfed2e385c84fd80661ab800c65a5858060`.

## Исходный каталог и границы поддержки

На неизменённой `b049-weather-build-Zre6AW` в новом профиле успешно получен настоящий `tools/list` (6 инструментов, 12 схем), затем `UNSUPPORTED_SCHEMA` до выбора, 0 вызовов. Сырые байты обоих направлений: `/Users/apetrenko/dev/VardoAI/dist/b049-fakemail-baseline/attempt-c0ILF4/host-to-server.raw`, `/Users/apetrenko/dev/VardoAI/dist/b049-fakemail-baseline/attempt-c0ILF4/server-to-host.raw`. Матрица с JSON Pointer для каждого конструкта: `/Users/apetrenko/dev/VardoAI/dist/b049-fakemail-baseline/schema-matrix.json`.

| Инструмент | Схема | Раньше не поддерживалось |
|---|---|---|
| list_mailboxes | input | $ref, minLength, omitted required |
| list_mailboxes | output | $ref, anyOf, const, minLength |
| get_unread_count | input | $ref, minLength, omitted required |
| get_unread_count | output | $ref, anyOf, const, minLength |
| search_messages | input | $ref, default, minLength, omitted required |
| search_messages | output | $ref, anyOf, const, format, minLength, pattern |
| get_message | input | $ref, default, minLength, pattern |
| get_message | output | $ref, anyOf, const, format, minLength, pattern |
| get_attachments | input | $ref, minLength, pattern |
| get_attachments | output | $ref, anyOf, const, minLength, pattern |
| download_attachment | input | $ref, minLength, pattern |
| download_attachment | output | $ref, anyOf, const, minLength, pattern |

Валидатор MCP ограничивает схему 32768 байтами, глубиной 16, количеством узлов/работой; локальные указатели проверяются внутри того же документа, циклы, превышения лимитов и внешние ссылки отклоняются. Произвольные выражения `pattern` не компилируются: приняты только две проверенные формы каталога. `default` не дописывает аргументы; `date-time` — аннотация draft-07. Нет заявления о полном JSON Schema. На всех 12 реальных схемах проверены положительные и отрицательные значения.

Выбор в UI передаёт идентичность подключения, имя и fingerprint каталога. Схема и разрешение от renderer не принимаются; Core сверяет проект, ревизию, классификацию, эпохи, точные аргументы и grant. Классификация остаётся в host: новый неизвестный инструмент не становится доступным модели благодаря `readOnlyHint`. Массивы имён инструментов в UI, IPC, адаптере и карточке не нужны. Старые `echo` и `get_weather` покрыты регрессиями; прежний weather Run остаётся `INCOMPLETE_LENGTH` при успешной квитанции инструмента.

## Packaged результат

`.app`: `/Users/apetrenko/dev/VardoAI/dist/b049-mail-build-2fImjX/VardoAI-darwin-arm64/VardoAI.app`. SHA-256 ASAR `0ef88d0e89e045f367d15f80ceeb91068ae2156bc5ecb9cd4ed9d3eb7cdce403`, executable `f879044755a6eec5eb2c84b7b070f13d23b74f0fc55d5f874373a9999da5b509`. Strict/deep codesign прошёл (ad hoc). В обоих отдельных Run первая completion предложила `mcp_selected_list_mailboxes({})`. На проводе только один MCP-инструмент плюс отдельный встроенный `files_read`. До принятия решения доставок 0 в обоих случаях.

| Решение | Run | Operation | Доставки | Квитанция в events |
|---|---|---|---:|---|
| Отклонить | `916c9c86-2001-4552-8de0-c21e0ec900a3` | `b91d6298-a583-4843-9839-12c3f9779a55` | 0 | `cancelled_before_dispatch`, seq 36 |
| Разрешить один раз | `61fefc9c-499f-4be1-a6e5-15fdea4b2e41` | `dd2e0eab-0d11-4521-9bd9-3908f6f27f55` | 1 | `succeeded`, seq 37 |

JSON-RPC ID запроса и ответа `2a39774b-b12f-47dd-b849-d1a6f6440305`; разрешённый actionDigest `ce984404ea4a15d5c4714bdf94439cc24dfae055ccd2757b40a3f86a4115e482`. Последовательность `prepared → dispatched → succeeded`. Последняя completion после результата завершена `stop`, Run в SQLite «Завершено». Всего три completion на два пользовательских Send. Новых отправок после записи результата не было. Файл результата SHA-256 `3fd3b1e9fca016c85919f583df095552ae4167162619e82537b5995e935fb7b5` совпал с байтами и квитанцией записи.

Сверены содержимое поставляемой fixture, `structuredContent` ответа, сохранённый `ModelToolResult`, сообщение модели, карточка настоящего диалога и финальный Markdown. Три синтетических аккаунта: `Work` (Archive, INBOX, Parent/Child, Trash), `Personal` (INBOX), `On My Mac` (Local). Только Work/INBOX имеет 2 сообщения, непрочитанных 0 во всех папках. Сообщения и вложения не запрашивались.

**Отдельная ошибка harness, не Run:** после сохранения карточки и завершения Run необязательный просмотрщик файла не стал видимым за timeout. Поэтому оригинал `evidence.json` сохранил `BLOCKED_DEADLINE: real artifact viewer`. Этот отдельный UI-шаг не принят. Не меняя capture и не повторяя inference, проверили данные карточки, SQLite, квитанцию файла и его байты; итог — `independent-readback.json`. В harness для будущих запусков убрана зависимость проверки карточки от необязательного viewer.

**Доказательства:** `/Users/apetrenko/dev/VardoAI/dist/b049-mail-live-uKrNQT/fake-mail-stdio.jsonl`, `/Users/apetrenko/dev/VardoAI/dist/b049-mail-live-uKrNQT/profile/vardo.sqlite`, `/Users/apetrenko/dev/VardoAI/dist/b049-mail-live-uKrNQT/evidence.json` (wire LM Studio, предложения, решения, DOM), `/Users/apetrenko/dev/VardoAI/dist/b049-mail-live-uKrNQT/independent-readback.json`, `/Users/apetrenko/dev/VardoAI/dist/b049-mail-live-uKrNQT/project/source-result-61fefc9c-499f-4be1-a6e5-15fdea4b2e41.md`. Offline-проверка: `python3 tests/b049-mail-live-readback.py dist/b049-mail-live-uKrNQT`. Полный `npm run test`: 614/614, лог `/Users/apetrenko/dev/VardoAI/dist/b049-mail-live-uKrNQT/full-suite.log`. Коммиты `86dce9b` (runtime и регрессии), `51301e6` (harness/readback); документация и backlog отдельно. Внешний HTTPS, OAuth и личная почта — вне проверки. Ничего не опубликовано.
