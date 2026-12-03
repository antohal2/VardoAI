# Отчёт Hermes для Codex — B044 / B045

**B044 принят по Core/LM; B045 остаётся IN_PROGRESS.** Все четыре семейства имеют живые положительные доказательства. Новый прогон на final-W0msyw подтвердил выбор и выполнение Files и Terminal, но не завершённый Markdown: модель вернула `finish_reason=length`. Это не отказ Broker и не успешный пользовательский Run.

## Состояние и сборка

Ветка `development`. Runtime `76d018b4597889658e2aa1f1b90b276f4d11ba47`; отдельный локальный коммит приёмки B044 `9cc351be94a86c79a043f040001b88e6308e46ff`: harness, три отчёта, Markdown и JSON backlog. Они связывают `HERMES_CODEX_B044_READ_W0msyw.md` и `HERMES_CODEX_B044_NATIVE_CLICK_95b7bbf2.md`, сохраняют CLICK_NOT_OBSERVED и системный отказ. Реальные sleep/reboot/login — NOT_RUN. `IDEA.md` не включён, dist не добавлен, публикаций нет.

Пакет: `/Users/apetrenko/dev/VardoAI/dist/b044-read-UmPd9z/final-W0msyw/VardoAI-darwin-arm64/VardoAI.app`. Подпись ad-hoc, strict/deep verify прошёл. ASAR SHA-256 `7ebab63800eb28e9bacf53ceff4383c01db5ce4021f90d4dd17e98a9e1d7c5e0`; executable `1e69a2147c9e9512386499b2005d321b0eb6c53750e719b4794e0bce487670d6`. Оба хеша проверены после прогона. Runtime и параметры модели не менялись.

## Критерий → доказательство → пробел

B045 требует отдельной проверки семейства: реальная модель выбирает разрешённый инструмент, получает ответ, UI сохраняет артефакт с подтверждённым происхождением. Связи: FR-04/06/19; QA-02/05/19/20/34. Зависимости B009/010/014/017/018 в backlog имеют PASS.

| Критерий | Доказательство | Что осталось |
|---|---|---|
| Files: разрешённое чтение → ответ → Markdown | На final-W0msyw принятый B044 Run `2df81baf-1620-44b6-a842-8a04b573f36a`, 504 байта, SHA-256 `2927828bd41e015047d7946ae66bbf093029f5a617284529a3d823b8e7e55e1d`. В новом интерактивном Run подтвердился настоящий files_read. | У нового составного Run нет итогового файла. |
| Terminal: закреплённая команда → результат → артефакт | Preview Runs `a9454d84-a42c-40be-baf0-a9e56a656de2` и `1278f87a-bd0f-4053-901d-5c9b1bd3b05f`: исходные строки Run, события и файлы заново сопоставлены, без inference (`preview-scoped.json`). На новом пакете ниже — свежий dispatch и успешный receipt. | Финальная генерация новой попытки не завершена. Старые два успеха не аннулированы. |
| MCP: разрешённый вызов и подтверждённый файл | Архив reconcile `c64651eccde76d5f861ba87ea45c45c6225f97bb3b91cffad80c0b467da7909c`; `mcp.json`: 9 сценариев, два завершённых Run. Пример: `ea54a7f6-651a-431d-8b30-627ada3d8704`, operation `8a3abba2-1af1-4513-9a5e-1bf2cf108ce0`, реальный loopback echo и проверенный Markdown. | Подтверждён локальный маршрут. Новых доставок не делали, unknown не повторяли. Удалённый HTTPS/OAuth не входит в эту итерацию. |
| Независимо установленный SDK: manifest → worker → receipt → файл | Архив `fb678915b264bcb65b96309db1c2f47bcea6b0eef71569fe492df7e89d30a2d3`; `sdk.json`: 6 Run модуля, 2 проекта, deny/revoke/restart/offline. В Run `7989b087-34f3-486c-b9d6-35d1ac6d302d` проверены два dispatch и итоговый файл. Отдельно ранее принят B050 для источника GitHub. | Доказательство для конкретного read-only модуля, не любых сторонних workers. |
| FR-06, FR-19 | Привязка подключения, отказ без fallback — `sdk.json`. Группы процессов, отмена, поздние ответы, модельный статус MCP и восстановление: `B017_TERMINAL.md`, `B043_CORE_RECOVERY.md`, принятые B044/B049; свежая компонентная выборка 97/97. | Это не новая полная межадаптерная QA-05 и не live desktop-прогон всех QA-19/20/34. |

**Применимость.** От MCP reconcile до final-W0msyw не менялись `core/model-tools.mjs`, `core/broker.mjs`, `sdk/` или `modules/`; менялись общие `core/files.mjs`, `core/run.mjs`, фон и desktop. Поэтому для положительных SDK/MCP использованы прежние байты, SQLite, worker/сервер и артефакты, а для изменившегося общего пути выполнен живой интерактивный прогон. Не приписываем старым ответам новую сборку. Первичные offline-верификаторы отвергли сравнение исторических архивов с текущим исходным деревом. Для SDK и MCP они затем прошли с исходниками соответствующих ревизий; старый MCP unknown с ошибочным статусом сохранён. Полное сравнение старого Preview-профиля также обнаружило позднейшие записи просмотрщика. Поэтому отдельная сверка сравнила все события и строки двух исходных Run и хеши их файлов, не заявляя равенства всей БД.

## Новая живая попытка

Run `6e6602ca-9a84-4d49-adc8-e8b84e68f55d`. Модель `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`, temperature `0`; синтетические файлы и ответы нативных диалогов, настоящие LM Studio, Core и Terminal worker. Три HTTP 200: `tool_calls → tool_calls → length`. ID `files_read`: `VBMmxEPBFNeEfWfCJqM3Blpl5qAaEmJN`; ID `skill_selected_diagnostic`: `YMdLumJsIONosxeueLAGshyiEyUubI9N`. Оба ID найдены у соответствующих tool results в следующих запросах. Для Terminal operation `498a223e-4c44-4a9f-a21b-ddab4773ad09` SQLite содержит `prepared → dispatched → succeeded`; результат `4`, exit code `0`, группа завершилась. Receipt успеха `35e31c37-b407-42b7-8dfd-eca57f1d1a11`.

Провайдер израсходовал 2048 completion tokens, из них 1963 reasoning tokens. UI/SQLite: **«Неполный ответ · файл не создан»**, `Provider completion not finished (length)`. `.md` в тестовом проекте нет. Не было повтора ради PASS. Полное тело ответа сохранено побайтово: `length-response.json`, SHA-256 `89c854c1e5dda1fd43f227f186dfdc1ef51bc443d1dc89a038ba3ee974a2d9f9`. Ни неполный текст, ни успешная квитанция команды не подменяют артефакт.

## Доказательства и следующий шаг

Новые материалы: `/Users/apetrenko/dev/VardoAI/dist/b045-matrix-e9wEAZ/` (`interactive.json`, `interactive.log`, `verify.log`, `length-response.json`, `preview-scoped.json`, `sdk.json`, `mcp.json`, `targeted.log`). Свежая выборка тестов — не полный suite. Исторический сбой `FILE_IO: Helper did not finish` не закрыт.

Следующий проверяемый шаг: проверить QA-05 в границах локального адаптера: два разрешённых локальных выбора, смена default для нового диалога, затем недоступность прежнего выбора; зафиксировать ID подключения старого диалога и фактические адресаты без fallback. Сравнение финальных запросов уже выполнено offline (`final-input-comparison.json`): после замены только ID установки навыка, двух call ID и PID команда/контекст/настройки совпали. Причина разного finish этим сравнением не установлена. Codex execution gate остаётся BLOCKED, полный MVP не принят. Действия пользователя не требуется.
