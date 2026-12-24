// Сервер приложения «Титры»: окно, загрузка файлов, распознавание слов и рендер в mp4.
// Это урезанный server.mjs студии: без танцев, плавности, помощника и Claude. Распознавание —
// engine/ (whisper.cpp + отделение голоса на ONNX), работает на Windows и Маке без Python.
//
// Запускается из Electron (electron/main.mjs) отдельным процессом. Папки — из переменных среды:
//   TITRY_DATA — данные пользователя (файлы, кеш, модели), TITRY_OUT — куда класть готовые ролики,
//   TITRY_RES  — ресурсы приложения (ui, remotion-bundle, bin/whisper, chrome).
// Без них (разработка: `npm run dev`) всё берётся из папки проекта.
import express from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { createAutoPics } from "./autopics.mjs";
import { createWater } from "./water.mjs";
import { createCutout } from "./cutout.mjs";
import { createModels } from "./models.mjs";
import { recognize } from "../engine/lyrics.mjs";
import { createWebAuth, createQueue, startCleanup } from "./web.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEV = !process.env.TITRY_RES;
const RES = process.env.TITRY_RES || ROOT;
const DATA = process.env.TITRY_DATA || path.join(ROOT, ".data");
const MEDIA = path.join(DATA, "media");
const CACHE = path.join(DATA, ".cache");
for (const d of [MEDIA, CACHE]) fs.mkdirSync(d, { recursive: true });
// Папка для роликов (Видео/Титры). Если туда нельзя писать (защита папок Windows, OneDrive) —
// кладём в данные приложения, а не падаем
const OUT = (() => {
  const want = process.env.TITRY_OUT || path.join(DATA, "out");
  try {
    fs.mkdirSync(want, { recursive: true });
    fs.accessSync(want, fs.constants.W_OK);
    return want;
  } catch (e) {
    console.error(`нельзя писать в ${want}: ${e.message} — ролики будут в папке приложения`);
    const alt = path.join(DATA, "out");
    fs.mkdirSync(alt, { recursive: true });
    return alt;
  }
})();
// Неожиданная ошибка в фоне не должна ронять всё приложение: пишем в журнал и работаем дальше
process.on("uncaughtException", (e) => console.error("ошибка:", e?.stack ?? e));
process.on("unhandledRejection", (e) => console.error("ошибка (promise):", e?.stack ?? e));
const EXE = process.platform === "win32" ? ".exe" : "";
// Режим сайта (сервер в интернете, заходят с телефонов): вход по коду, очередь, уборка старого.
// TITRY_WEB=1, TITRY_CODES — коды-приглашения через запятую, HOST/PORT — где слушать.
const WEB = process.env.TITRY_WEB === "1";

// ---- Программы внутри приложения ----
// ffmpeg и компоновщик Remotion лежат в пакете @remotion/compositor-<система>; в собранном
// приложении он распакован рядом с app.asar (app.asar.unpacked)
const require = createRequire(import.meta.url);
const COMPOSITOR = (() => {
  const plat = {
    "win32-x64": "win32-x64-msvc",
    "darwin-arm64": "darwin-arm64",
    "darwin-x64": "darwin-x64",
    "linux-x64": "linux-x64-gnu",
    "linux-arm64": "linux-arm64-gnu",
  }[`${process.platform}-${process.arch}`];
  try {
    const dir = path.dirname(require.resolve(`@remotion/compositor-${plat}/package.json`));
    return dir.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
  } catch {
    return null;
  }
})();
const FFMPEG = process.env.TITRY_FFMPEG || (COMPOSITOR ? path.join(COMPOSITOR, `ffmpeg${EXE}`) : "ffmpeg");
const WHISPER = process.env.TITRY_WHISPER || path.join(RES, "bin", "whisper", `whisper-cli${EXE}`);
// браузер для рендера (Chrome Headless Shell) — кладём в приложение при сборке (scripts/fetch-chrome.mjs)
const CHROME = (() => {
  const dir = path.join(RES, DEV ? "vendor/chrome" : "chrome");
  if (!fs.existsSync(dir)) return null;
  const find = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory() || (e.isSymbolicLink() && fs.statSync(p, { throwIfNoEntry: false })?.isDirectory())) {
        const r = find(p);
        if (r) return r;
      } else if (e.name === `chrome-headless-shell${EXE}`) return p;
    }
    return null;
  };
  return find(dir);
})();
// ffmpeg на Маке/Linux ищет свои библиотеки рядом
const ffEnv = COMPOSITOR
  ? { ...process.env, DYLD_LIBRARY_PATH: COMPOSITOR, LD_LIBRARY_PATH: [COMPOSITOR, process.env.LD_LIBRARY_PATH].filter(Boolean).join(path.delimiter) }
  : process.env;
process.env.LD_LIBRARY_PATH = ffEnv.LD_LIBRARY_PATH ?? process.env.LD_LIBRARY_PATH;
process.env.DYLD_LIBRARY_PATH = ffEnv.DYLD_LIBRARY_PATH ?? process.env.DYLD_LIBRARY_PATH;

const models = createModels(path.join(DATA, "models"));
const webAuth = createWebAuth({ DATA, codes: process.env.TITRY_CODES, admin: process.env.TITRY_ADMIN });
// одна тяжёлая задача за раз: на сервере их ставят несколько человек
const renderQueue = createQueue(WEB ? 1 : 2);
const lyricsQueue = createQueue(1);
if (WEB) startCleanup([MEDIA, OUT, path.join(CACHE, "lyrics")], 3 * 24 * 3600 * 1000);

// Сообщение окну приложения (Electron): открыть папку и т.п. Без Electron — сами.
const tellApp = (msg) => {
  if (process.parentPort) process.parentPort.postMessage(msg);
  else if (msg.type === "open") execFile(process.platform === "win32" ? "explorer" : process.platform === "darwin" ? "open" : "xdg-open", [msg.path]);
};

const app = express();
app.set("trust proxy", true);
app.use(express.json({ limit: "5mb" }));
if (WEB) app.use(webAuth.middleware);
app.post("/api/login", (req, res) => webAuth.login(req, res));
app.get("/api/me", (req, res) => res.json({ web: WEB, ok: !WEB || webAuth.ok(req) }));
// занят ли сервер (рендер, распознавание) — обновление на сервере ждёт, пока освободится
app.get("/api/health", (_req, res) => res.json({ ok: true, busy: renderQueue.busy() + lyricsQueue.busy() }));
// Страница Кирилла: коды для друзей (выдать, забрать) — без терминала, с телефона
app.get("/api/admin", (req, res) => (WEB ? webAuth.adminApi(req, res) : res.status(404).end()));
app.post("/api/admin", (req, res) => (WEB ? webAuth.adminApi(req, res) : res.status(404).end()));
app.get("/admin", (_req, res) => (WEB ? res.sendFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "admin.html")) : res.status(404).end()));
// Рендер открывает файлы с другого адреса — разрешаем (сервер слушает только этот компьютер)
app.use(
  "/media",
  (_req, res, next) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
    next();
  },
  express.static(MEDIA),
);
app.use("/out", express.static(OUT));

const upload = multer({
  storage: multer.diskStorage({
    destination: MEDIA,
    filename: (_req, file, cb) => {
      // Имена с кириллицей приходят в latin1 — переводим обратно
      const original = Buffer.from(file.originalname, "latin1").toString("utf8");
      const ext = path.extname(original).toLowerCase();
      const base = path
        .basename(original, path.extname(original))
        .replace(/[^\p{L}\p{N}_-]+/gu, "_")
        .slice(0, 60);
      cb(null, `${Date.now()}-${WEB ? randomBytes(4).toString("hex") + "-" : ""}${base || "file"}${ext}`);
    },
  }),
  limits: { fileSize: WEB ? 300 * 1024 ** 2 : 4 * 1024 ** 3 },
});
app.post("/api/upload", upload.single("file"), (req, res) => {
  res.json({ url: `/media/${encodeURIComponent(req.file.filename)}` });
});

// Картинки для фона подстилей «Титров» — приложение находит само (Wikimedia Commons)
const cutout = createCutout({ DATA, MEDIA, models });
const autoPics = createAutoPics(DATA, MEDIA, cutout);
app.post("/api/cutout", async (req, res) => {
  try {
    res.json((await cutout(String(req.body?.url ?? ""))) ?? {});
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
app.post("/api/autopics", async (req, res) => {
  try {
    const { sub, count = 6, exclude = [] } = req.body ?? {};
    res.json({ pics: await autoPics(String(sub), Math.min(12, Math.max(1, Number(count) || 6)), exclude) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Концовка «Силуэта»: кусок трека, который в конце уходит под воду (water.mjs)
const water = createWater({ media: MEDIA, ffmpeg: FFMPEG, env: ffEnv });
app.post("/api/water", async (req, res) => {
  try {
    res.json({ url: await water(req.body ?? {}) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---- Рендер ----
// Ролик собран заранее (npm run build:remotion → remotion-bundle); в разработке собираем сами
const BUNDLE = path.join(RES, DEV ? "dist/remotion-bundle" : "remotion-bundle");
let bundlePromise = null;
const getBundle = () =>
  (bundlePromise ??= (async () => {
    if (fs.existsSync(path.join(BUNDLE, "index.html"))) return BUNDLE;
    const { bundle } = await import("@remotion/bundler");
    return bundle({ entryPoint: path.join(ROOT, "remotion/index.ts") });
  })().catch((e) => {
    bundlePromise = null;
    throw e;
  }));

const jobs = new Map();
let PORT = 0;
const renderOpts = () => ({
  ...(CHROME ? { browserExecutable: CHROME } : {}),
  ...(COMPOSITOR && !DEV ? { binariesDirectory: COMPOSITOR } : {}),
});

// Сколько кадров рисуем сразу. Remotion сам берёт половину ядер; берём все, кроме двух, — чтобы компьютером можно было пользоваться.
// Каждый поток ест память (~1,5 ГБ с запасом), поэтому на маленькой памяти потоков меньше. На сайте (WEB) — как было
const renderThreads = () => {
  if (WEB) return null;
  const cores = os.cpus().length;
  const usual = Math.round(Math.min(8, Math.max(1, cores / 2)));
  return Math.max(usual, Math.min(cores - 2, Math.floor(os.totalmem() / 1024 ** 3 / 1.5), 10));
};

app.post("/api/render", (req, res) => {
  const id = Date.now().toString(36);
  const props = req.body.props ?? req.body;
  const o = req.body.options ?? {};
  const RES_ = [720, 1080, 1440, 2160];
  const FPSES = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];
  const opts = {
    resolution: RES_.includes(o.resolution) ? o.resolution : 1080,
    codec: o.codec === "h265" ? "h265" : "h264",
    fps: FPSES.includes(o.fps) ? o.fps : 30,
    kbps: o.bitrateMode === "custom" && Number(o.bitrateKbps) >= 500 ? Math.min(200000, Math.round(Number(o.bitrateKbps))) : null,
  };
  const origin = `http://127.0.0.1:${PORT}`;
  // рендер берёт файлы с этого же сервера — со служебным ключом, без входа
  const abs = (u) => (u && u.startsWith("/") ? origin + u + (WEB ? `${u.includes("?") ? "&" : "?"}k=${webAuth.internal}` : "") : u);
  const inputProps = {
    ...props,
    fps: opts.fps,
    audioSrc: abs(props.audioSrc),
    segments: (props.segments ?? []).map((s) => ({ ...s, src: abs(s.src) })),
    plate: props.plate ? { ...props.plate, cover: abs(props.plate.cover) } : null,
    lyrics: props.lyrics
      ? { ...props.lyrics, pics: (props.lyrics.pics ?? []).map((p) => ({ ...p, src: abs(p.src), cut: p.cut ? abs(p.cut) : p.cut })) }
      : props.lyrics,
  };
  const d = new Date();
  const two = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`;
  const file = `Titry-${stamp}${WEB ? "-" + randomBytes(4).toString("hex") : ""}.mp4`;
  const job = { status: "Готовлю…", progress: 0, url: null, error: null };
  jobs.set(id, job);

  renderQueue(job, async () => {
    job.status = "Готовлю…";
    // концовка: звук под водой считаем здесь же, если окно не успело
    if (props.lyrics?.outro && props.audioSrc) {
      const len = Number(props.lyrics.outro.len);
      try {
        inputProps.lyrics.outro = { ...props.lyrics.outro, audio: abs(await water({ url: props.audioSrc, start: props.audioStart, main: props.duration - len, len })) };
      } catch (e) {
        console.error("Звук под водой:", e.message);
        inputProps.lyrics.outro = { ...props.lyrics.outro, audio: undefined };
      }
    }
    const serveUrl = await getBundle();
    // «Мокрое стекло» рисуется видеокартой (WebGL) — без этого флага браузер рендера её не даёт
    const chromiumOptions = props.lyrics?.glass ? { gl: "angle" } : {};
    const composition = await selectComposition({ serveUrl, id: "BeatVideo", inputProps, chromiumOptions, ...renderOpts() });
    job.status = "Рендерю…";
    await renderMedia({
      composition,
      serveUrl,
      codec: opts.codec,
      scale: opts.resolution / 1080,
      ...(opts.kbps
        ? { videoBitrate: `${opts.kbps}k`, encodingMaxRate: `${Math.round(opts.kbps * 0.94)}k`, encodingBufferSize: `${opts.kbps * 2}k` }
        : {}),
      outputLocation: path.join(OUT, file),
      inputProps,
      chromiumOptions,
      concurrency: renderThreads(),
      ...renderOpts(),
      onProgress: ({ progress }) => {
        job.progress = progress;
      },
    });
    // HEVC в mp4: метка hvc1, без неё QuickTime/Safari и часть телефонов не играют файл
    if (opts.codec === "h265") {
      // (ffmpeg в пакете Remotion урезан и может не уметь mp4 на выход — тогда оставляем как есть)
      job.status = "Доделываю файл…";
      const tmp = path.join(OUT, `.tmp-${file}`);
      const ok = await new Promise((resolve) =>
        execFile(
          FFMPEG,
          ["-v", "error", "-i", path.join(OUT, file), "-c", "copy", "-tag:v", "hvc1", "-movflags", "+faststart", "-f", "mp4", "-y", tmp],
          { env: ffEnv, windowsHide: true },
          (err) => resolve(!err),
        ),
      );
      if (ok) fs.renameSync(tmp, path.join(OUT, file));
      else fs.rmSync(tmp, { force: true });
    }
    job.status = "Готово";
    job.progress = 1;
    job.url = `/out/${file}`;
    job.file = path.join(OUT, file);
  }).catch((e) => {
    console.error(e);
    job.status = "Ошибка";
    job.error = String(e?.message ?? e).slice(0, 600);
  });

  res.json({ id });
});

app.get("/api/render/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: "Нет такой задачи" });
  res.json(job.waiting ? { ...job, status: `В очереди: перед тобой ${job.waiting}` } : job);
});

// ---- Текст вокала ----
// Распознаём трек один раз, ответ лежит в .cache/lyrics. Окно спрашивает раз в пару секунд.
const LYR = path.join(CACHE, "lyrics");
fs.mkdirSync(LYR, { recursive: true });
const lyricJobs = new Map();
const lyricEmpty = new Set(); // слова уже искали в этом запуске, и их правда нет
const NEED = ["whisper", "vocal"];
const pct = (p) => `${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`;

app.post("/api/lyrics", (req, res) => {
  const url = String(req.body?.url ?? "");
  const text = String(req.body?.text ?? "").trim().slice(0, 20000);
  const name = decodeURIComponent(url.replace(/^\/media\//, ""));
  const src = path.join(MEDIA, name);
  if (!url.startsWith("/media/") || name.includes("/") || name.includes("\\") || !fs.existsSync(src))
    return res.status(400).json({ status: "error", error: "Нет такого трека" });
  const key = text ? createHash("sha1").update(text).digest("hex").slice(0, 10) : "auto";
  const json = path.join(LYR, `${name}.${key}.app1.json`);
  const id = `${name}.${key}`;
  // «0 слов» навсегда не запоминаем: за один запуск программы пробуем ещё раз
  if (fs.existsSync(json)) {
    const saved = JSON.parse(fs.readFileSync(json, "utf8"));
    if (saved.words?.length || lyricEmpty.has(id)) return res.json({ status: "ready", ...saved });
  }
  const job = lyricJobs.get(id);
  if (job?.status === "error") lyricJobs.delete(id); // ошибку показываем один раз, следующий запрос пробует заново
  if (job) {
    job.seen = Date.now();
    if (job.waiting) job.text = `В очереди: перед тобой ${job.waiting}`;
    else if (job.stage === "models") {
      const sh = models.share(NEED);
      job.text = `Скачиваю модели для распознавания (один раз, ${models.sizeMb(NEED)} МБ): ${pct(sh ?? 1)}`;
    } else if (job.stage === "voice") job.text = `Отделяю голос от бита: ${pct(job.p ?? 0)}`;
    else if (job.stage === "words") {
      // Whisper сообщает прогресс кусками по 30 с — показываем ещё и сколько уже идёт
      const sec = Math.round((Date.now() - (job.since ?? Date.now())) / 1000);
      job.text = `Распознаю слова: ${pct(job.p ?? 0)} · идёт ${sec} с`;
    }
    return res.json(job);
  }
  const next = { status: "working", stage: "models", text: "Готовлю распознавание…", error: null, seen: Date.now() };
  lyricJobs.set(id, next);
  lyricsQueue(next, async () => {
    // окно ушло (закрыли страницу, поменяли текст) — пока ждали очереди, не тратим на него сервер
    if (WEB && Date.now() - next.seen > 30000) return void lyricJobs.delete(id);
    next.text = "Готовлю распознавание…";
    if (!fs.existsSync(WHISPER)) throw new Error("в приложении нет распознавателя (whisper-cli) — переустанови приложение");
    const [whisperModel, vocalModel] = await Promise.all(NEED.map((n) => models.ensure(n)));
    next.stage = "voice";
    next.text = "Отделяю голос от бита…";
    const r = await recognize({
      ffmpeg: FFMPEG,
      whisperBin: WHISPER,
      whisperModel,
      vocalModel,
      src,
      text,
      cacheDir: LYR,
      cwd: DATA,
      onStage: (stage, p) => {
        if (next.stage !== stage) next.since = Date.now();
        next.stage = stage;
        next.p = p;
      },
    });
    fs.writeFileSync(json + ".tmp", JSON.stringify(r));
    fs.renameSync(json + ".tmp", json);
    lyricEmpty.add(id);
    lyricJobs.delete(id);
  }).catch((e) => {
    console.error(e);
    next.status = "error";
    next.error = String(e?.message ?? e).slice(-300);
  });
  res.json(next);
});

app.post("/api/open-out", (req, res) => {
  if (WEB) return res.json({ ok: false });
  tellApp({ type: "open", path: OUT, file: req.body?.file ? path.join(OUT, path.basename(String(req.body.file))) : null });
  res.json({ ok: true });
});
app.get("/api/app-info", (_req, res) => res.json({ out: WEB ? null : OUT, web: WEB, platform: process.platform, version: process.env.TITRY_VERSION || "dev" }));

// ---- Окно ----
if (DEV && !fs.existsSync(path.join(RES, "dist/ui/index.html"))) {
  const { createServer: createVite } = await import("vite");
  const react = (await import("@vitejs/plugin-react")).default;
  const vite = await createVite({
    root: path.join(ROOT, "app"),
    configFile: false,
    plugins: [react()],
    server: { middlewareMode: true, fs: { allow: [ROOT] } },
    appType: "spa",
  });
  app.use(vite.middlewares);
} else {
  const UI = path.join(RES, DEV ? "dist/ui" : "ui");
  app.use(express.static(UI));
  app.use((req, res, next) => (req.method === "GET" && !req.path.startsWith("/api/") ? res.sendFile(path.join(UI, "index.html")) : next()));
}

const server = app.listen(Number(process.env.PORT) || 0, process.env.HOST || "127.0.0.1", () => {
  PORT = server.address().port;
  console.log(`Титры: http://127.0.0.1:${PORT}`);
  console.log(`ffmpeg: ${FFMPEG}\nwhisper: ${WHISPER}\nchrome: ${CHROME ?? "(Remotion скачает сам)"}\nданные: ${DATA}\nролики: ${OUT}\nядер: ${os.cpus().length}`);
  process.parentPort?.postMessage({ type: "ready", port: PORT });
  // модели — сразу в фоне, чтобы к первому треку они уже были
  for (const n of NEED) models.ensure(n).catch(() => {});
});
