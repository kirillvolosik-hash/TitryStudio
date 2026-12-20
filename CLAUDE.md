# Титры — KIRXSHA (TitryStudio)

Отдельная программа для Windows (и Мака) со стилем «Титры» из студии монтажа Кирилла
(`kirillvolosik-hash/VideoEditor`). Кирилл раздаёт её друзьям; обновления у них ставятся сами.
Песня (+ текст) → слова по времени → ролик mp4. Без Python, без Claude, без входа куда-либо.

## Правила (от Кирилла)
- Пиши по-русски, на «ты», коротко, простыми словами. В конце: что сделано, что проверено, что ему делать.
- Коммит и push на GitHub — **только когда он попросит**. Выпуск версии = push в main с новой версией: тоже только по его просьбе.
- **Ничего не удалять без его «да»** (даже временное). Скачивать файлы по ссылкам — только после «да» (назвать источник и размер).
- Токены, пароли, `.env` — не в git и не в чат.
- Кирилл пользуется только сайтом claude.ai — терминала у него нет. Всё, что надо сделать на его стороне, — кнопками на GitHub.

## Как устроено
- `electron/main.mjs` — окно; поднимает сервер отдельным процессом (`utilityProcess`), раз в запуск
  проверяет обновления (electron-updater, GitHub Releases этого репозитория).
- `server/server.mjs` — тот же API, что в студии: загрузка, `/api/lyrics`, `/api/render`, `/api/autopics`, `/api/cutout`.
  Пути: `TITRY_DATA` (userData), `TITRY_OUT` (Видео/Титры), `TITRY_RES` (ресурсы собранного приложения).
- `engine/` — распознавание без Python: `separate.mjs` (голос от бита, UVR MDX-Net на onnxruntime-node,
  своё БПФ в `fft.mjs`), `whisper.mjs` (whisper.cpp `whisper-cli`), `lyrics.mjs` (порт `lyrics.py`:
  фразы, окна по ~28 с, выравнивание по тексту), `audio.mjs` (ffmpeg из Remotion — выход только wav!).
- `server/models.mjs` — модели качаются при первом распознавании: сначала выпуск `models-v1` этого
  репозитория, потом исходные сайты; докачка, sha256. `server/net.mjs` — загрузки через сеть Electron.
- `server/cutout.mjs` — статуя отдельно от фона для «Психеи» (IS-Net/rembg на onnxruntime + sharp) вместо macOS-движка.
- `app/` и `remotion/` — **копия из VideoEditor** + флаг `app/flavor.ts` (`TITRY_APP = true`): прячет
  стили, кроме «Титров», клипы/эффекты/Claude, подстиль «Перевод» (нужен Claude).
- `remotion/compatFonts.ts` (делает `scripts/gen-compat-fonts.py`) — на Windows шрифтов Мака нет: под их
  именами регистрируются свободные похожие (Inter вместо Helvetica Neue, Montserrat вместо Avenir…).

## Подвохи (уже наступали)
- onnxruntime внутри Electron падает (SIGTRAP) со второго прогона, если включён общий запас памяти —
  в сессиях всегда `enableCpuMemArena: false, enableMemPattern: false`.
- whisper.cpp: `-dtw` терял первую фразу — без DTW. На Windows пути к файлам для `whisper-cli`
  относительные от `TITRY_DATA` и латиницей (русские буквы в пути он не откроет).
- ffmpeg из Remotion умеет на выходе только wav (pcm_s16le) — не просить f32le/mp4-ремукс.
- Рендер на Windows: Chrome Headless Shell в `resources/chrome`, компоновщик в `app.asar.unpacked`.
- Библиотеки Visual C++ кладутся рядом с `TitryStudio.exe` (`vendor/vcredist`), сервер получает этот путь в PATH.

## Как добавить новый стиль (подстиль «Титров»)
1. Сделать его в студии (VideoEditor) как обычно: файл в `remotion/`, запись в `TITRY_SUBS`
   (`app/editStyles.ts`), ветка по `lyricsSub`.
2. Скопировать сюда изменённые файлы из `app/` и `remotion/` (не затирая `app/flavor.ts` и правки под
   флагом `TITRY_APP`; сравнить `git diff`). Новые шрифты Мака — добавить замену в `scripts/gen-compat-fonts.py`.
3. Проверить: `npx tsc --noEmit`, `npm run build`, `npx electron-builder --linux dir` и
   `node test/e2e.cjs release/linux-unpacked/TitryStudio --no-sandbox` (под `xvfb-run`).
4. Выпустить обновление (ниже) — у друзей появится само.

## Как выпустить обновление
1. Поднять `version` в `package.json` (1.0.0 → 1.0.1; новый стиль — 1.1.0), написать раздел в `CHANGELOG.md`.
2. Коммит и push в `main` (только с разрешения Кирилла). Теги не нужны (из облачной сессии их и не отправить):
   выпуск собирается сам, если выпуска `v<версия>` ещё нет. Правки без смены версии выпуск не запускают.
3. GitHub Actions (`.github/workflows/release.yml`) соберёт установщик Windows (и Мак), прогонит
   проверку целиком на Windows (песня → слова → ролик) и выложит выпуск. Если проверка упала — выпуска не будет.
4. Программы друзей найдут новую версию при следующем запуске.

## Локально (в облачной сессии)
- `npm ci`; whisper.cpp собрать в `vendor/whisper` (cmake `-DGGML_BACKEND_DL=ON -DGGML_CPU_ALL_VARIANTS=ON -DGGML_NATIVE=OFF -DBUILD_SHARED_LIBS=ON`).
- Браузер: `node scripts/fetch-chrome.mjs` (если remotion.media недоступен — ссылка на Chrome Headless Shell из Playwright в `vendor/chrome`).
- `npm run dev` — сервер с окном на http://127.0.0.1:4400 (данные в `.data/`).
