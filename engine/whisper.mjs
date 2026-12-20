// Запуск whisper.cpp (whisper-cli) на кусках голоса: модель грузится один раз на все куски.
// Возвращает слова с временем (секунды от начала каждого куска).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// одно ядро оставляем окну приложения — иначе интерфейс и распознавание мешают друг другу
const threads = () => {
  const n = os.availableParallelism?.() ?? os.cpus().length;
  return Math.max(1, Math.min(8, n > 2 ? n - 1 : n));
};

// Пути к файлам отдаём относительными от рабочей папки: whisper-cli на Windows открывает файлы
// «узкими» функциями, и путь с русскими буквами (C:\Users\Кирилл\…) мог бы не открыться.
const rel = (cwd, p) => {
  if (!cwd) return p;
  const r = path.relative(cwd, p);
  return r && !r.startsWith("..") && !path.isAbsolute(r) ? r : p;
};

const run = (bin, args, onLine, cwd) =>
  new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true, cwd: cwd || path.dirname(bin) });
    let err = "";
    let out = "";
    const feed = (d) => {
      const s = d.toString();
      err += s;
      if (err.length > 200000) err = err.slice(-100000);
      if (onLine) for (const ln of s.split(/\r?\n/)) if (ln) onLine(ln);
    };
    p.stdout.on("data", (d) => {
      out += d;
      feed(d);
    });
    p.stderr.on("data", feed);
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve({ out, err }) : reject(new Error(`whisper: ${err.slice(-600)}`))));
  });

// Токены → слова. Текст токенов — байты UTF-8 (русская буква бывает разрезана между токенами),
// поэтому JSON читаем как latin1 и склеиваем байты, а в UTF-8 переводим уже целое слово.
const wordsFromJson = (file) => {
  const raw = fs.readFileSync(file).toString("latin1");
  const j = JSON.parse(raw);
  const language = j.result?.language ?? null;
  const lines = [];
  for (const seg of j.transcription ?? []) {
    const words = [];
    let cur = null;
    for (const t of seg.tokens ?? []) {
      const txt = t.text ?? "";
      if (!txt || /^\[_|^\[[A-Z_]+\]$|^<\|/.test(txt)) continue; // служебные токены
      const from = (t.offsets?.from ?? 0) / 1000;
      const to = (t.offsets?.to ?? 0) / 1000;
      const dtw = typeof t.t_dtw === "number" && t.t_dtw >= 0 ? t.t_dtw / 100 : null;
      if (!cur || txt.startsWith(" ")) {
        if (cur) words.push(cur);
        cur = { b: txt.replace(/^ +/, ""), s: dtw ?? from, e: to, d: dtw };
      } else {
        cur.b += txt;
        cur.e = Math.max(cur.e, to);
      }
    }
    if (cur) words.push(cur);
    const out = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const text = Buffer.from(w.b, "latin1").toString("utf8").trim();
      if (!text || /^[\s\p{P}]+$/u.test(text)) {
        // знак препинания отдельным токеном — приклеить к прошлому слову
        if (out.length && text) out[out.length - 1].w += text;
        continue;
      }
      // DTW даёт момент начала; конец — начало следующего слова или конец по токенам
      let e = w.e;
      const next = words[i + 1];
      if (next?.d != null) e = Math.min(Math.max(e, w.s + 0.08), Math.max(w.s + 0.08, next.d));
      out.push({ w: text, s: Math.round(w.s * 1000) / 1000, e: Math.round(Math.max(e, w.s + 0.05) * 1000) / 1000 });
    }
    if (out.length) lines.push({ words: out });
  }
  return { lines, language };
};

/**
 * Распознаёт несколько wav (16 кГц моно) за один запуск.
 * @returns {Promise<{language:string|null, results:{words:{w:string,s:number,e:number}[]}[][]}>} язык и для каждого файла — строки со словами
 */
export const transcribeFiles = async ({ bin, model, files, language, prompt, onProgress, cwd }) => {
  if (!files.length) return { language, results: [] };
  const args = ["-m", rel(cwd, model), "-l", language || "auto", "-t", String(threads()), "-ojf", "-mc", "0", "-nth", "1.0"];
  // DTW (точные метки) у whisper.cpp иногда теряет первую фразу куска — не включаем: время слов
  // берётся из меток модели, а начало потом подтягивается к голосу (byVoice в lyrics.mjs)
  if (prompt) args.push("--prompt", prompt.slice(0, 600));
  for (const f of files) args.push("-f", rel(cwd, f));
  for (const f of files) fs.rmSync(f + ".json", { force: true });
  args.push("-pp"); // печатать «progress = N%» по ходу каждого файла
  let done = 0;
  await run(
    bin,
    args,
    (ln) => {
      // whisper-cli печатает «output_json: saving output to '…'» после каждого файла
      if (/saving output to/.test(ln)) onProgress?.(Math.min(1, ++done / files.length));
      else {
        const m = /progress\s*=\s*(\d+)%/.exec(ln);
        if (m) onProgress?.(Math.min(1, (done + Number(m[1]) / 100) / files.length));
      }
    },
    cwd,
  );
  let lang = language || null;
  const results = files.map((f) => {
    if (!fs.existsSync(f + ".json")) return [];
    const { lines, language: l } = wordsFromJson(f + ".json");
    lang ??= l;
    return lines;
  });
  return { language: lang, results };
};
