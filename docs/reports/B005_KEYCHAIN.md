# B005 — Keychain между двумя packaged ad-hoc сборками

**2 декабря 2026. Итог: PASS только для синтетического probe; общий B005 остаётся PARTIAL.** Независимый прогон на реальном Mac выполнил создание ciphertext в A, расшифровку после перезапуска A и расшифровку того же файла в отдельно упакованной B. Прежний timeout не воспроизведён, но первый Keychain-вызов B занял **13 716 мс**. Это не доказательство надёжного unattended обновления приложения.

## Проверенная область

- Исходная ревизия: `dc9e709f12099b909f5f7dc7cac72070e296194f`. Параллельные изменения других задач не включены в минимальный probe.
- Реальные macOS 27.2.1 / 26B131, arm64, Electron 45.6.0; не mock и не development executable.
- Два отдельных результата `@electron/packager`: версии A `0.1.0`, B `0.1.1`. В обоих `CFBundleIdentifier=local.vardoai.desktop`, `CFBundleName=VardoAI`, executable `VardoAI`. `dist/` не читался для упаковки и не изменялся этим probe.
- Для безопасности `productName` и `app.setName()` одинаково заданы уникальным синтетическим именем: `VardoAI B005 dff56e21-7a18-4f57-95d9-cd98aa24bd98`. Сохраняется bundle identity VardoAI, но **не** production service `VardoAI Safe Storage`.
- Отдельное чтение только metadata подтвердило реальную запись в `login.keychain-db`: service `VardoAI B005 dff56e21-7a18-4f57-95d9-cd98aa24bd98 Safe Storage`, account `VardoAI B005 dff56e21-7a18-4f57-95d9-cd98aa24bd98 Key`; creation time `20261202065823Z`. Ни `security -w`, ни `security -g` не использовались; ключ не выводился.
- Только фиксированный plaintext `vardo-b005-synthetic-only-not-a-user-secret`. Чужие ciphertext и пользовательские секреты не использовались. Для диагностики выполнен один metadata-only запрос существующего service `VardoAI Safe Storage`, без чтения password/data; он не изменён.

## Подписи и фактическая identity

`security find-identity -v -p codesigning`: `0 valid identities found`.
Для обеих сборок `codesign --verify --deep --strict` завершился с exit 0; `Signature=adhoc`, `flags=0x2(adhoc)`, `TeamIdentifier=not set`.

| Сборка | Identifier | CDHash | Designated requirement |
|---|---|---|---|
| A | `local.vardoai.desktop` | `a8798e2001cdf28003b914e00e1100a7b5b725c7` | `cdhash H"a8798e2001cdf28003b914e00e1100a7b5b725c7"` |
| B | `local.vardoai.desktop` | `2f9b5e962bb841d41793a79ccab2b933d50a3d10` | `cdhash H"2f9b5e962bb841d41793a79ccab2b933d50a3d10"` |

Это действительно разные CodeDirectory/DR, а не две ссылки на один executable. Полный stdout/stderr подписи и отдельное повторное чтение identity сохранены в evidence.

## Состояние и точные операции

Один и тот же профиль на всех трёх запусках:

```text
/Users/apetrenko/.hermes/cache/scratch/vardo-b005-keychain-3MJRBN/profile
```

A записывает `profile/synthetic.ciphertext` через `wx` и `fsync`; A-restart/B-rebuild открывают его только для чтения и **не вызывают encryptString**. До A файла нет. После A и до/после каждого последующего запуска: **51 байт**, SHA-256:

```text
21a58c779834992c4af567d2e23aabec595106f42945c6b8ea0cc807d61de1fd
```

Каждый шаг имеет fsync-backed JSONL `before` и `after` (либо `error`); `safeStorage` getter логируется отдельно от первого native-вызова. Время ниже — UTC 2 декабря 2026, без округления длительности операции.

| Операция | A-create, PID 81540 | A-restart, PID 81549 | B-rebuild, PID 81571 |
|---|---|---|---|
| `electron.safeStorage getter` | 06:58:23.871 → .875; 4 мс | 06:58:24.148 → .152; 4 мс | 06:58:28.007 → .011; 4 мс |
| `safeStorage.isEncryptionAvailable()` | 06:58:23.880 → .902; true, 22 мс | 06:58:24.156 → .166; true, 10 мс | **06:58:28.015 → 06:58:41.731; true, 13 716 мс** |
| `safeStorage.encryptString(fixed synthetic)` | 06:58:23.906 → .909; 51 байт, 3 мс | NOT_CALLED | NOT_CALLED |
| `persist ciphertext exclusive+fsync` | 06:58:23.912 → .922; 10 мс | NOT_CALLED | NOT_CALLED |
| `read persisted synthetic ciphertext` | 06:58:23.926 → .929; 3 мс | 06:58:24.170 → .174; 4 мс | 06:58:41.736 → .740; 4 мс |
| `safeStorage.decryptString(persisted ciphertext)` | 06:58:23.934 → .937; matches=true, 3 мс | 06:58:24.178 → .182; matches=true, 4 мс | 06:58:41.744 → .748; matches=true, 4 мс |
| Последнее событие | 06:58:23.940 `probe.complete/after`, matches=true | 06:58:24.186 `probe.complete/after`, matches=true | 06:58:41.751 `probe.complete/after`, matches=true |
| Исход процесса | exit 0, без signal/timeout | exit 0, без signal/timeout | exit 0, без signal/timeout |

Таким образом, задержка локализована **внутри `isEncryptionAvailable()`**, не в getter, чтении ciphertext или собственно decrypt. Почему системный вызов ждал, не установлено; отсутствие stack sample не позволяет приписать ожидание конкретному Security.framework API или prompt.

## Ограничения и непроверенное

- Probe — минимальный отдельный packaged host, не полный desktop host из `dist`. Bundle id совпадает, Keychain namespace намеренно отличается. Результат нельзя переносить на существующий production Keychain item/его ACL или на все обновления VardoAI.
- На каждый subprocess установлен внешний deadline 20 с; затем SIGTERM группе и SIGKILL через 2 с. Внутренний JS-таймер не используется для прерывания синхронного native API. Запросы metadata/codesign имеют отдельный предел 15 с. В этом прогоне timeout/kill ветка **не сработала и не проверена искусственным зависанием**.
- Не было UI-автоматизации разрешений, нажатий в системных диалогах, изменения Keychain ACL, partition list, trust settings, Gatekeeper или другой security policy. Видимость/отсутствие системного prompt не наблюдалась инструментально; ручное вмешательство извне не подтверждалось. Не заявляется «без prompt».
- stderr содержит deprecation предупреждения всех использованных синхронных safeStorage API. Async API не проверялись и не подменяют проверку текущего sync smoke.
- Developer ID, стабильная team-based designated requirement, notarization, locked Keychain, другой пользователь/Mac, reboot/login, damaged ciphertext и production credential lifecycle — NOT_RUN.
- Синтетические Keychain items двух прогонов оставлены на месте; это не пользовательские credentials. Их автоматическое удаление или изменение access settings не выполнялось.

## Evidence и воспроизведение

```sh
node --check probes/keychain/main.cjs
node --check probes/keychain/run.mjs
node probes/keychain/run.mjs
node probes/keychain/verify.mjs
```

`run.mjs` создаёт новые отдельные пакеты только в `~/.hermes/cache/scratch`, новый синтетический namespace и один профиль на пару сборок. Каждый повтор создаёт новый Keychain item. Возможный системный prompt оставляется пользователю; автоматического ответа нет. Не запускайте повтор без необходимости.

Основные доказательства:

- [`result.json`](../../probes/keychain/evidence/result.json): package paths, argv, identity, codesign, stdout/stderr, события и состояния до/после.
- [`A-create.jsonl`](../../probes/keychain/evidence/A-create.jsonl), [`A-restart.jsonl`](../../probes/keychain/evidence/A-restart.jsonl), [`B-rebuild.jsonl`](../../probes/keychain/evidence/B-rebuild.jsonl): отдельные сохранённые события.
- [`synthetic.ciphertext`](../../probes/keychain/evidence/synthetic.ciphertext): точный синтетический blob из профиля, без ключа.
- [`verification.json`](../../probes/keychain/evidence/verification.json): **47 выполненных утверждений**, повторная проверка обеих подписей/DR, идентичность профиля, события, неизменность blob и корректный metadata-only read-back namespace.

### Диагностические поправки без переписывания истории

Первый rehearsal (06:56:51–06:57:16 UTC) тоже завершил все три шага; B провела 15 743 мс в `isEncryptionAvailable()`. Исходные файлы сохранены в [`initial-evidence`](../../probes/keychain/initial-evidence/result.json). Он ошибочно использовал системный `TMPDIR`; runner исправлен, основной прогон выше заново выполнен в требуемом Hermes scratch. Старый staging удалён, исторические пути в raw evidence не подменены.

В основном raw `result.json` также сохранены три неудачных **metadata** запроса с ошибочно предположенным account без суффикса `Key` (exit 44). Это не ошибка encrypt/decrypt и не доказательство отсутствия item. Диагностика service-only выявила фактический account с ` Key`; исправленный запрос выполнен повторно в verifier, exit 0, и сохранён в `verification.json`. В runner исправлен именно metadata-запрос; сам packaged probe после успешного прогона не менялся.
