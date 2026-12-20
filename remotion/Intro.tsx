// Интро перед дропом (разбор примера: TikTok @kirxshkaa, «CELESTIAL out now»).
// Что там происходит, по порядку:
//  1. Чёрный экран, в нём плавают мягкие белые частицы разного размера.
//  2. Название в пиксельном шрифте с мягким свечением: проявляется с миганием
//     (0,25–1,5 с), дальше горит ровно и медленно «растёт» к главной вспышке.
//  3. Короткие глитчи на 2–3 кадра: тонкая светлая линия поперёк, серые блоки,
//     название разрезано на полосы и сдвинуто. Случайные, но чаще у вспышек.
//  4. Две вспышки в бит: слабая серая и сильная белая (картинка выворачивается
//     в негатив: чёрное становится белым, а текст — тёмным), и гаснет за ~0,25 с.
//     Перед сильной вспышкой на тексте тонкие строчки (растр).
//  5. За долю такта до дропа: проступает первый клип (приглушённый, размытый),
//     название ещё висит поверх, потом исчезает, и на бите — дроп со вспышкой.
import React from "react";
import { AbsoluteFill } from "remotion";
import { easeOut, rand } from "./effects";
import { DEFAULT_INTRO_STYLE, IntroFont, IntroStyle, fontByKey } from "./fonts";

// Пиксельный шрифт 5×7
const G: Record<string, string> = {
  A: "01110 10001 10001 11111 10001 10001 10001",
  B: "11110 10001 10001 11110 10001 10001 11110",
  C: "01110 10001 10000 10000 10000 10001 01110",
  D: "11110 10001 10001 10001 10001 10001 11110",
  E: "11111 10000 10000 11110 10000 10000 11111",
  F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01110 10001 10000 10111 10001 10001 01111",
  H: "10001 10001 10001 11111 10001 10001 10001",
  I: "01110 00100 00100 00100 00100 00100 01110",
  J: "00111 00010 00010 00010 00010 10010 01100",
  K: "10001 10010 10100 11000 10100 10010 10001",
  L: "10000 10000 10000 10000 10000 10000 11111",
  M: "10001 11011 10101 10101 10001 10001 10001",
  N: "10001 11001 10101 10011 10001 10001 10001",
  O: "01110 10001 10001 10001 10001 10001 01110",
  P: "11110 10001 10001 11110 10000 10000 10000",
  Q: "01110 10001 10001 10001 10101 10010 01101",
  R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110",
  T: "11111 00100 00100 00100 00100 00100 00100",
  U: "10001 10001 10001 10001 10001 10001 01110",
  V: "10001 10001 10001 10001 10001 01010 00100",
  W: "10001 10001 10001 10101 10101 11011 10001",
  X: "10001 10001 01010 00100 01010 10001 10001",
  Y: "10001 10001 01010 00100 00100 00100 00100",
  Z: "11111 00001 00010 00100 01000 10000 11111",
  "0": "01110 10001 10011 10101 11001 10001 01110",
  "1": "00100 01100 00100 00100 00100 00100 01110",
  "2": "01110 10001 00001 00010 00100 01000 11111",
  "3": "11110 00001 00001 01110 00001 00001 11110",
  "4": "00010 00110 01010 10010 11111 00010 00010",
  "5": "11111 10000 11110 00001 00001 10001 01110",
  "6": "00110 01000 10000 11110 10001 10001 01110",
  "7": "11111 00001 00010 00100 01000 01000 01000",
  "8": "01110 10001 10001 01110 10001 10001 01110",
  "9": "01110 10001 10001 01111 00001 00010 01100",
  ".": "00000 00000 00000 00000 00000 01100 01100",
  "-": "00000 00000 00000 11111 00000 00000 00000",
  "!": "00100 00100 00100 00100 00100 00000 00100",
  "?": "01110 10001 00001 00010 00100 00000 00100",
  ":": "00000 01100 01100 00000 01100 01100 00000",
  " ": "00000 00000 00000 00000 00000 00000 00000",
};

export const canDrawPixel = (title: string) => [...title.toUpperCase()].every((c) => G[c]);

// Название для интро из имени трека: «CELESTIAL (super slowed).mp3» → «CELESTIAL»
export const titleFromTrack = (name: string) =>
  name
    .replace(/\.[a-z0-9]{2,4}$/i, "")
    .replace(/[([{].*?[)\]}]/g, "")
    .replace(/[_]+/g, " ")
    .trim()
    .toUpperCase();

const smooth = (p: number) => {
  const x = Math.min(1, Math.max(0, p));
  return x * x * (3 - 2 * x);
};

// Тряска букв: у каждой буквы своё дрожание (позиция и лёгкий наклон). Случайные значения
// меняются speed×14 раз в секунду, между ними плавный переход — дрожь, а не мигание.
// unit — размер, от которого считается сдвиг (клетка пикселя или кегль)
type Jit = (i: number) => { dx: number; dy: number; rot: number };
const makeJitter =
  (t: number, strength: number, speed: number, unit: number): Jit | null =>
  (strength <= 0.01 ? null : (i) => {
    const k = t * 14 * Math.max(0.05, speed);
    const n = Math.floor(k);
    const e = smooth(k - n);
    const v = (a: number) => {
      const r0 = rand(n * 3.1 + i * 7.7 + a * 1.3 + 0.5);
      const r1 = rand((n + 1) * 3.1 + i * 7.7 + a * 1.3 + 0.5);
      return (r0 + (r1 - r0) * e - 0.5) * 2;
    };
    return { dx: v(0) * strength * unit, dy: v(1) * strength * unit, rot: v(2) * strength * 1.8 };
  });

// Моменты вспышек (сек от начала ролика). len — длина интро = момент дропа, beat — длина бита
export const introFlashes = (len: number, beat: number) => {
  const out: { t: number; peak: number; hold: number; decay: number }[] = [];
  const weak = len - 10 * beat;
  if (weak > 1.5) out.push({ t: weak, peak: 0.42, hold: 0.04, decay: 0.3 });
  const strong = len - 3 * beat;
  if (strong > 1) out.push({ t: strong, peak: 1, hold: 0.1, decay: 0.22 });
  return out;
};

// Сила вспышки-негатива в момент t (0..1)
export const introFlashAt = (t: number, len: number, beat: number) => {
  let v = 0;
  for (const f of introFlashes(len, beat)) {
    const d = t - f.t;
    if (d < 0 || d > f.hold + f.decay) continue;
    const k = d <= f.hold ? 1 : 1 - easeOut((d - f.hold) / f.decay, 2);
    v = Math.max(v, f.peak * k);
  }
  return v;
};

type Glitch = { kind: "tear" | "slice" | "both"; seed: number };

// Глитч в момент t: короткие события по 3 кадра, у вспышек обязательно
const glitchAt = (t: number, len: number, beat: number): Glitch | null => {
  const FR = 1 / 30;
  const starts: number[] = [];
  for (let k = 0; k * 0.25 + 0.5 < len - 0.7; k++) {
    if (rand(k * 9.1 + 3.3) < 0.24) starts.push(0.5 + k * 0.25 + rand(k * 4.7 + 1.1) * 0.15);
  }
  for (const f of introFlashes(len, beat)) starts.push(f.t - 0.05, f.t + 0.02);
  for (let i = 0; i < starts.length; i++) {
    const d = t - starts[i];
    if (d >= -1e-6 && d < 3 * FR) {
      const r = rand(i * 5.9 + 0.7);
      return { kind: r < 0.4 ? "tear" : r < 0.75 ? "slice" : "both", seed: i };
    }
  }
  return null;
};

// Ширина названия в долях кадра (по ключевым точкам разбора): растёт к главной
// вспышке, после неё падает и дальше медленно сжимается до дропа
const widthFrac = (t: number, len: number, beat: number) => {
  const F = len - 3 * beat;
  if (t < F) return 0.34 + 0.26 * smooth((t - 0.4) / Math.max(0.5, F - 0.4));
  return 0.42 - 0.06 * smooth((t - F) / Math.max(0.5, len - F));
};

// Буквы шире, чем выше (как в ролике-образце), штрихи толстые и слитные, углы скруглены
const PX_W = 1.25;

export const PixelText: React.FC<{ title: string; cell: number; gap?: number; jit?: Jit | null }> = ({ title, cell, gap = 1, jit = null }) => {
  const chars = [...title.toUpperCase()];
  const cx = cell * PX_W;
  const wCells = chars.length * 5 + (chars.length - 1) * gap;
  const rects: React.ReactNode[] = [];
  chars.forEach((c, ci) => {
    const rows = (G[c] ?? G[" "]).split(" ");
    const cellRects: React.ReactNode[] = [];
    rows.forEach((row, y) => {
      [...row].forEach((v, x) => {
        if (v === "1") {
          cellRects.push(
            <rect
              key={`${ci}-${x}-${y}`}
              x={(ci * (5 + gap) + x) * cx - cx * 0.1}
              y={y * cell - cell * 0.1}
              width={cx * 1.2}
              height={cell * 1.2}
              rx={cell * 0.28}
            />,
          );
        }
      });
    });
    const j = jit ? jit(ci) : null;
    const mx = (ci * (5 + gap) + 2.5) * cx; // центр буквы — вокруг него она чуть наклоняется
    rects.push(
      j ? (
        <g key={ci} transform={`translate(${j.dx.toFixed(2)} ${j.dy.toFixed(2)}) rotate(${j.rot.toFixed(2)} ${mx.toFixed(1)} ${(3.5 * cell).toFixed(1)})`}>
          {cellRects}
        </g>
      ) : (
        <g key={ci}>{cellRects}</g>
      ),
    );
  });
  return (
    <svg width={wCells * cx} height={7 * cell} viewBox={`0 0 ${wCells * cx} ${7 * cell}`} fill="white" style={{ display: "block", overflow: "visible" }}>
      {rects}
    </svg>
  );
};

export type { IntroFont, IntroStyle };

// Ширина строки при кегле 100px (для подгонки размера под нужную ширину)
let measureCtx: CanvasRenderingContext2D | null | undefined;
const measure = (text: string, family: string, weight: number) => {
  if (measureCtx === undefined) measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  if (!measureCtx) return [...text].length * 65;
  measureCtx.font = `${weight} 100px ${family}`;
  return measureCtx.measureText(text).width;
};

// Волны на названии: лёгкая зыбь всегда, на вспышках — сильнее.
const IntroWaveFilters: React.FC<{ t: number; amp: number; cell: number }> = ({ t, amp, cell }) => {
  const fx = 0.012 + 0.004 * Math.sin(t * 1.7);
  const fy = 0.05 + 0.015 * Math.cos(t * 2.3);
  return (
    <svg width="0" height="0" style={{ position: "absolute" }}>
      <filter id="pes-intro-wave" x="-20%" y="-60%" width="140%" height="220%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency={`${fx} ${fy}`} numOctaves={2} seed={7} result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale={cell * 1.1 * (0.55 + amp)} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
};

// Размер и место названия (и подписи) на кадре. Нужны и самому названию, и его глитчам,
// чтобы глитч был соразмерен тексту
const layout = (t: number, len: number, beat: number, title: string, sub: string, width: number, height: number, st: IntroStyle) => {
  const spec = fontByKey(st.font);
  const pixel = !!spec.pixel && canDrawPixel(title) && canDrawPixel(sub);
  const text = pixel || st.caps ? title.toUpperCase() : title;
  const subText = pixel || st.caps ? sub.toUpperCase() : sub;
  const n = Math.max(1, [...text].length);
  const frac = Math.min(0.95, widthFrac(t, len, beat) * Math.min(1, (n * 6 - 1) / 53) * st.size);
  const gap = Math.max(0, st.spacing); // пиксельный: клеток между буквами
  const weight = st.bold ? 700 : spec.weight;
  const track = spec.track * st.spacing; // обычные шрифты: em между буквами
  let w: number;
  let h: number;
  let cell: number;
  let fontSize = 0;
  if (pixel) {
    cell = Math.max(2, (width * frac) / ((n * 5 + (n - 1) * gap) * PX_W));
    w = (n * 5 + (n - 1) * gap) * cell * PX_W;
    h = 7 * cell;
  } else {
    const em = measure(text, spec.family, weight) / 100;
    fontSize = (width * frac) / (em + n * track);
    w = width * frac;
    h = fontSize;
    cell = fontSize / 7;
  }
  const top = height * st.y - h / 2;
  // Подпись: мелким шрифтом под названием
  let sw = 0;
  let sh = 0;
  let sCell = 0;
  let sFont = 0;
  const m = [...subText].length;
  if (m > 0) {
    if (pixel) {
      sCell = cell * 0.34;
      sw = (m * 5 + (m - 1) * gap) * sCell * PX_W;
      sh = 7 * sCell;
    } else {
      sFont = fontSize * 0.3;
      sw = (measure(subText, spec.family, weight) / 100 + m * track) * sFont;
      sh = sFont;
      sCell = sFont / 7;
    }
  }
  return {
    spec, pixel, text, subText, weight, track, fontSize, gap,
    w, h, left: (width - w) / 2, top, cell,
    sw, sh, sLeft: (width - sw) / 2, sTop: top + h + h * 0.4, sCell, sFont,
  };
};

export const IntroTitle: React.FC<{
  t: number;
  len: number;
  beat: number;
  title: string;
  sub?: string;
  width: number;
  height: number;
  style?: IntroStyle;
}> = ({ t, len, beat, title, sub = "", width, height, style = DEFAULT_INTRO_STYLE }) => {
  const end = len - 0.08;
  if (!title || t > end) return null;
  const L = layout(t, len, beat, title, sub, width, height, style);
  const { spec, pixel, text, subText, weight, track, fontSize, gap, w, h, top, cell } = L;

  // Проявление с миганием: 0,25–1,6 с
  const fr = Math.floor(t * 30);
  const ramp = smooth((t - 0.25) / 1.25);
  const flick = t < 1.7 ? 0.45 + 0.55 * rand(fr * 1.7 + 0.3) : 1;
  const breathe = t >= 1.7 ? 0.94 + 0.06 * Math.sin(t * 7.3) : 1;
  const opacity = Math.min(1, ramp * flick) * breathe;
  if (opacity < 0.01) return null;

  const g = glitchAt(t, len, beat);
  const F = len - 3 * beat;
  const scan = t > F - 0.28 && t < F + 0.05; // растр на тексте перед сильной вспышкой

  const bodyOf = (str: string, c: number, fs: number) => {
    const jit = makeJitter(t, style.shake ?? 0, style.shakeSpeed ?? 1, pixel ? c * 0.22 : fs * 0.022);
    return pixel ? (
      <PixelText title={str} cell={c} gap={gap} jit={jit} />
    ) : (
      <div
        style={{
          color: "white",
          fontFamily: spec.family,
          fontWeight: weight,
          fontSize: fs,
          letterSpacing: `${track}em`,
          paddingLeft: `${track}em`, // чтобы последний пробел между буквами не сдвигал центр
          lineHeight: 1,
          whiteSpace: "nowrap",
          textAlign: "center",
          width: "100%",
        }}
      >
        {jit
          ? [...str].map((ch, i) => {
              const j = jit(i);
              return (
                <span key={i} style={{ display: "inline-block", whiteSpace: "pre", transform: `translate(${j.dx.toFixed(2)}px, ${j.dy.toFixed(2)}px) rotate(${j.rot.toFixed(2)}deg)` }}>
                  {ch}
                </span>
              );
            })
          : str}
      </div>
    );
  };
  const body = bodyOf(text, cell, fontSize);

  // Объём: слои по глубине (лицо белое, назад — темнее) в 3D-сцене, которая плавно
  // покачивается; на вспышках качнёт сильнее. depth = 0 — плоский текст
  const swing = introFlashAt(t, len, beat);
  const d = Math.max(0, style.depth);
  const ry = d * (7 * Math.sin(t * 0.8) + 5 * swing * Math.sin(t * 14));
  const rx = d * (-3 + 1.5 * Math.sin(t * 0.65 + 1));
  const LAYERS = d < 0.05 ? 1 : Math.round(4 + 6 * Math.min(d, 2));
  const stepOf = (c: number) => Math.max(1, c * 0.22 * d);
  const solid = (inner: React.ReactNode, ww: number, c: number) =>
    LAYERS === 1 ? (
      inner
    ) : (
      <div style={{ position: "absolute", inset: 0, perspective: ww * 2.4 }}>
        <div style={{ position: "absolute", inset: 0, transformStyle: "preserve-3d", transform: `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)` }}>
          {Array.from({ length: LAYERS }, (_, k) => LAYERS - 1 - k).map((k) => (
            <div
              key={k}
              style={{
                position: "absolute",
                inset: 0,
                transform: `translateZ(${(-k * stepOf(c)).toFixed(1)}px)`,
                filter: k === 0 ? undefined : `brightness(${(1 - 0.78 * (k / (LAYERS - 1))).toFixed(2)})`,
              }}
            >
              {inner}
            </div>
          ))}
        </div>
      </div>
    );

  const slices: React.ReactNode[] = [];
  if (g && (g.kind === "slice" || g.kind === "both")) {
    // Крупные полосы: по высоте 20–50% текста, сдвиг до ±40% его ширины, ярче самого текста
    for (let k = 0; k < 3; k++) {
      const y0 = rand(g.seed * 3.3 + k * 7.1 + 0.2) * 0.65;
      const hh = 0.2 + rand(g.seed * 2.2 + k * 1.9) * 0.3;
      const dx = (rand(g.seed * 6.1 + k * 4.4) - 0.5) * 0.8 * w;
      slices.push(
        <div
          key={k}
          style={{
            position: "absolute",
            inset: 0,
            transform: `translateX(${dx.toFixed(1)}px) scaleX(${(1 + (rand(g.seed + k) - 0.3) * 0.25).toFixed(3)})`,
            clipPath: `inset(${(y0 * 100).toFixed(1)}% 0 ${((1 - y0 - hh) * 100).toFixed(1)}% 0)`,
            filter: "brightness(1.4)",
          }}
        >
          {solid(body, w, cell)}
        </div>,
      );
    }
  }

  // Строчки как на старом мониторе: на пиксельном шрифте всегда (лёгкие),
  // перед сильной вспышкой — глубже
  const linesOf = (c: number) => {
    const period = c * 0.62;
    const gapA = scan ? 0 : 0.3;
    return `repeating-linear-gradient(0deg, black 0, black ${(period * 0.66).toFixed(1)}px, rgba(0,0,0,${gapA}) ${(period * 0.66).toFixed(1)}px, rgba(0,0,0,${gapA}) ${period.toFixed(1)}px)`;
  };
  const gl = Math.max(0, style.glow);
  const glowOf = (c: number) => (gl > 0 ? `drop-shadow(0 0 ${(c * 0.9 * gl).toFixed(1)}px rgba(255,255,255,${Math.min(1, 0.75 * gl).toFixed(2)}))` : "");
  // Сила волн: на вспышках сильнее (вода «плеснула»)
  const amp = Math.min(1.2, introFlashAt(t, len, beat) * 1.2);

  // Блок с полями вокруг: при повороте в 3D края выходят за рамку, маска и фильтр не должны их срезать
  const box = (key: string, left: number, topY: number, ww: number, hh: number, c: number, content: React.ReactNode, op: number) => {
    const padX = ww * 0.3;
    const padY = hh * 1.2;
    const stripes = pixel || scan ? linesOf(c) : undefined;
    return (
      <div
        key={key}
        style={{
          position: "absolute",
          left: left - padX,
          top: topY - padY,
          width: ww + 2 * padX,
          height: hh + 2 * padY,
          opacity: op,
          filter: `url(#pes-intro-wave) ${glowOf(c)}`,
          WebkitMaskImage: stripes,
          maskImage: stripes,
        }}
      >
        <div style={{ position: "absolute", left: padX, top: padY, width: ww, height: hh }}>{content}</div>
      </div>
    );
  };

  return (
    <>
      <IntroWaveFilters t={t} amp={amp} cell={cell} />
      {box("main", L.left, top, w, h, cell, <>{solid(body, w, cell)}{slices}</>, opacity)}
      {subText && L.sw > 0 && box("sub", L.sLeft, L.sTop, L.sw, L.sh, L.sCell, solid(bodyOf(subText, L.sCell, L.sFont), L.sw, L.sCell), opacity * 0.85)}
    </>
  );
};

// Линии и блоки глитча поверх всего интро. Размеры считаются от самого названия:
// блоки — в пол-высоты текста и больше, чёрные «выбитые» куски, яркие линии, пиксельный мусор
export const IntroGlitch: React.FC<{
  t: number;
  len: number;
  beat: number;
  width: number;
  height: number;
  title: string;
  sub?: string;
  style?: IntroStyle;
}> = ({ t, len, beat, width, height, title, sub = "", style = DEFAULT_INTRO_STYLE }) => {
  if (t > len - 0.08 || !title) return null;
  const g = glitchAt(t, len, beat);
  if (!g || g.kind === "slice") return null;
  const { w, h, left, top, cell } = layout(t, len, beat, title, sub, width, height, style);
  const r = (k: number) => rand(g.seed * 3.7 + k * 1.9 + 0.3);
  const y = top + (r(1) - 0.2) * h * 1.3;
  const bx = left + r(2) * w * 0.65;
  const bw = w * (0.15 + r(3) * 0.3);
  const by = top + r(4) * h * 0.45;
  const bh = h * (0.3 + r(5) * 0.45);
  const kx = left + r(6) * w * 0.8;
  const kw = w * (0.08 + r(7) * 0.15);
  const ky = top + r(8) * h * 0.4;
  const kh = h * (0.25 + r(9) * 0.35);
  const topBar = r(10) < 0.35;
  const dots = [0, 1, 2, 3, 4, 5].map((k) => {
    const s = cell * (0.8 + rand(g.seed + k * 2.3) * 1.4);
    return (
      <div
        key={k}
        style={{
          position: "absolute",
          left: left + (rand(g.seed * 2.1 + k * 5.5) * 1.1 - 0.05) * w,
          top: top + (rand(g.seed * 4.2 + k * 3.3) * 1.6 - 0.3) * h,
          width: s * 1.25,
          height: s,
          background: "rgba(255,255,255,0.85)",
        }}
      />
    );
  });
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* яркая линия во весь кадр и толстая — по самому тексту */}
      <div style={{ position: "absolute", left: 0, top: y, width, height: Math.max(2, h * 0.05), background: "rgba(255,255,255,0.7)" }} />
      <div style={{ position: "absolute", left: bx - bw * 0.3, top: y - h * 0.04, width: bw * 1.6, height: Math.max(2, h * 0.1), background: "rgba(255,255,255,0.55)" }} />
      {/* серый блок и чёрный «выбитый» кусок поверх текста */}
      <div style={{ position: "absolute", left: bx, top: by, width: bw, height: bh, background: "rgba(205,205,205,0.5)" }} />
      <div style={{ position: "absolute", left: bx + bw * 0.45, top: by + bh * 0.5, width: bw * 0.7, height: bh * 0.8, background: "rgba(120,120,120,0.4)" }} />
      <div style={{ position: "absolute", left: kx, top: ky, width: kw, height: kh, background: "rgba(0,0,0,0.92)" }} />
      {dots}
      {topBar && <div style={{ position: "absolute", left: 0, top: 0, width, height: height * 0.045, background: "rgba(170,170,170,0.38)" }} />}
    </AbsoluteFill>
  );
};
