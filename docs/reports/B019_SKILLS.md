# B019 — bounded local skills

Дата проверки: 2 декабря 2026. **PASS для описанного ниже ограниченного B019**, не full Agent Skills compatibility, не завершение M2/MVP. Backlog, M0 и прежние gates не изменялись. Коммитов нет.

## Реализованный пользовательский путь

В основном окне и панели появился раздел **«Навыки · локальные данные»**:

1. Выбрать проект и импортировать локальную папку штатным directory picker. Host копирует проверенные текстовые байты в `userData/managed-skills/<UUID>`, сохраняет источник, дату, manifest, размер и SHA-256 ревизии. Импорт **отключён**, ничего не выполняет и не выдаёт tool grants.
2. Отдельно включить конкретную ревизию для текущего проекта через native confirmation. В review показаны project, origin, metadata, полный SKILL.md, пути/hash ресурсов и предупреждение о границе доверия. Отказ не активирует навык. Активация разрешает только чтение данных перечисленной ревизии до конца текущего запуска приложения; `skills_read` / wildcard **deny сильнее**. `allowed-tools` не используется как grant.
3. Читать отдельный ресурс по относительному пути в UI. Ответ — текст, byte length, hash, revision и read-only source handle `skill:<id>:<revision>:<path>` с `authority: data-only`. Handle не является bearer token: каждый запрос снова проверяет host-selected project, activation, policy и содержимое пакета. Записывающего Skills API нет.
4. Активные инструкции добавляются к существующим LM Studio result/proposal flows как явно помеченные **недоверенные task guidance/data**, не system/developer instructions. Core сохраняет `skill:Context` с run/project и точными id/revision, проверяет snapshot перед следующей отправкой/эффектом. Новых provider tools нет; прежние Files approvals остаются обязательными. Дополнительные resources читаются вручную в UI; provider resource discovery/read tool в этом срезе не добавлен.
5. Для выбранного `scripts/*.sh` есть только ручная кнопка **«Скрипт через Terminal…»**. Core строит точный command и вызывает существующие B017 Core broker → builtin Terminal SDK → utility worker. Native consent нужен **при каждом вызове**, включая allow/autonomous; metadata, инструкция, прошлое approval и renderer `approved` не заменяют его.
6. «Отозвать навык» немедленно исключает его из будущего контекста и ресурсов, увеличивает context/capability epochs и abort текущего run. Поздний положительный ответ диалога не возвращает доступ. Активация изолирована между проектами; при переключении очищается result-панель навыков. После restart импорт остаётся, **все активации отключены** и требуется новое явное включение. История не восстанавливает grant.

## Точный bounded contract

- Локальная папка; максимум **32 импорта**, **4 активных навыка на проект**, JSON skill context до **140000 bytes**.
- Обязателен UTF-8 `SKILL.md`, LF frontmatter `---`. Scalar-only YAML subset: `name`, `description`, optional `license`, `allowed-tools`; `compatibility` распознаётся, но непустой runtime requirement отклоняется. Другие metadata/dependencies/runtime declarations, сложные YAML objects/lists/block scalars/tags/anchors и повторяющиеся поля отклоняются. JSON double-quoted и простые single-quoted строки допустимы; YAML interpreter/evaluator не используется.
- `name`: lowercase alphanumeric / одиночные hyphens, максимум 64 символа; description обязательна; scalar до 1024 символов, без control characters.
- Ресурсы только в `scripts`, `references`, `assets`, расширения `.md`, `.txt`, `.json`, `.csv`, `.sh`; всё — UTF-8 text без NUL. Нет binary assets, исполняемых workers, dependencies/hooks или автоматической сборки.
- Максимум **64 файла / 128 entries / 1 MiB суммарно**; SKILL.md до **32768 bytes**, любой `scripts/` файл до **4096 bytes**, другие файлы до **65536 bytes**; максимум пять вложенных directory levels ниже package root. Имена относительные, ограничены ASCII filename subset; symlinks, hardlinks и nonregular resources отклоняются. Markdown inline links проверяются на существующую цель внутри пакета; remote/traversal targets отклоняются. Это не полный Markdown parser: reference-style/HTML links остаются инертным текстом и никогда не загружаются.
- Revision — SHA-256 детерминированного manifest (отсортированный обход дерева) `(path, sha256, bytes)`. Managed файлы создаются mode `0400`. При review/read/context/script повторно проверяется **весь** bounded пакет и policy до открытия каждого ресурса; это eager integrity validation, не lazy filesystem extraction. Изменённый/отсутствующий/запрещённый связанный ресурс блокирует весь skill, а не только выбранный файл. Изменение первоначальной папки не меняет импортированную ревизию.
- Runtime в этом срезе **только canonical `/bin/sh`**. Command: `argv = ['-c', pinnedScriptText, 'skill:'+relativePath, ...literalArgs]`, cwd — разрешённая Terminal папка проекта, env — **`{LANG:'C'}`**, timeout **5000 ms**, stdout/stderr отдельно до **4096 bytes**. Не наследуется host environment, нет credential lookup или dependency install. Child shell может самостоятельно добавить PWD/SHLVL/`_`; это не ambient credentials.
- Полный script text, interpreter/argv/cwd/env/limits, action digest, Terminal worker revision и skill handle/revision/hash видны в точном native preview. К исполнению передаются **закреплённые байты**, не повторно открываемый mutable script path. `skill:Source` и штатные Terminal invocation/receipt/observation хранятся в SQLite. Привязка ресурса проверяется до approval, после него и финальным синхронным guard после durable dispatch intent непосредственно перед worker send. Отзыв/deny/изменение не обходятся старым согласием.

## Доверие и явные ограничения

Это **доверенный пользовательский исполняемый код, НЕ OS sandbox**. Ни read-only Skills API, ни `0400`, ни cwd/env не ограничивают произвольные OS-действия одобренного shell script. Скрипт может читать/менять файлы или сеть с правами пользователя; любой `$0` — только label, package-relative file lookup автоматически не добавлен. Terminal Stop касается управляемой process group; detached/setsid и worker-loss ограничения B017 не устранены. После dispatch отмена не доказывает rollback: сохраняется `EFFECT_UNKNOWN` с фактическим observation.

Нет autonomous/automatic script execution, model-facing Terminal/skills tools, automatic skill selection/install, GitHub skill import, update/uninstall/GC UI, persistent activation grants, Node/Python runtime mapping или заявления о совместимости произвольных сторонних skills. Загрузка инструкции не меняет grants, autonomy settings, tools, credentials или provider endpoints. Полный текст/allowed-tools — только данные; техническое предотвращение эффектов обеспечивается Core и ограниченным tool catalogue, а не надеждой на поведение модели.

## Выполненные проверки

### Source/unit — PASS

`npm test`: **185 tests, 185 pass, 0 fail**, включая существующие permission/context/Files/proposal/MCP/SDK/Terminal regressions. Новые проверки сначала наблюдались RED для отсутствующего Skills API, отсутствующей передачи skill context, отсутствующего Terminal resource guard, mutable request binding и stale project UI; после реализации GREEN.

Новые unit checks: отключённый импорт; project isolation; read-only hash/revision handles; неисполняемый metadata/allowed-tools; managed tamper против неизменного original snapshot; policy deny; revoke и payload spoofing; pinned request/command; unsafe YAML/links/symlink/oversize; смена skill context останавливает следующий provider request; дополнительный recheck после async boundary предотвращает даже первый send, а изменение из final write journal не создаёт файл; ресурсный guard после exact approval до фактического исполнения. Все symlink targets и resource/script inputs в новых тестах — собственные локальные synthetic fixtures, не реальные документы/секреты.

### Packaged — PASS, 14 сценариев

`npm run package` выполнил новую сборку `.app`, ad-hoc signing и `codesign --verify --deep --strict`. `node tests/skills-packaged.mjs` запустил **реальную packaged app**, штатные renderer/preload/IPC/Core, SQLite и Terminal utility worker, isolated profile и локальные fixtures. **Synthetic:** native picker/consent answers, held approvals и provider responses. Провайдерная часть — настоящий Core two-round flow с injected responses, **НЕ live LM Studio inference**. Никакой сторонний downloaded code не исполнялся; реальных credentials/профилей/документов тест не использовал.

Проверено:

1. Actual import button → disabled package, без запуска.
2. Отказ и отдельное принятие native activation для ProjectA.
3. Actual resource form → текст/hash/read-only handle.
4. Активный skill с `allowed-tools: all` всё равно получает script consent denial.
5. Actual script form → Terminal, native exact consent даже allow/autonomous, настоящий stdout/exit code, no inherited HOME/tokens.
6. Второй script call требует отдельного нового consent.
7. Actual Skills Stop → `EFFECT_UNKNOWN`, observation `reason: cancelled`, `groupGone: true`, независимый ESRCH для leader PID; это не rollback claim.
8. Оба result/proposal flows получают data-only instruction, только прежний `files_read` catalogue; четыре injected provider requests, два реально созданных Markdown-файла. Файлы независимо прочитаны, SHA-256 совпадают с durable succeeded receipts; proposal receipt сохранён.
9. Managed script изменён во время held native approval → `SKILL_CHANGED`, нет исполнения.
10. Actual revoke button во время approval → abort, поздний accept не запускает script.
11. Exact resource deny → ноль `openSync` защищённого resource, script rejected и **ноль новых provider requests**.
12. ProjectB не получает activation/read/script grant ProjectA; result UI очищен.
13. Extra `approved` и foreign BrowserWindow rejected штатным sender/main-frame gate.
14. Restart сохраняет package revision, но не activation.

Независимо прочитан SQLite: **6 `skill:Source`, 2 `skill:Context`, 3 `TerminalObservation`** (два успешных коротких исполнения, один остановленный), exact ModuleInvocation digests пересчитаны. Проверены **9 ASAR/source hashes** и **5 physical Terminal/SDK resource hashes** против финального исходного дерева. Archive SHA-256 не изменился за весь acceptance run: fixture импортирован/использован без host rebuild.

### Evidence

- Artifact: [`B019_PACKAGED_EVIDENCE.json`](B019_PACKAGED_EVIDENCE.json)
- Timestamp: `2026-12-02T13:54:06.819Z`
- Artifact SHA-256: `9ffbe1c561b3e11f7f16a778ef70e81098d4811e314d252eaa135896156703c5`
- Packaged `app.asar` SHA-256: `22f6b9428198463ea123775936c77cf2b711e50a2924e0a315d16bd88971d8d1`
- Isolated resources/profile: `/Users/apetrenko/.hermes/cache/scratch/b019-packaged-J6ipKi` (scratch, не постоянное хранилище доказательств).
- Artifact содержит точные native previews, wire messages, source/package hashes, независимо проверенные `produced` file hashes и durable journal; никаких live-provider claims.

Предыдущий shell smoke повторён на rebuilt package: main/panel, общий выбранный проект, restart, SQLite `3.54.1`, synthetic CDP `local` — PASS. Keychain probe отключён (`secret: null`), login item false; M0 не переоценивался.

## Воспроизведение

Из `/Users/apetrenko/dev/VardoAI`:

```sh
npm test
npm run package
node tests/skills-packaged.mjs
TMPDIR=/Users/apetrenko/.hermes/cache/scratch npm run smoke
codesign --verify --deep --strict dist/VardoAI-darwin-arm64/VardoAI.app
```

Harness обновляет только свой B019 JSON artifact; fixture/profile создаёт в Hermes scratch. Новый запуск меняет UUID/PID/timestamp и hash artifact. Manual: запустить `.app`, выбрать synthetic project, раздел «Навыки», импортировать собственную папку, отдельно включить, прочитать `references/note.txt`, вручную выбрать `scripts/hello.sh`, рассмотреть exact native consent и выполнить/отклонить/остановить.

## Файлы и оставшиеся вопросы

- Новый Core: `core/skills.mjs`; host/preload/UI в `desktop/{main,preload}.cjs`, `desktop/{index.html,ui.js}`.
- Существующие Terminal guards и оба provider flows: `core/{terminal,run,proposal}.mjs`; новый `skills_read` в `core/policy.cjs`; explicit packaging allowlist в `scripts/package.mjs`.
- Tests: `tests/skills.test.mjs`, `tests/skills-packaged.mjs`, additions в `tests/terminal.test.mjs`, `core/run.test.mjs`.
- Documentation: этот report, B019 artifact, README и текущий verified-subset note в `docs/04_EXTENSIONS.md`.

Ошибки при разработке исправлены: отсутствовавший resource recheck после consent и дополнительные skill freshness gaps после async context boundary / final write journal; тестовый tamper требовал явного chmod собственного read-only fixture; harness ошибочно сравнивал JSON-escaped preview как raw script и слишком рано закрывал foreign frame; stale result-pane при смене проекта. Финальный packaged acceptance прошёл после исправлений. Независимый peer review в этом subagent не выполнялся. Открытые full-format/runtime/provider interoperability направления выше остаются вне bounded B019; новых сервисных блокеров нет.
