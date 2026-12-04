# B032 — PASS локальной проверки пропущенного срока при реальном resume

4 декабря 2026 года, Новосибирск (UTC+7). Сборка `qa05-dialogs-9LxMja`, режим `real-sleep`, один PID 86500, без удержания последнего окна и без перезапуска. Расписание `47822666-38bb-4c2a-a2f6-4c28d4247005`, once, `coalesce_latest`, `files_read=ask`. При READY было одно включение и ноль occurrences, Runs и checkpoints.

| Местное время | Доказательство |
|---|---|
| 12:09:30.268 / 12:09:39 | Приложение записало suspend; macOS вошла в Software Sleep. |
| 12:10:10 / 12:10:20 | Краткий DarkWake, затем macOS снова вошла в Maintenance Sleep. |
| **12:16:00** | Срок наступил внутри этого непрерывного интервала сна. |
| **12:19:01** | macOS зарегистрировала Wake по пользовательской активности; приложение зарегистрировало `os-resume` в 12:19:01.054. В состоянии планировщика источник события — `resume`. |
| 12:19:02.496 | В SQLite появился старт единственного occurrence — до следующего тика таймера. |
| 12:19:07.948, 12:19:37.934, 12:20:07.932 | Три последующих реальных тика. Дубликатов нет. |

Независимая сверка `final.sqlite`: 1 occurrence `0a8a05ed-866b-4d15-90b6-bc97f7118ebe`, 1 Run `4bcf2602-5863-4a7b-ad1e-95019872074e`, 1 checkpoint `0c50ddf3-72ab-4cd7-9eaa-d229d28f9937` в `waiting_approval` для `files_read`; `readConsent=null`. `integrity_check=ok`, нарушений FK нет. Чтений источника, вызовов файлового helper, POST модели и выдач согласия — 0. На диске только `source.txt`; jobs пусты, running и locks — 0. Спустя не менее 90 секунд после пробуждения packaged-верификатор выдал `PASS`, `realSleepClaim=true`. Затем явно завершили тест и сохранили финальную SQLite.

Первичные материалы: `dist/b032-independent/manual-PTzUI6/{READY-verified.json,main.jsonl,pmset.log,verification-real-sleep.json,final.sqlite,exit-watcher.jsonl,FINISHED}`. Предыдущие попытки не переиспользовались. Проверка не требует inference и не закрывает реальный вход/автозапуск. B032 остаётся IN_PROGRESS. Login Item, runtime, Codex gate и MVP не менялись.
