import React from "react";
import { AbsoluteFill, Easing, Img, Sequence, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio, Video } from "@remotion/media";
import { Grain, clamp01, drift } from "./subkit";

// Стиль «Оценка трека» — по референсу TikTok @spikerates (media/ref-cover/ref.mp4):
// ответ на комментарий «оцени трек» → стеклянная карточка с обложкой и оценкой, которая скачет
// под музыку → на дропе фон становится нарезкой в бит, оценка прыгает вверх → карточка
// превращается в короткий отзыв → «drop your track in the comments».
// Всё меняется: трек, обложка, тексты, оценки, клипы фона. Рисуем в сетке 1080×1920,
// потом масштабируем под размер ролика. Время до дропа растягивается под трек,
// после дропа — секунды как в примере.

export type RatingCut = { src: string; from: number; to: number; trim?: number };
export type RatingProps = {
  drop: number; // когда дроп, сек от начала ролика
  before: string | null; // тёмный фон до дропа (видео)
  cuts: RatingCut[]; // нарезка после дропа, по куску на долю
  beats: number[]; // доли от начала ролика
  cover: string | null;
  title: string; // CELESTIAL
  artist: string; // KIRXSHA
  year: string; // 2026
  version: string; // Super Slowed
  wave?: number[]; // громкость куска трека столбиками 0..1 — волна в полосе трека
  palette?: string; // цвет после дропа (ключ PALETTES)
  variant?: "card" | "angel" | "meter"; // карточка (как в примере) / ангел-судья / ангел + фонк-метр (remotion/Angel.tsx)
  angel?: { src: string; w: number; h: number; face: [number, number]; eyes: [number, number][]; eye: number } | null;
  wait?: string; // ангел: «wait.» перед дропом
  awake?: string; // ангел: «it woke up.» после дропа
  verdict?: string; // ангел: слово вердикта на табличке
  cta2?: string; // ангел: мелкая строка под призывом
  scale?: string; // фонк-метр: слова шкалы через запятую
  font?: string; // шрифт фразы, подписей и призыва (CSS font-family)
  hook: string; // «the drop changed my score» — последнее слово обводится
  low: number; // оценка до дропа (где «застревает»)
  score: number; // итоговая оценка
  review: string; // отзыв; *так* — выделить маркером
  handle: string; // подпись под отзывом
  cta: string; // «drop your track in the comments»
  labelL: string; // «full take»
  labelR: string; // «classic»
  sticker: string; // «peak»
  fromLabel: string; // 0:16 — время трека в начале
  toLabel: string; // 0:30 — в конце
};

const S = 1080; // ширина сетки
const SOFT = Easing.bezier(0.16, 1, 0.3, 1);
const OUT = Easing.bezier(0.5, 0, 0.75, 0);
const k = (t: number, a: number, d: number, e = SOFT) => interpolate(t, [a, a + d], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

const F = {
  serif: "Didot, 'Bodoni 72', 'Times New Roman', serif",
  title: "'Avenir Next', Avenir, 'Helvetica Neue', sans-serif",
  sans: "'Avenir Next', Avenir, 'Helvetica Neue', sans-serif",
  hand: "'Bradley Hand', 'Chalkboard SE', cursive",
  label: "Didot, 'Bodoni 72', Baskerville, serif",
};
const INOUT = Easing.bezier(0.65, 0, 0.35, 1);

// Мягкое появление слова: проявляется из размытия и чуть поднимается (ширина строки не меняется — текст не ездит)
const soft = (t: number, at: number, d = 0.6) => {
  const p = k(t, at, d);
  return {
    p,
    style: {
      display: "inline-block",
      opacity: p,
      filter: p < 0.99 ? `blur(${((1 - p) * 12).toFixed(1)}px)` : undefined,
      transform: `translateY(${((1 - p) * 22).toFixed(1)}px)`,
    } as React.CSSProperties,
  };
};

// Слова фразы по одному, мягко; between — пауза между словами
const SoftWords: React.FC<{ text: string; t: number; t0: number; between: number; d?: number }> = ({ text, t, t0, between, d = 0.6 }) => (
  <>
    {text.split(/\s+/).filter(Boolean).map((w, i, a) => (
      <React.Fragment key={i}>
        <span style={soft(t, t0 + i * between, d).style}>{w}</span>
        {i < a.length - 1 ? " " : ""}
      </React.Fragment>
    ))}
  </>
);

// Полоса трека — настоящая волна куска: сыгранное белое, впереди бледное, метка дропа
const mixC = (a: number[], b: number[], p: number) => `rgb(${a.map((x, i) => Math.round(lerp(x, b[i], clamp01(p)))).join(",")})`;
const COLD = [170, 192, 255];
const HOT = [255, 92, 84];
const AMBER = [255, 196, 110];
const WaveBar: React.FC<{ wave: number[]; prog: number; drop: number; w: number; h: number; beat: number; hot: number }> = ({ wave, prog, drop, w, h, beat, hot }) => {
  const n = wave.length;
  const gap = 3;
  const bw = (w - gap * (n - 1)) / n;
  return (
    <svg width={w} height={h} style={{ position: "absolute", left: 0, top: -h / 2, overflow: "visible" }}>
      {wave.map((a, i) => {
        const x = i * (bw + gap);
        const played = (i + 0.5) / n <= prog;
        const near = Math.abs((i + 0.5) / n - prog) * n; // столбики у бегунка чуть подпрыгивают в бит
        const bh = Math.max(4, h * (0.18 + 0.82 * a) * (played && near < 3 ? 1 + 0.25 * beat : 1));
        // заряд: чем ближе столбик к метке дропа, тем горячее его цвет; после дропа — от янтарного к красному
        const pos = (i + 0.5) / n;
        const col = hot > 0 ? mixC(AMBER, HOT, pos) : mixC(COLD, HOT, Math.pow(pos / drop, 2.2));
        const glow = played && pos <= drop && hot === 0 ? Math.pow(pos / drop, 3) : hot;
        return (
          <rect key={i} x={x} y={(h - bh) / 2} width={bw} height={bh} rx={bw / 2} fill={played ? col : "rgba(255,255,255,0.26)"} style={played && glow > 0.25 ? { filter: `drop-shadow(0 0 ${(6 * glow).toFixed(1)}px ${col})` } : undefined} />
        );
      })}
      <rect x={drop * w - 1.5} y={-10} width={3} height={h + 20} fill="rgba(255,255,255,0.9)" />
      <rect x={prog * w - 2} y={-14} width={4} height={h + 28} rx={2} fill="white" style={{ filter: "drop-shadow(0 0 8px rgba(255,255,255,0.9))" }} />
    </svg>
  );
};

// ---------- Оценка во времени: ключевые точки как в примере ----------
type Key = { t: number; v: number };
const scoreKeys = (r: RatingProps, pre: (x: number) => number): Key[] => {
  const lo = r.low;
  const a = Math.max(0.6, +(lo * 0.44).toFixed(1));
  const b = Math.min(9.4, +(lo * 0.86).toFixed(1));
  const c = Math.min(9.6, +(lo + 0.9).toFixed(1));
  const d = Math.min(9.6, +(lo + 1.9).toFixed(1));
  const e = Math.max(0.3, +(lo - 0.7).toFixed(1));
  return [
    { t: pre(2.55), v: 0 },
    { t: pre(3.3), v: a },
    { t: pre(3.95), v: a },
    { t: pre(4.4), v: b },
    { t: pre(4.75), v: c },
    { t: pre(5.05), v: c },
    { t: pre(5.4), v: lo },
    { t: pre(5.65), v: lo },
    { t: pre(5.85), v: d },
    { t: pre(6.1), v: d },
    { t: pre(6.3), v: e },
    { t: pre(6.55), v: lo + 0.5 },
    { t: pre(6.75), v: lo },
    { t: r.drop + 0.02, v: lo },
    { t: r.drop + 0.3, v: r.score },
  ];
};
const valueAt = (keys: Key[], t: number) => {
  if (t <= keys[0].t) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const p = keys[i - 1], q = keys[i];
    if (t <= q.t) {
      const x = (t - p.t) / Math.max(0.001, q.t - p.t);
      const e = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
      return lerp(p.v, q.v, e);
    }
  }
  return keys[keys.length - 1].v;
};

// Числа на кольце: десятые «крутятся» с размытием, пока оценка меняется
const Score: React.FC<{ v: number; speed: number; size: number; ring: number; hot?: number }> = ({ v, speed, size, ring, hot = 0 }) => {
  const gid = "rt-arc" + React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const shown = Math.max(0, Math.min(10, v));
  const whole = Math.floor(shown + 1e-6);
  const tenth = Math.floor((shown - whole) * 10 + 1e-6) % 10;
  const blur = Math.min(size * 0.06, speed * size * 0.012);
  const r = size / 2 - ring;
  const C = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={mixC([255, 255, 255], AMBER, hot)} />
            <stop offset="1" stopColor={mixC([255, 255, 255], HOT, hot)} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="rgba(10,10,10,0.55)" stroke="rgba(255,255,255,0.13)" strokeWidth={ring} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gid})`}
          strokeWidth={ring}
          strokeLinecap="round"
          strokeDasharray={`${(C * shown) / 10} ${C}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ filter: `drop-shadow(0 0 ${ring * (1.5 + hot)}px ${hot > 0 ? "rgba(255,110,90,0.75)" : "rgba(255,255,255,0.55)"})` }}
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "white" }}>
        <div style={{ fontFamily: F.sans, fontSize: size * 0.1, opacity: 0.75, marginBottom: -size * 0.02 }}>score</div>
        <div style={{ fontFamily: F.title, fontWeight: 700, fontSize: size * 0.34, lineHeight: 1, letterSpacing: -size * 0.004, display: "flex" }}>
          <span>{whole}.</span>
          <span style={{ display: "inline-block", filter: blur > 0.4 ? `blur(${blur.toFixed(1)}px)` : undefined, transform: `scaleY(${1 + Math.min(0.6, speed * 0.05)})` }}>{tenth}</span>
        </div>
        <div style={{ fontFamily: F.sans, fontSize: size * 0.095, opacity: 0.75, marginTop: size * 0.01 }}>of 10</div>
      </div>
    </div>
  );
};

// ---------- Временный персонаж (свой, не из примера): чёрная капля с рожками ----------
type Mood = "calm" | "nod" | "hm" | "huh" | "happy";
const Buddy: React.FC<{ mood: Mood; size: number; t: number }> = ({ mood, size, t }) => {
  const blink = (t % 3.1) > 2.95;
  const eyeY = 58;
  const eye = (cx: number, big = 1) => {
    if (mood === "happy") return <path d={`M${cx - 9} ${eyeY + 3} Q${cx} ${eyeY - 9} ${cx + 9} ${eyeY + 3}`} stroke="white" strokeWidth={5} fill="none" strokeLinecap="round" />;
    if (mood === "nod" || blink) return <path d={`M${cx - 9} ${eyeY} Q${cx} ${eyeY + 7} ${cx + 9} ${eyeY}`} stroke="white" strokeWidth={5} fill="none" strokeLinecap="round" />;
    // половинки луны: сверху плоско — «скучающий» взгляд
    return <path d={`M${cx - 10 * big} ${eyeY - 2} L${cx + 10 * big} ${eyeY - 2} Q${cx + 10 * big} ${eyeY + 11 * big} ${cx} ${eyeY + 11 * big} Q${cx - 10 * big} ${eyeY + 11 * big} ${cx - 10 * big} ${eyeY - 2} Z`} fill="white" />;
  };
  const tilt = mood === "hm" ? -9 : mood === "huh" ? 7 : 0;
  const bob = mood === "nod" ? Math.abs(Math.sin(t * 9)) * 5 : 0;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" style={{ overflow: "visible", transform: `translateY(${bob}px) rotate(${tilt}deg)`, transformOrigin: "50% 100%" }}>
      <path
        d="M14 120 C10 86 18 52 34 40 L30 14 L48 33 C54 31 66 31 72 33 L90 12 L86 40 C102 52 110 86 106 120 Z"
        fill="#050505"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth={1.5}
      />
      {eye(46, mood === "hm" ? 1.25 : 1)}
      {eye(74, mood === "hm" ? 0.8 : 1)}
      {mood === "hm" && <path d="M64 44 L84 40" stroke="white" strokeWidth={4} strokeLinecap="round" />}
      {/* ручки держатся за край */}
      <ellipse cx={26} cy={118} rx={11} ry={7} fill="#050505" />
      <ellipse cx={94} cy={118} rx={11} ry={7} fill="#050505" />
    </svg>
  );
};

// Подпись от руки рядом с персонажем
const Note: React.FC<{ text: string; x: number; y: number; rot: number; p: number; size?: number }> = ({ text, x, y, rot, p, size = 34 }) =>
  p > 0.01 ? (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        fontFamily: F.hand,
        fontWeight: 700,
        fontSize: size,
        color: "white",
        transform: `rotate(${rot}deg) scale(${0.7 + 0.3 * p})`,
        opacity: p,
        textShadow: "0 0 10px rgba(0,0,0,0.8)",
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </div>
  ) : null;


// Отзыв: слова появляются по одному, *фразы* потом подчёркиваются маркером
const Review: React.FC<{ text: string; t: number; t0: number; size: number }> = ({ text, t, t0, size }) => {
  const words: { w: string; hl: number }[] = [];
  let hl = 0, group = 0;
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    let w = raw;
    if (w.startsWith("*")) { hl = ++group; w = w.slice(1); }
    const close = w.endsWith("*");
    if (close) w = w.slice(0, -1);
    words.push({ w, hl });
    if (close) hl = 0;
  }
  const per = 0.1;
  // маркер фразы рисуется сразу после её последнего слова
  const lastOf: Record<number, number> = {};
  words.forEach((x, i) => x.hl && (lastOf[x.hl] = i));
  const firstOf: Record<number, number> = {};
  words.forEach((x, i) => x.hl && firstOf[x.hl] === undefined && (firstOf[x.hl] = i));
  return (
    <div style={{ fontFamily: F.sans, fontStyle: "italic", fontWeight: 500, fontSize: size, lineHeight: 1.42, color: "white" }}>
      {words.map((x, i) => {
        const at = t0 + i * per;
        const sw = soft(t, at, 0.45);
        let fill = 0;
        if (x.hl) {
          const a0 = t0 + lastOf[x.hl] * per + 0.12;
          const n = lastOf[x.hl] - firstOf[x.hl] + 1;
          const j = i - firstOf[x.hl];
          fill = clamp01((t - a0) / 0.4 * n - j);
        }
        return (
          <span
            key={i}
            style={{
              ...sw.style,
              display: "inline",
              transform: undefined,
              position: "relative",
              top: (1 - sw.p) * 10,
              backgroundImage: "linear-gradient(rgba(215,215,215,0.42), rgba(215,215,215,0.42))",
              backgroundRepeat: "no-repeat",
              backgroundPosition: "0 82%",
              backgroundSize: `${(fill * 100).toFixed(1)}% 0.36em`,
              textDecoration: fill > 0.98 ? "underline" : "none",
              textDecorationThickness: 2,
              textUnderlineOffset: size * 0.12,
              textDecorationColor: "rgba(255,255,255,0.55)",
            }}
          >
            {x.w}
            {i < words.length - 1 ? " " : ""}
          </span>
        );
      })}
    </div>
  );
};

// Растр точками, как в примере (поверх всего)
const Halftone: React.FC<{ op: number }> = ({ op }) => (
  <div
    style={{
      position: "absolute",
      left: -S * 0.5,
      top: -S * 0.5,
      width: S * 2,
      height: 1920 * 2,
      transform: "rotate(45deg)",
      backgroundImage: "radial-gradient(circle at center, rgba(0,0,0,0.85) 0 34%, transparent 46%)",
      backgroundSize: "11px 11px",
      opacity: op,
      mixBlendMode: "multiply",
      pointerEvents: "none",
    }}
  />
);

const BgVideo: React.FC<{ src: string; style?: React.CSSProperties; trim?: number }> = ({ src, style, trim = 0 }) => {
  const { fps } = useVideoConfig();
  return <Video src={src} muted loop trimBefore={Math.round(trim * fps)} objectFit="cover" style={{ width: "100%", height: "100%", ...style }} />;
};

const after0 = (t: number, D: number) => t >= D;

// Цветокор: «cold» — холодное ч/б до дропа, «hot» — после: родные цвета ярче, тени бирюзовые, света тёплые
// Палитры «после дропа»: тени / середина / света (по R, G, B)
export const PALETTES: Record<string, { r: string; g: string; b: string; label: string }> = {
  ember: { label: "Угли", r: "0.01 0.38 0.92 1", g: "0.07 0.1 0.42 0.92", b: "0.13 0.15 0.28 0.8" },
  neon: { label: "Неон", r: "0.04 0.5 0.55 0.95", g: "0.02 0.06 0.72 0.98", b: "0.14 0.58 0.88 1" },
  gold: { label: "Закат", r: "0.03 0.5 0.96 1", g: "0.05 0.2 0.62 0.95", b: "0.14 0.22 0.24 0.72" },
};
const Grades: React.FC<{ id: string; pal?: string }> = ({ id, pal = "ember" }) => {
  const P = PALETTES[pal] ?? PALETTES.ember;
  return (
  <svg width={0} height={0} style={{ position: "absolute" }}>
    <filter id={`rt-cold-${id}`} colorInterpolationFilters="sRGB">
      <feColorMatrix type="matrix" values="0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0 0 0 1 0" />
      <feComponentTransfer>
        <feFuncR type="table" tableValues="0.02 0.28 0.8" />
        <feFuncG type="table" tableValues="0.03 0.32 0.87" />
        <feFuncB type="table" tableValues="0.07 0.42 1" />
      </feComponentTransfer>
    </filter>
    <filter id={`rt-hot-${id}`} colorInterpolationFilters="sRGB">
      <feColorMatrix in="SourceGraphic" type="saturate" values="1.6" result="sat" />
      <feColorMatrix in="SourceGraphic" type="matrix" values="0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0 0 0 1 0" result="lum" />
      <feComponentTransfer in="lum" result="tone">
        <feFuncR type="table" tableValues={P.r} />
        <feFuncG type="table" tableValues={P.g} />
        <feFuncB type="table" tableValues={P.b} />
      </feComponentTransfer>
      <feComposite in="sat" in2="tone" operator="arithmetic" k1="0" k2="0.25" k3="0.85" k4="0" />
    </filter>
  </svg>
  );
};

export const RatingVideo: React.FC<{ r: RatingProps; duration: number; audioSrc: string | null; audioStart: number }> = ({ r, duration, audioSrc, audioStart }) => {
  const gid = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const serif = r.font || F.serif;
  const z = W / S; // масштаб сетки
  const HH = H / z; // высота сетки (1920 при 9:16)
  const D = r.drop;
  const pk = D / 6.95; // время до дропа растягивается под трек
  const pre = (x: number) => x * pk;
  const A = (x: number) => D + x; // после дропа — как в примере

  // ---------- Фон ----------
  const afterDrop = t >= D;
  const cutNow = r.cuts.find((c) => t >= c.from && t < c.to);
  const sinceCut = cutNow ? t - cutNow.from : 9;
  const punch = afterDrop ? 1 - k(sinceCut, 0, 0.35) : 0; // наезд и смаз на каждой склейке
  const bgBefore = (
    <AbsoluteFill style={{ transform: `scale(${1.08 + 0.06 * clamp01(t / D)}) rotate(${drift(t * 0.4, 2) * 0.8}deg)` }}>
      {r.before ? (
        <BgVideo src={r.before} style={{ filter: `url(#rt-cold-${gid}) contrast(1.1) brightness(0.5) blur(3px)` }} />
      ) : (
        <AbsoluteFill style={{ background: "radial-gradient(ellipse at 40% 35%, #3a3a3a, #0b0b0b 70%)" }} />
      )}
    </AbsoluteFill>
  );
  const cutsLayer = (filter: string) =>
    r.cuts.map((c, i) => (
      <Sequence key={i} from={Math.round(c.from * fps)} durationInFrames={Math.max(1, Math.round((c.to - c.from) * fps))} premountFor={fps}>
        <AbsoluteFill>
          <BgVideo src={c.src} trim={c.trim ?? 0} style={{ filter }} />
        </AbsoluteFill>
      </Sequence>
    ));

  // ---------- Цепляющая фраза (без плашки комментария — Кирилл попросил убрать) ----------
  const hookWords = r.hook.trim().split(/\s+/);
  const circled = hookWords.length > 1 ? hookWords[hookWords.length - 1] : "";
  const line1 = (circled ? hookWords.slice(0, -1) : hookWords).join(" ");
  const n1 = line1.split(/\s+/).filter(Boolean).length;
  const between = Math.min(0.2, pre(0.95) / Math.max(1, hookWords.length));
  const t1 = pre(0.25);
  const tCirc = t1 + n1 * between + 0.1;
  const ringDraw = k(t, tCirc + 0.35, 0.8, INOUT);
  const moveUp = k(t, pre(1.85), pre(0.55), INOUT);
  const hookOut = k(t, pre(3.0), pre(0.6), INOUT); // фраза сверху тает, пока оценка набирается
  const hookY = lerp(880, 330, moveUp);
  // на первом сильном ударе фраза мягко вспыхивает светом (вместо резких полос из примера)
  const hookGlow = Math.max(0, 1 - Math.abs(t - pre(1.8)) / 0.35);

  // ---------- Карточка ----------
  const cardIn = k(t, pre(2.25), pre(0.5));
  const toReview = k(t, A(1.3), 0.32);
  const dropPop = afterDrop ? Math.min(k(t, D, 0.22), 1 - k(t, A(0.5), 0.5, INOUT)) : 0; // на дропе карточка уходит вверх и мельче
  const cardOut = k(t, A(5.95), 0.3, OUT);
  const preDim = k(t, D - pre(0.35), pre(0.3)) * (1 - k(t, D, 0.1)); // перед дропом карточка тускнеет и плывёт
  // после дропа карточка и кольцо «дышат» в бит
  let lastBeat = -9;
  for (const b of r.beats) if (b <= t) lastBeat = b;
  const beatK = afterDrop ? Math.pow(1 - clamp01((t - lastBeat) / 0.32), 2) : 0;
  // глянцевый блик пробегает по стеклу: когда карточка появилась и на дропе
  const shineAt = (a: number) => k(t, a, 0.75, INOUT);
  const shine = t < D ? shineAt(pre(2.45)) : shineAt(D + 0.05);
  const rect = {
    x: lerp(110, 70, toReview),
    y: lerp(480, 450, toReview) - 150 * dropPop,
    w: lerp(840, 940, toReview),
    h: lerp(780, 600, toReview),
  };
  const cardScale = (0.94 + 0.06 * cardIn) * (1 - 0.16 * dropPop) * (1 + 0.008 * beatK);
  const keys = scoreKeys(r, pre);
  const v = valueAt(keys, t);
  const speed = Math.abs(valueAt(keys, t + 0.03) - valueAt(keys, t - 0.03)) / 0.06;
  const prog = clamp01(t / duration);
  const dropAt = clamp01(D / duration);
  // ---- своё: до дропа мир холодный ч/б, на дропе цвет растекается из обложки на весь кадр ----
  const hot = k(t, D, 0.35);
  const wipe = after0(t, D) ? Easing.bezier(0.22, 1, 0.36, 1)(clamp01((t - D) / 0.65)) : 0;
  const coverX = (rect.x + 50 + 205) * z;
  const coverY = (rect.y + 50 + 205 * (1 - 0.16 * dropPop)) * z;
  const wipeR = wipe * Math.hypot(W, H) * 1.1;
  const wipeMask = `radial-gradient(circle at ${coverX.toFixed(0)}px ${coverY.toFixed(0)}px, black ${wipeR.toFixed(0)}px, transparent ${(wipeR + 160 * z).toFixed(0)}px)`;
  // отсчёт «3 · 2 · 1» над меткой дропа на последних трёх долях
  const last3 = r.beats.filter((b) => b < D - 0.05).slice(-3);
  const cdIdx = last3.reduce((m, b, i) => (t >= b ? i : m), -1);

  // Чипы «−0.9» и «−2.6»: прилетают к оценке и тают
  const chip = (txt: string, at: number, x0: number, y0: number, x1: number, y1: number) => {
    const p = k(t, at, 0.3);
    const o = Math.min(p * 3, 1 - k(t, at + 0.35, 0.2));
    if (o <= 0.01) return null;
    return (
      <div style={{ position: "absolute", left: lerp(x0, x1, p), top: lerp(y0, y1, p), transform: "translate(-50%,-50%)", padding: "6px 16px", borderRadius: 30, background: "rgba(240,240,240,0.92)", color: "#111", fontFamily: F.title, fontWeight: 700, fontSize: 34, opacity: o, filter: p < 0.9 ? `blur(${(1 - p) * 4}px)` : undefined, boxShadow: "0 6px 20px rgba(0,0,0,0.5)" }}>
        {txt}
      </div>
    );
  };
  const c1 = keys[4].v - keys[6].v;
  const c2 = keys[9].v - keys[10].v;

  // Персонаж: сначала выглядывает над фразой, потом перепрыгивает на карточку (своё — в примере он просто появлялся)
  const buddyIn = k(t, pre(0.55), 0.5);
  const hop = k(t, pre(2.15), pre(0.75), INOUT);
  const mood: Mood =
    t >= A(0.45) && t < A(1.7) ? "happy"
      : t >= pre(3.9) && t < pre(4.55) ? "nod"
        : t >= pre(5.0) && t < pre(5.7) ? "hm"
          : t >= pre(5.7) && t < pre(6.35) ? "huh"
            : "calm";
  const note = (a: number, b: number) => Math.min(k(t, a, 0.18), 1 - k(t, b - 0.15, 0.15));

  // «here it comes» и стрелка к месту дропа на полосе
  const hereP = k(t, pre(3.85), 0.3);
  const arrowP = k(t, pre(3.95), 0.4);
  // подпись и стрелка уходят, когда начинается отсчёт 3·2·1
  const cdStart = r.beats.filter((b) => b < D - 0.05).slice(-3)[0] ?? D - 0.1;
  const hereOut = 1 - k(t, cdStart - 0.15, 0.2);
  const stickerP = k(t, A(0.6), 0.16);
  const labelsP = k(t, A(1.1), 0.3);

  // Обложка
  const coverEl = (size: number, radius: number) =>
    r.cover ? (
      <Img src={r.cover} style={{ width: size, height: size, objectFit: "cover", borderRadius: radius, filter: hot > 0.5 ? `url(#rt-hot-${gid}) contrast(1.1)` : `grayscale(1) contrast(1.08) brightness(${(1 + 0.6 * hot).toFixed(2)})`, boxShadow: hot > 0 ? `0 8px 40px rgba(255,110,80,${(0.45 * hot).toFixed(2)})` : "0 8px 30px rgba(0,0,0,0.5)" }} />
    ) : (
      <div style={{ width: size, height: size, borderRadius: radius, background: "linear-gradient(135deg,#444,#111)" }} />
    );

  const barL = 50, barR = 790, barY = 700;
  const mx = barL + (barR - barL) * dropAt;
  const kx = barL + (barR - barL) * prog;

  const fullCard = (
    <div style={{ position: "absolute", inset: 0, opacity: 1 - k(toReview, 0, 0.5, Easing.linear), filter: toReview > 0.01 ? `blur(${toReview * 10}px)` : undefined }}>
      <div style={{ position: "absolute", left: 50, top: 50, opacity: k(t, pre(2.3), pre(0.35)) }}>
        {coverEl(410, 14)}
        {/* наклейка «peak» шлёпается на обложку на дропе */}
        {stickerP > 0 && (
          <div style={{ position: "absolute", left: -16, top: -14, padding: "2px 16px 6px", background: "#f2f2ee", color: "#111", fontFamily: F.label, fontStyle: "italic", fontSize: 40, borderRadius: 4, transform: `rotate(-13deg) scale(${lerp(1.7, 1, stickerP)})`, opacity: stickerP, boxShadow: "0 4px 12px rgba(0,0,0,0.45)" }}>{r.sticker}</div>
        )}
      </div>
      <div style={{ position: "absolute", left: 520, top: 130 }}>
        <div style={{ filter: beatK > 0.02 ? `drop-shadow(0 0 ${(18 * beatK).toFixed(1)}px rgba(255,255,255,${(0.5 * beatK).toFixed(2)}))` : undefined }}>
          <Score v={v} speed={speed} size={250} ring={9} hot={hot} />
        </div>
        {/* круги-волны перед дропом */}
        {preDim > 0.01 && [0, 1].map((i) => {
          const p = clamp01((t - (D - pre(0.45)) - i * 0.12) / 0.4);
          return <div key={i} style={{ position: "absolute", left: 125, top: 125, width: 250 * (1 + p * 0.9), height: 250 * (1 + p * 0.9), transform: "translate(-50%,-50%)", borderRadius: "50%", border: "3px solid rgba(255,255,255,0.5)", opacity: (1 - p) * 0.8 }} />;
        })}
      </div>
      <div style={{ position: "absolute", left: 50, top: 498, fontFamily: F.title, fontWeight: 600, fontSize: 92, color: "white", letterSpacing: -1, lineHeight: 1, whiteSpace: "nowrap" }}>
        <span style={soft(t, pre(2.4), 0.8).style}>{r.title}</span>
      </div>
      <div style={{ position: "absolute", left: 52, top: 612, fontFamily: F.sans, fontSize: 32, color: "rgba(255,255,255,0.72)", whiteSpace: "nowrap" }}>
        {[r.artist, r.year, r.version].filter(Boolean).join(" · ")}
      </div>
      {/* полоса трека — настоящая волна куска (своё, в примере была простая линия) */}
      {r.wave && r.wave.length > 8 ? (
        <div style={{ position: "absolute", left: barL, top: barY, width: barR - barL }}>
          <WaveBar wave={r.wave} prog={prog} drop={dropAt} w={barR - barL} h={46} beat={beatK} hot={hot} />
        </div>
      ) : (
        <>
          <div style={{ position: "absolute", left: barL, top: barY, width: barR - barL, height: 5, borderRadius: 3, background: "rgba(255,255,255,0.22)" }} />
          <div style={{ position: "absolute", left: barL, top: barY, width: kx - barL, height: 5, borderRadius: 3, background: "white" }} />
          <div style={{ position: "absolute", left: mx - 1.5, top: barY - 16, width: 3, height: 37, background: "rgba(255,255,255,0.85)" }} />
        </>
      )}
      {cdIdx >= 0 && t < D && (
        <div key={cdIdx} style={{ position: "absolute", left: Math.min(560, barR - 240) + 70, top: barY - 128, transform: `translate(-50%,0) scale(${(0.6 + 0.4 * k(t, last3[cdIdx], 0.25)).toFixed(3)})`, fontFamily: F.title, fontWeight: 700, fontSize: 72, color: mixC(COLD, HOT, (cdIdx + 1) / 3), opacity: k(t, last3[cdIdx], 0.15), textShadow: `0 0 18px ${mixC(COLD, HOT, (cdIdx + 1) / 3)}` }}>
          {3 - cdIdx}
        </div>
      )}
      {hereP > 0.01 && (
        <div style={{ position: "absolute", left: mx, top: barY + 2, width: 44, height: 44, transform: `translate(-50%,-50%) scale(${0.6 + 0.4 * hereP})`, borderRadius: "50%", border: "3px solid white", opacity: hereP * hereOut }} />
      )}
      {!(r.wave && r.wave.length > 8) && (
        <div style={{ position: "absolute", left: kx, top: barY + 2, width: 30, height: 30, transform: "translate(-50%,-50%)", borderRadius: "50%", background: "white", boxShadow: "0 0 0 6px rgba(255,255,255,0.18), 0 0 14px rgba(255,255,255,0.6)" }} />
      )}
      <div style={{ position: "absolute", left: barL, top: barY + 36, fontFamily: F.sans, fontSize: 28, color: "rgba(255,255,255,0.8)" }}>{r.fromLabel}</div>
      <div style={{ position: "absolute", right: 840 - barR, top: barY + 36, fontFamily: F.sans, fontSize: 28, color: "rgba(255,255,255,0.8)" }}>{r.toLabel}</div>
      {/* «here it comes» со стрелкой */}
      <Note text="here it comes" x={Math.min(560, barR - 240)} y={586} rot={-4} p={hereP * hereOut} size={36} />
      {arrowP > 0.01 && (
        <svg width={840} height={780} style={{ position: "absolute", inset: 0, overflow: "visible", opacity: hereOut }}>
          <path
            d={`M${Math.min(560, barR - 240) + 10} 652 C ${Math.min(560, barR - 240) - 20} 690, ${mx + 70} 640, ${mx + 26} 690`}
            stroke="white"
            strokeWidth={4}
            fill="none"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={`${arrowP} 1`}
          />
        </svg>
      )}
      {chip(`−${c1.toFixed(1)}`, pre(4.95), 830, 210, 645, 255)}
      {chip(`−${c2.toFixed(1)}`, pre(6.05), kx + 80, barY + 70, kx + 20, barY + 50)}
      {/* «classic» под оценкой появляется ещё на большой карточке */}
      <div style={{ position: "absolute", left: 600, top: 385, fontFamily: F.label, fontStyle: "italic", fontSize: 34, color: "rgba(255,255,255,0.85)", opacity: labelsP }}>{r.labelR}</div>
    </div>
  );

  const reviewCard = (
    <div style={{ position: "absolute", inset: 0, opacity: k(toReview, 0.35, 0.65, Easing.linear) }}>
      <div style={{ position: "absolute", left: 40, top: 36 }}>
        {coverEl(170, 10)}
        <div style={{ position: "absolute", left: -14, top: -12, padding: "1px 10px 4px", background: "#f2f2ee", color: "#111", fontFamily: F.label, fontStyle: "italic", fontSize: 26, borderRadius: 3, transform: "rotate(-13deg)", boxShadow: "0 3px 8px rgba(0,0,0,0.45)" }}>{r.sticker}</div>
      </div>
      <div style={{ position: "absolute", left: 245, top: 70, fontFamily: F.title, fontWeight: 600, fontSize: 56, color: "white", lineHeight: 1, whiteSpace: "nowrap" }}>{r.title}</div>
      <div style={{ position: "absolute", left: 247, top: 136, fontFamily: F.sans, fontSize: 21, color: "rgba(255,255,255,0.65)", whiteSpace: "nowrap" }}>
        {[r.artist, r.year, r.version].filter(Boolean).join(" · ")}
      </div>
      <div style={{ position: "absolute", left: 745, top: 32 }}>
        <div style={{ filter: beatK > 0.02 ? `drop-shadow(0 0 ${(14 * beatK).toFixed(1)}px rgba(255,255,255,${(0.5 * beatK).toFixed(2)}))` : undefined }}>
          <Score v={r.score} speed={0} size={160} ring={7} hot={hot} />
        </div>
      </div>
      <div style={{ position: "absolute", left: 44, top: 222, fontFamily: F.label, fontStyle: "italic", fontSize: 32, color: "rgba(255,255,255,0.85)" }}>{r.labelL}</div>
      <div style={{ position: "absolute", left: 770, top: 210, fontFamily: F.label, fontStyle: "italic", fontSize: 32, color: "rgba(255,255,255,0.85)" }}>{r.labelR}</div>
      <div style={{ position: "absolute", left: 44, top: 282, right: 60 }}>
        <Review text={r.review} t={t} t0={A(1.5)} size={50} />
        <div style={{ marginTop: 16, fontFamily: F.title, fontWeight: 600, fontSize: 26, color: "rgba(255,255,255,0.85)", opacity: k(t, A(2.95), 0.25) }}>{r.handle}</div>
      </div>
    </div>
  );

  const ctaY = rect.y + rect.h + 70;
  const ctaWords = r.cta.split(/\s+/).filter(Boolean).length;
  const ctaLine = k(t, A(3.15) + ctaWords * 0.11 + 0.3, 0.7, INOUT);

  // Где персонаж: над правым краем фразы → на верхнем краю карточки, по дуге
  const fromX = 700, fromY = hookY - 205;
  const toX = rect.x + rect.w * 0.73, toY = rect.y - 138;
  const buddyX = lerp(fromX, toX, hop);
  const buddyY = lerp(fromY, toY, hop) - 160 * Math.sin(Math.PI * hop);
  const buddyP = buddyIn;

  return (
    <AbsoluteFill style={{ background: "black", overflow: "hidden" }}>
      {/* фон */}
      <AbsoluteFill style={{ opacity: afterDrop ? 0 : 1 }}>{bgBefore}</AbsoluteFill>
      <Grades id={gid} pal={r.palette} />
      <AbsoluteFill style={{ transform: `scale(${1 + 0.1 * punch})`, filter: `blur(${(1.2 + 7 * punch).toFixed(1)}px)` }}>
        {wipe < 1 && cutsLayer(`url(#rt-cold-${gid}) brightness(0.9)`)}
        {afterDrop && <AbsoluteFill style={{ WebkitMaskImage: wipe < 1 ? wipeMask : undefined }}>{cutsLayer(`url(#rt-hot-${gid}) brightness(0.92)`)}</AbsoluteFill>}
      </AbsoluteFill>
      {/* кромка цветной волны — тёплый свет по краю */}
      {afterDrop && wipe < 1 && (
        <AbsoluteFill style={{ background: `radial-gradient(circle at ${coverX.toFixed(0)}px ${coverY.toFixed(0)}px, transparent ${Math.max(0, wipeR - 40 * z).toFixed(0)}px, rgba(255,150,100,${(0.55 * (1 - wipe)).toFixed(2)}) ${(wipeR + 40 * z).toFixed(0)}px, transparent ${(wipeR + 200 * z).toFixed(0)}px)`, mixBlendMode: "screen" }} />
      )}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, transparent 35%, rgba(0,0,0,0.7) 100%)" }} />
      {afterDrop && <AbsoluteFill style={{ background: "rgba(200,200,200,0.04)" }} />}

      <div style={{ position: "absolute", left: 0, top: 0, width: S, height: HH, transform: `scale(${z})`, transformOrigin: "0 0" }}>
        {/* персонаж (за карточкой: выглядывает из-за края) */}
        {buddyP > 0.01 && (
          <div style={{ position: "absolute", left: buddyX - 75, top: buddyY + 40 * (1 - buddyP), opacity: Math.min(1, buddyP * 2) * (1 - cardOut), transform: `scale(${(1 - 0.16 * dropPop) * (1 - 0.2 * toReview)}) rotate(${(Math.sin(Math.PI * hop) * -18).toFixed(1)}deg)`, transformOrigin: "50% 100%" }}>
            <Buddy mood={mood} size={150} t={t} />
            <Note text="mhm" x={120} y={30} rot={-8} p={note(pre(3.95), pre(4.6))} />
            <Note text="hm?" x={124} y={20} rot={6} p={note(pre(5.0), pre(5.7))} />
            <Note text="?" x={-30} y={-28} rot={-14} p={note(pre(5.15), pre(6.3))} size={44} />
            <Note text="nice" x={-96} y={34} rot={-10} p={note(A(0.6), A(1.7))} />
          </div>
        )}

        {/* карточка */}
        {cardIn > 0.001 && cardOut < 1 && (
          <div
            style={{
              position: "absolute",
              left: rect.x,
              top: rect.y,
              width: rect.w,
              height: rect.h,
              borderRadius: 46,
              overflow: "hidden",
              background: "linear-gradient(160deg, rgba(78,78,78,0.62), rgba(22,22,22,0.78))",
              backdropFilter: "blur(22px)",
              border: "1.5px solid rgba(255,255,255,0.13)",
              boxShadow: "0 30px 90px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.12)",
              opacity: cardIn * (1 - cardOut) * (1 - 0.35 * preDim),
              transform: `scale(${cardScale})`,
              transformOrigin: "50% 0%",
              filter: [cardIn < 0.99 ? `blur(${(1 - cardIn) * 22}px)` : "", preDim > 0.01 ? `blur(${preDim * 5}px)` : "", cardOut > 0.01 ? `blur(${cardOut * 16}px)` : ""].filter(Boolean).join(" ") || undefined,
            }}
          >
            {/* глянцевый блик пробегает по стеклу (появление карточки и дроп) */}
            {shine > 0 && shine < 1 && (
              <div style={{ position: "absolute", top: -200, bottom: -200, width: 260, left: `${-40 + 160 * shine}%`, transform: "rotate(18deg)", background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.16) 40%, rgba(255,255,255,0.32) 50%, rgba(255,255,255,0.16) 60%, transparent)", mixBlendMode: "screen", pointerEvents: "none", zIndex: 5 }} />
            )}
            {/* карточка сжимается в отзыв: содержимое держим в сетке исходного размера */}
            <div style={{ position: "absolute", left: 0, top: 0, width: toReview > 0.5 ? 940 : 840, height: toReview > 0.5 ? 600 : 780 }}>
              {toReview < 0.99 && fullCard}
              {toReview > 0.01 && reviewCard}
            </div>
          </div>
        )}

        {/* цепляющая фраза: слова по одному из размытия, последнее — курсивом и обводится */}
        {hookOut < 1 && (
          <div style={{ position: "absolute", left: 0, width: S, top: hookY, transform: `translateY(-50%) scale(${1 - 0.12 * moveUp})`, textAlign: "center", color: "white", fontFamily: serif, fontSize: 88, lineHeight: 1.05, opacity: 1 - hookOut, filter: `blur(${(hookOut * 10).toFixed(1)}px) drop-shadow(0 0 ${(14 + 26 * hookGlow).toFixed(1)}px rgba(255,255,255,${(0.4 + 0.4 * hookGlow).toFixed(2)}))` }}>
            <div style={{ whiteSpace: "nowrap" }}>
              <SoftWords text={line1} t={t} t0={t1} between={between} />
            </div>
            {circled && (
              <div style={{ position: "relative", display: "inline-block", fontStyle: "italic", marginTop: 2 }}>
                <span style={{ ...soft(t, tCirc, 0.7).style, transform: `${soft(t, tCirc, 0.7).style.transform} scale(${(1.1 - 0.1 * soft(t, tCirc, 0.7).p).toFixed(3)})` }}>{circled}</span>
                {ringDraw > 0 && (
                  <svg width={260} height={110} viewBox="0 0 260 110" style={{ position: "absolute", left: "50%", top: "52%", transform: "translate(-50%,-50%)", overflow: "visible" }}>
                    <path d="M40 30 C 90 4, 220 6, 238 40 C 256 76, 150 102, 80 94 C 20 88, 6 60, 30 38 C 44 26, 70 20, 96 18" stroke="white" strokeWidth={3} fill="none" strokeLinecap="round" pathLength={1} strokeDasharray={`${ringDraw} 1`} />
                  </svg>
                )}
              </div>
            )}
          </div>
        )}

        {/* «drop your track in the comments»: слова мягко, потом линия растёт от центра */}
        {t > A(3.1) && cardOut < 1 && (
          <div style={{ position: "absolute", left: 0, width: S, top: ctaY, textAlign: "center", opacity: 1 - cardOut, filter: cardOut > 0.01 ? `blur(${cardOut * 12}px)` : undefined }}>
            <span style={{ position: "relative", fontFamily: serif, fontStyle: "italic", fontSize: 58, color: "white", textShadow: "0 0 14px rgba(255,255,255,0.45)", whiteSpace: "nowrap" }}>
              <SoftWords text={r.cta} t={t} t0={A(3.15)} between={0.11} d={0.55} />
              <span style={{ position: "absolute", left: `${50 - 50 * ctaLine}%`, bottom: -6, height: 2, width: `${ctaLine * 100}%`, background: "white", boxShadow: "0 0 8px rgba(255,255,255,0.8)" }} />
            </span>
          </div>
        )}
      </div>

      {/* растр, зерно, лёгкая дымка — поверх всего, как в примере */}
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        <div style={{ position: "absolute", inset: 0, transform: `scale(${z})`, transformOrigin: "0 0", width: S, height: HH }}>
          <Halftone op={0.5 - 0.22 * hot} />
        </div>
      </AbsoluteFill>
      <Grain W={W} H={H} frame={frame} opacity={0.14} id="rt-grain" />
      <AbsoluteFill style={{ background: "rgba(255,255,255,0.03)", pointerEvents: "none" }} />
      {/* вход из чёрного и плавный конец */}
      <AbsoluteFill style={{ background: "black", opacity: Math.max(1 - k(t, 0, 0.18, Easing.linear), k(t, duration - 0.35, 0.35, Easing.linear)), pointerEvents: "none" }} />

      {audioSrc ? (
        <Audio
          src={audioSrc}
          trimBefore={Math.round(audioStart * fps)}
          volume={(f) => Math.min(1, f / (0.15 * fps)) * (1 - clamp01((f / fps - (duration - 0.35)) / 0.35))}
        />
      ) : null}
    </AbsoluteFill>
  );
};
