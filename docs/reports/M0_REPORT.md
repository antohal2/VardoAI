# M0 — целевой Mac, 2 декабря 2026

**Итог: PARTIAL, не выпуск.** Проверки здесь относятся к прототипу, не закрывают QA продукта. Исходный `MANIFEST.json` описывает архив документации, а не изменяемое рабочее дерево.

| Задача | Результат и граница доказательства |
|---|---|
| B001 — PASS | macOS 27.2.1 (26B131), Mac16,8, Apple M4 Pro, arm64, 51 539 607 552 байта памяти. Xcode 27.2 (27B52), Swift 6.4.2, Git 2.54.0, Node 26.3.1, npm 11.16.0. Electron 45.6.0, Chromium 156.0.8078.114, встроенный Node 24.23.0. LM Studio 0.4.26+4; lms dcefd5a; локальный HTTP 1234 сообщает chat-модель `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive` и embedding-модель `text-embedding-nomic-embed-text-v1.5`. `lms ps`: chat-модель загружена, context 131072, parallel 1. `codex` не в PATH исходной оболочки, не вывод об отсутствии во всех установках. |
| B002 — в проверке | Список моделей и загруженная модель подтверждены; этого недостаточно для tool loop. |
| B003 — не закрыта | Авторизация Hermes не является авторизацией VardoAI. Платный API вместо Codex не использовался. |
| B004 — PARTIAL | Реальный Chromium в упакованном приложении: `Runtime.evaluate` через debugger прочитал `local` из DOM синтетической страницы. Это не готовый браузерный модуль. |
| B005 — PARTIAL | Локальная arm64 `.app`, проверенная ad-hoc подпись. Main и компактная панель видят выбранную папку, после перезапуска выбор сохранён. Smoke подменяет **ответ** системного picker, не проверяет нажатия в нативном диалоге. SQLite в Electron — 3.54.1, в системной CLI — 3.54.0. Один writer, rollback journal DELETE. Повторное открытие незавершённого поручения даёт «Нужна проверка результата», без повтора действия. `safeStorage` зашифровал и расшифровал синтетическую строку. Фактический openAtLogin=false; включение и новый login не проверялись. |

## Воспроизведение

`sw_vers`, `uname -m`, `sysctl -n hw.model hw.memsize machdep.cpu.brand_string`, `xcode-select -p`, `xcodebuild -version`, `swift --version`, `node -v`, `npm -v`, `lms --version`, `lms ps`, `curl --noproxy '*' http://127.0.0.1:1234/v1/models`, `sqlite3 --version`, `security find-identity -v -p codesigning`.

`npm ci && npm test && npm run package && npm run smoke`. Упакованный результат: `dist/VardoAI-darwin-arm64/VardoAI.app`. Подпись проверяется `codesign --verify --deep --strict`; найдено 0 действительных identities для code signing. Developer ID, notarization, Gatekeeper на другом Mac — NOT_RUN. `npm audit` после обновления packager до 20.3.1 сообщил 0 известных уязвимостей; это не аудит приложения.

## Исходные данные и изменения

Архив из `~/Downloads` распакован без замены файлов. Проверены 29 записей побайтно и 28 хешей в манифесте. SHA-256 исходных `IDEA.md` и `.DS_Store` до/после совпали. В исходном каталоге не было собственного Git-репозитория; для разработки создан отдельный локальный репозиторий без remote. Mac-Work-Center не использовался.

## Ограничения

Ручная проверка горячей клавиши и нажатие в системных диалогах, реальная доставка уведомления и автозапуск после входа не засчитаны. Ни отдельный worker, ни Electron renderer sandbox не считаются системной изоляцией произвольного native-кода. Сроки выпуска не оценены.
