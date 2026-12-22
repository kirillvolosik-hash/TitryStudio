import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { Video } from "@remotion/media";
import { BgPic, EARLY, Line, LyricWord, LyricsAudio, LyricsProps, beatPos, fadeDark, textWidth, toLines, useOwnFonts } from "./Lyrics";
import { useOff } from "./director";

// Подстиль «Титров» — «Психея» (референс TikTok @h1vjesus, media/substyles/1).
// Фон — синий коллаж из картинок Кирилла (вкладка «Клипы»): главная картинка справа,
// всё перекрашено в синий, дёргается 5 раз в секунду как стоп-моушен (свет, туман, блики,
// полосы), иногда кусок картинки рассыпается в пиксели. Текст — белый со свечением, слева:
// у каждой строки свой шрифт, буквы печатаются по одной и при появлении «шифруются»
// цифрами и латиницей (Р43МН0 → РАЗМНОЖА), часть букв так и остаётся (Н3 п0М0жЕ7),
// буквы колышутся, как под водой. Повтор слова — стопка с наездом (СНОВА СНОВА СНОВА),
// последнее слово ролика — гигантское на весь экран.
// Всё считается от времени ролика: в mp4 так же, как в предпросмотре.

const STEP = 0.2; // сек: фон меняется 5 раз в секунду, как в примере
const EXIT = 0.22; // сек: строка в конце рассыпается в пиксели
const SCRAMBLE = 0.16; // сек: столько новая буква «шифруется», потом встаёт как надо

type PsyFont = { family: string; weight: number; italic?: boolean; caps: boolean; stretch: number; track?: number };
// Шрифты строк (у каждой строки свой, соседние не повторяются). stretch — во сколько раз буквы
// вытянуты в высоту (в примере узкие шрифты сильно вытянуты). Все с русскими буквами.
const PSY_FONTS: PsyFont[] = [
  { family: "Impact, 'Arial Narrow', sans-serif", weight: 400, caps: true, stretch: 1.55, track: 0.01 },
  { family: "'Arial Black', 'Helvetica Neue', sans-serif", weight: 900, italic: true, caps: true, stretch: 1.05 },
  { family: "'Chalkboard SE', 'Marker Felt', sans-serif", weight: 700, caps: false, stretch: 1.15 },
  { family: "Verdana, 'Helvetica Neue', sans-serif", weight: 700, caps: true, stretch: 1 },
  { family: "'KX Alice in Chains', 'Helvetica Neue', sans-serif", weight: 400, caps: true, stretch: 1.35 },
  { family: "'Avenir Next Condensed', 'Arial Narrow', sans-serif", weight: 600, caps: true, stretch: 1.6 },
  { family: "'American Typewriter', 'Courier New', monospace", weight: 700, caps: false, stretch: 1.1 },
  { family: "'KX Wild Honey', 'Helvetica Neue', sans-serif", weight: 400, caps: true, stretch: 1.2 },
  { family: "'Helvetica Neue', Helvetica, sans-serif", weight: 300, caps: true, stretch: 1.75, track: 0.02 },
];
const GIANT_FONT: PsyFont = { family: "Impact, 'Arial Narrow', sans-serif", weight: 400, caps: true, stretch: 1 };
// Повтор слова («СНОВА СНОВА СНОВА») — всегда жирным широким, как в примере
const STACK_FONT: PsyFont = { family: "'Arial Black', 'Helvetica Neue', sans-serif", weight: 900, caps: true, stretch: 1.1 };

// «Шифр» букв: цифры и похожие латинские буквы (как Р43МН0, CH0BA, ПLaЧY)
const DIGITS: Record<string, string> = { А: "4", Б: "6", В: "8", Е: "3", З: "3", О: "0", Т: "7", Ч: "4", Э: "3" };
const LATIN: Record<string, string> = {
  А: "A", В: "B", Г: "r", Д: "D", Е: "E", И: "N", К: "K", Л: "L", М: "M", Н: "H", О: "O", П: "n", Р: "P", С: "C", Т: "T", У: "Y", Х: "X", Ь: "b",
};
const isLetter = (c: string) => c.toUpperCase() !== c.toLowerCase();
const variants = (c: string) => {
  const u = c.toUpperCase();
  return [DIGITS[u], LATIN[u], u.toLowerCase() !== c ? u.toLowerCase() : u].filter(Boolean) as string[];
};
// Буква в готовой строке: level — какая доля букв строки «зашифрована»; ещё немного — строчными
const finalGlyph = (c: string, level: number, seed: string) => {
  if (level <= 0 || !isLetter(c)) return c;
  const r = random(`${seed}a`);
  const v = variants(c);
  if (r < level) return v[Math.floor(random(`${seed}b`) * v.length)];
  if (r < level + 0.15) return c.toLowerCase();
  return c;
};
// Буква в первые доли секунды после появления — мелькает вариантами шифра
const scrambleGlyph = (c: string, seed: string, tick: number) => {
  const v = variants(c);
  return v[Math.floor(random(`${seed}s${tick}`) * v.length)];
};

// Знаки препинания в этом стиле не пишем — только слова
const clean = (w: string, caps: boolean) => {
  const s = w.replace(/[.,!?;:…«»"“”()—–]/g, "").trim() || w;
  return caps ? s.toUpperCase() : s;
};
const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const SOFT = Easing.bezier(0.16, 1, 0.3, 1);
const k01 = (a: number, d: number, easing = SOFT) =>
  interpolate(a, [0, d], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });

// ---- Раскладка строки ----
// Строка = экран: внутри неё ряды рвутся на запятых и паузах (как «ПЛАЧУ / РВУ РУКАМИ ОКНА / …»),
// длинный ряд переносится по ширине. Половина многорядных строк — каждый ряд своим шрифтом
// и своим размером (короткий ряд крупнее), остальные — одним шрифтом и одним размером.
type Row = { idx: number[]; font: PsyFont; fs: number };
type Lay = {
  rows: Row[];
  glyphs: string[][]; // готовые буквы каждого слова (уже «зашифрованные»)
  x: number;
  y: number;
  spin: boolean; // в конце строки она поворачивается и уходит влево (как «НЕ ПОМОЖЕТ» в примере)
  stack: boolean; // в строке есть повторы — каждое слово своим рядом, с наездом на каждом повторе
  seed: string;
};
const GAP = 0.3; // пробел между словами, доля размера шрифта
const LH = 1.02; // высота ряда, доля размера шрифта (до вытягивания)

// Порядок шрифтов перемешан один раз; соседние строки всегда разными шрифтами
const FONT_ORDER = PSY_FONTS.map((_, i) => i).sort((a, b) => random(`psyf${a}`) - random(`psyf${b}`));

const greedyRows = (ws: number[], gap: number, lim: number) => {
  const rows: number[][] = [];
  let cur: number[] = [];
  let w = 0;
  ws.forEach((x, i) => {
    if (cur.length && w + gap + x > lim) {
      rows.push(cur);
      cur = [];
      w = 0;
    }
    w += (cur.length ? gap : 0) + x;
    cur.push(i);
  });
  if (cur.length) rows.push(cur);
  return rows;
};

const layoutLine = (l: Line, idx: number, W: number, H: number, size: number, noCipher = false): Lay => {
  const seed = `psy${idx}|${l.words[0]?.k ?? l.words[0]?.w ?? ""}`;
  const lv = random(`${seed}lv`);
  const level = noCipher ? 0 : lv < 0.45 ? 0 : lv < 0.8 ? 0.2 : 0.35;
  const stack = l.words.some((w, i) => i > 0 && norm(w.w) !== "" && norm(w.w) === norm(l.words[i - 1].w));
  // фразы внутри строки: запятая/тире или пауза в пении — новый ряд; у повторов каждое слово — свой ряд
  const phrases: number[][] = [];
  l.words.forEach((w, i) => {
    const prev = l.words[i - 1];
    if (!prev || stack || /[,;:—–-]$/.test(prev.w) || w.s - prev.e > 0.3) phrases.push([i]);
    else phrases[phrases.length - 1].push(i);
  });
  const mixed = !stack && phrases.length > 1 && random(`${seed}mx`) < 0.5;
  const fontOf = (r: number) => (stack ? STACK_FONT : PSY_FONTS[FONT_ORDER[(idx * 3 + (mixed ? r : 0)) % PSY_FONTS.length]]);
  // Текст всегда внутри кадра: справа и снизу оставляем запас на медленный наезд строки
  // (до zmax) и на наезды повторов, слева — на сползание влево
  const zmax = stack ? 1 + 0.13 * (l.words.length - 1) : 1.1;
  const x = W * (0.06 + 0.05 * random(`${seed}x`));
  const avail = (W * 0.93 - x) / zmax;
  // в 16:9 (как в примере) текст занимает левые ~2/3 кадра, справа — главная картинка
  const target = Math.min(avail * 0.94, Math.min(W, H * 1.35) * (0.58 + 0.28 * random(`${seed}tw`)) * size);
  const glyphs: string[][] = l.words.map(() => []);
  const width1: number[] = l.words.map(() => 0); // ширина слова на 1 px шрифта
  const rows: Row[] = [];
  phrases.forEach((ph, r) => {
    const font = fontOf(r);
    ph.forEach((wi) => {
      const wl = clean(l.words[wi].w, font.caps);
      glyphs[wi] = [...wl].map((c, ci) => finalGlyph(c, wl.length <= 3 ? 0 : level, `${seed}${wi}.${ci}`));
      width1[wi] = textWidth(glyphs[wi].join(""), font, 100) / 100;
    });
    const maxFs = ((H * 0.2) / font.stretch) * size;
    const total = ph.reduce((a, wi) => a + width1[wi], 0) + GAP * (ph.length - 1);
    const f = Math.min(maxFs, target / total);
    if (f >= H * 0.09 || ph.length === 1) {
      rows.push({ idx: ph, font, fs: f });
      return;
    }
    // длинная фраза: переносим по ширине — самый крупный шрифт, при котором хватает 2 (или 3) рядов
    const fit = (n: number) => {
      // слово шире строки не переносится — такой размер не годится
      const rowsAt = (x: number) =>
        ph.some((wi) => width1[wi] * x > target)
          ? ph.map((wi) => [wi])
          : greedyRows(
              ph.map((wi) => width1[wi] * x),
              GAP * x,
              target,
            );
      let lo = H * 0.03;
      let hi = maxFs;
      for (let k = 0; k < 20; k++) {
        const mid = (lo + hi) / 2;
        if (rowsAt(mid).length <= n) lo = mid;
        else hi = mid;
      }
      return { f: lo, rs: rowsAt(lo) };
    };
    const two = fit(2);
    const three = fit(3);
    const best = two.f >= three.f * 0.8 ? two : three;
    for (const sub of best.rs) rows.push({ idx: sub.map((j) => ph[j]), font, fs: best.f });
  });
  if (stack) {
    const f = Math.min(...rows.map((x) => x.fs));
    rows.forEach((x) => (x.fs = f * 0.9));
  } else if (!mixed) {
    const f = Math.min(...rows.map((x) => x.fs));
    rows.forEach((x) => (x.fs = f));
  }
  // весь блок (с отступами под свечение) должен влезть в кадр и по ширине, и по высоте
  const rowW = (x: Row) => x.idx.reduce((a, wi) => a + width1[wi] * x.fs, 0) + GAP * x.fs * (x.idx.length - 1);
  const wOf = () => Math.max(...rows.map((x) => rowW(x) * 1.04 + x.fs * 0.2));
  const hOf = () => rows.reduce((a, x) => a + x.fs * x.font.stretch * LH, 0) + Math.max(...rows.map((x) => x.fs)) * 0.3;
  const limH = (H * 0.86) / zmax;
  const k = Math.min(1, avail / wOf(), limH / hOf());
  if (k < 1) rows.forEach((x) => (x.fs *= k));
  const blockH = hOf() * zmax;
  const yMin = H * 0.06;
  const yMax = Math.max(yMin, Math.min(H * 0.34, H * 0.93 - blockH));
  return {
    rows,
    glyphs,
    x,
    y: yMin + (yMax - yMin) * random(`${seed}y`),
    spin: !stack && random(`${seed}sp`) < 0.3,
    stack,
    seed,
  };
};

// ---- Цвета (выбор во вкладке «Стиль»: Синий как в примере, Кровь, Изумруд, Сепия) ----
// duo — перекраска картинок (тени → света), hi — светлая перекраска (статуя внутри гигантского слова),
// rgb-строки — цвет тумана, свечения текста, линий; deep — глубокий тон свечения.
type Tint = {
  duo: [string, string, string];
  hi: [string, string, string];
  bg: string;
  base: string;
  fog: string;
  glow: string;
  deep: string;
  line: string;
  vign: string;
  ink: string;
  fogK?: number; // насколько сильный туман (1 — как в примере)
  contrast?: number; // контраст всего кадра
};
const TINTS: Record<string, Tint> = {
  // Ч/б — основной (Кирилл: «синий — нет»): чёрно-белая плёнка, глубокие тени, светлый мрамор
  bw: {
    duo: ["0.0 0.05 0.32 0.78 1", "0.0 0.05 0.32 0.78 1", "0.0 0.05 0.32 0.78 1"],
    hi: ["0.5 0.72 0.9 0.98 1", "0.5 0.72 0.9 0.98 1", "0.5 0.72 0.9 0.98 1"],
    bg: "linear-gradient(160deg, #161616 0%, #2c2c2c 45%, #040404 100%)",
    base: "#0c0c0c",
    fog: "235,235,235",
    glow: "220,220,220",
    deep: "120,120,120",
    line: "210,210,210",
    vign: "0,0,0",
    ink: "#f4f4f4",
    fogK: 0.5, // плёнка: туман еле-еле, чёрное — чёрное
    contrast: 1.18,
  },
  blue: {
    duo: ["0.02 0.06 0.3 0.8 0.96", "0.03 0.12 0.45 0.88 0.98", "0.25 0.6 0.95 1 1"],
    hi: ["0.25 0.5 0.78 0.95 1", "0.35 0.6 0.86 0.97 1", "0.7 0.9 1 1 1"],
    bg: "linear-gradient(160deg, #0b1d9e 0%, #1838d8 45%, #08166e 100%)",
    base: "#08166e",
    fog: "205,228,255",
    glow: "150,190,255",
    deep: "40,90,255",
    line: "175,205,255",
    vign: "2,6,60",
    ink: "#eef4ff",
  },
  blood: {
    duo: ["0.1 0.36 0.78 0.97 1", "0.0 0.02 0.1 0.55 0.93", "0.02 0.04 0.12 0.55 0.9"],
    hi: ["0.6 0.85 1 1 1", "0.25 0.45 0.75 0.93 1", "0.25 0.42 0.72 0.92 1"],
    bg: "linear-gradient(160deg, #6a000c 0%, #b8101f 45%, #3a0006 100%)",
    base: "#3a0006",
    fog: "255,205,200",
    glow: "255,150,150",
    deep: "210,20,35",
    line: "255,185,185",
    vign: "40,0,4",
    ink: "#fff1f0",
  },
  emerald: {
    duo: ["0.0 0.03 0.15 0.62 0.95", "0.08 0.33 0.72 0.95 1", "0.05 0.2 0.48 0.84 0.97"],
    hi: ["0.3 0.55 0.8 0.95 1", "0.6 0.85 1 1 1", "0.45 0.7 0.92 0.98 1"],
    bg: "linear-gradient(160deg, #03503a 0%, #0c9466 45%, #022a1e 100%)",
    base: "#022a1e",
    fog: "200,255,230",
    glow: "150,255,205",
    deep: "10,170,95",
    line: "175,255,220",
    vign: "0,28,16",
    ink: "#effff7",
  },
  sepia: {
    duo: ["0.12 0.35 0.68 0.92 1", "0.07 0.24 0.53 0.84 0.97", "0.03 0.13 0.36 0.7 0.9"],
    hi: ["0.6 0.82 0.97 1 1", "0.5 0.72 0.92 0.99 1", "0.35 0.55 0.8 0.95 1"],
    bg: "linear-gradient(160deg, #5a3712 0%, #a6733a 45%, #2e1a08 100%)",
    base: "#2e1a08",
    fog: "255,236,205",
    glow: "255,222,175",
    deep: "185,110,35",
    line: "255,224,185",
    vign: "30,15,2",
    ink: "#fff8ee",
  },
};
export const PSY_TINTS: { key: string; label: string }[] = [
  { key: "bw", label: "Ч/б" },
  { key: "blue", label: "Синий" },
  { key: "blood", label: "Кровь" },
  { key: "emerald", label: "Изумруд" },
  { key: "sepia", label: "Сепия" },
];
const tintOf = (k?: string) => TINTS[k ?? "bw"] ?? TINTS.bw;
// Текст со свечением в цвет стиля (как в примере)
const glowOf = (c: Tint) =>
  `0 0 0.015em rgba(0,0,0,0.95), 0 0.02em 0.06em rgba(0,0,0,0.85), 0 0 0.22em rgba(0,0,0,0.6), 0 0 0.05em rgba(255,255,255,0.55), 0 0 0.45em rgba(${c.deep},0.45)`;

// Буквы слова: печатаются по одной за время пения слова, новая буква сначала мелькает шифром.
// Каждая буква колышется по своей синусоиде — строка плывёт волной.
const Typed: React.FC<{ w: LyricWord; glyphs: string[]; t: number; frame: number; seed: string; gi: number; color?: string }> = ({
  w,
  glyphs,
  t,
  frame,
  seed,
  gi,
  color,
}) => {
  const noCipher = useOff().has("cipher");
  const a = t - (w.s - EARLY);
  const n = glyphs.length;
  const D = Math.min(0.4, n * 0.05, Math.max(n * 0.022, (w.e - w.s) * 0.5));
  const dt = D / Math.max(1, n);
  const ph0 = random(`${seed}ph`) * 6.28;
  return (
    <>
      {glyphs.map((g, i) => {
        const age = a - i * dt;
        if (age < 0) return null;
        const shown = age < SCRAMBLE && isLetter(g) && !noCipher ? scrambleGlyph(g, `${seed}${i}`, Math.floor(frame / 2)) : g;
        const ph = ph0 + (gi + i) * 0.8;
        const ty = 0.045 * Math.sin(t * 2.3 + ph);
        const sy = 1 + 0.12 * Math.sin(t * 1.6 + ph * 0.7 + 1.1);
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              whiteSpace: "pre",
              transform: `translateY(${ty.toFixed(3)}em) scaleY(${sy.toFixed(3)})`,
              transformOrigin: "50% 80%",
              color,
            }}
          >
            {shown}
          </span>
        );
      })}
    </>
  );
};

// «Под водой»: края букв волнистые; узор шума медленно «дышит» (частота плавно меняется) — без дрожи
const WaveFilter: React.FC<{ id: string; fs: number; t: number; seed: number; k?: number }> = ({ id, fs, t, seed, k = 1 }) => {
  const bx = (1 / (1.4 * fs)) * (1 + 0.1 * Math.sin(t * 1.25 + seed));
  const by = (1 / (0.5 * fs)) * (1 + 0.1 * Math.sin(t * 0.9 + 1 + seed));
  return (
    <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
      <filter id={id} x="-10%" y="-30%" width="120%" height="160%">
        <feTurbulence type="fractalNoise" baseFrequency={`${bx.toFixed(5)} ${by.toFixed(5)}`} numOctaves={2} seed={seed} />
        <feDisplacementMap in="SourceGraphic" scale={fs * 0.09 * k} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
};

const LineBlock: React.FC<{ l: Line; lay: Lay; idx: number; t: number; frame: number; W: number; c: Tint }> = ({ l, lay, idx, t, frame, W, c }) => {
  const life = t - l.from;
  const dur = Math.max(0.6, l.to - l.from);
  // строка медленно приближается и сползает влево
  let scale = 1 + Math.min(0.08, 0.03 * life);
  let tx = -Math.min(W * 0.025, W * 0.008 * life);
  let rotY = 0;
  if (lay.spin) {
    const e = Easing.inOut(Easing.cubic)(clamp01((life / dur - 0.6) / 0.4));
    rotY = -14 * e;
    tx -= W * 0.02 * e;
  }
  // повтор слова — наезд: блок с каждым повтором крупнее, растёт влево за край кадра
  if (lay.stack) {
    let k = 0;
    l.words.forEach((w, i) => {
      if (i > 0) k += k01(t - (w.s - EARLY), 0.22);
    });
    scale *= 1 + 0.13 * k;
  }
  const fs0 = Math.max(...lay.rows.map((r) => r.fs));
  const fid = `psy-wave-${idx}`;
  const out = clamp01((t - (l.to - EXIT)) / EXIT);
  const pb = Math.max(2, Math.round(fs0 * 0.24 * out));
  let gi = 0;
  return (
    <div
      style={{
        position: "absolute",
        left: lay.x,
        top: lay.y,
        transform: `perspective(${(W * 1.2).toFixed(0)}px) translateX(${tx.toFixed(1)}px) rotateY(${rotY.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
        transformOrigin: "0 0",
        filter: out > 0 ? `url(#psy-out-${idx})` : undefined,
        opacity: 1 - 0.85 * out * out,
      }}
    >
      {out > 0 && (
        <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
          <filter id={`psy-out-${idx}`} x="0" y="0" width="1" height="1">
            <feFlood x={pb / 2} y={pb / 2} width="1" height="1" floodColor="#000" />
            <feComposite width={pb} height={pb} />
            <feTile result="a" />
            <feComposite in="SourceGraphic" in2="a" operator="in" />
            <feMorphology operator="dilate" radius={pb / 2} />
          </filter>
        </svg>
      )}
      <WaveFilter id={fid} fs={fs0} t={t} seed={idx * 7 + 3} />
      <div style={{ filter: `url(#${fid})`, color: c.ink, textShadow: glowOf(c), padding: `${fs0 * 0.15}px ${fs0 * 0.1}px` }}>
        {lay.rows.map((row, r) => {
          const { font, fs } = row;
          return (
            <div
              key={r}
              style={{
                height: fs * font.stretch * LH,
                whiteSpace: "nowrap",
                fontFamily: font.family,
                fontWeight: font.weight,
                fontStyle: font.italic ? "italic" : "normal",
                letterSpacing: font.track ? `${font.track}em` : undefined,
                fontSize: fs,
                lineHeight: LH,
              }}
            >
              <div style={{ transform: `scaleY(${font.stretch})`, transformOrigin: "0 0" }}>
                {row.idx.map((i) => {
                  const w = l.words[i];
                  const start = gi;
                  gi += lay.glyphs[i].length;
                  if (t < w.s - EARLY) return null;
                  return (
                    <span key={w.k ?? i} data-k={w.k} style={{ display: "inline-block", marginRight: GAP * fs }}>
                      <Typed w={w} glyphs={lay.glyphs[i]} t={t} frame={frame} seed={`${lay.seed}${i}`} gi={start} color={w.kw?.color} />
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// Последнее слово ролика — на весь экран: огромные вытянутые буквы с рваными краями,
// а внутри букв, как в окне, видна главная картинка (статуя) — светлая, в цвет стиля
const GiantWord: React.FC<{ w: LyricWord; t: number; W: number; H: number; step: number; c: Tint; pic: BgPic | null }> = ({
  w,
  t,
  W,
  H,
  step,
  c,
  pic,
}) => {
  const text = clean(w.w, true);
  const w1 = textWidth(text, GIANT_FONT, 100) / 100;
  const fs = (W * 0.9) / Math.max(0.1, w1);
  const sy = Math.min(3.2, Math.max(0.6, (H * 0.84) / (0.8 * fs)));
  const a = t - (w.s - EARLY);
  const punch = 1 + 0.08 * (1 - k01(a, 0.3));
  // иногда на долю секунды пропадает — мигает вместе с фоном
  const off = a > 0.45 && random(`psygo${step}`) < 0.14;
  const img = pic && pic.kind === "image" ? pic.src : null;
  const wordW = w1 * fs;
  // картинка внутри букв медленно наезжает
  const zoom = 1.05 + Math.min(0.12, a * 0.04);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", pointerEvents: "none", opacity: off ? 0 : 1 }}>
      {/* загружаем картинку заранее — рендер дождётся её, и буквы не будут пустыми */}
      {img && <Img src={img} style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} />}
      <WaveFilter id="psy-giant" fs={fs * 0.5} t={t} seed={91} k={1.4} />
      <div
        style={{
          transform: `scale(${punch.toFixed(4)}) scaleY(${sy.toFixed(3)})`,
          filter: `url(#psy-giant) drop-shadow(0 0 ${(fs * 0.03).toFixed(1)}px rgba(${c.glow},0.85)) drop-shadow(0 0 ${(fs * 0.09).toFixed(1)}px rgba(${c.deep},0.5))`,
        }}
      >
        <div
          data-k={w.k}
          style={{
            pointerEvents: "auto",
            fontFamily: GIANT_FONT.family,
            fontSize: fs,
            lineHeight: 1,
            whiteSpace: "nowrap",
            color: w.kw?.color ?? c.ink,
            filter: img ? "url(#psy-hi)" : undefined,
            // светлая кромка — буквы читаются, даже если картинка внутри тёмная
            WebkitTextStroke: img ? `${(fs * 0.012).toFixed(1)}px rgba(255,255,255,0.85)` : undefined,
          }}
        >
          {[...text].map((ch, i) => {
            const ty = 0.02 * Math.sin(t * 2 + i * 1.3);
            const s = 1 + 0.05 * Math.sin(t * 1.5 + i * 0.9);
            const left = textWidth(text.slice(0, i), GIANT_FONT, fs);
            return (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  transform: `translateY(${ty.toFixed(3)}em) scaleY(${s.toFixed(3)})`,
                  ...(img
                    ? {
                        // у каждой буквы свой кусок одной общей картинки — вместе они складываются в статую
                        backgroundImage: `url("${img}")`,
                        backgroundSize: `${(wordW * zoom).toFixed(0)}px auto`,
                        backgroundPosition: `${(-left - (wordW * (zoom - 1)) / 2).toFixed(0)}px 22%`,
                        WebkitBackgroundClip: "text",
                        backgroundClip: "text",
                        color: "transparent",
                        WebkitTextFillColor: "transparent",
                      }
                    : {}),
                }}
              >
                {ch}
              </span>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// Главные картинки: статуи, вырезанные из фона (одна фигура); если вырезанных нет — любые не-фоновые
const heroesOf = (pics: BgPic[]) => {
  const all = pics.filter((p) => p.role !== "texture");
  const cut = all.filter((p) => p.cut && p.cw && p.ch && p.ch >= p.cw * 1.3); // высокая фигура, не алтарь и не группа
  return cut.length ? cut : all;
};

// ---- Фон: коллаж ----
const Pic: React.FC<{ p: BgPic; src?: string; style?: React.CSSProperties }> = ({ p, src, style }) => {
  const st: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 25%", ...style };
  return p.kind === "video" ? <Video src={p.src} muted loop objectFit="cover" style={st} /> : <Img src={src ?? p.src} style={st} />;
};

// Камера еле-еле плывёт; дальние слои сдвигаются меньше, ближние больше — кадр объёмный.
// Медленные плавные синусы, амплитуда — доли процента кадра (не болтанка).
const camAt = (t: number, W: number, H: number) => ({
  x: W * (0.006 * Math.sin(t * 0.35) + 0.004 * Math.sin(t * 0.21 + 1)),
  y: H * (0.004 * Math.sin(t * 0.27 + 2) + 0.002 * Math.sin(t * 0.17)),
});

// Картинки + туман: то, что иногда рассыпается в пиксели
const Scene: React.FC<{
  pics: BgPic[];
  hero: number;
  step: number;
  heroAge: number;
  W: number;
  H: number;
  bright: number;
  cam: { x: number; y: number };
  c: Tint;
}> = ({ pics, hero, step, heroAge, W, H, bright, cam, c }) => {
  const r = (k: string) => random(`psy${k}${step}`);
  const n = pics.length;
  // главная картинка — из статуй (ноты, кристаллы и т.п. только просвечивают фоном)
  const heroes = heroesOf(pics);
  const main = heroes.length ? heroes[hero % heroes.length] : null;
  const sec = n ? pics[(hero + 1 + Math.floor(r("sec") * n)) % n] : null;
  const secOp = [0, 0.3, 0.5][Math.floor(r("sop") * 3)];
  const jx = (r("hx") - 0.5) * W * 0.006;
  const jy = (r("hy") - 0.5) * H * 0.005;
  const grow = 1.03 + Math.min(0.04, heroAge * 0.008);
  // статуя без фона: стоит справа внизу целиком, со свечением в цвет стиля
  let cut: React.ReactNode = null;
  if (main?.cut && main.cw && main.ch) {
    let hh = H * 0.94;
    let ww = (hh * main.cw) / main.ch;
    if (ww > W * 0.5) [ww, hh] = [W * 0.5, (W * 0.5 * main.ch) / main.cw];
    cut = (
      <div
        style={{
          position: "absolute",
          right: W * 0.05,
          bottom: -H * 0.02,
          width: ww,
          height: hh,
          transform: `translate(${(jx + cam.x).toFixed(1)}px, ${(jy + cam.y).toFixed(1)}px) scale(${grow.toFixed(4)})`,
          transformOrigin: "50% 100%",
          filter: `url(#psy-duo) contrast(1.1) drop-shadow(0 0 ${(W * 0.008).toFixed(1)}px rgba(${c.glow},0.9)) drop-shadow(0 0 ${(W * 0.03).toFixed(1)}px rgba(${c.deep},0.55))`,
        }}
      >
        <Img src={main.cut} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      </div>
    );
  }
  return (
    <AbsoluteFill style={{ background: c.bg }}>
      {sec && secOp > 0 && (
        <AbsoluteFill
          style={{
            opacity: secOp,
            mixBlendMode: "screen",
            filter: `url(#psy-duo) blur(${(W * 0.004).toFixed(1)}px)`,
            transform: `translate(${(cam.x * 0.4).toFixed(1)}px, ${(cam.y * 0.4).toFixed(1)}px) scale(1.25) scaleX(${n === 1 ? -1 : 1}) translate(${(r("sx") - 0.5) * W * 0.06}px, ${(r("sy") - 0.5) * H * 0.04}px)`,
          }}
        >
          <Pic p={sec} />
        </AbsoluteFill>
      )}
      {main && (
        // сама картинка целиком: без вырезки — главная, с вырезкой — бледный отзвук позади статуи
        <div
          style={{
            position: "absolute",
            right: -W * 0.02,
            top: 0,
            width: Math.min(W * 0.66, H * 0.85),
            height: H,
            opacity: cut ? 0.28 : 1,
            filter: `url(#psy-duo) contrast(1.08)${cut ? ` blur(${(W * 0.003).toFixed(1)}px)` : ""}`,
            WebkitMaskImage: "linear-gradient(to right, transparent 0%, #000 38%)",
            maskImage: "linear-gradient(to right, transparent 0%, #000 38%)",
            transform: `translate(${(jx + cam.x * (cut ? 0.4 : 1)).toFixed(1)}px, ${(jy + cam.y).toFixed(1)}px) scale(${(cut ? 1.1 : grow).toFixed(4)})`,
          }}
        >
          <Pic p={main} />
        </div>
      )}
      {/* туман и свет: в светлые моменты сильнее — кадр будто засвечивается */}
      {[0, 1, 2, 3].map((k) => {
        const x = r(`fx${k}`) * W;
        const y = r(`fy${k}`) * H;
        const s = W * (0.3 + 0.35 * r(`fs${k}`));
        return (
          <div
            key={k}
            style={{
              position: "absolute",
              left: x - s,
              top: y - s,
              width: s * 2,
              height: s * 2,
              borderRadius: "50%",
              background: `radial-gradient(circle, rgba(${c.fog},0.85) 0%, rgba(${c.glow},0.35) 38%, transparent 70%)`,
              opacity: (0.25 + 0.6 * bright * r(`fo${k}`)) * (cut ? 0.8 : 1) * (c.fogK ?? 1),
              mixBlendMode: "screen",
            }}
          />
        );
      })}
      {/* слева, где текст, кадр темнее — белые буквы не сливаются со светлым мрамором и туманом */}
      <AbsoluteFill style={{ background: "linear-gradient(90deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.32) 40%, rgba(0,0,0,0) 62%)" }} />
      {cut}
    </AbsoluteFill>
  );
};

// Рамка-окно, полосы сверху и снизу, звёздочки-блики, зерно, виньетка
const Overlay: React.FC<{ step: number; W: number; H: number; c: Tint }> = ({ step, W, H, c }) => {
  const r = (k: string) => random(`psyo${k}${step}`);
  const bw = Math.max(1, W * 0.0025);
  const off = useOff(); // режиссура: какие части убраны (director.tsx)
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {!off.has("frame") && (
        <div
          style={{
            position: "absolute",
            left: W * 0.045,
            top: H * 0.1,
            right: W * 0.07,
            bottom: H * 0.1,
            border: `${bw}px solid rgba(${c.line},0.42)`,
            boxShadow: `0 0 ${W * 0.012}px rgba(${c.glow},0.4), inset 0 0 ${W * 0.02}px rgba(${c.glow},0.25)`,
            background: `rgba(${c.glow},0.05)`,
          }}
        />
      )}
      {!off.has("bars") && [0, 1, 2, 3, 4, 5].map((k) => {
        const top = k < 3 ? H * (0.01 + 0.09 * r(`by${k}`)) : H * (0.88 + 0.1 * r(`by${k}`));
        return (
          <div
            key={k}
            style={{
              position: "absolute",
              left: W * (-0.2 + 0.6 * r(`bx${k}`)),
              top,
              width: W * (0.4 + 0.7 * r(`bw${k}`)),
              height: Math.max(1, H * (0.003 + 0.012 * r(`bh${k}`))),
              background: `linear-gradient(90deg, transparent, rgba(${c.line},0.6), rgba(${c.fog},0.85), rgba(${c.line},0.5), transparent)`,
              mixBlendMode: "screen",
              filter: "blur(0.6px)",
            }}
          />
        );
      })}
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <radialGradient id="psy-spark">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="1" stopColor={`rgb(${c.glow})`} stopOpacity="0" />
          </radialGradient>
        </defs>
        {Array.from({ length: off.has("sparks") ? 0 : 8 }, (_, k) => {
          const edge = r(`se${k}`) < 0.6;
          const x = r(`sx${k}`) * W;
          const y = edge ? (r(`sy${k}`) < 0.5 ? r(`sz${k}`) * H * 0.16 : H * (0.84 + 0.16 * r(`sz${k}`))) : r(`sz${k}`) * H;
          const s = W * (0.01 + 0.025 * r(`ss${k}`));
          const o = 0.5 + 0.5 * r(`so${k}`);
          const q = 0.12;
          return (
            <g key={k} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(2)})`} opacity={o}>
              <circle r={0.45} fill="url(#psy-spark)" />
              <path d={`M0,-1 L${q},-${q} L1,0 L${q},${q} L0,1 L-${q},${q} L-1,0 L-${q},-${q}Z`} fill="#ffffff" />
            </g>
          );
        })}
      </svg>
      {!off.has("grain") && (
        <svg width={W} height={H} style={{ position: "absolute", inset: 0, opacity: 0.1, mixBlendMode: "overlay" }}>
          <filter id="psy-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={step % 50} />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#psy-grain)" />
        </svg>
      )}
      {!off.has("vignette") && (
        <AbsoluteFill style={{ background: `radial-gradient(ellipse at 45% 50%, transparent 55%, rgba(${c.vign},0.55) 100%)` }} />
      )}
    </AbsoluteFill>
  );
};

// Фильтры: перекраска картинок в цвет стиля (тени — глубокий тон, света — светлые), светлая перекраска
// для статуи внутри гигантского слова, и пиксели
const Duo: React.FC<{ id: string; t: [string, string, string] }> = ({ id, t }) => (
  <filter id={id} colorInterpolationFilters="sRGB">
    <feColorMatrix type="matrix" values="0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0 0 0 1 0" />
    <feComponentTransfer>
      <feFuncR type="table" tableValues={t[0]} />
      <feFuncG type="table" tableValues={t[1]} />
      <feFuncB type="table" tableValues={t[2]} />
    </feComponentTransfer>
  </filter>
);
const PsyDefs: React.FC<{ block: number; c: Tint }> = ({ block, c }) => (
  <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
    <Duo id="psy-duo" t={c.duo} />
    <Duo id="psy-hi" t={c.hi} />
    {/* мозаика: в каждой клетке берётся одна точка и растягивается на всю клетку */}
    <filter id="psy-px" x="0" y="0" width="1" height="1">
      <feFlood x={block / 2} y={block / 2} width="1" height="1" floodColor="#000" />
      <feComposite width={block} height={block} />
      <feTile result="a" />
      <feComposite in="SourceGraphic" in2="a" operator="in" />
      <feMorphology operator="dilate" radius={block / 2} />
    </filter>
  </svg>
);

export const PsycheVideo: React.FC<{
  lyrics: LyricsProps;
  duration: number;
  audioSrc: string | null;
  audioStart: number;
  beats?: number[]; // доли трека от начала ролика — фон дёргается и вспыхивает в такт
}> = ({ lyrics, duration, audioSrc, audioStart, beats = [] }) => {
  const fontsVer = useOwnFonts();
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const size = lyrics.size ?? 1;
  const c = tintOf(lyrics.tint);
  const lines = React.useMemo(() => toLines(lyrics.words), [lyrics.words]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const off = useOff();
  const noCipher = off.has("cipher");
  const lays = React.useMemo(() => lines.map((l, i) => layoutLine(l, i, W, H, size, noCipher)), [lines, W, H, size, fontsVer, noCipher]);
  const pics = lyrics.pics ?? [];

  // Всё в такт: фон меняется на каждой половине доли (без битов — 5 раз в секунду),
  // на каждой доле — короткая вспышка света
  const bp = beats.length > 1 ? beatPos(t, beats) : t / (STEP * 2);
  const step = Math.floor(bp * 2);
  const beatFrac = bp - Math.floor(bp);
  const kick = beats.length > 1 && bp >= 0 ? Math.exp(-beatFrac * 7) : 0;
  const r = (k: string) => random(`psyl${k}${step}`);
  // яркость кадра скачет: тёмный насыщенный ↔ засвеченный туманом; на доле — ярче
  const bright = off.has("flicker") ? 0.45 : Math.min(1, r("b") * 0.85 + 0.3 * kick);
  const level = 0.82 + 0.4 * bright + 0.12 * kick;

  let lastIdx = -1;
  for (let j = 0; j < lines.length && lines[j].from <= t; j++) lastIdx = j;
  const line = lines.find((l) => t >= l.from && t < l.to);
  const idx = line ? lines.indexOf(line) : -1;
  const hero = Math.max(0, lastIdx);
  const heroAge = lastIdx >= 0 ? t - lines[lastIdx].from : t;
  const heroes = heroesOf(pics);
  const mainPic = heroes.length ? heroes[hero % heroes.length] : null;

  // Последнее слово ролика — гигантское (если в нём хотя бы 2 буквы)
  const inRoll = lyrics.words.filter((w) => w.s < duration);
  const last = inRoll[inRoll.length - 1];
  const giant = !off.has("giant") && !!last && clean(last.w, true).replace(/[^\p{L}\p{N}]/gu, "").length >= 2 && t >= last.s - EARLY;

  // Кусок картинки рассыпается в пиксели — в сильные места: на смене строки (через раз)
  // и изредка в конце такта из 4 долей
  const atLine = !!line && t - line.from < 0.3 && random(`psypxl${idx}`) < 0.5;
  const bar = Math.floor(bp / 4);
  const atBar = beats.length > 1 && bp % 4 > 3.5 && random(`psypxb${bar}`) < 0.25;
  const burst = (atLine || atBar) && !off.has("pixels");
  const bk = atLine ? `l${idx}` : `b${bar}`;
  const bx = W * (0.3 + 0.3 * random(`psypr${bk}x`));
  const by = H * (0.04 + 0.32 * random(`psypr${bk}y`));
  const bw = W * (0.36 + 0.2 * random(`psypr${bk}w`));
  const bh = H * (0.4 + 0.25 * random(`psypr${bk}h`));

  const cam = off.has("hand") ? { x: 0, y: 0 } : camAt(t, W, H);
  const dark = fadeDark(t, duration, lyrics.fadeIn ?? 0, lyrics.fadeOut ?? 0);
  const scene = <Scene pics={pics} hero={hero} step={step} heroAge={heroAge} W={W} H={H} bright={bright} cam={cam} c={c} />;

  return (
    <AbsoluteFill style={{ background: c.base, overflow: "hidden" }}>
      <PsyDefs block={Math.max(4, Math.round(W / 42))} c={c} />
      <AbsoluteFill
        style={{ filter: `brightness(${level.toFixed(3)}) saturate(${(1.35 - 0.3 * bright).toFixed(3)}) contrast(${(c.contrast ?? 1).toFixed(2)})` }}
      >
        {scene}
        {burst && (
          <AbsoluteFill
            style={{
              filter: "url(#psy-px)",
              clipPath: `inset(${by.toFixed(0)}px ${(W - bx - bw).toFixed(0)}px ${(H - by - bh).toFixed(0)}px ${bx.toFixed(0)}px)`,
            }}
          >
            {scene}
          </AbsoluteFill>
        )}
        <Overlay step={step} W={W} H={H} c={c} />
        {/* последнее слово на весь экран: фон уходит в тень, чтобы буквы читались */}
        {giant && <AbsoluteFill style={{ background: "#000000", opacity: 0.45 * k01(t - (last.s - EARLY), 0.3) }} />}
      </AbsoluteFill>
      {/* текст — ближе всех к зрителю: с камерой сдвигается сильнее всего */}
      <AbsoluteFill style={{ opacity: 0.9 + 0.1 * (1 - bright), translate: `${(cam.x * 1.5).toFixed(1)}px ${(cam.y * 1.5).toFixed(1)}px` }}>
        {giant ? (
          <GiantWord w={last} t={t} W={W} H={H} step={step} c={c} pic={mainPic} />
        ) : (
          line && <LineBlock l={line} lay={lays[idx]} idx={idx} t={t} frame={frame} W={W} c={c} />
        )}
      </AbsoluteFill>
      {dark > 0 && <AbsoluteFill style={{ background: "#000000", opacity: dark }} />}
      <LyricsAudio src={audioSrc} start={audioStart} duration={duration} fadeOut={lyrics.fadeOut ?? 0} />
    </AbsoluteFill>
  );
};
