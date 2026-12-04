# B032 — раннее пробуждение, 4 декабря 2026, UTC+7

**Реальные suspend/resume подтверждены. Обработка пропущенного срока при resume не проверена: пробуждение предшествовало сроку.** Профиль и расписание новые, сборка QA05, режим real-sleep без удержания последнего окна. PID 79355 сохранился. Включение фона не выдавало согласия на чтение.

| Источник | Наблюдение |
|---|---|
| `main.jsonl` | `os-suspend` 11:52:11.821, `os-resume` 11:56:39.782; затем реальные timer ticks. |
| `pmset.log` | Software Sleep 11:52:21, DarkWake 11:52:52, Maintenance Sleep 11:53:02, DarkWake 11:56:39, FullWake 11:56:40 (`UserActivity Assertion`). Инициатор не установлен. |
| Расписание `6046c4fc-cd38-481c-a9af-c0ea6a66f45d` | Срок 11:59:00, уже после FullWake. Обычный timer tick в 11:59:09 и один occurrence `13124c75-7d49-4bff-8c3c-132e626a5be7`. |
| SQLite | Run `22f45486-5c01-4fac-9859-715b404cefdc`, checkpoint `93b34a1d-42a1-411c-b4ee-cfe6632602b3`, `waiting_approval`, `files_read`, `readConsent=null`. Ровно по одной строке occurrence/Run/checkpoint, `integrity_check=ok`. |
| Эффекты | Наблюдаемые чтения/файловые helpers/POST/согласия — 0; jobs пусты, locks 0. На последующих тиках дубликатов нет. В проекте только `source.txt`. |

`verify … real-sleep` отверг попытку: `real OS suspend before due and resume after due required`. После сбора доказательств выполнен явный `finish`; независимый watcher подтвердил выход без перезапуска, создан `final.sqlite`. Каталог: `dist/b032-independent/manual-SAAwcQ/`. Общая B032 не закрыта: нужен новый срок внутри сна; реальный вход проверяется отдельно. Автоматического повтора, inference и изменений Login Item не было.
