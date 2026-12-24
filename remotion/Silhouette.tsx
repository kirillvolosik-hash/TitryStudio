import React from "react";
import { AbsoluteFill, Img, useCurrentFrame, useVideoConfig } from "remotion";
import { Video } from "@remotion/media";
import { BgPic, EARLY, beatPos, LyricWord, LyricsAudio, LyricsProps, fadeDark, textWidth, toLines, useOwnFonts } from "./Lyrics";
import { useOff } from "./director";
import { Gloom, GLOOMS } from "./Gloom";
import duoA from "./assets/duo-a.png";
import duoB from "./assets/duo-b.png";
import smoke1 from "./assets/smoke1.webp";
import smoke2 from "./assets/smoke2.webp";
import { Grain, Pic, Vignette, bare, clamp01, drift, rnd } from "./subkit";

// Подстиль «Титров» — «Силуэт» (по референсу TikTok @belery_official, 2026-12-22).
// Как в примере — это быстрый монтаж, а не спокойный текст:
// - одно слово на весь кадр, огромный узкий жирный шрифт; слово выходит по слогам («ХО» → «ХОЧУ»),
//   каждый слог — резкая склейка со своими цветами (чёрный/бумага/красный фон, красные/светлые/чёрные буквы);
//   долгое слово тоже перекрашивается склейками;
// - сквозь буквы проступает тёмная фигура (своё видео/фото из «Клипов» или нарисованный силуэт в капюшоне),
//   иногда сбоку её огромная размытая тень — двойная экспозиция;
// - грязный фон (дым, пятна) и еле видное мрачное видео (Gloom.tsx или своё), тряска камеры,
//   глитч как в примере (рвутся только полоски фигуры + тонкие красные линии; блоки, расслоение цвета
//   и негатив поверх дыма Кирилл забраковал 2026-12-22), тряска — рывки вбок на пару пикселей без плавности
//   (плавная и сильная забракована); прожжённые дыры тоже убраны (2026-12-22),
//   буквы светятся, края откусаны, иногда слово не в фокусе; зерно и тёмные края.
// Всё от времени ролика — в mp4 так же, как в предпросмотре.

const FONT = { family: "'KX Oswald', Impact, 'Arial Narrow', sans-serif", weight: 700 };
const TALL = 1.2; // буквы вытянуты по высоте — как в примере
const HOLD = 0.7; // сек: слово держится после конца, если дальше пауза
const RECUT = 0.42; // сек: долгий слог перекрашивается склейкой

type Kind = "dark" | "paper" | "red";
// dirt — цвет грязи на фоне (доли 0–1)
type Scheme = { kind: Kind; bg: string; bg2: string; ink: string; glow: string; dirt: string };
// Цветовая гамма: чёрный фон, светлый («бумага»), яркий (на дропе), светлые и цветные буквы.
// line — тонкие линии глитча, light — свет за прохожей тенью
type Gamma = {
  dark: [string, string, string]; // фон в середине, по краям, грязь
  paper: [string, string, string];
  main: [string, string, string];
  pale: [string, string]; // светлые буквы, их свечение
  ink: [string, string]; // цветные буквы, их свечение
  line: string;
  light: string;
  grade?: Grade; // «живой» цвет: красит весь кадр целиком, а не только фон и буквы
};
// map — яркость кадра → цвет (от чёрного к белому); до дропа и после. После дропа карт может быть несколько — новая на каждой строке
// lamps — два света с боков, на дропе меняются сторонами; oil — медленно текущие разводы
type Grade = { before?: string[]; after?: string[][]; gain?: number; tone?: string; lamps?: [string, string]; oil?: string[] }; // gain — ярче перед картой, tone — css-фильтр всего кадра, если карты нет
const GAMMAS: Record<string, Gamma> = {
  blood: {
    dark: ["#2a2826", "#090808", "0.6 0.58 0.55"],
    paper: ["#cfc5b2", "#6f6555", "0.32 0.22 0.12"],
    main: ["#b51d27", "#3d0608", "0.08 0 0"],
    pale: ["#ddd2bf", "235,225,205"],
    ink: ["#c4142a", "200,25,40"],
    line: "185,28,40",
    light: "225,30,45",
  },
  ice: {
    dark: ["#22282d", "#07090b", "0.5 0.57 0.63"],
    paper: ["#bccbd4", "#55666f", "0.12 0.2 0.27"],
    main: ["#1f6ea8", "#061a2e", "0 0.02 0.07"],
    pale: ["#d6e3ea", "205,228,240"],
    ink: ["#3f9fe0", "50,145,220"],
    line: "70,165,230",
    light: "60,150,225",
  },
  acid: {
    dark: ["#262a22", "#080a06", "0.56 0.6 0.5"],
    paper: ["#c9ccb0", "#676b4c", "0.2 0.24 0.08"],
    main: ["#6f9c1c", "#14230a", "0.02 0.05 0"],
    pale: ["#dfe3c8", "226,234,196"],
    ink: ["#93cc22", "140,205,35"],
    line: "150,210,40",
    light: "140,205,45",
  },
  lamp: {
    dark: ["#2b2621", "#0a0807", "0.62 0.56 0.48"],
    paper: ["#d6c4a0", "#75603c", "0.34 0.21 0.07"],
    main: ["#cc7a18", "#3b1a04", "0.09 0.03 0"],
    pale: ["#ead9b8", "245,225,180"],
    ink: ["#ee9526", "235,145,35"],
    line: "240,150,45",
    light: "240,150,50",
  },
  violet: {
    dark: ["#27242d", "#08070b", "0.57 0.53 0.64"],
    paper: ["#c6bed2", "#5f566f", "0.2 0.14 0.29"],
    main: ["#6a2cb4", "#190632", "0.03 0 0.07"],
    pale: ["#ded6e8", "224,212,240"],
    ink: ["#a057f2", "150,75,240"],
    line: "165,90,245",
    light: "150,75,235",
  },
  noir: {
    dark: ["#282828", "#080808", "0.58 0.58 0.58"],
    paper: ["#9c9c9a", "#3f3f3e", "0.14 0.14 0.14"],
    main: ["#ecebe8", "#8b8a87", "0.3 0.3 0.3"],
    pale: ["#b9b8b5", "190,190,188"],
    ink: ["#ffffff", "255,255,255"],
    line: "235,235,235",
    light: "240,240,240",
  },
  cinema: {
    dark: ["#1b3236", "#050e11", "0.35 0.58 0.6"],
    paper: ["#7fb3ae", "#245155", "0.03 0.2 0.22"],
    main: ["#d9541c", "#4a1204", "0.1 0.02 0"],
    pale: ["#cfe6e0", "190,232,225"],
    ink: ["#f26a2a", "240,105,40"],
    line: "242,110,45",
    light: "240,105,45",
  },
};
const N = GAMMAS.noir;
Object.assign(GAMMAS, {
  lamps: { ...N, main: ["#d8d6d2", "#6d6b69", "0.3 0.3 0.3"], light: "215,60,150", grade: { tone: "brightness(1.75) contrast(1.12) saturate(1.15)", lamps: ["#ff1f3d", "#1f6bff"] } },
  thermal: { ...N, light: "255,110,40", line: "255,150,40", grade: { gain: 1.25, before: ["#05010f", "#1c0b57", "#7a118f", "#e02a5c", "#ff8a1c", "#ffe45c", "#fffbe0"], after: [["#05010f", "#1c0b57", "#7a118f", "#e02a5c", "#ff8a1c", "#ffe45c", "#fffbe0"]] } },
  negative: { ...N, light: "150,215,255", line: "120,200,255", grade: { gain: 1.15, after: [["#f4fbff", "#b9dcef", "#5f9fc4", "#1f5a80", "#0a2438", "#020a12", "#000204"]] } },
  burst: { ...N, light: "255,60,90", grade: { gain: 1.3, after: [["#12002e", "#5a0a6e", "#ff2e63", "#ffd23f"], ["#001a2e", "#00526b", "#00c2a8", "#f7ff8a"], ["#1a0008", "#8a0020", "#ff3b1f", "#ffd9a0"], ["#07003d", "#2a1fd6", "#4fa3ff", "#ffc2f0"]] } },
  oil: { ...N, light: "150,110,240", line: "120,230,220", grade: { tone: "brightness(1.6) contrast(1.15) saturate(1.35)", oil: ["#ff3d8b", "#7a3dff", "#1fb6ff", "#22e0a0", "#ffc23d"] } },
  sin: { ...N, pale: ["#ff1030", "255,20,45"], ink: ["#ff1030", "255,20,45"], light: "255,20,45", line: "255,20,45", grade: { tone: "contrast(1.35) brightness(1.08)" } },
} satisfies Record<string, Gamma>);
const rgb01 = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const GradeMap: React.FC<{ id: string; stops: string[]; gain: number }> = ({ id, stops, gain }) => {
  const c = stops.map(rgb01);
  const row = `${0.3 * gain} ${0.59 * gain} ${0.11 * gain} 0 0`;
  const tv = (i: number) => c.map((x) => x[i].toFixed(3)).join(" ");
  return (
    <svg width={0} height={0} style={{ position: "absolute" }}>
      <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values={`${row} ${row} ${row} 0 0 0 1 0`} />
        <feComponentTransfer>
          <feFuncR type="table" tableValues={tv(0)} />
          <feFuncG type="table" tableValues={tv(1)} />
          <feFuncB type="table" tableValues={tv(2)} />
        </feComponentTransfer>
      </filter>
    </svg>
  );
};
// Свет поверх кадра: чёрное остаётся чёрным, всё светлое красится
const GradeLight: React.FC<{ g: Grade; t: number; swap: boolean }> = ({ g, t, swap }) => {
  if (g.lamps) {
    const [a, b] = swap ? [g.lamps[1], g.lamps[0]] : g.lamps;
    const x = 4 * Math.sin(t * 0.7);
    const side = (k: number) => `radial-gradient(ellipse 75% 120% at ${(8 + x).toFixed(1)}% 45%, ${a} 0%, ${a}00 100%), radial-gradient(ellipse 75% 120% at ${(92 + x).toFixed(1)}% 45%, ${b} 0%, ${b}00 100%)${k ? ", #6a2a62" : ""}`;
    return (
      <>
        <AbsoluteFill style={{ background: side(1), mixBlendMode: "multiply" }} />
        <AbsoluteFill style={{ background: side(0), mixBlendMode: "screen", opacity: 0.2 }} />
      </>
    );
  }
  if (g.oil) {
    const c = g.oil;
    const w = (i: number, k: number) => 50 + 48 * Math.sin(t * (0.35 + 0.09 * i) + i * k);
    const bg = c.map((x, i) => `radial-gradient(circle at ${w(i, 2.1).toFixed(1)}% ${w(i + 2, 1.7).toFixed(1)}%, ${x} 0%, ${x}00 48%)`).join(", ");
    return (
      <>
        <AbsoluteFill style={{ background: `${bg}, #6a4bd0`, mixBlendMode: "multiply" }} />
        <AbsoluteFill style={{ background: bg, mixBlendMode: "screen", opacity: 0.1 }} />
      </>
    );
  }
  return null;
};
const schemesOf = (g: Gamma): Scheme[] => {
  const of = (kind: Kind, [bg, bg2, dirt]: [string, string, string], [ink, glow]: [string, string]) => ({ kind, bg, bg2, dirt, ink, glow });
  const black: [string, string] = ["#121111", "0,0,0"];
  return [
    of("dark", g.dark, g.ink), // чёрный фон, цветные буквы
    of("dark", g.dark, g.pale), // чёрный фон, светлые буквы
    of("paper", g.paper, black), // бумага, чёрные буквы
    of("red", g.main, black), // яркий фон (в «Крови» красный), чёрные буквы
  ];
};
const WEIGHTS = [0.14, 0.38, 0.33, 0.15];

const VOWELS = new Set([..."АЕЁИОУЫЭЮЯAEIOUY"]);
// Первый слог: до первой гласной включительно («ХОЧУ» → «ХО», «СКАЗАТЬ» → «СКА»)
const firstSyl = (s: string) => {
  const c = [...s];
  const i = c.findIndex((x) => VOWELS.has(x));
  return i >= 0 && i < c.length - 2 ? c.slice(0, i + 1).join("") : "";
};

// Склейка: что на экране с t0 по t1
type Shot = { t0: number; t1: number; text: string; full: string; wi: number; sc: Scheme; key: string; n: number; bk: string; ln: number }; // bk — чей фон (склейка или строка), ln — номер строки

const pickScheme = (S: Scheme[], key: string, prev: Scheme | null, fixed: boolean) => {
  if (fixed) return S[1];
  for (let tries = 0; tries < 6; tries++) {
    let x = rnd(`sil-c${key}${tries}`);
    let j = 0;
    while (j < WEIGHTS.length - 1 && x > WEIGHTS[j]) x -= WEIGHTS[j++];
    const s = S[j];
    // подряд — другой фон (кроме чёрного: красные и светлые буквы на чёрном могут идти подряд)
    if (!prev || s.kind !== prev.kind || (s.kind === "dark" && s.ink !== prev.ink)) return s;
  }
  return S[(S.indexOf(prev!) + 2) % S.length];
};

// Как меняются слова (Кирилл выбирает сам: «Стиль» → «Смена слов»). Резкие склейки по слогам ему резали глаз (2026-12-23)
type Swap = {
  line: boolean; // фон и цвет букв держатся всю строку
  syl: boolean; // слово выходит по слогам
  recut: boolean; // долгое слово перекрашивается
  mix: number; // сек: фон перетекает в новый
  inn: number; // сек: слово проявляется
  out: number; // сек: прошлое слово уходит
  blurIn: number; // размытие при появлении и уходе, доли ширины
  blurOut: number;
  keep: number; // насколько видно уходящее слово
  calm: number; // разброс места и размера слова (1 — как в резкой)
  tail: number; // сколько прошлых слов ещё может быть на экране
};
const CUT: Swap = { line: false, syl: true, recut: true, mix: 0, inn: 0, out: 0, blurIn: 0, blurOut: 0, keep: 1, calm: 1, tail: 0 };
const SWAPS: Record<string, Swap> = {
  cut: CUT,
  soft: { ...CUT, recut: false, mix: 0.2, inn: 0.12, out: 0.2, calm: 0.4, tail: 1 },
  line: { ...CUT, line: true, syl: false, recut: false, mix: 0.4, inn: 0.07, out: 0.09, calm: 0.25, tail: 1 },
  smoke: { ...CUT, line: true, syl: false, recut: false, mix: 0.5, inn: 0.2, out: 0.32, blurIn: 0.02, blurOut: 0.03, keep: 0.8, calm: 0.25, tail: 2 },
  trail: { ...CUT, line: true, syl: false, recut: false, mix: 0.5, inn: 0.1, out: 0.75, blurOut: 0.007, keep: 0.4, calm: 0.25, tail: 3 },
};
const ease = (x: number) => x * x * (3 - 2 * x);
const buildShots = (S: Scheme[], words: LyricWord[], fixed: boolean, bySyl: boolean, sw: Swap, drop: number | null) => {
  const shots: Shot[] = [];
  const lines = toLines(words);
  const first = new Set(lines.map((l) => l.words[0]));
  // где кончается строка (с паузой до следующей)
  const lineEnds = lines.map((l, i) => lines[i + 1]?.words[0].s ?? l.words[l.words.length - 1].e + HOLD);
  let lineEnd = lineEnds[0] ?? 0;
  let prev: Scheme | null = null;
  let line = 0;
  let lineSc: Scheme | null = null;
  // Дроп: ровно на нём резкая склейка в красный (даже при мягкой смене слов), перед ним красного нет —
  // до дропа спокойно, потом бьёт. Без перетекания: bk "drop"
  let hit = drop === null || fixed;
  let bk = "line0";
  const calmBefore = (sc: Scheme, t1: number) => (!hit && drop !== null && sc.kind === "red" && t1 > drop - 0.8 ? S[prev === S[1] ? 2 : 1] : sc);
  const push = (t0: number, t1: number, text: string, full: string, wi: number) => {
    if (!hit && drop !== null && drop > t0 + 0.02 && drop < t1 - 0.02) {
      push(t0, drop, text, full, wi);
      push(drop, t1, text, full, wi);
      return;
    }
    const now = !hit && drop !== null && t0 >= drop - 0.02;
    if (now) {
      hit = true;
      bk = "drop";
      lineSc = S[3];
    }
    // долгий кусок — несколько склеек того же текста в новых цветах
    const parts = sw.recut ? Math.max(1, Math.round((t1 - t0) / RECUT)) : 1;
    const d = (t1 - t0) / parts;
    for (let p = 0; p < parts; p++) {
      const key = `${wi}-${text}-${p}-${shots.length}`;
      const start = now && p === 0;
      // без строк (резкая, мягкая) красный держим около секунды — иначе его съедает вспышка
      const red = start || (!sw.line && hit && drop !== null && !fixed && t0 + p * d >= drop - 0.02 && t0 + p * d < drop + 0.8);
      if (sw.line && !lineSc) lineSc = calmBefore(pickScheme(S, `line${line}`, prev, fixed), lineEnd);
      const sc = red ? S[3] : sw.line ? lineSc! : calmBefore(pickScheme(S, key, prev, fixed), t0 + (p + 1) * d);
      prev = sc;
      shots.push({ t0: t0 + p * d, t1: t0 + (p + 1) * d, text, full, wi, sc, key, n: shots.length, bk: sw.line ? bk : start ? "drop" : key, ln: line });
    }
  };
  words.forEach((w, i) => {
    if (i && first.has(w)) {
      line++;
      lineEnd = lineEnds[line] ?? 0;
      // строка сразу после дропа тоже красная, иначе красный только мигнёт
      if (!(bk === "drop" && drop !== null && w.s < drop + 1)) {
        lineSc = null;
        bk = `line${line}`;
      }
    }
    const full = bare(w.w).toUpperCase();
    const start = w.s - EARLY;
    const next = words[i + 1];
    const pause = !next || next.s - w.e > 0.6;
    const end = pause ? Math.max(w.e + HOLD, start + 0.25) : Math.max(start + 0.06, next.s - EARLY);
    const syl = bySyl && w.e - w.s >= 0.22 ? firstSyl(full) : "";
    if (syl) {
      const cut = start + Math.min(0.35, Math.max(0.1, (w.e - w.s) * 0.42));
      push(start, Math.min(cut, end), syl, full, i);
      if (end > cut) push(cut, end, full, full, i);
    } else push(start, end, full, full, i);
    // пауза после слова — пустой кадр с фигурой (в новых цветах)
    if (pause && next && next.s - EARLY > end + 0.05) push(end, next.s - EARLY, "", "", i);
  });
  return shots;
};

const shotAt = (shots: Shot[], t: number) => {
  let lo = 0;
  let hi = shots.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (shots[m].t0 <= t) {
      ans = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  return ans;
};

// ---- фильтры ----

// Буквы: неровный край, откусанные куски и дыры, будто краска облезла
const Torn: React.FC<{ id: string; fs: number; seed: number; holes: boolean }> = ({ id, fs, seed, holes }) => (
  <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
    <filter id={id} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency={(2.2 / fs).toFixed(5)} numOctaves={3} seed={seed} result="edge" />
      <feDisplacementMap in="SourceGraphic" in2="edge" scale={(fs * 0.03).toFixed(1)} xChannelSelector="R" yChannelSelector="G" result="rough" />
      {holes ? (
        <>
          <feTurbulence type="fractalNoise" baseFrequency={(2.4 / fs).toFixed(5)} numOctaves={4} seed={seed + 7} result="n" />
          {/* где шум выше порога — кусок отбит (прозрачно), край рваный и резкий */}
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -60 0 0 0 42.8" result="mask" />
          <feComposite in="rough" in2="mask" operator="in" />
        </>
      ) : null}
    </filter>
  </svg>
);

// Грязь на фоне: дым на чёрном, пятна на бумаге, разводы на красном — своя на каждой склейке
// Мрачная картинка на фоне: поля скана срезаны, цвет берёт у гаммы (luminosity), медленно наезжает.
// Главные — тени и слова: каждую картинку приводим к одной яркости (светлые темнее, тёмные чуть светлее),
// контраст прижимаем, а за тенями и словом она размыта — чётко видна только по краям.
const lum = (hex: string) => [0.3, 0.59, 0.11].reduce((a, k, i) => a + (k * parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)) / 255, 0);
const Art: React.FC<{ p: BgPic; W: number; H: number; kind: Kind; bg: string; t: number; n: number }> = ({ p, W, H, kind, bg, t, n }) => {
  const [l, up, r, dn] = p.crop ?? [0, 0, 0, 0];
  const iw = p.w ?? W;
  const ih = p.h ?? H;
  const k = Math.max(W / (iw * (1 - l - r)), H / (ih * (1 - up - dn)));
  // лишнее по высоте режем больше снизу: своды и небо важнее земли
  const x = W / 2 - k * iw * (l + (1 - l - r) / 2);
  const y = -k * ih * up - (k * ih * (1 - up - dn) - H) * 0.35;
  const z = 1.03 + 0.012 * Math.min(6, t);
  // тип картинки: средняя яркость, разброс, мелкие детали (app/gothicTone.ts)
  const [mean, dev, fine] = p.tone ?? [0.45, 0.17, 0.12];
  // какой она должна стать: на тёмном — чуть светлее фона, чтобы тени читались; на цветном — вровень с ним
  const base = lum(bg);
  const [goal, spread] = kind === "dark" ? [base + 0.055, 0.105] : kind === "paper" ? [0.86, 0.08] : [base * 1.05, base * 0.26];
  const g = Math.max(0.12, Math.min(0.75, spread / dev));
  const br = Math.max(0.08, g + 2 * (goal - g * mean)); // contrast → brightness дают y = g·x + (goal − g·mean)
  const tone = `grayscale(1) contrast(${(g / br).toFixed(3)}) brightness(${br.toFixed(3)})`;
  const sharp = 1 - 0.4 * clamp01((fine - 0.06) / 0.2); // рябые гравюры — мягче
  const edge = `radial-gradient(ellipse 62% 66% at 50% 56%, rgba(0,0,0,0.35) 38%, #000 88%)`;
  const img = (blur: number) => (
    <Img
      src={p.src}
      style={{ position: "absolute", left: x, top: y, width: k * iw, height: k * ih, maxWidth: "none", scale: z.toFixed(4), transformOrigin: `${W / 2 - x + (n % 2 ? 0.12 : -0.12) * W}px ${H * 0.42 - y}px`, filter: blur ? `blur(${blur.toFixed(1)}px)` : undefined }}
    />
  );
  return (
    <AbsoluteFill
      style={{
        mixBlendMode: kind === "paper" ? "multiply" : "luminosity",
        opacity: kind === "dark" ? 0.88 : 0.75,
        filter: tone,
        WebkitMaskImage: "radial-gradient(ellipse at 50% 45%, #000 50%, transparent 96%)",
        maskImage: "radial-gradient(ellipse at 50% 45%, #000 50%, transparent 96%)",
      }}
    >
      {img(Math.min(W, H) * 0.016)}
      <AbsoluteFill style={{ opacity: sharp, WebkitMaskImage: edge, maskImage: edge }}>{img(0)}</AbsoluteFill>
    </AbsoluteFill>
  );
};

const BgTex: React.FC<{ W: number; H: number; kind: Kind; dirt: string; seed: number; id: string; shift: number }> = ({ W, H, kind, dirt, seed, id, shift }) => {
  // цвет пятен и как шум превращается в прозрачность (k·шум + b)
  const [k, b, op, blend] = kind === "dark" ? [1.8, -0.85, 0.28, "screen"] : kind === "paper" ? [3.2, -1.55, 0.8, "multiply"] : [2.6, -1.05, 0.9, "multiply"];
  const [r, g, bl] = dirt.split(" ");
  return (
    <svg width={W} height={H} style={{ position: "absolute", inset: 0, mixBlendMode: blend as React.CSSProperties["mixBlendMode"], opacity: op as number }}>
      <filter id={id} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency={`${(2.2 / wide(W, H)).toFixed(5)} ${(3.4 / H).toFixed(5)}`} numOctaves={5} seed={seed} />
        <feColorMatrix type="matrix" values={`0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${bl}  ${k} 0 0 0 ${b}`} />
      </filter>
      <rect x={-W * 0.05 + shift} y={0} width={W * 1.1} height={H} filter={`url(#${id})`} />
    </svg>
  );
};

// Глитч как в референсе: рвётся только фигура — тонкие полоски головы и плеч сползают вбок
// (фон, дым и буквы не трогаем); сверху — несколько тонких красных линий через кадр
const Slices: React.FC<{ id: string; W: number; H: number; k: number; seed: number }> = ({ id, W, H, k, seed }) => (
  <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
    <filter id={id} x="-30%" y="0" width="160%" height="100%" colorInterpolationFilters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency={`0.00001 ${(1 / (H * 0.04)).toFixed(4)}`} numOctaves={1} seed={seed} result="n" />
      <feComponentTransfer in="n" result="bands">
        <feFuncR type="discrete" tableValues="0.5 0.5 0.5 0.15 0.5 0.5 0.9 0.5 0.5 0.5 0.3 0.5 0.5 0.8 0.5 0.5 0.05 0.5 0.5 0.65" />
      </feComponentTransfer>
      <feColorMatrix in="bands" type="matrix" values="1 0 0 0 0  0 0 0 0 0.5  0 0 0 0 0  0 0 0 0 1" result="d" />
      <feDisplacementMap in="SourceGraphic" in2="d" scale={(W * 0.11 * k).toFixed(1)} xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </svg>
);

// ---- фигура ----

// ---- Кирилл с другом ----
// Тени вырезаны из их фото (2026-12-23): a — со спины, профиль влево; b — лицом, рука на поясе.
// Вариант «плечом к плечу + проход» выбрал Кирилл. Одинаково в студии и в TitryStudio
// neck — где сгибается шея: x0..x1 — её края, y — низ волос, до y + 34 голова заходит на тело (шва не видно)
const MAN = {
  a: { src: duoA, w: 549, h: 1302, head: 224, neck: { x0: 145, x1: 290, y: 203 }, feet: [169, 429] as const, seed: 3 },
  b: { src: duoB, w: 861, h: 1570, head: 366, neck: { x0: 262, x1: 470, y: 330 }, feet: [51, 704] as const, seed: 8 },
};
// «Тени качаются в бит» (Кирилл выбрал из пяти движений 2026-12-23): голова падает ровно на бит, плечи — через один.
// lyrics.nod === false — стоят неподвижно
const Nod = React.createContext<{ on: boolean; beats: number[]; dropAt: number }>({ on: false, beats: [], dropAt: 0 });
const STILL = { rot: 0, nod: 0, dy: 0, hy: 0, hs: 1 };
// rot, nod — наклон тела и головы, градусы; dy, hy — насколько приседают тело и голова, доли роста; hs — сжатие головы по высоте
const useNod = (who: "a" | "b") => {
  const { on, beats, dropAt } = React.useContext(Nod);
  const t = useCurrentFrame() / useVideoConfig().fps;
  if (!on || beats.length < 2) return STILL;
  // быстрый темп (от 150) — кивают через бит, иначе голова дёргается; дроп всегда приходится на кивок
  const step = (beats[beats.length - 1] - beats[0]) / (beats.length - 1) < 0.4 ? 2 : 1;
  const beat = (beatPos(t, beats) - Math.round(beatPos(dropAt, beats))) / step;
  const down = Math.pow(0.5 + 0.5 * Math.cos((beat - (who === "a" ? 0 : 0.05)) * Math.PI * 2), 1.6);
  const lr = Math.cos(beat * Math.PI);
  return who === "a"
    ? { rot: 1.9 * lr, nod: 5 - 17 * down, dy: 0.018 * down, hy: 0.004 * down, hs: 1 }
    : { rot: -1.9 * lr, nod: 6.5 * lr, dy: 0.018 * down, hy: 0.013 * down, hs: 1 - 0.07 * down };
};
// Стиль придуман под 16:9. В других форматах рисуем его в таком же «кадре» и вписываем, а не растягиваем:
// figBox — мерка для теней (u — «высота кадра» для них, y — откуда её отсчитывать): в узком кадре — от ширины, чтобы оба
// влезли и не закрыли слова; wide — ширина 16:9 для фона, дыма и пятен: лишнее по бокам обрезается. В 16:9 всё как было
const figBox = (W: number, H: number) => {
  const u = Math.min(H, W * 0.85);
  return { u, y: (H - u) / 2, narrow: W < u * 1.2 };
};
const wide = (W: number, H: number) => Math.max(W, (H * 16) / 9);
// x — середина головы (пиксели), top — макушка, h — рост вырезки (доли мерки u)
const Man: React.FC<{ who: "a" | "b"; x: number; top: number; h: number; W: number; H: number; flip?: boolean; op?: number }> = ({ who, x, top, h, W, H, flip, op = 1 }) => {
  const m = MAN[who];
  const { u, y: y0 } = figBox(W, H);
  const k = (h * u) / m.h;
  const { x0, x1, y } = m.neck;
  const pose = useNod(who);
  const q = flip ? STILL : pose; // прохожий идёт сам
  const px = (v: number) => `${(v * k).toFixed(2)}px`;
  const poly = (pts: [number, number][]) => `polygon(${pts.map(([a, b]) => `${px(a)} ${px(b)}`).join(",")})`;
  const img: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", maxWidth: "none" };
  return (
    <div
      style={{
        position: "absolute",
        left: x - (flip ? m.w - m.head : m.head) * k,
        top: y0 + top * u,
        width: m.w * k,
        height: m.h * k,
        scale: flip ? "-1 1" : undefined,
        opacity: op,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          transformOrigin: `${px(m.head)} 100%`,
          transform: `translateY(${px(q.dy * m.h)}) rotate(${q.rot.toFixed(3)}deg)`,
        }}
      >
        {/* в высоком кадре вырезка кончается раньше низа — тело просто продолжается */}
        <div style={{ position: "absolute", top: "99.5%", left: px(m.feet[0]), width: px(m.feet[1] - m.feet[0]), height: "60%", background: "#060606" }} />
        <Img src={m.src} style={{ ...img, clipPath: poly([[0, y], [m.w, y], [m.w, m.h], [0, m.h]]) }} />
        <Img
          src={m.src}
          style={{
            ...img,
            clipPath: poly([[0, 0], [m.w, 0], [m.w, y + 2], [x1, y + 2], [x1, y + 34], [x0, y + 34], [x0, y + 2], [0, y + 2]]),
            transformOrigin: `${px((x0 + x1) / 2)} ${px(y + 20)}`,
            transform: `translateY(${px(q.hy * m.h)}) rotate(${q.nod.toFixed(3)}deg) scaleY(${q.hs.toFixed(4)})`,
          }}
        />
      </div>
    </div>
  );
};
// alone — до дропа в «проходе»: второй один по центру; первый проходит мимо камеры и с дропа встаёт рядом
const Duo: React.FC<{ W: number; H: number; alone: boolean }> = ({ W, H, alone }) => {
  const { u, narrow } = figBox(W, H);
  const c = W / 2 - (narrow && !alone ? u * 0.05 : 0); // в узком кадре чуть левее, иначе локоть второго режется краем
  return (
    <AbsoluteFill>
      {!alone && <Man who="a" x={c - (u * 2) / 9} top={0.2} h={1.27} op={0.86} W={W} H={H} />}
      <Man who="b" x={alone ? c : c + (u * 14) / 75} top={0.19} h={1.2} W={W} H={H} />
    </AbsoluteFill>
  );
};

// Плотность фигуры поверх букв. Было 0.9 — чёрные буквы на красном терялись, Кирилл попросил чуть прозрачнее
const FIG_OP = 0.68;
const Figure: React.FC<{ p: BgPic | null; W: number; H: number; alone?: boolean }> = ({ p, W, H, alone = false }) => {
  if (!p) return <Duo W={W} H={H} alone={alone} />;
  const st: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 35%" };
  if (p.kind === "video") return <Video src={p.src} muted loop objectFit="cover" style={{ ...st, filter: "grayscale(1) contrast(1.5) brightness(1.3)" }} />;
  if (p.cut) return <Img src={p.cut} style={{ ...st, objectFit: "contain", objectPosition: "50% 100%", filter: "grayscale(1) brightness(0.22) contrast(1.6)" }} />;
  return <Img src={p.src} style={{ ...st, filter: "grayscale(1) contrast(1.5) brightness(1.3)" }} />;
};

// Второй вариант — «Силуэт: проход»: перед дропом через кадр слева направо один раз проходит
// огромная тень. Кадр темнеет, за ней горит свет; ровно на дропе она уходит — вспышка и толчок.
// (Проходы каждые 2,5–3,5 с и пропадание через кадр Кирилл попросил убрать 2026-12-23.)
const PASS_LEN = 2.3; // сек: проход через весь кадр
const HIT_LEN = 0.45; // сек: вспышка на дропе

// ---- мрачный фильтр поверх всего ----
// Выбор Кирилла 2026-12-23 из пяти: пепел (чуть прозрачный) + еле заметный «холодный мрак». Не усиливать
// Дым — бесшовная текстура, две копии подряд едут вбок
const Smoke: React.FC<{ src: string; t: number; W: number; H: number; v: number; z?: number; y?: number; op: number; black?: boolean; blend?: React.CSSProperties["mixBlendMode"]; off?: number }> = ({ src, t, W, H, v, z = 1.3, y = 0, op, black, blend = "normal", off = 0 }) => {
  const Wc = wide(W, H);
  const w = Math.round(Wc * z);
  const x = Math.round(((((t * v + off) * Wc) % w) + w) % w);
  const dx = (W - Wc) / 2;
  return (
    <AbsoluteFill style={{ opacity: op, mixBlendMode: blend, overflow: "hidden", filter: black ? "brightness(0)" : undefined }}>
      {[-1, 0].map((i) => (
        <Img key={i} src={src} style={{ position: "absolute", left: dx + x + i * w, top: y * H, width: w, height: H * z, maxWidth: "none" }} />
      ))}
    </AbsoluteFill>
  );
};
const Ash: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => (
  <AbsoluteFill style={{ opacity: 0.6 }}>
    {Array.from({ length: 70 }, (_, i) => {
      const q = (k: string) => rnd(`ash${i}${k}`);
      const near = q("n") < 0.14;
      const sp = near ? 0.32 + q("s") * 0.2 : 0.08 + q("s") * 0.12;
      const y = ((q("y") + t * sp) % 1.15) - 0.07;
      const x = (((q("x") + t * 0.05 + 0.02 * Math.sin(t * (0.8 + q("f")) + i)) % 1.1) + 1.1) % 1.1 - 0.05;
      const d = W * (near ? 0.007 + q("d") * 0.008 : 0.0014 + q("d") * 0.0024);
      return <div key={i} style={{ position: "absolute", left: x * W, top: y * H, width: d, height: d * (0.5 + q("h") * 0.5), borderRadius: "45% 55% 60% 40%", background: "#b9b2a8", opacity: near ? 0.28 : 0.6, rotate: `${(t * 90 * (q("r") - 0.5) + i * 40).toFixed(1)}deg`, filter: near ? `blur(${(W * 0.0028).toFixed(1)}px)` : undefined }} />;
    })}
  </AbsoluteFill>
);
const ASH_IN = 1.5; // сек: пепел проявляется в начале ролика
const COLD = "saturate(0.86) contrast(1.05)"; // на саму картинку
const Gloaming: React.FC<{ t: number; W: number; H: number; ash: boolean }> = ({ t, W, H, ash }) => (
  <>
    <AbsoluteFill style={{ background: "#7f97a6", mixBlendMode: "multiply", opacity: 0.2 }} />
    <Smoke src={smoke1} t={t} W={W} H={H} v={0.04} op={0.17} blend="screen" y={-0.1} />
    <Smoke src={smoke2} t={t} W={W} H={H} v={-0.03} op={0.32} black off={0.3} />
    {/* пепел не выскакивает, а плавно появляется */}
    {ash && (
      <AbsoluteFill style={{ opacity: clamp01(t / ASH_IN) }}>
        <Ash t={t} W={W} H={H} />
      </AbsoluteFill>
    )}
  </>
);

// Свет за прохожим: под буквами и центральной фигурой, чтобы не выбеливал их; чуть мерцает и разгорается к дропу
const PassLight: React.FC<{ W: number; x: number; p: number; dark: number; light: string; flash: boolean; frame: number }> = ({ W, x, p, dark, light, flash, frame }) => {
  const k = (0.55 + 0.45 * p) * (flash ? 0.8 + 0.2 * rnd(`sil-pl${Math.floor(frame / 3)}`) : 1);
  return (
    <>
      <AbsoluteFill style={{ background: "#000", opacity: 0.35 * dark }} />
      <AbsoluteFill
        style={{
          mixBlendMode: "screen",
          opacity: k * Math.min(1, dark * 1.6),
          translate: `${(x - W * 0.03).toFixed(1)}px 0px`,
          background: `radial-gradient(ellipse 46% 78% at 50% 42%, rgba(${light},0.95) 0%, rgba(${light},0.4) 45%, rgba(${light},0) 100%)`,
        }}
      />
    </>
  );
};

// Тень на проходе. Всегда силуэт (вырезанная из фото фигура или прохожий): целое видео ехало бы прямоугольником
const Passing: React.FC<{ W: number; H: number; x: number; p: number; light: string; pic: BgPic | null }> = ({
  W,
  H,
  x,
  p,
  light,
  pic,
}) => {
  const bob = Math.abs(Math.sin(p * Math.PI * 3)) * H * 0.014; // шаги: корпус чуть приподнимается
  return (
    <>
      <AbsoluteFill
        style={{
          translate: `${x.toFixed(1)}px ${(pic ? H * 0.2 - bob : -bob).toFixed(1)}px`,
          scale: pic ? "1.75" : undefined,
          opacity: pic ? 1 : 0.84,
          // прохожий — не в фокусе, как в референсе; своя фигура — резкая, с тонким светом и шлейфом
          filter: pic
            ? `brightness(0.4) blur(${(W * 0.0012).toFixed(1)}px) drop-shadow(0 0 ${(W * 0.003).toFixed(1)}px rgba(${light},0.55)) drop-shadow(${(-W * 0.022).toFixed(1)}px 0 ${(W * 0.012).toFixed(1)}px rgba(0,0,0,0.7))`
            : `blur(${(W * 0.0045).toFixed(1)}px)`,
        }}
      >
        {pic ? <Figure p={pic} W={W} H={H} /> : <Man who="a" x={W * 0.6} top={0} h={2.35} flip W={W} H={H} />}
      </AbsoluteFill>
    </>
  );
};

// ---- Концовка (Кирилл, 2026-12-23): звук уходит под воду, кадр просто темнеет, из черноты — надпись и тени ----
// (Переход «тёмная вода с волной» Кирилл забраковал — только затемнение, без эффектов.)
const DIM = 1.2; // сек: затемнение
const OUT_FROM = 0.15; // сек после конца эдита: кадр уже чёрный, начинается концовка
// Время пепла: летит непрерывно, под водой тормозит (в «Под водой» потом всплывает, как пузырьки)
const ashTime = (t: number, D: number, end: number) => {
  const d = t - (D - DIM * 0.75);
  if (d <= 0) return t;
  const k = 1.8; // сек торможения
  const m = Math.min(d, k);
  return t - (1 - end) * ((m * m) / (2 * k) + Math.max(0, d - k));
};
const OUT_GONE = 0.9; // сек: концовка тает
const OUT_IN = 0.3; // сек темноты до надписи
const Outro: React.FC<{ o: NonNullable<LyricsProps["outro"]>; t: number; W: number; H: number; gamma: Gamma; pic: BgPic | null; figure: boolean }> = ({ o, t, W, H, gamma, pic, figure }) => {
  const { u, y: y0, narrow } = figBox(W, H);
  const show = (at: number, len: number) => ease(clamp01((t - at) / len));
  const water = o.look === "water";
  const inside = o.look === "letters";
  const rim = o.look === "rim";
  const light = water ? "70,130,165" : gamma.light;
  const lit = show(OUT_FROM, 1.6);
  const word = show(OUT_IN + (inside ? 0 : 0.35), 0.8);
  const date = show(OUT_IN + (inside ? 0.6 : 0.95), 0.8);
  const gone = 1 - show(o.len - OUT_GONE, OUT_GONE - 0.05);
  // надпись: «внутри букв» — крупно по центру, в остальных — ниже голов, поверх тёмных плеч
  const fit = (W * (inside ? 0.84 : narrow ? 0.8 : 0.56)) / Math.max(20, textWidth(o.title, FONT, 100));
  const fs = Math.min(100 * fit, u * (inside ? 0.5 : 0.3));
  const fs2 = fs * (inside ? 0.3 : 0.4);
  const sway = water ? 1 : 0;
  const c = W / 2 - (narrow ? u * 0.05 : 0);
  const men: ["a" | "b", number, number, number][] = [["a", c - (u * 2) / 9, 0.2, 1.27], ["b", c + (u * 14) / 75, 0.19, 1.2]];
  const line = (text: string, size: number, k: number, id: string, seed: number) => (
    <div style={{ fontFamily: FONT.family, fontWeight: FONT.weight, fontSize: size, lineHeight: 1.22, color: gamma.pale[0], whiteSpace: "pre", opacity: k, filter: `blur(${((1 - k) * W * 0.012).toFixed(1)}px) drop-shadow(0 0 ${(size * 0.1).toFixed(1)}px rgba(${gamma.pale[1]},0.3))`, letterSpacing: size * (id[0] === "d" ? 0.06 : 0.01) }}>
      <Torn id={`sil-out-${id}`} fs={size} seed={seed} holes={id[0] !== "d"} />
      <span style={{ display: "inline-block", transform: `scaleY(${TALL})`, filter: `url(#sil-out-${id})` }}>{text}</span>
    </div>
  );
  // part: 0 — всё, 1 — только название, 2 — только дата (место то же)
  const title = (part: number) => (
    <div style={{ position: "absolute", left: 0, right: 0, top: inside ? H * 0.5 : y0 + u * 0.7, transform: `translateY(-50%) scale(${(1 + 0.008 * t).toFixed(4)})`, display: "flex", flexDirection: "column", alignItems: "center", gap: fs * 0.1 }}>
      {line(o.title, fs, part === 2 ? 0 : word, `t${part}`, 11)}
      {o.sub && line(o.sub, fs2, part === 1 ? 0 : date, `d${part}`, 23)}
    </div>
  );
  // своя фигура из «Клипов» — вместо двух теней
  const men2 = (extra: React.CSSProperties) => (!figure ? null : pic ? (
    <AbsoluteFill style={extra}>
      <Figure p={pic} W={W} H={H} />
    </AbsoluteFill>
  ) : men.map(([who, x, top, h], i) => (
    <AbsoluteFill key={who} style={{ ...extra, translate: `${(sway * W * 0.006 * Math.sin(t * 0.9 + i * 2)).toFixed(1)}px ${(sway * H * (0.012 * t + 0.006 * Math.sin(t * 0.7 + i))).toFixed(1)}px`, rotate: `${(sway * 0.5 * Math.sin(t * 0.8 + i * 1.7)).toFixed(3)}deg` }}>
      <Man who={who} x={x} top={top} h={h} W={W} H={H} />
    </AbsoluteFill>
  )));
  return (
    <AbsoluteFill style={{ background: "#020202", overflow: "hidden" }}>
      <AbsoluteFill style={{ opacity: gone }}>
        {!inside && !rim && (
          <AbsoluteFill style={{ opacity: lit }}>
            <AbsoluteFill style={{ background: water ? `radial-gradient(ellipse 70% 90% at 50% -8%, rgba(${light},0.75) 0%, rgba(${light},0.28) 45%, rgba(${light},0.03) 100%)` : `radial-gradient(ellipse ${narrow ? 75 : 42}% ${narrow ? 34 : 62}% at 50% ${((y0 + u * 0.36) / H) * 100}%, rgba(${light},0.62) 0%, rgba(${light},0.24) 45%, rgba(${light},0) 100%)` }} />
            {water && Array.from({ length: 7 }, (_, i) => (
              <div key={i} style={{ position: "absolute", left: W * (0.5 + (i - 3) * 0.1), top: -H * 0.1, width: W * (0.02 + 0.03 * rnd(`ray${i}`)), height: H * 1.1, transformOrigin: "50% 0", rotate: `${((3 - i) * 7 + 2.5 * Math.sin(t * 0.5 + i * 1.3)).toFixed(2)}deg`, background: `linear-gradient(rgba(170,215,230,${(0.2 + 0.12 * Math.sin(t * 0.8 + i * 2.1)).toFixed(3)}), rgba(170,215,230,0) 80%)`, filter: `blur(${(W * 0.009).toFixed(1)}px)` }} />
            ))}
            <Smoke src={smoke1} t={t} W={W} H={H} v={0.012} op={water ? 0.16 : 0.3} blend="screen" off={0.3} />
          </AbsoluteFill>
        )}
        {!inside && men2({ opacity: rim ? lit : 1, filter: rim ? `brightness(0.3) drop-shadow(0 ${(-H * 0.0022).toFixed(1)}px ${(H * 0.0008).toFixed(1)}px rgba(${light},0.95)) drop-shadow(${(H * 0.0012).toFixed(1)}px 0 ${(H * 0.002).toFixed(1)}px rgba(${light},0.6))` : `brightness(0.4)` })}
        {/* снизу тени тонут в темноте */}
        {!inside && <AbsoluteFill style={{ background: `linear-gradient(transparent ${(((y0 + u * 0.6) / H) * 100).toFixed(1)}%, rgba(2,2,2,${water ? 0.6 : 0.9}) ${(((y0 + u) / H) * 100).toFixed(1)}%)` }} />}
        {title(inside ? 1 : 0)}
        {inside && <AbsoluteFill style={{ mixBlendMode: "multiply", opacity: 0.74, translate: `0px ${(-H * 0.02).toFixed(1)}px` }}>{men2({})}</AbsoluteFill>}
        {inside && title(2)}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

type SubProps = { lyrics: LyricsProps; duration: number; audioSrc: string | null; audioStart: number; beats?: number[] };
export const SilhouettePassVideo: React.FC<SubProps> = (p) => <SilhouetteVideo {...p} pass />;

export const SilhouetteVideo: React.FC<SubProps & { pass?: boolean }> = ({
  lyrics,
  duration: whole,
  audioSrc,
  audioStart,
  beats = [],
  pass = false,
}) => {
  useOwnFonts();
  const outro = lyrics.outro ?? null;
  const duration = whole - (outro?.len ?? 0); // сам эдит; дальше — концовка
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const off = useOff();
  const words = lyrics.words;
  const fixed = off.has("colors");
  const bySyl = !off.has("cuts");
  const sw = SWAPS[lyrics.swap ?? "cut"] ?? CUT;
  const gamma = GAMMAS[lyrics.gamma ?? "blood"] ?? GAMMAS.blood;
  const schemes = React.useMemo(() => schemesOf(gamma), [gamma]);
  const dropAt = Math.min(duration, lyrics.dropAt ?? duration * 0.6);
  const shots = React.useMemo(() => buildShots(schemes, words, fixed, bySyl && sw.syl, sw, pass ? dropAt : null), [schemes, words, fixed, bySyl, sw, pass, dropAt]);
  const si = shotAt(shots, t);
  const shot = si >= 0 ? shots[si] : null;
  // в паузе и до первого слова — цвета последней склейки (или чёрный)
  const sc = shot?.sc ?? schemes[1];
  const key = shot?.bk ?? "start";
  const r = (k: string) => rnd(`sil-${k}${key}`);
  // первая склейка этого фона и фон до неё
  let bi0 = si;
  while (bi0 > 0 && shots[bi0 - 1].bk === key) bi0--;
  const before = bi0 > 0 ? shots[bi0 - 1] : null;
  const a = shot ? t - shots[bi0].t0 : t; // сколько этот фон на экране
  const m = before && sw.mix && key !== "drop" ? ease(clamp01(a / sw.mix)) : 1;

  // свои картинки/видео: фигура — вырезанные из фона фото, иначе первое; остальные видео/фото — мрачный фон
  const back = (lyrics.pics ?? []).filter((p) => p.role === "back"); // мрачные картинки, которые нашла студия, — только фон
  const pics = (lyrics.pics ?? []).filter((p) => p.role !== "back");
  const cutPics = pics.filter((p) => p.cut);
  const figPool = cutPics.length ? cutPics : pics.slice(0, 1);
  const bgPool = [...pics.filter((p) => !figPool.includes(p)), ...back];
  const lineOf = (x: Shot | null) => (sw.line ? (x?.ln ?? 0) : Math.max(0, words.slice(0, (x?.wi ?? 0) + 1).filter((w, j) => j === 0 || w.br).length - 1));
  const lineNo = lineOf(shot);
  const pic = figPool.length ? figPool[lineNo % figPool.length] : null;

  const drawWord = (live: Shot) => {
    const sc = live.sc;
    const r = (k: string) => rnd(`sil-${k}${live.key}`);
    const a = t - live.t0;
    const len = live.t1 - live.t0;
    const next = shots[live.n + 1];
    // тот же текст дальше (слог → слово): уже стоит на месте, не гасим и не проявляем заново
    const more = !!next && next.wi === live.wi && !!next.text;
    const hard = live.bk === "drop" && shots[live.n - 1]?.bk !== "drop"; // слово, на которое пришёлся дроп
    const inn = sw.inn && !hard ? ease(clamp01((a + 1 / fps) / Math.min(sw.inn, len * 0.5))) : 1;
    const o = t - live.t1;
    const out = o < 0 ? 0 : clamp01(o / Math.max(0.001, sw.out));
    if (o >= 0 && (!sw.out || out >= 1 || (next?.bk === "drop" && live.bk !== "drop"))) return null;
    const op = (o < 0 ? inn : sw.keep * Math.pow(1 - out, more ? 1 : 1.5));
    const full = live.full;
    // размер — по всему слову: слог стоит на своём месте и размере
    const fs = Math.min((W * 0.92) / Math.max(1, textWidth(full, FONT, 100) / 100), (H * 0.84) / TALL);
    const wObj = words[live.wi];
    const ink = wObj?.kw?.color ?? sc.ink;
    const seed = Math.floor(r("s") * 900);
    const id = `sil-torn-${live.n}`;
    const soft = sw.calm === 1 && r("f") < 0.2 ? 1.5 + r("ff") * 2.5 : 0.6; // иногда слово не в фокусе
    const ghost = !off.has("ghost") && r("h") < 0.3;
    const glow = `drop-shadow(0 0 ${(fs * 0.035).toFixed(1)}px rgba(${sc.glow},${sc.kind === "dark" ? 0.55 : 0.25}))`;
    // слог: та часть слова, что уже спета, — на своём месте (остальные буквы невидимы)
    const shownLen = [...live.text].length;
    const chars = [...full];
    const word = (extra?: React.CSSProperties) => (
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: FONT.family,
          fontWeight: FONT.weight,
          fontSize: fs,
          lineHeight: 1,
          color: ink,
          whiteSpace: "pre",
          letterSpacing: fs * -0.012,
          ...extra,
        }}
      >
        <span style={{ display: "inline-block", transform: `scaleY(${TALL})`, filter: `url(#${id})` }}>
          {chars.map((c, k) => (
            <span key={k} style={{ opacity: k < shownLen ? 1 : 0 }}>
              {c}
            </span>
          ))}
        </span>
      </div>
    );
    // слог по центру кадра, как в примере: сдвигаем на половину невидимого хвоста
    const tailW = shownLen < chars.length ? textWidth(chars.slice(shownLen).join(""), FONT, fs) + fs * -0.012 * (chars.length - shownLen) : 0;
    const dx = tailW / 2 + (r("x") - 0.5) * W * 0.03 * sw.calm;
    const dy = (r("y") - 0.5) * H * 0.04 * sw.calm;
    const push = 1 + 0.02 * a + r("z") * 0.04 * sw.calm + (o > 0 ? 0.05 * out : 0); // слово чуть наезжает за склейку
    const bl = soft + W * (sw.blurIn * (1 - inn) + sw.blurOut * out);
    return (
      <AbsoluteFill key={live.n} style={{ opacity: op, translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px`, scale: push.toFixed(4), filter: `blur(${bl.toFixed(1)}px) ${glow}` }}>
        <Torn id={id} fs={fs} seed={seed} holes={!off.has("holes")} />
        {ghost && word({ opacity: 0.35, translate: `${(fs * (r("gx") - 0.5) * 0.25).toFixed(1)}px ${(fs * 0.03).toFixed(1)}px`, filter: `blur(${(fs * 0.03).toFixed(1)}px)` })}
        {word()}
      </AbsoluteFill>
    );
  };
  const body = shots
    .slice(Math.max(0, si - sw.tail), si + 1)
    .filter((x) => x.text)
    .map(drawWord);

  // фигура: еле плывёт, на каждой склейке чуть другая крупность и место
  const place = (k: string, n: string) => rnd(`sil-${n}${k}`);
  const go = (n: string) => {
    const to = 0.5 + (r(n) - 0.5) * (sw.calm === 1 ? 1 : 0.6);
    if (!before || !sw.mix) return to;
    const from = 0.5 + (place(before.bk, n) - 0.5) * 0.6;
    return from + (to - from) * ease(clamp01(a / (sw.mix * 2)));
  };
  const fx = W * (0.01 * drift(t * 0.6, 4) + (go("fx") - 0.5) * 0.06);
  const fy = H * (0.006 * drift(t * 0.5, 5) + go("fy") * 0.03);
  const fz = 1 + go("fz") * 0.08 + 0.006 * Math.sin(t * 1.3);
  const double = !off.has("double") && r("d") < 0.4; // огромная размытая тень сбоку
  const dside = r("ds") < 0.5 ? -1 : 1;

  // тряска как в референсе: кадр почти стоит и рывками прыгает вбок на 0,2–0,6% ширины,
  // держится 2–4 кадра (без плавности и поворота); на части склеек — короткий толчок посильнее
  let sx = 0;
  let sy = 0;
  if (!off.has("shake")) {
    const hold = 2 + Math.floor(rnd(`sil-shh${Math.floor(frame / 6)}`) * 3);
    const step = Math.floor(frame / hold);
    const q = (k: string) => rnd(`sil-sh${hold}-${step}${k}`);
    if (q("on") < 0.5) sx = (q("x") < 0.5 ? -1 : 1) * W * (0.002 + q("a") * 0.004);
    if (q("y") < 0.15) sy = (q("yy") - 0.5) * H * 0.004;
    if (r("j") < 0.3 && a < 2 / fps) sx += (r("jx") < 0.5 ? -1 : 1) * W * 0.008;
  }

  // глитч: на части склеек первые ~0,25 с + редкие короткие сбои посреди склейки; полоски меняются каждые 2 кадра
  const gOn = !off.has("glitch");
  const gCut = gOn && r("g") < 0.3 && a < 0.25 ? 1 : 0;
  const gMicro = gOn && rnd(`sil-mg${Math.floor(frame / 3)}`) < 0.03 ? 0.7 : 0;
  const gk = Math.max(gCut, gMicro);
  const sliceId = "sil-slices";
  const lines = gk > 0 && rnd(`sil-lnon${Math.floor(frame / 2)}`) < 0.75 ? Array.from({ length: 3 + Math.floor(rnd(`sil-lnn${Math.floor(frame / 2)}`) * 2) }, (_, j) => 0.3 + rnd(`sil-ln${Math.floor(frame / 2)}${j}`) * 0.45) : [];

  // проход: pp — где тень (0 — ещё слева за кадром, 1 — ушла вправо, это дроп), hit — вспышка на дропе (1 → 0)
  const pp = pass && !off.has("figure") ? clamp01(1 - (dropAt - t) / Math.min(PASS_LEN, dropAt)) : 0;
  const walking = pp > 0 && pp < 1;
  const u = 2 * pp - 1;
  const passX = 0.92 * (0.45 * u + 0.55 * u * u * u) * W; // входит быстро, в середине нависает, вырывается к дропу
  const passDark = walking ? Math.sin(Math.PI * pp) : 0;
  const alone = pass && pp < 1; // на дропе (под вспышкой) встают вдвоём
  const hit = pp >= 1 && t < dropAt + HIT_LEN ? Math.pow(1 - (t - dropAt) / HIT_LEN, 2) : 0;

  const flick = 1 + 0.06 * (rnd(`sil-fl${Math.floor(frame / 2)}`) - 0.5);
  // с концовкой затемнение своё: чернеет к её началу, пепел остаётся поверх
  const dark = Math.max(fadeDark(t, duration, lyrics.fadeIn ?? 0, outro ? 0 : (lyrics.fadeOut ?? 0)), outro ? ease(clamp01((t - (duration + OUT_FROM - DIM)) / DIM)) : 0);
  // фон: пока новый проявляется, под ним ещё прошлый
  const backdrop = (x: Shot | null, n: string, op: number) => {
    const sc = x?.sc ?? schemes[1];
    const r = (k: string) => rnd(`sil-${k}${x?.bk ?? "start"}`);
    const ln = lineOf(x);
    const bgPic = bgPool.length ? bgPool[ln % bgPool.length] : null;
    const gloom = GLOOMS[(ln + Math.floor(rnd("sil-gl0") * 4)) % GLOOMS.length];
    // мрачное видео на фоне: еле видно, холоднее основного фона — своё пятно, а не грязь фона
    const gloomOp = sc.kind === "dark" ? 0.34 : sc.kind === "paper" ? 0.26 : 0.24;
    return (
      <AbsoluteFill key={n} style={{ opacity: op, isolation: "isolate" }}>
        {/* фон: неровный свет и грязь, своя на каждой склейке */}
        <AbsoluteFill style={{ background: `radial-gradient(ellipse at ${40 + 20 * r("lx")}% ${35 + 20 * r("ly")}%, ${sc.bg} 0%, ${sc.bg} 22%, ${sc.bg2} 110%)` }} />
        <BgTex W={W} H={H} kind={sc.kind} dirt={sc.dirt} seed={Math.floor(r("t") * 500)} id={`sil-tex-${x?.n ?? -1}`} shift={-Math.min(4.5, (x ? t - shots.find((y) => y.bk === x.bk)!.t0 : t)) * W * 0.01} />
        {!off.has("gloom") && bgPic?.role === "back" && <Art p={bgPic} W={W} H={H} kind={sc.kind} bg={sc.bg} t={x ? t - shots.find((y) => y.bk === x.bk)!.t0 : t} n={ln} />}
        {!off.has("gloom") && bgPic?.role !== "back" && (
          <AbsoluteFill
            style={{
              opacity: gloomOp,
              filter: "grayscale(0.7) sepia(0.15) hue-rotate(170deg) contrast(1.15)",
              WebkitMaskImage: "radial-gradient(ellipse at 50% 50%, #000 45%, transparent 85%)",
              maskImage: "radial-gradient(ellipse at 50% 50%, #000 45%, transparent 85%)",
            }}
          >
            {bgPic ? <Pic p={bgPic} style={{ filter: "grayscale(1) contrast(1.2) brightness(0.8)" }} /> : (
              // фонарь у «дождя» стоит справа — в узком кадре сдвигаем обрезку к нему
              <div style={{ position: "absolute", top: 0, left: (W - wide(W, H)) * (gloom === "rain" ? 0.9 : 0.5), width: wide(W, H), height: H }}>
                <Gloom kind={gloom} t={t} W={wide(W, H)} H={H} />
              </div>
            )}
          </AbsoluteFill>
        )}
      </AbsoluteFill>
    );
  };
  const grade = gamma.grade;
  const dropped = t >= dropAt;
  const maps = dropped ? grade?.after : grade?.before && [grade.before];
  const map = maps?.length ? maps[lineNo % maps.length] : null;
  return (
    <Nod.Provider value={{ on: lyrics.nod !== false, beats, dropAt: pass ? dropAt : 0 }}>
    <AbsoluteFill style={{ background: sc.bg2, overflow: "hidden" }}>
      {gk > 0 && <Slices id={sliceId} W={W} H={H} k={gk} seed={Math.floor(frame / 2) % 70} />}
      {map && <GradeMap id="sil-grade" stops={map} gain={grade?.gain ?? 1} />}
      <AbsoluteFill style={grade ? { isolation: "isolate", filter: map ? "url(#sil-grade)" : grade.tone } : undefined}>
      <AbsoluteFill style={{ filter: `brightness(${flick.toFixed(3)})${off.has("haze") ? "" : ` ${COLD}`}`, transform: `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${(1.02 + 0.07 * hit).toFixed(4)})` }}>
        {before && m < 1 && backdrop(before, "p", 1)}
        {backdrop(shot, "n", m)}
        {walking && <PassLight W={W} x={passX} p={pp} dark={passDark} light={sc.kind === "dark" ? gamma.light : "255,236,205"} flash={!off.has("strobe")} frame={frame} />}
        {double && pic && !walking && !off.has("figure") && (
          <AbsoluteFill
            style={{ mixBlendMode: "multiply", opacity: 0.45, translate: `${(dside * W * 0.3).toFixed(1)}px ${(H * 0.1).toFixed(1)}px`, scale: "1.9", filter: `blur(${(W * 0.012).toFixed(1)}px)` }}
          >
            <Figure p={pic} W={W} H={H} />
          </AbsoluteFill>
        )}
        {body}
        {/* фигура поверх букв: тёмная, буквы просвечивают сквозь неё */}
        {!off.has("figure") && (
          <AbsoluteFill style={{ mixBlendMode: "multiply", opacity: FIG_OP * (pic?.cut ? 1 - Math.min(1, 1.6 * passDark) : 1), translate: `${fx.toFixed(1)}px ${fy.toFixed(1)}px`, scale: fz.toFixed(4) }}>
            <Figure p={pic} W={W} H={H} alone={alone} />
            {/* глитч: та же фигура, полоски головы и плеч сползают вбок (только эта полоса кадра) */}
            {gk > 0 && (
              <AbsoluteFill style={{ filter: `url(#${sliceId})`, clipPath: "inset(12% 0 38% 0)" }}>
                <Figure p={pic} W={W} H={H} alone={alone} />
              </AbsoluteFill>
            )}
          </AbsoluteFill>
        )}
        {walking && <Passing W={W} H={H} x={passX} p={pp} light={sc.kind === "dark" ? gamma.light : "255,236,205"} pic={pic?.cut ? pic : null} />}
        {lines.map((y, j) => (
          <div key={j} style={{ position: "absolute", left: 0, right: 0, top: y * H, height: Math.max(1.5, H * 0.004), background: `rgba(${gamma.line},0.55)` }} />
        ))}
      </AbsoluteFill>
      {!off.has("haze") && <Gloaming t={t} W={W} H={H} ash={!outro} />}
      {grade && <GradeLight g={grade} t={t} swap={dropped} />}
      </AbsoluteFill>
      {outro && dark > 0 && <AbsoluteFill style={{ background: "#000", opacity: dark }} />}
      {outro && t >= duration + OUT_FROM && <Outro o={outro} t={t - duration} W={W} H={H} gamma={gamma} pic={pic?.cut ? pic : null} figure={!off.has("figure")} />}
      {outro && !off.has("haze") && (
        <AbsoluteFill style={{ opacity: clamp01(t / ASH_IN) * clamp01((whole - t) / OUT_GONE) }}>
          <Ash t={ashTime(t, duration, outro.look === "water" ? -0.5 : 0.35)} W={W} H={H} />
        </AbsoluteFill>
      )}
      <Grain W={W} H={H} frame={frame} opacity={0.28} freq={0.8} id="sil-grain" />
      <Vignette k={0.7} />
      {hit > 0 && <AbsoluteFill style={{ background: "#fff1dc", opacity: 0.6 * hit }} />}
      {!outro && dark > 0 && <AbsoluteFill style={{ background: "#000", opacity: dark }} />}
      <LyricsAudio src={outro?.audio ?? audioSrc} start={outro?.audio ? 0 : audioStart} duration={whole} fadeOut={lyrics.fadeOut ?? 0} />
    </AbsoluteFill>
    </Nod.Provider>
  );
};
