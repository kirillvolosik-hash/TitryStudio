// Распознаёт вокал в треке: каждое слово со временем начала и конца.
// Перенос tools/lyrics.py студии на JavaScript (без Python): голос отделяется от бита
// (separate.mjs, вместо Demucs), Whisper слушает короткие куски по паузам в пении
// (whisper.cpp вместо mlx-whisper), выдумки вычищаются, начало слов подтягивается к голосу,
// а если дан текст песни — показываем именно его слова, время берём из распознавания.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { decodeAudio, readWav16, resample, writeWav16 } from "./audio.mjs";
import { separateVocals } from "./separate.mjs";
import { transcribeFiles } from "./whisper.mjs";

const SR = 16000;
const HOP = 0.01; // шаг огибающей громкости, сек

/** Огибающая громкости голоса с шагом 10 мс, нормирована по 99-му процентилю. */
export const envelope = (audio) => {
  const h = Math.round(SR * HOP);
  const M = h * 3;
  const n = audio.length;
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + audio[i] * audio[i];
  const half = M / 2; // окно [i-240, i+239], как np.convolve(..., "same") для чётной длины
  const out = [];
  for (let i = 0; i < n; i += h) {
    const a = Math.max(0, i - half);
    const b = Math.min(n, i - half + M);
    out.push(Math.sqrt(Math.max(0, (pre[b] - pre[a]) / M)));
  }
  const env = Float64Array.from(out);
  const pos = out.filter((x) => x > 0).sort((x, y) => x - y);
  const peak = pos.length ? percentile(pos, 99) : 1;
  for (let i = 0; i < env.length; i++) env[i] /= peak + 1e-9;
  return env;
};

const percentile = (sorted, q) => {
  const pos = ((sorted.length - 1) * q) / 100;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};

/** Куски, где звучит голос, не длиннее 9 с. Whisper слушает окнами по 30 с и, услышав в начале
 * окна фразу, может пропустить остаток окна — поэтому даём ему короткие куски по паузам в пении. */
export const phrases = (env, total) => {
  const MAX_CLIP = 9.0;
  const PAD = 0.25;
  const n = env.length;
  const on = Array.from(env, (x) => x > 0.05);
  const look = Math.round(0.45 / HOP); // паузы короче 0,45 с не режут
  // есть ли голос в ближайших look шагах (с j включительно)
  const nextOn = new Int32Array(n + 1).fill(n + 10);
  for (let i = n - 1; i >= 0; i--) nextOn[i] = on[i] ? i : nextOn[i + 1];
  const regions = [];
  let i = 0;
  while (i < n) {
    if (!on[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && (on[j] || nextOn[j] < j + look)) j++;
    regions.push([i * HOP, j * HOP]);
    i = j;
  }
  const out = [];
  for (let [a, b] of regions) {
    if (b - a < 0.15) continue;
    while (b - a > MAX_CLIP) {
      // длинный кусок режем в самом тихом месте второй половины
      const lo = Math.round((a + MAX_CLIP * 0.5) / HOP);
      const hi = Math.round((a + MAX_CLIP) / HOP);
      let k = lo;
      for (let t = lo; t < hi; t++) if (env[t] < env[k]) k = t;
      const cut = k * HOP;
      out.push([a, cut]);
      a = cut;
    }
    out.push([a, b]);
  }
  return out.map(([a, b]) => [Math.max(0, a - PAD), Math.min(total, b + PAD)]);
};

// Whisper на музыке «досочиняет»: пишет одну строку подряд, зацикливается на слове,
// вставляет подписи из субтитров. Это вычищаем.
const CREDITS =
  /legenda|transcri|subtit|субтитр|продолжение следует|thanks for watching|thank you for watching|подпишись|amara\.org|untertitel|sous-titr|редактор субтитров|корректор/i;

export const norm = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_]+/gu, " ")
    .trim();

export const clean = (lines) => {
  const out = [];
  for (const ln of lines) {
    const words = ln.words;
    if (CREDITS.test(words.map((w) => w.w).join(" "))) continue;
    if (words.filter((w) => w.e - w.s < 0.03).length > words.length / 2) continue; // слова без длительности — выдуманы
    let run = 0;
    let longest = 0;
    words.forEach((w, i) => {
      run = i && norm(w.w) === norm(words[i - 1].w) ? run + 1 : 1;
      longest = Math.max(longest, run);
    });
    if (longest > 8) continue; // зацикливание на одном слове
    out.push({ words });
  }
  const res = [];
  let i = 0;
  const key = (ln) => norm(ln.words.map((w) => w.w).join(" "));
  while (i < out.length) {
    // одна и та же короткая строка 4+ раза подряд — это бит, не текст
    let j = i;
    while (j + 1 < out.length && key(out[j + 1]) === key(out[i])) j++;
    if (!(j - i + 1 >= 4 && out[i].words.length <= 3)) res.push(...out.slice(i, j + 1));
    i = j + 1;
  }
  return res;
};

const r3 = (x) => Math.round(x * 1000) / 1000;

/** Слова, где голос почти не звучит, — выдумка. Начало слова двигаем к моменту, когда голос
 * реально вступает (Whisper часто ставит его на 0,1–0,2 с позже). */
export const byVoice = (words, env) => {
  const out = [];
  const rise = new Float64Array(env.length);
  for (let i = 1; i < env.length; i++) rise[i] = env[i] - env[i - 1];
  const mean = (a, b) => {
    a = Math.max(0, Math.min(env.length - 1, a));
    b = Math.max(a + 1, Math.min(env.length, b));
    let s = 0;
    for (let i = a; i < b; i++) s += env[i];
    return s / (b - a);
  };
  let prev = null;
  for (let w of words) {
    const a = Math.floor(w.s / HOP);
    const b = Math.max(a + 1, Math.floor(w.e / HOP));
    if (mean(a, b) < 0.08) continue;
    // искать вступление голоса не раньше, чем кончилось прошлое слово
    const floor = prev ? Math.max(prev.s + 0.1, prev.e - 0.05) : 0;
    const orig = w;
    prev = w;
    const lo = Math.max(0, Math.floor(Math.max(w.s - 0.2, floor) / HOP));
    const hi = Math.min(env.length - 1, Math.floor((w.s + 0.12) / HOP));
    if (hi > lo) {
      let k = lo;
      for (let t = lo; t < hi; t++) if (rise[t] > rise[k]) k = t;
      if (rise[k] > 0.02 && env[Math.min(env.length - 1, k + 3)] > 0.12) w = { ...w, s: r3(Math.min(k * HOP, orig.e - 0.05)) };
    }
    if (out.length && w.s < out[out.length - 1].s + 0.04) w = { ...w, s: r3(out[out.length - 1].s + 0.04) };
    out.push(w);
  }
  return out;
};

/** Одно-два слова далеко от остального пения или в смеси алфавитов — выдумка. */
export const dropIslands = (words) => {
  const mixed =
    /[A-Za-zА-Яа-я].*[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]|[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af].*[A-Za-zА-Яа-я]/;
  words = words.filter((w) => !mixed.test(w.w));
  const groups = [];
  let cur = [];
  for (const w of words) {
    if (cur.length && w.s - cur[cur.length - 1].e > 6) {
      groups.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) groups.push(cur);
  return groups.filter((g) => g.length > 2).flat();
};

// difflib.SequenceMatcher(None, a, b).ratio() — доля совпавших букв
const matchCount = (a, b, a0, a1, b0, b1) => {
  let best = 0,
    bi = a0,
    bj = b0;
  for (let i = a0; i < a1; i++)
    for (let j = b0; j < b1; j++) {
      let k = 0;
      while (i + k < a1 && j + k < b1 && a[i + k] === b[j + k]) k++;
      if (k > best) {
        best = k;
        bi = i;
        bj = j;
      }
    }
  if (!best) return 0;
  return best + matchCount(a, b, a0, bi, b0, bj) + matchCount(a, b, bi + best, a1, bj + best, b1);
};
export const similar = (x, y) => {
  const a = norm(x);
  const b = norm(y);
  if (!a || !b) return 0;
  return (2 * matchCount(a, b, 0, a.length, 0, b.length)) / (a.length + b.length);
};

/** Слова из текста песни ставим на время распознанных слов (нечёткое совпадение), между
 * найденными — равными долями. Первое слово каждой строки текста — с пометкой br. */
export const align = (text, heard) => {
  const mine = [];
  for (const line of text.split(/\r?\n/))
    line
      .split(/\s+/)
      .filter(Boolean)
      .forEach((w, i) => {
        if (norm(w)) mine.push({ w, br: i === 0 });
      });
  const n = mine.length;
  const m = heard.length;
  if (!n || !m) return [];
  const GAP = 0.55;
  const sim = mine.map((a) => heard.map((b) => similar(a.w, b.w)));
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 0; i <= n; i++) dp[i][0] = i * GAP;
  // текст может быть куском песни: услышанное до него и после него пропускаем бесплатно
  for (let j = 0; j <= m; j++) dp[0][j] = 0;
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      dp[i][j] = Math.min(dp[i - 1][j - 1] + 1 - sim[i - 1][j - 1], dp[i - 1][j] + GAP, dp[i][j - 1] + GAP);
  const close = (x, y) => Math.abs(x - y) <= 1e-8 + 1e-5 * Math.abs(y);
  const pairs = new Map();
  let i = n;
  let j = 0;
  for (let k = 1; k <= m; k++) if (dp[n][k] < dp[n][j]) j = k;
  while (i > 0 && j > 0) {
    if (close(dp[i][j], dp[i - 1][j - 1] + 1 - sim[i - 1][j - 1])) {
      if (sim[i - 1][j - 1] > 0.3) pairs.set(i - 1, heard[j - 1]);
      i--;
      j--;
    } else if (close(dp[i][j], dp[i - 1][j] + GAP)) i--;
    else j--;
  }
  // внутри одной строки текста слова не могут быть раскиданы на десятки секунд — такие совпадения ложные
  for (const k of [...pairs.keys()].sort((x, y) => x - y)) {
    let prev = null;
    for (const a of pairs.keys()) if (a < k && (prev === null || a > prev)) prev = a;
    if (prev !== null && !mine[k].br && pairs.get(k).s - pairs.get(prev).e > 6) pairs.delete(k);
  }
  const anchors = [...pairs.keys()].sort((x, y) => x - y);
  if (!anchors.length) return [];
  const out = [];
  mine.forEach((w, k) => {
    let s, e;
    if (pairs.has(k)) {
      s = pairs.get(k).s;
      e = pairs.get(k).e;
    } else {
      // не расслышали — ставим между соседними найденными словами, равными долями
      let prev = null;
      let nxt = null;
      for (const a of anchors) {
        if (a < k) prev = a;
        if (a > k && nxt === null) nxt = a;
      }
      if (prev === null) {
        // до первого услышанного: пара слов — ставим прямо перед ним (обычно это «Я», «А», «И»);
        // больше — не знаем, когда их поют
        if (nxt === null || nxt - k > 3) return;
        const t1 = pairs.get(nxt).s;
        s = t1 - 0.3 * (nxt - k);
        if (s < 0) return;
        out.push({ w: w.w, s: r3(s), e: r3(s + 0.25), br: w.br });
        return;
      }
      if (nxt === null) {
        // после последнего найденного — следом по 0,35 с
        if (k - prev > 12) return;
        s = pairs.get(prev).e + 0.35 * (k - prev - 1) + 0.05;
        out.push({ w: w.w, s: r3(s), e: r3(s + 0.3), br: w.br });
        return;
      }
      const t0 = pairs.get(prev).e;
      const t1 = pairs.get(nxt).s;
      if (t1 - t0 > 6) return; // большая дыра — этот кусок текста тут, скорее всего, не поют
      const slot = Math.max(0, t1 - t0) / (nxt - prev);
      s = t0 + slot * (k - prev - 1) + slot * 0.1;
      e = s + slot * 0.8;
    }
    out.push({ w: w.w, s: r3(s), e: r3(e), br: w.br });
  });
  return out;
};

/** Последний запас: голос есть, а слов никто не разобрал. Свой текст не выбрасываем — ставим с первой
 * строки на куски, где поют, примерно по 0,38 с на слово. Время потом можно поправить руками. */
export const spread = (text, env, total) => {
  const lines = text.split(/\r?\n/).map((l) => l.split(/\s+/).filter((w) => norm(w))).filter((l) => l.length);
  const out = [];
  let prev = 0;
  const clips = phrases(env, total);
  for (const [a, b] of clips.length ? clips : [[0, total]]) {
    let t = Math.max(a + 0.25, prev);
    while (lines.length && b - t > 0.6) {
      const step = Math.min(0.38, (b - t) / lines[0].length);
      if (step < 0.16 && out.length) break; // строка сюда не влезает — пойдёт в следующий кусок
      lines.shift().forEach((w, i) => {
        out.push({ w, s: r3(t), e: r3(t + step * 0.9), br: i === 0 });
        t += step;
      });
    }
    prev = t;
  }
  return out;
};

/** Слова идут по порядку: Whisper иногда ставит слово чуть раньше предыдущего. */
export const inOrder = (words) => {
  const out = words.map((w) => ({ ...w }));
  for (let k = 1; k < out.length; k++) {
    const a = out[k - 1];
    const b = out[k];
    if (b.s < a.s + 0.04) {
      b.s = r3(a.s + 0.04);
      if (b.e < b.s + 0.1) b.e = r3(b.s + 0.1);
    }
    if (a.e > b.s) a.e = r3(Math.max(a.s + 0.03, b.s));
  }
  return out;
};

/**
 * Весь путь: трек → голос → слова.
 * @param {object} o
 * @param {string} o.ffmpeg путь к ffmpeg
 * @param {string} o.whisperBin путь к whisper-cli
 * @param {string} o.whisperModel путь к ggml-модели Whisper
 * @param {string} o.vocalModel путь к UVR-MDX-NET-Voc_FT.onnx
 * @param {string} o.src трек
 * @param {string} o.cacheDir папка для голоса и сырых ответов
 * @param {string} [o.text] свой текст песни
 * @param {(stage:string, p:number)=>void} [o.onStage]
 * @param {string} [o.cwd] рабочая папка whisper-cli (пути к модели и кускам — относительно неё)
 */
export const recognize = async (o) => {
  const { ffmpeg, whisperBin, whisperModel, vocalModel, src, cacheDir, onStage, cwd } = o;
  const text = (o.text ?? "").trim();
  fs.mkdirSync(cacheDir, { recursive: true });
  const base = path.join(cacheDir, path.basename(src));
  // 1) голос отдельно от бита — один раз на трек
  const voc = `${base}.voc16.wav`;
  if (!fs.existsSync(voc)) {
    onStage?.("voice", 0);
    const [L, R] = await decodeAudio(ffmpeg, src, { rate: 44100, channels: 2 });
    const v = await separateVocals(L, R, vocalModel, (p) => onStage?.("voice", p));
    const v16 = await resample(ffmpeg, v, 44100, SR);
    writeWav16(voc + ".tmp", v16, SR);
    fs.renameSync(voc + ".tmp", voc);
  }
  const audio = readWav16(voc).data;
  const env = envelope(audio);
  // 2) слова: сырой ответ модели храним рядом — фильтр можно улучшать без повторного распознавания
  const key = text ? createHash("sha1").update(text).digest("hex").slice(0, 10) : "auto";
  const rawPath = `${base}.${key}.${path.basename(whisperModel).replace(/\W+/g, "_")}.raw.json`;
  // слушаем с подсказкой (свой текст песни) или без неё
  const listen = async (prompt) => {
    let raw;
    onStage?.("words", 0);
    const clips = phrases(env, audio.length / SR);
    const dir = fs.mkdtempSync(path.join(cacheDir, "clips-"));
    try {
      const cut = (a, b) => audio.subarray(Math.floor(a * SR), Math.ceil(b * SR));
      // Куски склеиваем в окна до ~28 с (через 0,3 с тишины): Whisper всё равно слушает окно
      // в 30 с, и на каждый кусок отдельно уходило бы в разы больше времени.
      const GAP = 0.3;
      const windows = [];
      let cur = null;
      clips.forEach(([a, b], i) => {
        const len = b - a;
        if (!cur || cur.len + GAP + len > 28) windows.push((cur = { parts: [], len: 0 }));
        const at = cur.parts.length ? cur.len + GAP : 0;
        cur.parts.push({ i, a, b, at });
        cur.len = at + len;
      });
      const winFiles = windows.map((w, k) => {
        const data = new Float32Array(Math.ceil(w.len * SR) + SR);
        for (const p of w.parts) data.set(cut(p.a, p.b), Math.floor(p.at * SR));
        const f = path.join(dir, `w${String(k).padStart(3, "0")}.wav`);
        writeWav16(f, data, SR);
        return f;
      });
      // время в окне → время в треке (по куску, в который попало начало слова)
      const toTrack = (w, t) => {
        let best = w.parts[0];
        for (const p of w.parts) if (t >= p.at - GAP / 2) best = p;
        return { clip: best.i, t: best.a + Math.max(0, Math.min(best.b - best.a, t - best.at)) };
      };
      const byClip = clips.map(() => []);
      const place = (w, lines) => {
        for (const ln of lines) {
          let line = null;
          let lastClip = -1;
          for (const wd of ln.words) {
            const s = toTrack(w, wd.s);
            const e = toTrack(w, wd.e);
            if (s.clip !== lastClip) {
              // строка не переходит через паузу между кусками
              line = [];
              byClip[s.clip].push(line);
              lastClip = s.clip;
            }
            line.push({ w: wd.w, s: r3(s.t), e: r3(e.clip === s.clip ? Math.max(e.t, s.t + 0.05) : clips[s.clip][1]) });
          }
        }
      };
      // язык — по первому окну (по коротким кускам Whisper часто ошибается), дальше — тот же
      let language = null;
      const total = windows.length;
      if (total) {
        const first = await transcribeFiles({ bin: whisperBin, model: whisperModel, files: [winFiles[0]], language: null, prompt, cwd, onProgress: (p) => onStage?.("words", (0.95 * p) / total) });
        language = first.language;
        place(windows[0], first.results[0]);
        onStage?.("words", 0.95 / total);
      }
      if (total > 1) {
        const rest = await transcribeFiles({
          bin: whisperBin,
          model: whisperModel,
          files: winFiles.slice(1),
          language,
          prompt,
          cwd,
          onProgress: (p) => onStage?.("words", (0.95 * (1 + p * (total - 1))) / total),
        });
        rest.results.forEach((ls, k) => place(windows[k + 1], ls));
      }
      // Whisper иногда бросает остаток окна: куски дольше 0,6 с, где не нашлось ни слова, — заново по одному
      const missed = clips.map((c, i) => i).filter((i) => !byClip[i].length && clips[i][1] - clips[i][0] > 0.8);
      if (process.env.TITRY_DEBUG) console.error(`куски: ${clips.length}, окна: ${windows.length}, заново: ${missed.length}`, clips.map(([a, b]) => `${a.toFixed(1)}-${b.toFixed(1)}`).join(" "));
      if (missed.length) {
        const files = missed.map((i) => {
          const f = path.join(dir, `c${String(i).padStart(4, "0")}.wav`);
          writeWav16(f, cut(clips[i][0], clips[i][1]), SR);
          return f;
        });
        const again = await transcribeFiles({ bin: whisperBin, model: whisperModel, files, language, prompt, cwd });
        again.results.forEach((ls, k) => {
          const i = missed[k];
          for (const ln of ls) byClip[i].push(ln.words.map((w) => ({ w: w.w, s: r3(w.s + clips[i][0]), e: r3(Math.min(clips[i][1], w.e + clips[i][0])) })));
        });
      }
      onStage?.("words", 1);
      const lines = byClip.flat().filter((l) => l.length).map((words) => ({ words }));
      raw = { language, lines };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    return raw;
  };
  const place = (raw) => {
    const lines = clean(raw.lines);
    for (const ln of lines) ln.words[0] = { ...ln.words[0], br: true };
    const heard = dropIslands(byVoice(lines.flatMap((ln) => ln.words), env));
    return inOrder(text ? align(text, heard) : heard);
  };
  let raw = fs.existsSync(rawPath) ? JSON.parse(fs.readFileSync(rawPath, "utf8")) : null;
  if (!raw?.lines.length) {
    raw = await listen(text ? text.split(/\s+/).join(" ") : null);
    if (raw.lines.length) fs.writeFileSync(rawPath, JSON.stringify(raw)); // пустой ответ не запоминаем
  }
  let words = place(raw);
  if (text && !words.length) {
    // ни одного слова: длинная подсказка сбивает Whisper — слушаем ещё раз без неё
    const again = await listen(null);
    words = place(again);
    if (words.length) raw = again;
  }
  if (text && !words.length && env.some((x) => x > 0.05)) return { language: raw.language, words: inOrder(spread(text, env, audio.length / SR)), rough: true };
  return { language: raw.language, words };
};
