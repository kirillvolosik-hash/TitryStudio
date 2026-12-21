// Режим сайта: вход по коду-приглашению, очередь тяжёлых задач, уборка старых файлов.
import fs from "node:fs";
import path from "node:path";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE = "titry";
const YEAR = 365 * 24 * 3600;

/**
 * Вход по коду. Коды — TITRY_CODES через запятую и те, что Кирилл выдал на странице /admin
 * (лежат в DATA/codes.json). Убрал код — входы с ним перестают работать.
 * TITRY_ADMIN — код Кирилла: им входят и на сайт, и на страницу /admin.
 * В куке лежит не код, а его подпись секретом сервера.
 */
export const createWebAuth = ({ DATA, codes, admin }) => {
  const envList = String(codes ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  const adminCode = String(admin ?? "").trim();
  const codesFile = path.join(DATA, "codes.json");
  let given = []; // [{ code, name, added }]
  try {
    given = JSON.parse(fs.readFileSync(codesFile, "utf8"));
  } catch {
    /* ещё не выдавали */
  }
  let list = [];
  const secretFile = path.join(DATA, ".cache", "web-secret");
  let secret;
  try {
    secret = fs.readFileSync(secretFile, "utf8").trim();
  } catch {
    secret = randomBytes(32).toString("hex");
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    fs.writeFileSync(secretFile, secret, { mode: 0o600 });
  }
  const sign = (code) => createHmac("sha256", secret).update(code.toLowerCase()).digest("hex");
  let valid = new Set();
  const refresh = () => {
    list = [...envList, ...given.map((g) => g.code), ...(adminCode ? [adminCode] : [])];
    valid = new Set(list.map(sign));
  };
  refresh();
  const saveGiven = () => {
    fs.writeFileSync(codesFile + ".tmp", JSON.stringify(given, null, 1));
    fs.renameSync(codesFile + ".tmp", codesFile);
    refresh();
  };
  // служебный ключ: рендер (Chrome на этом же сервере) берёт файлы без входа
  const internal = randomBytes(24).toString("hex");

  const cookieOf = (req) => {
    const m = /(?:^|;\s*)titry=([a-f0-9]{64})/.exec(req.headers.cookie ?? "");
    return m ? m[1] : null;
  };
  const ok = (req) => {
    const c = cookieOf(req);
    return !!c && valid.has(c);
  };
  const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const isAdmin = (req) => {
    const c = cookieOf(req);
    return !!adminCode && !!c && same(c, sign(adminCode));
  };

  // Страница /admin: какие коды выданы, выдать новый, забрать
  const WORDS = ["луна", "ветер", "город", "огонь", "песня", "звезда", "ночь", "море", "снег", "танец", "свет", "дождь"];
  const newCode = () => `${WORDS[randomBytes(1)[0] % WORDS.length]}-${1000 + (randomBytes(2).readUInt16BE(0) % 9000)}`;
  const adminApi = (req, res) => {
    if (!isAdmin(req)) return res.status(403).json({ ok: false, error: "Это страница Кирилла: войди его кодом" });
    if (req.method === "POST") {
      const b = req.body ?? {};
      if (b.add !== undefined) {
        const name = String(b.add?.name ?? "").trim().slice(0, 60);
        let code = String(b.add?.code ?? "").trim().slice(0, 40) || newCode();
        while (list.some((c) => c.toLowerCase() === code.toLowerCase())) code = newCode();
        given.push({ code, name, added: new Date().toISOString().slice(0, 10) });
        saveGiven();
      }
      if (b.remove) {
        given = given.filter((g) => g.code !== String(b.remove));
        saveGiven();
      }
    }
    res.json({ ok: true, codes: given, fixed: envList.length });
  };

  // подбор кода: не больше 8 попыток в 10 минут с одного адреса
  const tries = new Map();
  const login = (req, res) => {
    const ip = req.ip ?? "?";
    const now = Date.now();
    const t = (tries.get(ip) ?? []).filter((x) => now - x < 10 * 60000);
    if (t.length >= 8) return res.status(429).json({ ok: false, error: "Слишком много попыток. Подожди 10 минут." });
    const code = String(req.body?.code ?? "").trim();
    const hit = code && list.some((c) => same(c.toLowerCase(), code.toLowerCase()));
    if (!hit) {
      t.push(now);
      tries.set(ip, t);
      return res.status(401).json({ ok: false, error: "Неверный код" });
    }
    const secure = req.secure ? "; Secure" : "";
    res.set("Set-Cookie", `${COOKIE}=${sign(code)}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${secure}`);
    res.json({ ok: true });
  };

  const OPEN = new Set(["/api/login", "/api/me", "/api/app-info", "/api/admin", "/api/health"]);
  const middleware = (req, res, next) => {
    const p = req.path;
    const guarded = p.startsWith("/api/") || p.startsWith("/media/") || p.startsWith("/out/");
    if (!guarded || OPEN.has(p)) return next();
    const k = typeof req.query.k === "string" ? req.query.k : "";
    if (k && same(k, internal)) return next();
    if (ok(req)) return next();
    res.status(401).json({ error: "Нужен код входа" });
  };

  if (!list.length) console.warn("Режим сайта: нет ни TITRY_CODES, ни TITRY_ADMIN — войти не сможет никто");
  return { ok, login, middleware, internal, adminApi, isAdmin };
};

/**
 * Очередь: не больше n задач сразу, остальные ждут. У ждущей задачи job.waiting — сколько перед ней.
 * @returns {(job: object, fn: () => Promise<void>) => Promise<void>}
 */
export const createQueue = (n) => {
  let running = 0;
  const waiting = [];
  const renumber = () => waiting.forEach((w, i) => (w.job.waiting = i + 1));
  const pump = () => {
    while (running < n && waiting.length) {
      const w = waiting.shift();
      renumber();
      w.job.waiting = 0;
      running++;
      w.fn()
        .then(w.resolve, w.reject)
        .finally(() => {
          running--;
          pump();
        });
    }
  };
  const q = (job, fn) =>
    new Promise((resolve, reject) => {
      waiting.push({ job, fn, resolve, reject });
      renumber();
      pump();
    });
  q.busy = () => running + waiting.length; // сколько задач идёт и ждёт (обновление сервера ждёт, пока 0)
  return q;
};

/** Раз в час удаляет файлы и временные папки старше maxAge (вложенные папки media/auto, media/cut не трогает). */
export const startCleanup = (dirs, maxAge) => {
  const sweep = () => {
    const now = Date.now();
    for (const dir of dirs) {
      let entries = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        const p = path.join(dir, e.name);
        try {
          const st = fs.statSync(p);
          if (now - st.mtimeMs < maxAge) continue;
          if (e.isFile()) fs.rmSync(p, { force: true });
          else if (e.isDirectory() && e.name.startsWith("clips-")) fs.rmSync(p, { recursive: true, force: true });
        } catch {
          /* файл заняли или уже удалили */
        }
      }
    }
  };
  sweep();
  setInterval(sweep, 3600 * 1000).unref();
};
