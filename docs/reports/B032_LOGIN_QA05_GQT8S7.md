# B032 — реальный запуск при входе: PASS

4 декабря 2026, Новосибирск, UTC+7; стандартная учётная запись `vardoqa` (503). QA05 в `/Users/vardoqa/Applications/VardoAI.app`, `local.vardoai.desktop`; ASAR `2eb4e6edb214d981678fd99769adfe97d4675a577193919c7dd7cbc364aa3b09`, executable `2f39449e62295efd1f5307975fb64a0344029be59c0af44fe584789010c7a728`. Подпись ad hoc проверена. Открытая БД подтверждена `lsof`: `/Users/vardoqa/Library/Application Support/VardoAI/vardo.sqlite`.

| Время | Доказательство |
|---|---|
| 13:15:11 | Исходный ручной процесс 14162. До регистрации совпадений VardoAI в BTM тестовой записи не было. |
| До выхода | Включение подтверждено пользователем в QA05 и macOS. API вернул `openAtLogin:true, status:enabled, verified:true`; BTM UID 503 — `enabled, allowed, notified`. |
| 13:33:52 | После ⌘Q подтверждено отсутствие процесса по UID и executable; выгружены таблицы до выхода. |
| 13:35:29 | Новый console login (вывод Terminal пользователя; `who` подтверждает минуту). |
| 13:35:34 | `loginwindow` записал `performAutolaunch` для точного тестового bundle. Новый PID 25801, UID 503, та же .app, открыта указанная тестовая БД. |
| После проверки | Та же запись BTM `7CC994F6-5C52-4471-B35A-FB5C24B492BB` теперь `disabled, allowed, notified` (generation 2), независимо перепроверено. Исходная функция «не запускать» восстановлена. Служебная запись и ранее данное разрешение остались в истории macOS; полного удаления записи не заявляем. |

SHA-256 выгрузок `runs/events/schedule_occurrences/background_approvals` до выхода и после входа совпал: `dafc7087ba87b25187ad441fa87f2896bac1f82c870aa3ab2f8ae61d84b2f35f`. Runs/occurrences/checkpoints = 0/0/0. Нет новых зарегистрированных действий; здесь не было ожидающего checkpoint или сетевого наблюдателя, поэтому это не отдельный тест no-replay или доказательство отсутствия всего сетевого трафика. Проверка при реальном сне с ожидающим чтением — в `B032_REAL_SLEEP_PASS_PTzUI6.md`; прежние Quit/reopen, закрытые окна и таймер — в `B032_BACKGROUND_LIFECYCLE.md`.

Первичные файлы вне тестовой home: `dist/b032-login-preflight/loginwindow-autolaunch.txt` и `dist/b032-login-preflight/verified-GQT8S7/{summary.txt,item-after.txt}`; экспорт пользователя — `/Users/Shared/B032-login-result-GQT8S7/`. Первичные SQL и логи сеанса до удаления аккаунта — `/Users/vardoqa/B032-login-NBXPAt/`. Проверка отключённого состояния выполнена чтением BTM, не вторым входом. Тестовый аккаунт не удалялся. Production, другие задачи, Codex и MVP не изменены.
