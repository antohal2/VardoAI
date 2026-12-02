# Контракты Core · wire v1

Нормативная реализация: `core/contracts.mjs` (`validate`, `makeRun`, `channel`), интеграция `core/run.mjs`. Формат JSON с закрытым набором полей: `version:1` и один из `kind` ниже. Несовместимое изменение требует новой версии и явного decoder; неизвестная версия не понижается молча. Все сообщения привязаны к `runId`, `sessionId`, `projectId`, `contextEpoch`, `capabilityEpoch`. В этом вертикальном срезе идентификатор проекта — каноническая выбранная папка. UUID запуска принадлежит host и используется также в SQLite. Validator проверяет форму; валидное сообщение само по себе **не** полномочие.

| kind | Поля сверх общего заголовка | Кто создаёт и как используется |
|---|---|---|
| Run | model, connectionId | Core фиксирует привязки и epochs при старте. В v1 этого среза реализован только `lmstudio`. |
| ToolInvocation | invocationId, tool, args | Core выдаёт одноразовое сообщение после проверки provider-вызова. `files_read`: точный path; `files_create_markdown`: name и SHA-256 точных финальных байтов. |
| Receipt | receiptId, invocationId, outcome, detail | Состояния: prepared, authorized, dispatched, succeeded, failed, unknown, cancelled_before_dispatch. Detail содержит path, sha256 и/или code. Не означает транзакционную атомарность файла и SQLite. |
| AdapterEvent | eventId, seq, at, type, payload | Нормализованный поток одной сессии, seq от 1. В текущем nonstreaming LM-срезе: tool_call_requested (provider callId + Core invocationId), tool_result, provider_completed, provider_failed/interrupted. Формы text_delta/usage_updated определены для будущего; не выдаются за протестированную streaming-интеграцию. |

`dispatch` сверяет весь запрос с выданной неизменяемой копией, обе актуальные версии и отсутствие предыдущего исполнения. Счётчики получают начальное значение 1 на проект; доверенный `Store.bump` меняет их независимо. Это основа для последующих изменений политик, не готовый пользовательский редактор прав. Renderer не может передать произвольный snapshot или receipt. Журнал wire-сообщений записывается синхронно отдельно от уведомлений UI. После возвращения разрешения проверяются epochs и отмена; перед созданием файла проверяются revision источника и отсутствие назначения. Неуспешная регистрация результата после записи не превращается в успех или основание для слепого повтора.

B006 не реализует возобновление чужой provider session, полные схемы всех будущих модулей или B007-миграции. Сохранённый regression gate: `npm test` и `VARDO_LIVE_UI=1 npm run smoke` после `npm run package`. [Проверенная трасса](reports/B006_TRACE.json).
