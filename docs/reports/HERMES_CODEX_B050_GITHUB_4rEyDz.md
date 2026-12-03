# ОТЧЁТ HERMES ДЛЯ ПРОВЕРКИ CODEX — VARDOAI / B050

## 1. Итог
**B050 — PASS.** Проверенная `.app` получила совместимый пакет из настоящего GitHub по полному SHA, установила его отключённым и выполнила инструмент через Core только после отдельной активации. Происхождение в registry — `github`. Проверены результаты worker, квитанции, файлы и два перезапуска на том же профиле. Digest Core не изменился. Полный B049, Codex gate и MVP не повышены до PASS.

## 2. Публикация и состояние проекта
3 декабря 2026 года, UTC+07:00. Авторизован личный аккаунт `antohal2`. До создания GitHub вернул 404 для выбранного имени. Создан публичный [antohal2/vardoai-module-fixture](https://github.com/antohal2/vardoai-module-fixture). В отдельном пустом Git-репозитории создан новый корневой commit без родителей; опубликованы только `vardo.module.json` и `worker.mjs`. Основной проект, его история, evidence, настройки и credentials не публиковались. В VardoAI ветка `development`; локальный коммит проверок и backlog — `ebf37670a90596546f98beed1f427b7e1eb7e6d5`; `IDEA.md` не включён.

## 3. Идентичность пакета
Удалённый commit `5f36e963918cd9cebdc4f5c7c1634cff6eb5451a`, дерево `ded1c128d0edf01b66d171cc44c8d8896f3f4215`. После публикации независимый анонимный GET подтвердил видимость репозитория, отсутствие родителей, состав дерева и совпадение обоих GitHub blobs с разрешёнными файлами и установленными байтами.

| Файл | Git blob | SHA-256 |
|---|---|---|
| `vardo.module.json` | `7c9730e4708b9a8d589b81cc66436dbc5a88c23d` | `b01dfb533ba9dec680bbd450ce88214f0c3ccd1f2978767c7f599eccefbca0dc` |
| `worker.mjs` | `8708adf5137b21bb87fbda9019033d2ba9b1446a` | `432ca1f6bdc418fbab657f41a488368fa23bab62e9ad0548635014152ad26749` |

Модуль `org.synthetic.after-build` версии `1.0.0`, `coreApi: ^1.0.0`, инструмент `uppercase_supplied`. Digest установленной ревизии: `fc00191c2fff206ae6790d54248f3238df0fb8248cd52ad2b8fb55b2a87ff67f`.

## 4. Сборка
`/Users/apetrenko/dev/VardoAI/dist/b049-reconcile-FwX6u0/VardoAI-darwin-arm64/VardoAI.app`. SHA-256 `Contents/Resources/app.asar`: `c64651eccde76d5f861ba87ea45c45c6225f97bb3b91cffad80c0b467da7909c`; `Contents/MacOS/VardoAI`: `43e752389a1a09e1dbe35e9e061f4f43a5a7f4828dd09661655935257158423e`. Оба хеша проверены до и после. `codesign --verify --deep --strict` прошёл; подпись ad-hoc. Runtime не изменялся, пересборки не было.

## 5. Проверки и evidence
`E` = `/Users/apetrenko/dev/VardoAI/dist/b050-github-4rEyDz`.

| Сценарий | Наблюдалось | Статус / evidence |
|---|---|---|
| Получение и установка | Через GitHub-поля и кнопку packaged UI передан полный SHA. Установка `c4437d76-4911-4ced-b514-302d55cf69ec` содержит `origin.kind=github`, точные owner/repo/commit/tree. После установки состояние `installed_disabled`, каталог активаций пуст, запусков worker — 0. В пакете нет hooks, зависимостей или шага сборки. | PASS, реальный GitHub и desktop · `E/remote.json`, `E/live.json`, `E/snapshots/registry.json` |
| Активация и модель | Отказ от активации не открыл инструмент. После отдельного согласия реальная LM Studio `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive` вызвала установленный worker через Core. Восемь кейсов, девять запросов к модели, три фактических вызова worker, два завершённых Run с Markdown, ноль Terminal-эффектов. | PASS, desktop/live LM · `E/live.json`, `E/verified.json` |
| Проверка результата | Run `208a8cc4-bd73-477d-9915-1fb6f29f9604`: операции `f9084e1b-bc22-4221-89f5-e14023a82c67` и `ad6ee58d-02c6-4162-8c95-9fd4dcfc565e` имеют успешные квитанции. Проверены `MODULE ONE` и `MODULE TWO`, происхождение результатов и SHA-256 Markdown `c1c488a325dd308a0f8cc719cf77b8cd9c459d590ac505faffe1fc17e317322f`. | PASS, независимая сверка SQLite/файлов/модельных сообщений · `E/verified.json`, `E/snapshots/` |
| Restart | Первый перезапуск сохранил GitHub-происхождение, installation ID, ревизию, историю и файлы. Модуль явно активировали снова и закрыли приложение. После второго запуска — `installed_disabled`, каталог активаций пуст, новых запросов к модели нет. | PASS, два запуска той же `.app` · `E/restart.json` |
| Отрицательные случаи | Неполное дерево, повреждённый blob, redirect и несовместимый API отклонены; заполненный registry побайтово сохранён, staging пуст. | PASS, **подставленные HTTP-ответы**, реальный SDK и диск · `E/negative.json` |
| Регрессии | `hermes verify --phase test` выполнил `npm run test`: 494/494, 0 ошибок, 0 пропусков. | PASS · `E/tests.json` |

## 6. Границы проверки
Ответы системных диалогов подставлялись. В положительной цепочке ни GitHub HTTP, ни ответы модели, ни исполнение worker не подменялись. Digest доказывает соответствие просмотренным байтам, не доверие к любому издателю. Отдельный процесс worker не является OS sandbox. SHA-256 исходного `E/live.json`: `92a9d1aca51b4e1a950fce0a1330f3040c2b80eed99074264a49abbca4cbd737`.

## 7. Что остаётся открытым
Исторический **FAIL** дополнительного сценария Markdown-маркера сохранён в `/Users/apetrenko/dev/VardoAI/dist/b050-rvz5sb/restart.json`: модель вернула хеш вместо буквального маркера. Новый restart-прогон ограничен B050 и не снимает этот FAIL. Полный B049 не принят. Codex execution gate повторно показал `BLOCKED`, подписочный model turn не запускался. Полный MVP не принят.

## 8. Следующий шаг
Отдельно разобрать расхождение в сценарии двух проектов: сопоставить выбранный источник, результат `files_read`, финальный ответ модели и байты Markdown. Критерий — правильный буквальный маркер своего проекта и отсутствие чужого на каждом этапе, без ослабления проверки. Для B050 действий пользователя больше не требуется.

## 9. Файл отчёта
`/Users/apetrenko/dev/VardoAI/docs/reports/HERMES_CODEX_B050_GITHUB_4rEyDz.md`.
