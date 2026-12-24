import React from "react";
import { AbsoluteFill, Easing, continueRender, delayRender, getRemotionEnvironment, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { MeltWord } from "./Melt";
import { GlassLayer } from "./Glass";
import wildHoneyTtf from "./assets/wild-honey.ttf";
import aliceInChainsTtf from "./assets/alice-in-chains.ttf";
import oswaldTtf from "./assets/oswald.ttf";
import { COMPAT_FONTS } from "./compatFonts";
import type { CamKey, FxBlock, LineDir } from "./director";

// Стиль «Титры»: текст вокала на экране ровно тогда, когда его поют.
// Белый фон, чёрный текст по центру. Текст идёт строками песни: слова строки
// появляются по одному, в момент пения, а в конце строки гаснут все вместе.
// Строки студия делит сама; Кирилл может разрезать или склеить их ножницами на таймлайне.
// Слова распознаёт сервер (tools/vocals.py + tools/lyrics.py), время — от начала ролика.

export type LyricWord = {
  w: string;
  s: number;
  e: number;
  br?: boolean; // с этого слова — новая строка
  nobr?: boolean; // склеено руками с прошлой строкой: здесь строку не рвать
  k?: string; // ключ слова (время начала в треке до правок) — для правок руками
  kw?: Keyword; // ключевое слово (тройной клик в предпросмотре): размер, цвет, появление, текстура
  slide?: boolean; // (у первого слова строки) строка наезжает снизу — включено Shift+кликом
  fixed?: boolean; // начало строки поставлено руками (ножницами) — строку больше не делим сами
  end?: number; // (у первого слова строки) строка гаснет в это время, поставлено руками
  dir?: LineDir; // (у первого слова строки) режиссура строки руками: место, размер, наклон, анимация, фон
  lt?: boolean; // строка печатается по буквам (порядок «По буквам»): s/e слова — время его первой и последней буквы
};
// Картинка или видео для фона подстиля
export type BgPic = {
  src: string;
  kind: "image" | "video";
  w?: number;
  h?: number;
  role?: string; // "hero" — главная картинка, "texture" — просвечивает фоном, "back" — только фон («Силуэт»)
  tone?: number[]; // яркость, разброс и мелкие детали картинки — по ним она подгоняется под тени и слова
  crop?: number[]; // поля скана, которые срезаем: [слева, сверху, справа, снизу] в долях
  cut?: string; // статуя без фона (PNG) — стоит отдельно поверх коллажа
  cw?: number;
  ch?: number;
};

export type LyricsProps = {
  words: LyricWord[];
  size?: number; // множитель размера текста (ползунок «Размер текста»)
  font?: string; // ключ из LYRIC_FONTS
  anim?: string; // ключ из LYRIC_ANIMS — как появляются слова и уходит строка
  fadeIn?: number; // сек: ролик проявляется из чёрного
  fadeOut?: number; // сек: ролик уходит в чёрный
  move?: string; // ключ из LYRIC_MOVES — как движется текст всё видео
  echo?: number; // эхо: большая размытая копия текста позади (0 — нет, 1 — как в примере)
  smear?: number; // «Из слова»: сила размытия при выезде слова (1 — как в примере, 0 — без размытия)
  strobe?: number; // стробоскоп: насколько темнеет кадр на каждой второй четверти доли (0 — нет)
  swap?: string; // «Силуэт»: как меняются слова — ключ из SIL_SWAPS
  gamma?: string; // «Силуэт»: цветовая гамма — ключ из SIL_GAMMAS
  nod?: boolean; // «Силуэт»: тени качаются в бит (false — стоят)
  tint?: string; // цвет подстиля «Психея»: bw | blue | blood | emerald | sepia
  trans?: Record<string, string>; // «Перевод»: строка (слова через пробел, без знаков) → перевод
  dropAt?: number; // «Силуэт: проход»: сек ролика, когда дроп, — к нему тень уходит из кадра
  sub?: string; // подстиль «Титров»: "" — обычные, "psyche" — Психея (Psyche.tsx)
  outro?: { title: string; sub: string; look: string; len: number; audio?: string } | null; // концовка «Силуэта»: надпись на чёрном после затемнения
  pics?: BgPic[]; // картинки/видео для фона подстиля (из «Клипов»)
  glass?: number; // «мокрое стекло»: 0 — нет, 1 — как в примере @hatlyrics, 2 — красивее (Glass.tsx)
  bgMode?: string; // фон: "white" | "black" | "flip" — меняется чёрный/белый на каждой строке
  place?: string; // "grow" — строка растёт из центра; "fixed" — слова сразу на своих местах, ряды слева
  bg?: string;
  ink?: string;
  dirs?: Record<string, LineDir>; // режиссура строк: ключ первого слова строки → настройки (director.tsx)
  fx?: FxBlock[]; // эффекты на дорожке (секунды ролика)
  cam?: CamKey[]; // точки камеры (секунды ролика)
  off?: string[]; // выключенные части подстиля (OFF_PARTS)
};

// Шрифты для текста. Системные шрифты macOS с русскими буквами (рендер идёт в браузере
// на этом же компьютере) и свои файлы из remotion/assets — их грузим сами, см. OWN_FONTS ниже.
export type LyricFont = { key: string; label: string; family: string; weight: number; italic?: boolean; caps?: boolean; track?: number };
export const LYRIC_FONTS: LyricFont[] = [
  { key: "helvetica", label: "Helvetica", family: "'Helvetica Neue', Helvetica, Arial, sans-serif", weight: 400 },
  { key: "helvetica-light", label: "Helvetica тонкий", family: "'Helvetica Neue', Helvetica, Arial, sans-serif", weight: 300 },
  { key: "helvetica-bold", label: "Helvetica жирный", family: "'Helvetica Neue', Helvetica, Arial, sans-serif", weight: 700 },
  { key: "avenir", label: "Avenir", family: "'Avenir Next', 'Helvetica Neue', sans-serif", weight: 500 },
  { key: "avenir-heavy", label: "Avenir жирный", family: "'Avenir Next', 'Helvetica Neue', sans-serif", weight: 800 },
  { key: "arialblack", label: "Arial Black", family: "'Arial Black', 'Helvetica Neue', sans-serif", weight: 900 },
  { key: "impact", label: "Impact", family: "Impact, 'Arial Narrow', sans-serif", weight: 400, caps: true, track: 0.02 },
  { key: "narrow", label: "PT Sans узкий", family: "'PT Sans Narrow', 'Arial Narrow', sans-serif", weight: 700, caps: true, track: 0.04 },
  { key: "din", label: "DIN узкий", family: "'DIN Condensed', 'PT Sans Narrow', sans-serif", weight: 700, caps: true, track: 0.01 },
  { key: "georgia", label: "Georgia", family: "Georgia, 'Times New Roman', serif", weight: 400 },
  { key: "times-italic", label: "Times курсив", family: "'Times New Roman', Times, serif", weight: 400, italic: true },
  { key: "baskerville", label: "Baskerville", family: "Baskerville, Georgia, serif", weight: 400 },
  { key: "palatino", label: "Palatino", family: "Palatino, 'Palatino Linotype', Georgia, serif", weight: 400 },
  { key: "typewriter", label: "Печатная машинка", family: "'American Typewriter', 'Courier New', monospace", weight: 400 },
  { key: "courier", label: "Courier", family: "'Courier New', Courier, monospace", weight: 700 },
  { key: "menlo", label: "Menlo (моно)", family: "Menlo, Monaco, monospace", weight: 400 },
  { key: "marker", label: "Маркер", family: "'Marker Felt', 'Chalkboard SE', sans-serif", weight: 400 },
  { key: "snell", label: "Прописной", family: "'Snell Roundhand', 'Apple Chancery', cursive", weight: 400 },
  { key: "wild-honey", label: "Wild Honey", family: "'KX Wild Honey', 'Helvetica Neue', sans-serif", weight: 400 },
  { key: "alice-in-chains", label: "Alice in Chains", family: "'KX Alice in Chains', 'Helvetica Neue', sans-serif", weight: 400 },
  { key: "oswald", label: "Oswald узкий", family: "'KX Oswald', Impact, sans-serif", weight: 700, caps: true },
];
export const lyricFont = (key?: string): LyricFont => LYRIC_FONTS.find((f) => f.key === key) ?? LYRIC_FONTS[0];

export type Line = { words: LyricWord[]; from: number; to: number };

const GAP = 0.6; // сек паузы в пении — точно новая строка
const MAX_WORDS = 8;
const MAX_CHARS = 36;
const HOLD = 0.25; // строка держится чуть после последнего слова, потом исчезает
export const EARLY = 0.03; // текст появляется на кадр раньше звука — глаз воспринимает «вовремя»

const chars = (ws: LyricWord[]) => ws.reduce((n, x) => n + x.w.length + 1, -1);

// Длинную фразу режем пополам там, где лучше всего: на точке/запятой, на паузе,
// и чтобы половинки были примерно равными; дальше — так же с каждой половинкой
const split = (ws: LyricWord[]): LyricWord[][] => {
  if (ws.length <= MAX_WORDS && chars(ws) <= MAX_CHARS) return [ws];
  const total = chars(ws);
  let best = 1;
  let bestScore = -Infinity;
  for (let i = 1; i < ws.length; i++) {
    const prev = ws[i - 1].w;
    const punct = /[.!?…]$/.test(prev) ? 2 : /[,;:—-]$/.test(prev) ? 1 : 0;
    const gap = Math.min(0.5, Math.max(0, ws[i].s - ws[i - 1].e));
    const left = chars(ws.slice(0, i));
    const score = punct + gap * 4 - (Math.abs(left - (total - left - 1)) / total) * 1.5;
    if (score > bestScore) [best, bestScore] = [i, score];
  }
  return [...split(ws.slice(0, best)), ...split(ws.slice(best))];
};

// Слова → строки: сначала фразы (паузы, строки своего текста, конец предложения),
// потом длинные фразы делятся на строки
export const toLines = (words: LyricWord[]): Line[] => {
  const phrases: LyricWord[][] = [];
  let cur: LyricWord[] = [];
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev && !w.nobr && (w.br || /[.!?…]$/.test(prev.w) || w.s - prev.e > GAP)) {
      phrases.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) phrases.push(cur);
  // Разрезанное и склеенное руками больше не делим — строка такая, как Кирилл её собрал
  const lines: Line[] = phrases
    .flatMap((ws) => (ws[0].fixed || ws.some((w) => w.nobr) ? [ws] : split(ws)))
    // начало — самое раннее слово, конец — самое позднее (порядок «С конца» и «Свой» переставляет время слов)
    .map((ws) => ({
      words: ws,
      from: Math.min(...ws.map((w) => w.s)) - EARLY,
      to: ws[0].end ?? Math.max(...ws.map((w) => w.e)) + HOLD,
    }));
  // Строка уходит не позже, чем начинается следующая
  for (let i = 0; i + 1 < lines.length; i++) lines[i].to = Math.min(lines[i].to, lines[i + 1].from);
  return lines;
};

// Режиссура строк: строки «замораживаются» как есть (дальше их не делим и не склеиваем),
// у первого слова — настройки строки, а время слов переставляется под выбранный порядок
export const orderWords = (words: LyricWord[], dirs?: Record<string, LineDir>): LyricWord[] => {
  if (!dirs || !Object.keys(dirs).length) return words;
  const out: LyricWord[] = [];
  for (const l of toLines(words)) {
    const ws: LyricWord[] = l.words.map((w, i) =>
      i === 0 ? { ...w, br: true, nobr: undefined, fixed: true } : { ...w, br: undefined, nobr: true, fixed: undefined },
    );
    const d = l.words[0].k ? dirs[l.words[0].k] : undefined;
    if (d) ws[0].dir = d;
    const ord = d?.order ?? "sung";
    if (ws.length > 1 && ord !== "sung") {
      if (ws[0].end === undefined) ws[0].end = l.to; // строка гаснет, как раньше
      const slots = ws.map((w) => w.s).sort((a, b) => a - b);
      if (ord === "all") for (const w of ws) [w.s, w.e] = [slots[0], slots[0] + (w.e - w.s)];
      else if (ord === "letters") {
        const n = ws.reduce((m, w) => m + [...w.w].length + 1, -1);
        const span = Math.max(...l.words.map((w) => w.e)) - slots[0];
        const step = Math.min(0.12, Math.max(0.025, span / Math.max(1, n)));
        let at = slots[0];
        for (const w of ws) {
          const len = [...w.w].length;
          [w.s, w.e, w.lt] = [at, at + len * step, true];
          at += (len + 1) * step;
        }
      } else {
        const seq = ord === "custom" ? (d?.seq ?? []) : [];
        const rank =
          ord === "reverse"
            ? ws.map((_, i) => ws.length - 1 - i)
            : (() => {
                const order = [...seq.map((k) => ws.findIndex((w) => w.k === k)).filter((i) => i >= 0)];
                ws.forEach((_, i) => !order.includes(i) && order.push(i));
                const r: number[] = [];
                order.forEach((wi, j) => (r[wi] = j));
                return r;
              })();
        ws.forEach((w, i) => {
          const len = w.e - w.s;
          w.s = slots[rank[i]];
          w.e = w.s + len;
        });
      }
    }
    out.push(...ws);
  }
  return out;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// «Силуэт»: как меняются слова (настройки каждой — SWAPS в Silhouette.tsx)
// «Силуэт»: цветовые гаммы (сами цвета — GAMMAS в Silhouette.tsx); dots — цвета для кнопки
export const SIL_GAMMAS: { key: string; label: string; hint: string; dots: [string, string, string] }[] = [
  { key: "blood", label: "Кровь", hint: "красный удар на дропе", dots: ["#090808", "#cfc5b2", "#b51d27"] },
  { key: "ice", label: "Лёд", hint: "холодный синий, ночь", dots: ["#07090b", "#bccbd4", "#1f6ea8"] },
  { key: "acid", label: "Яд", hint: "кислотно-зелёный, злой", dots: ["#080a06", "#c9ccb0", "#6f9c1c"] },
  { key: "lamp", label: "Фонарь", hint: "тёплый оранжевый, улица", dots: ["#0a0807", "#d6c4a0", "#cc7a18"] },
  { key: "violet", label: "Ультрафиолет", hint: "тёмно-фиолетовый, клуб", dots: ["#08070b", "#c6bed2", "#6a2cb4"] },
  { key: "noir", label: "Нуар", hint: "чёрно-белый, дроп белый", dots: ["#080808", "#9c9c9a", "#ecebe8"] },
  { key: "cinema", label: "Кино", hint: "бирюзовый, дроп оранжевый", dots: ["#1b3236", "#7fb3ae", "#d9541c"] },
  // «живые»: красят весь кадр и меняются на дропе (GAMMAS → grade в Silhouette.tsx)
  { key: "lamps", label: "Два света", hint: "красный и синий, на дропе меняются местами", dots: ["#ff1f3d", "#8a3fb0", "#1f6bff"] },
  { key: "thermal", label: "Тепловизор", hint: "тепловая камера", dots: ["#3a0f78", "#e02a5c", "#ffc23d"] },
  { key: "negative", label: "Негатив", hint: "на дропе всё выворачивается, тени светятся", dots: ["#0a2438", "#5f9fc4", "#f4fbff"] },
  { key: "burst", label: "Взрыв цвета", hint: "до дропа ч/б, потом цвет на каждой строке новый", dots: ["#ff3b1f", "#00c2a8", "#2a1fd6"] },
  { key: "oil", label: "Бензин", hint: "цвета медленно переливаются", dots: ["#ff3d8b", "#7a3dff", "#22e0a0"] },
  { key: "sin", label: "Город грехов", hint: "чёрно-белый, слова красные", dots: ["#050505", "#d8d8d8", "#ff1030"] },
];
// Цвета, которые переключаются на дропе: им нужен момент дропа и без «Прохода»
export const DROP_GAMMAS = ["lamps", "negative", "burst"];
// Концовки «Силуэта»: чем видны тени на чёрном
export const SIL_OUTROS: { key: string; label: string; hint: string }[] = [
  { key: "off", label: "Без концовки", hint: "ролик просто уходит в чёрный" },
  { key: "light", label: "Свет сзади", hint: "за тенями зарево в дыму" },
  { key: "rim", label: "Контур", hint: "темнота и тонкая линия по теням" },
  { key: "letters", label: "Внутри букв", hint: "тени проступают в надписи" },
  { key: "water", label: "Под водой", hint: "холодные лучи, тени тонут" },
];
export const OUTRO_LEN = 4.6; // сек: на сколько концовка длиннее эдита
export const SIL_SWAPS: { key: string; label: string; hint: string }[] = [
  { key: "cut", label: "Резкая", hint: "по слогам, на каждой склейке новый цвет" },
  { key: "soft", label: "Мягкая склейка", hint: "цвета те же, но кадры перетекают" },
  { key: "line", label: "Один фон на строку", hint: "слова чётко, фон меняется реже" },
  { key: "smoke", label: "Из дыма", hint: "слово проявляется, прошлое расплывается" },
  { key: "trail", label: "Шлейф", hint: "прошлое слово висит бледным следом" },
];

// ---- Анимации текста ----
// Всё считается от номера кадра (а не CSS-переходами) — так анимация попадает в готовый mp4.
// a — сколько секунд прошло с момента, когда слово спели; out — 0…1, насколько строка уже ушла.
export const LYRIC_ANIMS: { key: string; label: string; hint: string }[] = [
  { key: "none", label: "Без анимации", hint: "слово появляется сразу" },
  { key: "emerge", label: "Из слова", hint: "выезжает из прошлого слова, строка скользит" },
  { key: "fade", label: "Плавно", hint: "мягкое проявление" },
  { key: "rise", label: "Снизу", hint: "выезжает снизу" },
  { key: "pop", label: "Пружина", hint: "выпрыгивает с отскоком" },
  { key: "blur", label: "Из тумана", hint: "из размытия" },
  { key: "slam", label: "Удар", hint: "влетает в экран, лёгкая тряска" },
  { key: "glitch", label: "Глитч", hint: "цветные полосы и дрожь" },
  { key: "type", label: "Печать", hint: "буквы по одной" },
  { key: "wave", label: "Волна", hint: "буквы поднимаются волной" },
  { key: "flip", label: "Переворот", hint: "поворачивается к зрителю" },
];

const OUT = 0.3; // сек: строка плавно уходит перед следующей
const SLIDE = 0.45; // сек: новая строка наезжает снизу на старую
// Мягкое «дорогое» замедление в конце движения (как у плавных титров)
const SOFT = Easing.bezier(0.16, 1, 0.3, 1);
const k01 = (a: number, d: number, easing = SOFT) =>
  interpolate(a, [0, d], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });

// Стиль слова (или буквы — для «Печати» и «Волны»). Движения короткие по расстоянию
// и длинные по времени — так выглядит дорого и спокойно, без рывков.
const animStyle = (anim: string, a: number, out: number, seed: string): React.CSSProperties => {
  const ou = Easing.inOut(Easing.quad)(Math.min(1, Math.max(0, out)));
  const o = 1 - ou; // общая прозрачность ухода
  switch (anim) {
    case "fade":
      return { opacity: k01(a, 0.5) * o };
    case "rise": {
      const p = k01(a, 0.6);
      return { opacity: k01(a, 0.35) * o, translate: `0 ${(1 - p) * 0.28 - ou * 0.12}em` };
    }
    case "pop": {
      const p = k01(a, 0.6, Easing.bezier(0.34, 1.32, 0.64, 1)); // лёгкий отскок
      return { opacity: k01(a, 0.25) * o, scale: String(0.72 + 0.28 * p - ou * 0.06) };
    }
    case "blur": {
      const p = k01(a, 0.7);
      return { opacity: k01(a, 0.45) * o, filter: `blur(${(1 - p) * 0.12 + ou * 0.08}em)`, scale: String(1.08 - 0.08 * p) };
    }
    case "slam": {
      // влетает крупным и мягко садится на место, еле заметное покачивание
      const p = k01(a, 0.42);
      const live = a > 0.1 && a < 0.45 ? 1 - (a - 0.1) / 0.35 : 0;
      const shake = live > 0 ? (random(`${seed}${Math.round(a * 30)}`) - 0.5) * 0.025 * live : 0;
      return { opacity: k01(a, 0.16) * o, scale: String(1.55 - 0.55 * p), translate: `${shake}em ${shake * 0.6}em` };
    }
    case "glitch": {
      const live = Math.max(1 - a / 0.45, ou); // дрожит при появлении и при уходе
      const f = Math.round(a * 15);
      const jx = live > 0 ? (random(`${seed}x${f}`) - 0.5) * 0.07 * live : 0;
      const sh = 0.045 * live;
      return {
        opacity: k01(a, 0.15) * (1 - Math.max(0, ou - 0.6) / 0.4),
        translate: `${jx}em 0`,
        textShadow: live > 0.02 ? `${sh}em 0 rgba(255,0,60,0.7), ${-sh}em 0 rgba(0,200,255,0.7)` : undefined,
      };
    }
    case "flip": {
      const p = k01(a, 0.65);
      return { opacity: k01(a, 0.3) * o, rotate: `x ${(1 - p) * 60 - ou * 35}deg` };
    }
    case "wave": {
      const p = k01(a, 0.5);
      return { opacity: k01(a, 0.3) * o, translate: `0 ${(1 - p) * 0.3}em` };
    }
    case "type":
      return { opacity: k01(a, 0.12) * o };
    case "emerge":
      // само выезжание делает Emerge (ширина слова растёт), здесь — быстрое проявление
      return { opacity: k01(a, 0.12) * o };
    default:
      return { opacity: out > 0.5 ? 0 : 1 };
  }
};

// ---- Ключевые слова: акцент на слове ----
export type Keyword = {
  size: number; // во сколько раз крупнее остальных
  bold: boolean;
  color: string;
  anim: string; // "" — как у всех слов, иначе ключ из LYRIC_ANIMS
  tex: string; // ключ из KW_TEXTURES
  font?: string; // ключ из LYRIC_FONTS; пусто — как у остального текста
};
export const DEFAULT_KW: Keyword = { size: 1.6, bold: true, color: "#c4001a", anim: "slam", tex: "none", font: "" };

// Текстуры рисуются кодом (градиенты, SVG-фильтры, подтёки) — без картинок.
// color: true — текстура берёт выбранный цвет; иначе у неё свои цвета.
export const KW_TEXTURES: { key: string; label: string; color?: boolean }[] = [
  { key: "none", label: "Цвет", color: true },
  { key: "blood", label: "Кровь" },
  { key: "fire", label: "Огонь" },
  { key: "chrome", label: "Хром" },
  { key: "gold", label: "Золото" },
  { key: "ice", label: "Лёд" },
  { key: "neon", label: "Неон", color: true },
  { key: "glitch", label: "Глитч", color: true },
  { key: "grunge", label: "Гранж", color: true },
  { key: "toxic", label: "Токсик" },
  { key: "holo", label: "Голограмма" },
  { key: "outline", label: "Контур", color: true },
  { key: "extrude", label: "Объём", color: true },
  { key: "smoke", label: "Дым", color: true },
];

const clipText = (bg: string): React.CSSProperties => ({
  backgroundImage: bg,
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
  WebkitTextFillColor: "transparent",
});

// Стиль текстуры. a — секунды с появления слова (для живых текстур), seed — для случайностей
export const texStyle = (tex: string, color: string, a: number, seed: string): React.CSSProperties => {
  switch (tex) {
    case "blood":
      return {
        // в ролике — плавящиеся буквы (Melt.tsx); здесь только образец для плитки
        ...clipText("linear-gradient(180deg, #c4101a 0%, #8a0008 55%, #520004 100%)"),
        filter: "drop-shadow(0 0.03em 0.02em rgba(60, 0, 0, 0.4))",
      };
    case "fire":
      return {
        ...clipText("linear-gradient(0deg, #ff2200 0%, #ff7a00 38%, #ffd000 72%, #fff3b0 100%)"),
        filter: "url(#kw-fire) drop-shadow(0 0 0.12em rgba(255, 90, 0, 0.75))",
      };
    case "chrome":
      return {
        ...clipText("linear-gradient(180deg, #ffffff 0%, #d4d4d4 36%, #4a4a4a 50%, #f0f0f0 53%, #8f8f8f 78%, #ffffff 100%)"),
        WebkitTextStroke: "0.012em #1a1a1a",
        filter: "drop-shadow(0 0.04em 0.02em rgba(0, 0, 0, 0.45))",
      };
    case "gold": {
      const sh = ((a * 45) % 160) - 30; // блик бежит по слову
      return {
        ...clipText(
          `linear-gradient(110deg, #6e4a00 0%, #d9a91c 25%, #fff3b8 ${sh}%, #e2b32a ${sh + 10}%, #8a6200 100%)`,
        ),
        filter: "drop-shadow(0 0.03em 0.02em rgba(80, 50, 0, 0.5))",
      };
    }
    case "ice":
      return {
        ...clipText("linear-gradient(180deg, #e6f9ff 0%, #7fd6f5 35%, #1f8fd0 100%)"),
        filter: "url(#kw-frost) drop-shadow(0 0.02em 0.06em rgba(20, 110, 170, 0.55))",
      };
    case "neon": {
      const flick = a < 0.45 && random(`${seed}n${Math.round(a * 30)}`) < 0.35 ? 0.35 : 1;
      return {
        color: "#ffffff",
        opacity: flick,
        textShadow: `0 0 0.03em #fff, 0 0 0.1em ${color}, 0 0 0.25em ${color}, 0 0 0.5em ${color}, 0 0 0.9em ${color}`,
        WebkitTextStroke: `0.01em ${color}`,
      };
    }
    case "glitch": {
      const f = Math.floor(a * 15);
      const dx = (random(`${seed}g${f}`) - 0.5) * 0.08;
      return {
        color,
        textShadow: `${0.05 + dx}em 0 rgba(255, 0, 60, 0.8), ${-0.05 - dx}em 0 rgba(0, 210, 255, 0.8)`,
        translate: `${dx * 0.5}em 0`,
      };
    }
    case "grunge":
      return { color, filter: "url(#kw-grunge)" };
    case "toxic":
      return {
        ...clipText("linear-gradient(180deg, #d9ff3a 0%, #36e012 50%, #0b6e00 100%)"),
        filter: "drop-shadow(0 0 0.1em rgba(61, 255, 20, 0.55))",
      };
    case "holo":
      return {
        ...clipText(`linear-gradient(${120 + a * 80}deg, #ff3fd8, #34e7ff, #fff95b, #ff3fd8)`),
        filter: "drop-shadow(0 0.02em 0.04em rgba(120, 0, 160, 0.35))",
      };
    case "outline":
      return { color: "transparent", WebkitTextFillColor: "transparent", WebkitTextStroke: `0.035em ${color}` };
    case "extrude":
      return {
        color,
        textShadow: Array.from({ length: 8 }, (_, i) => `${(i + 1) * 0.012}em ${(i + 1) * 0.012}em 0 rgba(0, 0, 0, ${0.5 - i * 0.04})`).join(", "),
      };
    case "smoke":
      return { color, filter: "url(#kw-smoke)", opacity: 0.92 };
    default:
      return { color };
  }
};

// SVG-фильтры для текстур (одни на весь ролик); fire и smoke шевелятся по кадрам
const KwDefs: React.FC<{ frame: number; fs: number }> = ({ frame, fs }) => (
  <svg width={0} height={0} style={{ position: "absolute" }}>
    <defs>
      <filter id="kw-rough" x="-10%" y="-10%" width="120%" height="140%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={3} result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale={fs * 0.035} />
      </filter>
      <filter id="kw-fire" x="-20%" y="-40%" width="140%" height="180%">
        <feTurbulence type="fractalNoise" baseFrequency="0.015 0.09" numOctaves={2} seed={frame % 120} result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale={fs * 0.12} />
      </filter>
      <filter id="kw-frost" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves={1} seed={7} result="n" />
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -2.2 1.4" result="sp" />
        <feComposite in="sp" in2="SourceGraphic" operator="in" result="ice" />
        <feMerge>
          <feMergeNode in="SourceGraphic" />
          <feMergeNode in="ice" />
        </feMerge>
      </filter>
      <filter id="kw-grunge" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves={3} seed={11} result="n" />
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.4 2.05" result="m" />
        <feComposite in="SourceGraphic" in2="m" operator="in" />
      </filter>
      <filter id="kw-smoke" x="-20%" y="-40%" width="140%" height="180%">
        <feTurbulence type="fractalNoise" baseFrequency="0.02 0.05" numOctaves={3} seed={Math.floor(frame / 3) % 200} result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale={fs * 0.18} result="d" />
        <feGaussianBlur in="d" stdDeviation={fs * 0.012} />
      </filter>
    </defs>
  </svg>
);

// ---- «Из слова»: новое слово выстреливает из прошлого (как в референсе @xi9wil) ----
// Слово стоит в «окошке», ширина которого за доли секунды растёт от нуля до ширины слова;
// само слово прижато к правому краю окошка, а всё, что левее окошка, спрятано. Так слово
// вылезает из прошлого слова, а строка (она по центру) рывком расступается к новому центру.
// В этот миг строка размазывается полосами по горизонтали: дальние от нового слова слова —
// сильнее всего, соседнее и само новое — почти чёткие (smearOf). Через ~0,2 с всё снова резкое.
const EMERGE = 0.17; // сек: за сколько слово выезжает целиком
const EMERGE_EASE = Easing.out(Easing.cubic);
const SMEAR_PRE = 0.035; // сек: смаз начинается чуть раньше слова — как в примере
const SMEAR_PEAK = 0.03;
const SMEAR_END = 0.2;

// Ширина слова в пикселях (с отступами по краям) — меряем на холсте тем же шрифтом
const widthCache = new Map<string, number>();
let measureCtx: CanvasRenderingContext2D | null = null;
export const textWidth = (text: string, f: { family: string; weight: number; italic?: boolean; track?: number }, px: number) => {
  const key = `${text}|${f.family}|${f.weight}|${f.italic}|${f.track}|${px}`;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return 0;
  measureCtx.font = `${f.italic ? "italic " : ""}${f.weight} ${px}px ${f.family}`;
  measureCtx.letterSpacing = `${(f.track ?? 0) * px}px`;
  const wd = measureCtx.measureText(text).width;
  widthCache.set(key, wd);
  return wd;
};

// Свои шрифты (скачаны Кириллом с fonts.uprock.ru, русские буквы есть; нет только «» — … — их рисует запасной).
// Грузим в документ сами. Пока файл не загрузился, слова меряются запасным шрифтом — поэтому после
// загрузки сбрасываем мерки и перерисовываем ролик; рендер ждёт загрузки (delayRender).
const OWN_FONTS: [string, string, FontFaceDescriptors?][] = [
  ["KX Wild Honey", wildHoneyTtf],
  ["KX Alice in Chains", aliceInChainsTtf],
  ["KX Oswald", oswaldTtf, { weight: "200 700" }], // переменная толщина; Oswald (Google Fonts, лицензия OFL — assets/oswald-OFL.txt): узкий жирный, для «Силуэта»
];
const fontListeners = new Set<() => void>();
if (typeof document !== "undefined") {
  const rendering = getRemotionEnvironment().isRendering;
  // свои шрифты + (не на Маке) замены шрифтов Мака открытыми — см. compatFonts.ts
  const all: [string, string, FontFaceDescriptors, string][] = [
    ...OWN_FONTS.map(([name, url, d]): [string, string, FontFaceDescriptors, string] => [name, url, d ?? {}, "truetype"]),
    ...COMPAT_FONTS.map((f): [string, string, FontFaceDescriptors, string] => [
      f.family,
      f.url,
      { weight: f.weight, style: f.style, unicodeRange: f.unicodeRange },
      "woff2",
    ]),
  ];
  for (const [name, url, desc, format] of all) {
    const wait = rendering ? delayRender(`Шрифт ${name}`) : null;
    const face = new FontFace(name, `url("${url}") format("${format}")`, desc);
    face
      .load()
      .then(() => {
        document.fonts.add(face);
        widthCache.clear();
        fontListeners.forEach((f) => f());
      })
      .catch((e) => console.error(`Шрифт ${name} не загрузился`, e))
      // даём React перерисовать слова новым шрифтом, потом отпускаем рендер
      .finally(() => wait !== null && setTimeout(() => continueRender(wait), 50));
  }
}
// Возвращает счётчик загрузок — по нему можно пересчитать то, что мерили запасным шрифтом
export const useOwnFonts = () => {
  const [n, bump] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    fontListeners.add(bump);
    return () => void fontListeners.delete(bump);
  }, []);
  return n;
};

// Шрифт и размер, которыми слово нарисовано на самом деле (у ключевого — свои)
const wordFont = (w: LyricWord, fs: number, lineFont: LyricFont) => {
  const kw = w.kw;
  const kf = kw?.font ? lyricFont(kw.font) : null;
  const f = kf ?? lineFont;
  const weight = kw?.bold ? Math.max(700, f.weight) : kf ? kf.weight : lineFont.weight;
  return { family: f.family, weight, italic: f.italic, track: f.track, caps: f.caps, px: fs * (kw?.size ?? 1) };
};
const wordWidth = (w: LyricWord, fs: number, lineFont: LyricFont) => {
  const f = wordFont(w, fs, lineFont);
  return textWidth(f.caps ? w.w.toUpperCase() : w.w, f, f.px) + 0.28 * f.px;
};

const Emerge: React.FC<{ a: number; width: number; kw: boolean; smear: number; id: string; children: React.ReactNode }> = ({
  a,
  width,
  kw,
  smear,
  id,
  children,
}) => {
  const p = k01(a, EMERGE, EMERGE_EASE);
  const going = p < 1;
  const blur = smear > 0.4;
  return (
    <span
      style={{
        display: "inline-block",
        whiteSpace: "nowrap",
        verticalAlign: kw ? "middle" : undefined,
        width: going ? width * p : undefined,
        // прячем только то, что левее окошка; сверху, справа и снизу (струи крови) — не режем
        clipPath: going ? "inset(-3em -3em -6em 0)" : undefined,
        filter: blur ? `url(#${id})` : undefined,
      }}
    >
      <span style={{ display: "inline-block", translate: going ? `${-(1 - p) * width}px 0` : undefined }}>{children}</span>
      {blur && (
        <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
          {/* размытие только по горизонтали; область фильтра шире слова на 4 «сигмы» с каждой стороны */}
          <filter id={id} x={-(4 * smear) / width} y="-0.2" width={1 + (8 * smear) / width} height="1.4">
            <feGaussianBlur stdDeviation={`${smear.toFixed(2)} 0`} />
          </filter>
        </svg>
      )}
    </span>
  );
};

// Смаз каждого слова строки (пиксели): когда выезжает новое слово, слова тем сильнее
// смазаны, чем дальше они от него; вспыхивает за ~0,03 с и сходит за ~0,2 с
const smearOf = (words: LyricWord[], t: number, lineAnim: string, fs: number, k: number) => {
  const out = words.map(() => 0);
  words.forEach((w, j) => {
    if (j === 0 || (w.kw?.anim || lineAnim) !== "emerge") return;
    const a = t - (w.s - EARLY);
    if (a < -SMEAR_PRE || a > SMEAR_END) return;
    const sm = (x: number) => x * x * (3 - 2 * x);
    const env =
      a < SMEAR_PEAK ? sm((a + SMEAR_PRE) / (SMEAR_PEAK + SMEAR_PRE)) : 1 - sm((a - SMEAR_PEAK) / (SMEAR_END - SMEAR_PEAK));
    for (let i = 0; i <= j; i++) {
      const d = j - i;
      const f = d === 0 ? 0.15 : d === 1 ? 0.4 : d === 2 ? 0.75 : 1;
      out[i] = Math.max(out[i], fs * 0.42 * k * env * f);
    }
  });
  return out;
};

type WordProps = {
  w: LyricWord;
  t: number;
  out: number;
  anim: string;
  fs: number;
  lineFont: LyricFont;
  until: number; // когда слово уходит с экрана (секунды ролика)
  ghost?: boolean; // копия для эха: без плавления и без нажатий
  smear?: number; // смаз «Из слова», пиксели
};

const Word: React.FC<WordProps> = (props) => {
  const { w, t, anim, fs, lineFont, ghost, smear = 0 } = props;
  let el = <WordInner {...props} />;
  if (!w.lt && (w.kw?.anim || anim) === "emerge")
    el = (
      <Emerge
        a={t - (w.s - EARLY)}
        width={wordWidth(w, fs, lineFont)}
        kw={!!w.kw}
        smear={smear}
        id={`lyr-mb-${ghost ? "g" : ""}${(w.k ?? w.w).replace(/[^a-z0-9]/gi, "_")}`}
      >
        {el}
      </Emerge>
    );
  // Эхо ключевого слова — крупнее и размытее, чем у остальных
  if (ghost && w.kw)
    el = (
      <span style={{ display: "inline-block", verticalAlign: "middle", transform: "scale(1.3)", filter: `blur(${(fs * 0.06).toFixed(2)}px)` }}>
        {el}
      </span>
    );
  return el;
};

// «Мокрое стекло» включено: слова в DOM прозрачные и помечены data-gw — их рисует Glass.tsx
// (значение — цвет текста этой строки)
const GlassInk = React.createContext<string | null>(null);
const HIDE: React.CSSProperties = { color: "transparent", WebkitTextFillColor: "transparent", textShadow: "none" };

const WordInner: React.FC<WordProps> = ({ w, t, out, anim: lineAnim, fs, lineFont, until, ghost }) => {
  const glassInk = React.useContext(GlassInk);
  const a = t - (w.s - EARLY);
  const k = ghost ? undefined : w.k; // у копии для эха нет метки — по ней не кликают
  const kw = w.kw;
  const anim = w.lt ? "type" : kw?.anim || lineAnim;
  const seed = w.k ?? w.w;
  const kf = kw?.font ? lyricFont(kw.font) : null; // свой шрифт ключевого слова
  const base: React.CSSProperties = {
    display: "inline-block",
    margin: "0 0.14em",
    whiteSpace: "nowrap",
    ...(kw
      ? {
          fontSize: `${kw.size}em`,
          position: "relative",
          verticalAlign: "middle",
          ...(kf
            ? {
                fontFamily: kf.family,
                fontWeight: kw.bold ? Math.max(700, kf.weight) : kf.weight,
                fontStyle: kf.italic ? "italic" : "normal",
                textTransform: kf.caps ? "uppercase" : "none",
                letterSpacing: kf.track ? `${kf.track}em` : "normal",
              }
            : kw.bold
              ? { fontWeight: 700 }
              : {}),
        }
      : {}),
  };
  const tex = kw ? texStyle(kw.tex, kw.color, a, seed) : null;
  // Под стеклом рисуются обычные слова и ключевые с простым цветом; у текстур (кровь, огонь…) — свой вид поверх
  const glass = glassInk && (!kw || kw.tex === "none");
  const gAttrs = glass
    ? {
        "data-gw": "",
        "data-gc": kw?.color ?? glassInk,
        ...(ghost ? {} : { "data-ga": a.toFixed(3), "data-gs": (random(seed) * 1000).toFixed(2) }),
      }
    : {};
  // Кровь и Токсик — плавящиеся буквы: своё слово на холсте (Melt.tsx), анимация появления — та же
  if (kw && !ghost && (kw.tex === "blood" || kw.tex === "toxic")) {
    const f = kf ?? lineFont;
    const caps = kf ? kf.caps : lineFont.caps;
    const weight = kf ? (kw.bold ? Math.max(700, kf.weight) : kf.weight) : kw.bold ? Math.max(700, lineFont.weight) : lineFont.weight;
    const ma = anim === "type" || anim === "wave" ? "pop" : anim;
    return (
      <span style={{ ...base, ...animStyle(ma, a, out, seed) }} data-k={k}>
        <MeltWord
          text={caps ? w.w.toUpperCase() : w.w}
          px={fs * kw.size}
          font={{ family: f.family, weight, italic: f.italic, track: f.track }}
          a={a}
          life={until - (w.s - EARLY)}
          seed={seed}
          kind={kw.tex as "blood" | "toxic"}
        />
      </span>
    );
  }
  if (anim === "type" || anim === "wave") {
    // по буквам: «Печать» — за время слова (не дольше 0,05 с на букву), «Волна» — с шагом 0,035 с
    const chars = [...w.w];
    const step = w.lt ? (w.e - w.s) / chars.length : anim === "type" ? Math.min(0.05, Math.max(0.02, (w.e - w.s) / chars.length)) : 0.035;
    return (
      <span style={base} data-k={k}>
        {chars.map((c, i) => (
          <span key={i} style={{ display: "inline-block", whiteSpace: "pre", ...animStyle(anim, a - i * step, out, `${seed}${i}`) }}>
            {glass ? (
              <span style={HIDE} {...gAttrs}>
                {c}
              </span>
            ) : (
              <span style={tex ?? undefined}>{c}</span>
            )}
          </span>
        ))}
      </span>
    );
  }
  if (glass)
    return (
      <span style={{ ...base, ...animStyle(anim, a, out, seed), ...HIDE }} data-k={k} {...gAttrs}>
        {w.w}
      </span>
    );
  return (
    <span style={{ ...base, ...animStyle(anim, a, out, seed) }} data-k={k}>
      {tex ? <span style={tex}>{w.w}</span> : w.w}
    </span>
  );
};

// ---- Движение текста ----
// «За голосом»: каждое спетое слово мягко толкает строку в её сторону и чуть приближает;
// между словами строка не стоит — еле-еле плывёт дальше. Соседние строки плывут в разные
// стороны. Строка движется целиком, слова внутри неё друг относительно друга не съезжают.
// Всё от времени ролика — в mp4 так же, как в предпросмотре.
export const LYRIC_MOVES: { key: string; label: string; hint: string }[] = [
  { key: "voice", label: "За голосом", hint: "каждое спетое слово толкает строку" },
  { key: "none", label: "Стоит", hint: "текст на месте" },
];

// Сдвиг и масштаб строки. idx — номер строки, W — ширина кадра
const moveTransform = (move: string, l: Line, idx: number, t: number, W: number) => {
  if (move !== "voice") return undefined;
  const dir = idx % 2 ? -1 : 1;
  const J = Math.min(W * 0.011, (W * 0.05) / l.words.length);
  let pushed = 0;
  for (const w of l.words) {
    const a = t - (w.s - EARLY);
    if (a > 0) pushed += k01(a, 0.9);
  }
  const drift = W * 0.003 * Math.max(0, t - l.from);
  const x = dir * (J * pushed + drift - (J * l.words.length) / 2);
  const s = 1 + (0.04 * pushed) / l.words.length;
  return `translateX(${x.toFixed(2)}px) scale(${s.toFixed(4)})`;
};

// ---- Эхо ----
// Позади текста — его большая размытая копия, как отзвук голоса. Слова в ней появляются
// чуть позже настоящих (эхо приходит после звука), а сама копия понемногу растёт и
// с каждым спетым словом мягко раздаётся шире — «вдыхает» вместе с голосом.
const ECHO_DELAY = 0.09; // сек
const echoScale = (l: Line, t: number) => {
  let pushed = 0;
  for (const w of l.words) {
    const a = t - ECHO_DELAY - (w.s - EARLY);
    if (a > 0) pushed += k01(a, 0.8);
  }
  return 1.5 + Math.min(0.16, 0.03 * Math.max(0, t - l.from)) + Math.min(0.22, 0.04 * pushed);
};

// ---- Стробоскоп ----
// Еле заметное чёрное мигание всё видео: каждая вторая четверть доли чуть темнее (как в примере —
// примерно 4 вспышки в секунду по 0,12 с), но в такт треку. Сила каждой вспышки чуть разная — живее, как плёнка.
export const beatPos = (t: number, beats: number[]) => {
  const n = beats.length;
  if (n < 2) return t / 0.48;
  if (t <= beats[0]) return (t - beats[0]) / (beats[1] - beats[0]);
  if (t >= beats[n - 1]) return n - 1 + (t - beats[n - 1]) / (beats[n - 1] - beats[n - 2]);
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (beats[m] <= t) lo = m;
    else hi = m;
  }
  return lo + (t - beats[lo]) / (beats[hi] - beats[lo]);
};
const strobeAt = (t: number, beats: number[], k: number) => {
  if (k <= 0) return 0;
  const hb = Math.floor(beatPos(t, beats) * 4);
  if (((hb % 2) + 2) % 2 !== 0) return 0; // темно на доле и на её середине, светло между ними
  return k * (0.8 + 0.4 * random(`strobe${hb}`));
};

// «Красивее» у стекла: струйки проскальзывают на каждой доле — их время прыгает вперёд за 0,14 с
const beatKicks = (t: number, beats: number[]) => {
  if (beats.length < 2 || t < beats[0]) return 0;
  const i = Math.min(beats.length - 1, Math.floor(beatPos(t, beats)));
  const x = clamp01((t - beats[i]) / 0.14);
  return i + x * x * (3 - 2 * x);
};

// Ряды для «слова на своих местах»: жадно по ширине, но с самым узким пределом,
// при котором рядов не больше — так ряды выходят примерно равными (как в примере)
const breakRows = (ws: number[], maxW: number): number[][] => {
  const greedy = (lim: number) => {
    const rows: number[][] = [];
    let cur: number[] = [];
    let w = 0;
    ws.forEach((x, i) => {
      if (cur.length && w + x > lim) {
        rows.push(cur);
        cur = [];
        w = 0;
      }
      cur.push(i);
      w += x;
    });
    if (cur.length) rows.push(cur);
    return rows;
  };
  const n = greedy(maxW).length;
  let lo = Math.max(0, ...ws);
  let hi = Math.max(maxW, lo);
  for (let k = 0; k < 18; k++) {
    const mid = (lo + hi) / 2;
    if (greedy(mid).length <= n) hi = mid;
    else lo = mid;
  }
  return greedy(hi);
};

export const LyricsVideo: React.FC<{
  lyrics: LyricsProps;
  duration: number;
  audioSrc: string | null;
  audioStart: number;
  beats?: number[]; // доли от начала ролика — для стробоскопа
}> = ({ lyrics, duration, audioSrc, audioStart, beats = [] }) => {
  useOwnFonts();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const lines = React.useMemo(() => toLines(lyrics.words), [lyrics.words]);
  const line = lines.find((l) => t >= l.from && t < l.to);
  const shown = line ? line.words.filter((w) => t >= w.s - EARLY) : [];
  // режиссура строки руками (у первого слова строки): своя анимация, место, размер, наклон, фон
  const animOf = (l: Line) => l.words[0].dir?.anim || lyrics.anim || "none";
  const anim = line ? animOf(line) : (lyrics.anim ?? "none");
  const out = line && anim !== "none" ? clamp01(1 - (line.to - t) / OUT) : line ? clamp01(1 - (line.to - t) * fps) : 0;
  const short = Math.min(width, height);
  const font = lyricFont(lyrics.font);
  const fs = short * 0.075 * (lyrics.size ?? 1);
  const maxW = width * 0.84;

  // Смена строк «наездом» (только у строк, где Кирилл включил его Shift+кликом на таймлайне):
  // первое слово новой строки появляется под старой, за SLIDE секунд поднимается на её место,
  // старая уходит вверх и тает. После паузы старой нет — строка просто выезжает снизу.
  const idx = line ? lines.indexOf(line) : -1;
  const touching = (a: Line, b: Line) => b.from - a.to < 0.05;
  const prev = idx > 0 && touching(lines[idx - 1], line!) ? lines[idx - 1] : null;
  const next = idx >= 0 ? lines[idx + 1] : undefined;
  const sliding = !!line?.words[0].slide && t - line.from < SLIDE;
  // когда строка уходит с экрана: если на неё наедет следующая — ещё SLIDE секунд, пока её сдвигает новая
  const until = (l: Line) => {
    const n = lines[lines.indexOf(l) + 1];
    return Math.min(duration, l.to + (n?.words[0].slide && touching(l, n) ? SLIDE : 0));
  };
  const move = lyrics.move ?? "none";
  const moveOf = (l: Line) => moveTransform(move, l, lines.indexOf(l), t, width);
  const p = sliding ? k01(t - line!.from, SLIDE) : 1;
  // если на текущую строку наедет следующая — она не уходит сама, её сдвинет новая
  const curOut = line && next?.words[0].slide && touching(line, next) ? 0 : out;
  // высота старой строки (сколько рядов займёт при переносе) — чтобы новая встала ровно под ней
  const rows = (ws: LyricWord[]) => Math.max(1, Math.ceil((ws.reduce((n, w) => n + w.w.length + 1, 0) * 0.56 * fs) / maxW));
  const gap = ((prev ? rows(prev.words) + 1 : 2) / 2) * 1.18 * fs + 0.12 * fs;

  // Затемнение: в начале ролик проявляется из чёрного, в конце уходит в чёрный
  const fo = lyrics.fadeOut ?? 0;
  const dark = fadeDark(t, duration, lyrics.fadeIn ?? 0, fo);

  // Фон: белый, чёрный или меняется на каждой строке (как в примере @hatlyrics: первая — чёрная).
  // В паузе между строками остаётся фон последней строки.
  const bgMode = lyrics.bgMode ?? "white";
  let lastIdx = -1;
  for (let j = 0; j < lines.length && lines[j].from <= t; j++) lastIdx = j;
  const ownBg = lines[Math.max(0, lastIdx)]?.words[0].dir?.bg;
  const night = ownBg ? ownBg === "black" : bgMode === "black" || (bgMode === "flip" && Math.max(0, lastIdx) % 2 === 0);
  const bg = night ? "#000000" : (lyrics.bg ?? "#ffffff");
  const ink = night ? "#ffffff" : (lyrics.ink ?? "#000000");
  const glass = lyrics.glass ?? 0;
  const rootRef = React.useRef<HTMLDivElement>(null);
  const td = glass >= 2 ? t + 0.25 * beatKicks(t, beats) : t;

  const textBox: React.CSSProperties = {
    maxWidth: maxW,
    textAlign: "center",
    color: ink,
    fontFamily: font.family,
    fontWeight: font.weight,
    fontStyle: font.italic ? "italic" : "normal",
    textTransform: font.caps ? "uppercase" : "none",
    letterSpacing: font.track ? `${font.track}em` : undefined,
    fontSize: fs,
    lineHeight: 1.18,
    textWrap: "balance", // перенос делит строку поровну, без одинокого слова внизу
    perspective: anim === "flip" ? "4em" : undefined,
  };

  // «Слова на своих местах»: строка сразу разложена по рядам (ряды по левому краю, блок по центру),
  // ещё не спетые слова невидимы и место держат. Строка из одного слова — крупнее.
  const fixed = (lyrics.place ?? "grow") === "fixed";
  // самое широкое слово не шире кадра (длинное слово одно на строке иначе уезжало за край)
  const fsOf = (l: Line) => {
    const own = fs * (l.words[0].dir?.size ?? 1);
    if (!fixed) return own;
    const base = l.words.length === 1 ? own * 1.4 : own;
    const widest = Math.max(...l.words.map((w) => wordWidth(w, base, font)));
    return widest > maxW ? (base * maxW) / widest : base;
  };
  const boxOf = (l: Line): React.CSSProperties => {
    const d = l.words[0].dir;
    const box: React.CSSProperties = fixed
      ? { ...textBox, fontSize: fsOf(l), textAlign: "left", textWrap: undefined, lineHeight: 1.04 }
      : { ...textBox, fontSize: fsOf(l) };
    if (d?.align) box.textAlign = d.align;
    if (animOf(l) === "flip") box.perspective = "4em";
    return box;
  };
  // своё место и наклон строки
  const placeOf = (l: Line): React.CSSProperties => {
    const d = l.words[0].dir;
    if (!d || (!d.x && !d.y && !d.rot)) return {};
    return { transform: `translate(${((d.x ?? 0) * width).toFixed(1)}px, ${((d.y ?? 0) * height).toFixed(1)}px) rotate(${d.rot ?? 0}deg)` };
  };
  // слова в своём порядке: ещё не появившиеся держат место, иначе строка скачет
  const keepsPlace = (l: Line) => {
    const o = l.words[0].dir?.order;
    return o === "reverse" || o === "custom";
  };
  const body = (l: Line, visible: (w: LyricWord) => boolean, word: (w: LyricWord, i: number, lfs: number, tt: number) => React.ReactNode) => {
    const lfs = fsOf(l);
    if (!fixed)
      return l.words.map((w, i) =>
        visible(w) ? (
          word(w, i, lfs, t)
        ) : keepsPlace(l) ? (
          <span key={w.k ?? i} style={{ visibility: "hidden" }}>
            {word(w, i, lfs, Math.max(t, w.s + 2))}
          </span>
        ) : null,
      );
    const rowsIdx = breakRows(
      l.words.map((w) => wordWidth(w, lfs, font)),
      maxW,
    );
    return rowsIdx.map((row, r) => (
      <div key={r} style={{ whiteSpace: "nowrap" }}>
        {row.map((i) => {
          const w = l.words[i];
          if (visible(w)) return word(w, i, lfs, t);
          // невидимое слово держит своё место — в «уже появившемся» виде
          return (
            <span key={w.k ?? i} style={{ visibility: "hidden" }}>
              {word(w, i, lfs, Math.max(t, w.s + 2))}
            </span>
          );
        })}
      </div>
    ));
  };

  // Смаз «Из слова»: у каждого слова строки свой (дальние от нового слова — сильнее)
  const smears = line ? smearOf(line.words, t, anim, fsOf(line), lyrics.smear ?? 1) : [];
  const echo = lyrics.echo ?? 0;
  const strobe = strobeAt(t, beats, lyrics.strobe ?? 0);
  // Копия строки для эха: та же строка, крупнее, размыта и бледнее, слова — с задержкой
  const ghostOf = (l: Line, visible: (w: LyricWord) => boolean, lineOut: number) => (
    <div
      style={{
        ...boxOf(l),
        transform: `${moveOf(l) ?? ""} scale(${echoScale(l, t).toFixed(4)})`,
        filter: `blur(${(fs * 0.075).toFixed(2)}px)`,
        opacity: 0.38 * echo,
        pointerEvents: "none",
      }}
    >
      {body(l, visible, (w, i, lfs, tt) => (
        <Word key={w.k ?? i} w={w} t={tt - ECHO_DELAY} out={lineOut} anim={animOf(l)} fs={lfs} lineFont={font} until={until(l)} ghost />
      ))}
    </div>
  );

  return (
    <AbsoluteFill style={{ background: bg, alignItems: "center", justifyContent: "center" }}>
      <GlassInk.Provider value={glass > 0 ? ink : null}>
        {/* слова — над стеклом (по ним кликают; текстуры ключевых слов видны поверх) */}
        <div ref={rootRef} style={{ position: "absolute", inset: 0, zIndex: 1 }}>
          {sliding && prev && (
            <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", translate: `0 ${-p * gap * 0.7}px`, opacity: 1 - p, ...placeOf(prev) }}>
              {echo > 0 && <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>{ghostOf(prev, () => true, 0)}</AbsoluteFill>}
              <div style={{ ...boxOf(prev), transform: moveOf(prev) }}>
                {body(prev, () => true, (w, i, lfs, tt) => (
                  <Word key={w.k ?? i} w={w} t={tt} out={0} anim={animOf(prev)} fs={lfs} lineFont={font} until={until(prev)} />
                ))}
              </div>
            </AbsoluteFill>
          )}
          {shown.length > 0 && (
            <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", translate: `0 ${(1 - p) * gap}px`, ...placeOf(line!) }}>
              {echo > 0 && (
                <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
                  {ghostOf(line!, (w) => t - ECHO_DELAY >= w.s - EARLY, curOut)}
                </AbsoluteFill>
              )}
              <div style={{ ...boxOf(line!), transform: moveOf(line!) }}>
                {body(
                  line!,
                  (w) => t >= w.s - EARLY,
                  (w, i, lfs, tt) => (
                    <Word key={w.k ?? i} w={w} t={tt} out={curOut} anim={anim} fs={lfs} lineFont={font} until={until(line!)} smear={smears[i]} />
                  ),
                )}
              </div>
            </AbsoluteFill>
          )}
        </div>
      </GlassInk.Provider>
      {/* стекло — после слов: к моменту, когда оно рисуется, слова уже стоят на странице */}
      {glass > 0 && <GlassLayer mode={glass} t={t} td={td} frame={frame} bg={bg} ink={ink} width={width} height={height} root={rootRef} />}
      {lyrics.words.some((w) => w.kw) && <KwDefs frame={frame} fs={fs} />}
      {strobe > 0 && <AbsoluteFill style={{ background: "#000000", opacity: strobe, zIndex: 2 }} />}
      {dark > 0 && <AbsoluteFill style={{ background: "#000000", opacity: dark, zIndex: 2 }} />}
      <LyricsAudio src={audioSrc} start={audioStart} duration={duration} fadeOut={fo} />
    </AbsoluteFill>
  );
};

// ---- Общее для всех подстилей «Титров» ----
// Затемнение 0…1: в начале ролик проявляется из чёрного, в конце уходит в чёрный
export const fadeDark = (t: number, duration: number, fi: number, fo: number) =>
  Math.max(
    fi > 0 ? 1 - interpolate(t, [0, fi], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.quad) }) : 0,
    fo > 0 ? interpolate(t, [duration - fo, duration], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.quad) }) : 0,
  );

// Звук трека: мягко входит и уходит вместе с затемнением в конце
export const LyricsAudio: React.FC<{ src: string | null; start: number; duration: number; fadeOut: number }> = ({ src, start, duration, fadeOut }) => {
  const { fps } = useVideoConfig();
  if (!src) return null;
  return (
    <Audio
      src={src}
      trimBefore={Math.round(start * fps)}
      volume={(f) => {
        const end = Math.max(Math.min(0.6, duration * 0.2), fadeOut);
        return clamp01(f / (0.12 * fps)) * clamp01((duration - f / fps) / end);
      }}
    />
  );
};
