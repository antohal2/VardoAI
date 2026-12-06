# B055 — исследование сохранности обычного документа

## Решение и раздельные статусы

Дата: 6 декабря 2026 года. База: `development@d5c809ce058d5d8bc3700df321b7980cd1d63dff`.
Работа выполнена на локальном Mac в проекте «AI агент»; исследовательские файлы не подключены к приложению.

- **Исследование: PASS_LOCAL, принято оператором** — свежая конечная матрица выполнена, фактические контрпримеры и проходящие контроли сохранены. Получен `B055-REVIEWED.txt`: независимый повтор 11 native-сценариев, physical readback, TextEdit/Vim и операторские регрессии. Публикация разрешена только в проверенный private origin; её SHA — отдельно в `E/PUBLISHED.txt`.
- **Контроли:** согласование двух участвующих клиентов, сохранение dirty presenter перед проверкой, отказ по занятому имени, отдельная редакция, выбранные остановки/консервативное восстановление проходят в указанных опытах. Это не один общий PASS замены.
- **Продуктовая функция B055: BLOCKED.** Строгий DoD для обычного общего файла не выполнен; overwrite не включён. Обычный маршрут остаётся отдельной редакцией, B041 — только внутренним managed-документом.

Не сделан вывод о принципиальной невозможности на macOS или любой ФС. Вывод ограничен проверенными вызовами, протоколами, участниками и локальной средой. Ни политика прав, ни production-код, ни исходные пользовательские документы, ни принятая сборка не изменены. Метаданные/права менялись только у новых синтетических fixtures. Документы исследования TextEdit/Vim оставались локальными. Сетевые обращения исследователя — получение документации Apple, проверка GitHub origin и разрешённая публикация исследования. Отдельные операторские B040-прогоны использовали разрешённые синтетические данные для живых AI; их трафик не объявляется отсутствующим.

## Среда, воспроизведение и источники доказательств

- macOS `27.2.1`, build `26B131`, Darwin `27.2.0`, arm64.
- Файловая система синтетических файлов: APFS, локальный Data volume `/System/Volumes/Data`, device `16777233`; проверены `statfs`, `df`, `diskutil`, а не предположено по имени ОС.
- Установленный SDK `27.2`: `/Applications/Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk`.
- Apple clang `21.0.0 (clang-2100.4.1.1)`; финальная native-компиляция `-Wall -Wextra`: exit 0, пустой stderr.
- Реальный GUI-редактор: TextEdit `1.21 (419)`; обычный неучаствующий редактор: системный Vim `9.1`, patches `1–1752`, сборка `Oct 3 2026 17:07:02`, arm64. Vim использован с `-Nu NONE -i NONE -n -es`, без пользовательских настроек/viminfo/swap.

Воспроизведение и GUI-порядок: [spikes/b055-research/README.md](../../spikes/b055-research/README.md).
Команды действительно существуют и выполнены; для повторов нужен **новый** output directory.

Локальный корень доказательств: `/Users/apetrenko/VardoAI-QA-evidence/b055-adG7J8` (ниже `E`).

| Материал | Путь относительно E | Что подтверждает |
|---|---|---|
| TextEdit | `research/gui/events.jsonl`, PNG 01–05, сохранённые TXT | проверку A → настоящую правку/Save B → отказ и отрицательный rename → повторное открытие |
| Финальный native-прогон | `research/native-04/{summary.json,cases.jsonl,native-calls.jsonl,environment.json,build.json}` | 11 свежих именованных сценариев, снимки содержимого/identity/metadata, PID и время событий |
| Дополнительный свежий B012 | `research/b012-fresh/evidence.json` и fixtures | 11 повторно выполненных сценариев; leases, удержанный fd, разрыв имени, четыре SIGKILL/recovery |
| SDK | `research/sdk-final/sdk-index.json`, `research/sdk-final/rename-man.txt` | пути, SHA-256 и номера строк девяти установленных headers; локальный man |
| Apple | `research/apple-references.json` | полученные публичные страницы с URL и временем получения |
| Независимые проверки | `OPERATOR-RESULTS.md`, файлы оператора | не подменяют исследовательскую матрицу; отдельная приёмка ниже |

B012 реально повторён 06.12.2026 в 16:41:45 +07; исходный scratch `~/.hermes/cache/scratch/b012-update-kbn33ql3` скопирован в E для сохранности. Это не переименование исторического отчёта 2 декабря. Финальный B055 native-04 завершён в `2026-12-06T16:49:13.219896+07:00`.

## Реальный TextEdit: новая сохранённая правка между check и replace

1. `16:38:50.182976+07:00`: BASE_CHECK, A, inode `135473681`, SHA-256 `cef252efb9f6dd9fa3d7c1580129fc5eafd4d0779e199340860c3a550f537d8d`.
2. В отдельном окне TextEdit введён новый текст B. Accessibility-ввод сопровождался net-zero клавиатурной правкой, чтобы редактор зарегистрировал изменение; затем выполнен Cmd-S. Не подменяли Save записью B из Python. Признак «Изменено» исчез; независимый disk readback подтвердил B.
3. `16:40:15.084048+07:00`: readback B, inode `135506932`, SHA-256 `546d062f954829f123e28959124a429b07f97a597e44402bfafd162c4c1d5c37`. Изменение inode наблюдалось; конкретный внутренний syscall TextEdit не трассировался.
4. Устаревшая ожидаемая A отклонена исследовательской проверкой; B осталась, C сохранена как `proposed-C.txt`. Реальный `renamex_np(..., RENAME_EXCL)` в занятое имя вернул `-1/EEXIST(17)`, не изменив B и C. Это проверенный отказ, не CAS existing-file.
5. Только затем, как явно отрицательный контроль на том же синтетическом документе, безусловный `os.replace` с устаревшей A заменил имя на C. В `16:40:15.135824+07:00` readback: inode `135507482`, SHA-256 `897d1d12d0012f63934e9ed571ae8b40229051cf21abf28c39c3db6c284cbfe0`. B сохранена исследователем отдельно в `external-B.saved-copy.txt`; это не заслуга API replace.
6. Уже открытое окно после rename ещё показывало B без modified indicator. После закрытия только этого окна и повторного открытия имя показывало C. Это наблюдение конкретного момента, не утверждение, что TextEdit никогда не перечитывает внешние изменения. Несохранённый GUI-буфер конфликтом здесь не проверялся: требование реального редактора закрывает именно **новая сохранённая** внешняя правка между check и replace.

Подписи к подлинным снимкам (PNG без дорисовки содержимого):

| Снимок в `research/gui/` | Подпись и предел доказательства |
|---|---|
| `01-base-in-TextEdit.png` | Открытый синтетический исходник A после BASE_CHECK. |
| `02-real-editor-new-buffer.png` | Новый текст B и «Изменено» в TextEdit; сам по себе снимок ещё не доказывает Save. |
| `03-external-save-before-attempt.png` | B после Cmd-S, до попыток замены; отсутствие «Изменено» дополнено readback. |
| `04-open-buffer-after-unsafe-rename.png` | Уже открытый редактор ещё показывает B, хотя disk readback уже C; нельзя считать скриншот подтверждением физических bytes. |
| `05-reopened-physical-source.png` | Повторное открытие того же `source.txt`: виден отрицательный контроль C. |

GUI сразу передан оператору через `E/GUI-FREE.txt`; дальнейшее исследование не использовало GUI. Не менялись настройки TextEdit и другие документы. Отдельная редакция и спасённые внешние bytes оставлены в evidence.

Снимки 03 и 04 сняты отдельно, но имеют одинаковый PNG SHA: отображаемый буфер не изменился. Это пять захватов с четырьмя различными изображениями, а не пять различных визуальных состояний. Хеши, размеры и readback перечислены в [компактном манифесте](B055_RESEARCH_EVIDENCE.json).

## Проверенные API и матрица результатов

### Согласование и обычные редакторы

| Сценарий | Фактический результат | Допустимый вывод |
|---|---|---|
| Два native editor-like клиента NSFileCoordinator | A проверил базу внутри accessor и остановился на барьере. B запросил доступ, не вошёл за 500 ms наблюдения. A сохранил предложение; B после входа увидел новую версию, вернул REVISION_CONFLICT, его предложение осталось отдельно. | Проходит сотрудничество **обоих** участвующих клиентов. Это два самостоятельных процесса, но не два полноценных GUI-редактора. |
| Dirty NSFilePresenter + WritingForMerging | Настоящие межпроцессные callbacks: RELINQUISH → SAVE_REQUEST → SAVED B → REACQUIRE. Писатель увидел B перед проверкой и отказался применять A. | Проходит протокол синтетического presenter; не приписывается TextEdit и не является блокировкой всех писателей ОС. |
| Vim внутри чужого accessor | После успешной проверки A обычный Vim сохранил `EXTERNAL VIM B`; disk readback B подтверждён до освобождения барьера. Native rename затем опубликовал A. | Координация не остановила этот неучаствующий редактор; последняя последовательная проверка не сделала rename условным. |
| TextEdit, исходник уже открыт | Свежая сохранённая B оказалась между check и rename; physical/name/readback и буфер разошлись в наблюдаемом интервале. | Совместимость с произвольным открытым документом не доказана. |

### Rename, replacement и retained descriptor

Для четырёх вариантов rename внешний процесс сначала заменяет A атомарным save-pattern (stage + `os.replace`) на новый inode B. Исследователь удерживает открытый fd B, затем вызывает кандидат. Ни один вызов не получает expected hash/generation как аргумент.

| Вызов | Результат на APFS | Содержимое/имена после попытки |
|---|---|---|
| ordinary rename | `0` | публичное имя = предложение A; старый fd читает B; имя stage исчезло |
| RENAME_SWAP | `0` | публичное имя = A, stage теперь B, fd читает B; сохранение двух имен не является условной заменой до публикации |
| RENAME_EXCL | `-1`, errno `17` | публичное имя B и stage A неизменны; положительный no-clobber контроль |
| RENAME_SECLUDE | `0` | публичное имя = A даже при открытом fd назначения; fd читает B. Это только данный случай, не полная спецификация SECLUDE |
| NSFileManager replaceItemAtURL | успех | новая A заменила позднюю B; явно сохранённый backup содержит B; API не проверял ожидаемую A |

SDK `sys/stdio.h` содержит `RENAME_SECLUDE`, `SWAP`, `EXCL`, `RESERVED1`, `NOFOLLOW_ANY`, `RESOLVE_BENEATH` и сигнатуры renamex/renameatx. В этих сигнатурах нет expected revision/inode/generation. NOFOLLOW_ANY/RESOLVE_BENEATH — ограничения разрешения путей, а не содержимого; новые live path-security сценарии не выполнялись. RESERVED1 не исследуется как публичное решение. Локальный man описывает SWAP/EXCL и path-resolution flags, но не задаёт более сильную гарантию SECLUDE. Перечень/поиск девяти headers не объявляется доказательством отсутствия любого возможного API во всей ОС.

Свежий B012: обычные file leases вернули EPERM, directory write lease ENOTSUP; прав/entitlements не добавляли. Тот же прогон показал, что capture-original + EXCL publish оставляет интервал ENOENT, а ранее открытый fd может менять уже захваченный inode после проверки. Этот протокол не принят как прозрачная замена общего файла.

### Document revision API: идентичность, изменение, история — разные вещи

Проверены установленные объявления `NSURLGenerationIdentifierKey`, `NSURLDocumentIdentifierKey`, `NSURLFileIdentifierKey`, `NSURLFileContentIdentifierKey`, `ATTR_CMN_GEN_COUNT`, `ATTR_CMN_DOCUMENT_ID`, `NSFileVersion` и replacement API. Kernel attr constants здесь только проверены в SDK; их прямой getattrlist-вызов не заявляется.

В `native-04/document-versions`:

- У нового файла document ID сначала `nil`; после явного `NSFileVersion.addVersion` — `297255`.
- In-place запись B изменила opaque generation (`…02000000` → `…03000000`) и content ID (`135515842` → `135515854`), но file/inode ID остался `135515842`, document ID — `297255`.
- Явно добавленная историческая версия содержала A. Обычная запись B не создала unresolved conflict: фактически `0`, при этом текущие bytes — B. Нулевой список conflict versions нельзя использовать как свидетельство неизменности общего файла.
- Persistent version ID сохранён и разрешён в отдельном процессе. Вызов `NSFileVersion.replaceItemAtURL` восстановил A поверх более новой B, без expected-current-revision параметра. После ещё одного процесса/readback A сохранилась; inode стал `135515857`, document ID остался `297255`.
- B до восстановления отдельно сохранена harness в `external-B.saved-copy.txt`. Автоматическое архивирование каждой сторонней записи API здесь не доказано. История/идентификатор изменения полезны для обнаружения и восстановления, но проверенные restore/replace не являются compare-and-swap назначения.

Неудачные попытки не скрыты: native-01 — ошибка компиляции типа opaque persistentIdentifier, native-02 — декодирование ID до инициализации subsystem вернуло Cocoa `4864`. Исправление исследовательского probe: сначала публичный `otherVersionsOfItemAtURL`, затем unarchive/resolve; без обращения к private class или framework. Native-03 и финальный native-04 завершили все 11 сценариев. Ошибка native-02 и её исходник/контекст остаются в логе задачи; частичные cases сохранены. Не засчитываются как успешные завершённые прогоны.

## Метаданные, права и остановка/восстановление

Физические снимки содержат SHA-256, bytes, device/inode/link count, mode/execute bits, UID/GID, flags, ACL, xattrs и birthtime. Native snapshots дополнительно сохраняют точные birthtime sec/nsec. Чтения ID используют новые NSURL/процессы; cache URL не принимается за свежую ревизию.

- TextEdit сохранил mode `0644` и добавил свои xattrs. Наивный отрицательный rename заменил inode и потерял TextEncoding/часть editor metadata по публичному имени; в ledger есть до/после.
- NSFileManager с `WithoutDeletingBackupItem`, новым stage и синтетическими mode `0750`, ACL, `com.vardo.b055` в финальном native-04 сохранил проверенные поля metadata и B в backup. Это положительный **образец**, не гарантия всех ACL/xattr/flags/resource forks на всех ФС. В native-03 float birthtime слегка различался; из float сравнения не выводится точная гарантия nanoseconds.
- Свежий B012 `cp -p` сохранил проверенные mode/ACL/xattrs, но общий snapshot metadata различался по birthtime. После capture чужой fd изменил bytes, mode на `0700` и xattr, тогда как опубликованная копия осталась `0750`: политика «сохранить права последнего файла» не обеспечена старым снимком.
- Сохранение права записи в каталог не является согласием на замену ресурса. Production authorization, точное согласие, отзыв перед dispatch, context binding и метаданные не перепроектировались и не ослаблялись. Исследование не выдаёт новую реализацию этих gates.
- Будущий replace должен иметь явную проверенную политику поддерживаемых метаданных или отказ **до** эффекта; «потом заметили потерю» неприемлемо. Сейчас при недоказанном DoD — только отдельная редакция.

| Остановка | Фактическое восстановление/сохранность | Ограничение |
|---|---|---|
| EOF отмена после check, до rename | BASE A и отдельное предложение сохранены; новый процесс подтвердил bytes | Это отмена harness, не новый продуктовый cancellation API |
| SIGKILL после check, до rename | BASE A и предложение сохранены, свежий readback | Один выбранный cut |
| B012 SIGKILL после detach, свободное имя | `RESTORED_NO_CLOBBER` через EXCL | До восстановления имя отсутствовало |
| После detach, имя занято новой записью | `UNKNOWN_OCCUPIED_PRESERVED` | Чужая запись, capture и stage сохранены, overwrite/retry нет |
| После publish, до окончательной квитанции | `UNKNOWN_OCCUPIED_PRESERVED` | Новый public file и старый capture сохранены; не объявляется безусловный успех по журналу |
| После detach, capture дополнительно изменён | `UNKNOWN_CHANGED_CAPTURE_PRESERVED` | Изменённые bytes сохранены, автоматического отката нет |

SIGKILL не эквивалентен потере питания. Реальные power-loss, reboot, сетевые/облачные тома, hostile same-uid вмешательство, полный metadata matrix и универсальная защита чужого несохранённого GUI-буфера — **NOT_RUN**. Это явные границы, не скрытые PASS.

## DoD B055 и дальнейшая граница

Сохранённый DoD: «До замены проверены ожидаемая ревизия, конкурирующая запись, метаданные и права; подтверждены отсутствие потери чужой правки, исходы при сбое и восстановление. Без доказательства операция остаётся запрещённой».

| Часть DoD | Статус функции | Основание |
|---|---|---|
| Ожидаемая ревизия и отсутствие потери конкурирующей записи | НЕ ВЫПОЛНЕНО для общего файла | Проверенные check→rename, coordinator+неучастник, replace/restore допускают позднюю запись с последующей подменой имени |
| Уже открытый обычный документ | НЕ ДОКАЗАНО | TextEdit saved race и расхождение буфера/диска; fd продолжает видеть прежний inode |
| Метаданные/права до commit | НЕ ВЫПОЛНЕНО как продуктовый протокол | Есть выборочные контроли и ограничения; сохранение late metadata и полный rights flow не реализованы |
| Сбой и восстановление | ЧАСТИЧНЫЕ исследовательские контроли | Проверены конкретные SIGKILL cuts и UNKNOWN; не power-loss/полный production recovery |
| Разрешение overwrite | ЗАПРЕЩЕНО | Общий DoD не закрыт |

Отдельный явно cooperative-only продукт был бы новым ограниченным контрактом, а не выполнением нынешнего B055. Здесь он не вводится. Следующая разработка требует отдельно предложенного протокола с доказательством требуемой области, а не переименования проходящих контролей в строгую замену.

## Операторские регрессии и приёмка

Оператор принял исследование отдельным `E/B055-REVIEWED.txt`. Исследователь прочитал решение и фактические результаты; эти прогоны не приписываются исследователю. `OPERATOR-RESULTS.md` — промежуточный отчёт, где B040 ещё выполнялся; окончательным решением служит B055-REVIEWED.txt.

| Проверка | Фактический результат и evidence относительно E |
|---|---|
| Независимость исследования | `native-independent.json` — физические hashes final native-04; `native-replayed.json` и `independent-native-replay/summary.json` — отдельный повтор всех 11 native-сценариев. `textedit-independent.json`, `operator-edit.json`, `cooperative/result.json` — дополнительные независимые readback/Vim/coordination. |
| B041 packaged | `b041-readback.json`: PASS, 10 сценариев, 20 кадров, 4 managed-версии; `b041-independent.json`: SQLite integrity `ok`, связи версий/receipts. Синтетические ответы harness не выдаются за AppKit. |
| B041 реальный AppKit | `b041-appkit/report.json`: PASS, настоящее разовое согласие и succeeded receipt, `providerPOST=0`. |
| B040 LM Studio + подписочный Codex | `operator-parity/live-7tdiw1zh/one-pass-live-nYhmXN/verified.json`: `PASS_SUBSCRIPTION_SELECTED_FILES_ONLY`, `REAL_SUBSCRIPTION`, PID 96237; оператор зафиксировал 4 LM POST. `b040-disk.json`: 12 файлов с hashes/receipts. Deny/revoke/cancel — без доставок/записей по операторскому решению. `restartAuthenticated=false` в этом evidence: подписочный login-after-restart здесь не объявляется PASS. |
| QA39 | `qa39-readback.json`: `VERIFIED_CAPTURE_NOT_FULL_QA39`, LM slice — 9 завершённых интерактивных поручений и запуск по расписанию, 17 POST; подписочный путь проверен отдельно. Это не переименовано в новый полный QA39 PASS. |
| QA40 | `qa40-readback.json`: PASS, 2 Run, 4 POST, 2 module dispatch; после restart строки неизменны, активация сброшена, новое согласие проверено. `qa40-controls.json`: 10 tampered-evidence контролей. |
| Полный npm test с QA05 (оператор) | `full-test.log`: 1370 PASS, 0 FAIL/CANCELLED/SKIP. |
| Узкая регрессия Files (исследователь) | `node --test tests/files.test.mjs`: 14 PASS, 0 FAIL/SKIP; `research/files-unit.log`. Включает unchanged fail-closed replacement и сохранность metadata при отказе. |
| Проверка артефактов | `research/verification.json`; команда `python3 spikes/b055-research/verify.py E NEW_OUTPUT_JSON` сверяет физические hashes, исходники probe, число/состав cases, GUI ledger, неизменность DoD/других backlog и package ASAR. Проверена byte-identical копия 30 B012 файлов. |

Операторские packaged-прогоны привязаны к ASAR `bfe4a1a5b8dcb70f5ab1c1502a40de3905430941654c355296d4bb8a0096b8e0`; исследователь повторно сверил SHA копии пакета из `identity.json`. Новый пакет не собирался. PASS этих регрессий не закрывает B055 overwrite. Разрешение на scoped commit/push находится в B055-REVIEWED.txt; результат SHA/remote/private/default — в PUBLISHED.txt после публикации, а не выводится из разрешения.

## Публичные источники Apple и область интерпретации

Получены 06.12.2026; installed SDK — основной источник точных доступных объявлений данного toolchain.

1. [NSFileCoordinator](https://developer.apple.com/documentation/foundation/nsfilecoordinator) — межпроцессное согласование с зарегистрированными presenters.
2. [NSFilePresenter](https://developer.apple.com/documentation/foundation/nsfilepresenter) — callbacks, очередь, relinquish/save. Не трактуем уведомления как mandatory exclusion. Overview и установленный header по-разному описывают уведомления от низкоуровневых изменений; header явно предупреждает о программах без coordination. Это не меняет наблюдаемый контрпример Vim.
3. [The Role of File Coordinators and Presenters](https://developer.apple.com/library/archive/documentation/FileManagement/Conceptual/FileSystemProgrammingGuide/FileCoordinators/FileCoordinators.html) — интеграция NSDocument, presenters и координации; архивный guide, не live-тест текущего TextEdit.
4. [NSFileVersion](https://developer.apple.com/documentation/foundation/nsfileversion) — история/версии. Сигнатуры add/resolve/replace и URL revision keys проверены дополнительно в установленном SDK.
5. Локальные `sys/stdio.h`, `sys/attr.h`, `sys/fcntl.h`, Foundation `NSFileCoordinator.h`, `NSFilePresenter.h`, `NSFileManager.h`, `NSFileVersion.h`, `NSURL.h`, AppKit `NSDocument.h`; SHA и строки в `sdk-index.json`. Локальный `man 2 renamex_np` сохранён целиком в evidence, не выдан за remote документацию текущего ядра.

Ни документация, ни один удачный контроль не заменяют фактический DoD; выводы о live-поведении основаны на named cases и физических readbacks выше.
