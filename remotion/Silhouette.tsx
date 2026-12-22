import React from "react";
import { AbsoluteFill, Img, useCurrentFrame, useVideoConfig } from "remotion";
import { Video } from "@remotion/media";
import { BgPic, EARLY, LyricWord, LyricsAudio, LyricsProps, fadeDark, textWidth, useOwnFonts } from "./Lyrics";
import { useOff } from "./director";
import { Gloom, GLOOMS } from "./Gloom";
import { Grain, Pic, Vignette, bare, clamp01, drift, rnd } from "./subkit";

// Подстиль «Титров» — «Силуэт» (по референсу TikTok @belery_official, 2026-12-22).
// Как в примере — это быстрый монтаж, а не спокойный текст:
// - одно слово на весь кадр, огромный узкий жирный шрифт; слово выходит по слогам («ХО» → «ХОЧУ»),
//   каждый слог — резкая склейка со своими цветами (чёрный/бумага/красный фон, красные/светлые/чёрные буквы);
//   долгое слово тоже перекрашивается склейками;
// - сквозь буквы проступает тёмная фигура (своё видео/фото из «Клипов» или нарисованный силуэт в капюшоне),
//   иногда сбоку её огромная размытая тень — двойная экспозиция;
// - грязный фон (дым, пятна) и еле видное мрачное видео (Gloom.tsx или своё), тряска камеры,
//   глитч (блоки, расслоение цвета, негатив), (прожжённые дыры убраны 2026-12-22 — Кириллу не зашли),
//   буквы светятся, края откусаны, иногда слово не в фокусе; зерно и тёмные края.
// Всё от времени ролика — в mp4 так же, как в предпросмотре.

const FONT = { family: "'KX Oswald', Impact, 'Arial Narrow', sans-serif", weight: 700 };
const TALL = 1.2; // буквы вытянуты по высоте — как в примере
const HOLD = 0.7; // сек: слово держится после конца, если дальше пауза
const RECUT = 0.42; // сек: долгий слог перекрашивается склейкой

type Kind = "dark" | "paper" | "red";
type Scheme = { kind: Kind; bg: string; bg2: string; ink: string; glow: string };
const DARK = { kind: "dark" as const, bg: "#2a2826", bg2: "#090808" };
const PAPER = { kind: "paper" as const, bg: "#cfc5b2", bg2: "#6f6555" };
const RED = { kind: "red" as const, bg: "#b51d27", bg2: "#3d0608" };
const SCHEMES: Scheme[] = [
  { ...DARK, ink: "#c4142a", glow: "200,25,40" }, // чёрный фон, красные буквы
  { ...DARK, ink: "#ddd2bf", glow: "235,225,205" }, // чёрный фон, бумажные буквы
  { ...PAPER, ink: "#121111", glow: "0,0,0" }, // бумага, чёрные буквы
  { ...RED, ink: "#121111", glow: "0,0,0" }, // красный фон, чёрные буквы
];
const WEIGHTS = [0.14, 0.38, 0.33, 0.15];

const VOWELS = new Set([..."АЕЁИОУЫЭЮЯAEIOUY"]);
// Первый слог: до первой гласной включительно («ХОЧУ» → «ХО», «СКАЗАТЬ» → «СКА»)
const firstSyl = (s: string) => {
  const c = [...s];
  const i = c.findIndex((x) => VOWELS.has(x));
  return i >= 0 && i < c.length - 2 ? c.slice(0, i + 1).join("") : "";
};

// Склейка: что на экране с t0 по t1
type Shot = { t0: number; t1: number; text: string; full: string; wi: number; sc: Scheme; key: string; n: number };

const pickScheme = (key: string, prev: Scheme | null, fixed: boolean) => {
  if (fixed) return SCHEMES[1];
  for (let tries = 0; tries < 6; tries++) {
    let x = rnd(`sil-c${key}${tries}`);
    let j = 0;
    while (j < WEIGHTS.length - 1 && x > WEIGHTS[j]) x -= WEIGHTS[j++];
    const s = SCHEMES[j];
    // подряд — другой фон (кроме чёрного: красные и светлые буквы на чёрном могут идти подряд)
    if (!prev || s.kind !== prev.kind || (s.kind === "dark" && s.ink !== prev.ink)) return s;
  }
  return SCHEMES[(SCHEMES.indexOf(prev!) + 2) % SCHEMES.length];
};

const buildShots = (words: LyricWord[], fixed: boolean, bySyl: boolean) => {
  const shots: Shot[] = [];
  let prev: Scheme | null = null;
  const push = (t0: number, t1: number, text: string, full: string, wi: number) => {
    // долгий кусок — несколько склеек того же текста в новых цветах
    const parts = Math.max(1, Math.round((t1 - t0) / RECUT));
    const d = (t1 - t0) / parts;
    for (let p = 0; p < parts; p++) {
      const key = `${wi}-${text}-${p}-${shots.length}`;
      const sc = pickScheme(key, prev, fixed);
      prev = sc;
      shots.push({ t0: t0 + p * d, t1: t0 + (p + 1) * d, text, full, wi, sc, key, n: shots.length });
    }
  };
  words.forEach((w, i) => {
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
const BgTex: React.FC<{ W: number; H: number; kind: Kind; seed: number; id: string; shift: number }> = ({ W, H, kind, seed, id, shift }) => {
  // цвет пятен и как шум превращается в прозрачность (k·шум + b)
  const [rgb, k, b, op, blend] =
    kind === "dark" ? ["0.6 0.58 0.55", 1.8, -0.85, 0.28, "screen"] : kind === "paper" ? ["0.32 0.22 0.12", 3.2, -1.55, 0.8, "multiply"] : ["0.08 0 0", 2.6, -1.05, 0.9, "multiply"];
  const [r, g, bl] = (rgb as string).split(" ");
  return (
    <svg width={W} height={H} style={{ position: "absolute", inset: 0, mixBlendMode: blend as React.CSSProperties["mixBlendMode"], opacity: op as number }}>
      <filter id={id} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency={`${(2.2 / W).toFixed(5)} ${(3.4 / H).toFixed(5)}`} numOctaves={5} seed={seed} />
        <feColorMatrix type="matrix" values={`0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${bl}  ${k} 0 0 0 ${b}`} />
      </filter>
      <rect x={-W * 0.05 + shift} y={0} width={W * 1.1} height={H} filter={`url(#${id})`} />
    </svg>
  );
};

// Глитч: кадр рвётся блоками и полосами вбок, цвет расслаивается (красный вправо, голубой влево)
const Glitch: React.FC<{ id: string; W: number; k: number; seed: number; split: number }> = ({ id, W, k, seed, split }) => (
  <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
    <filter id={id} x="-10%" y="0" width="120%" height="100%" colorInterpolationFilters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.004 0.045" numOctaves={1} seed={seed} result="n" />
      <feComponentTransfer in="n" result="bands">
        <feFuncR type="discrete" tableValues="0.5 0.5 0.05 0.5 0.5 0.95 0.5 0.3 0.5 0.5 0.8 0.5 0.15 0.5" />
      </feComponentTransfer>
      <feColorMatrix in="bands" type="matrix" values="1 0 0 0 0  0 0 0 0 0.5  0 0 0 0 0  0 0 0 0 1" result="d" />
      <feDisplacementMap in="SourceGraphic" in2="d" scale={(W * 0.1 * k).toFixed(1)} xChannelSelector="R" yChannelSelector="G" result="torn" />
      <feColorMatrix in="torn" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
      <feOffset in="r" dx={split.toFixed(1)} dy="0" result="r2" />
      <feColorMatrix in="torn" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="gb" />
      <feOffset in="gb" dx={(-split).toFixed(1)} dy="0" result="gb2" />
      <feComposite in="r2" in2="gb2" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" />
    </filter>
  </svg>
);

// ---- фигура ----

// Нарисованный силуэт в капюшоне (если своих видео/фото нет): плечи чуть развёрнуты,
// край ткани неровный и мягкий, лицо — чёрная тень в капюшоне, два еле заметных блика
const Hood: React.FC<{ W: number; H: number; id: string }> = ({ W, H, id }) => (
  <svg width={W} height={H} viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMax meet" style={{ position: "absolute", inset: 0 }}>
    <defs>
      <filter id={`${id}-cloth`} x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves={3} seed={4} result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="16" xChannelSelector="R" yChannelSelector="G" result="d" />
        <feGaussianBlur in="d" stdDeviation="3.2" />
      </filter>
      <filter id={`${id}-rim`} x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="9" />
      </filter>
    </defs>
    <g filter={`url(#${id}-cloth)`}>
      <path
        fill="#0b0b0b"
        d="M512 214 C470 216 430 236 404 276 C378 318 368 380 366 444 C364 506 370 566 376 612 C378 636 372 652 356 662 C296 682 236 714 204 786 C182 840 172 918 168 1000 L842 1000 C836 920 822 846 798 790 C766 718 712 684 652 664 C640 650 636 630 638 604 C644 556 650 494 646 430 C642 360 626 300 594 258 C572 230 544 214 512 214 Z"
      />
      <path fill="#151515" opacity="0.8" d="M392 590 C420 640 466 672 512 676 C560 672 604 640 628 592 C618 650 578 700 512 708 C448 700 404 652 392 590 Z" />
      <path fill="#060606" d="M286 830 C300 790 330 770 352 778 C366 840 366 920 360 1000 L282 1000 C276 950 276 880 286 830 Z" />
      <path fill="#060606" d="M716 790 C740 784 764 806 770 850 C778 900 776 950 772 1000 L700 1000 C700 930 702 850 716 790 Z" />
      <path fill="#000" d="M508 322 C462 326 434 366 430 426 C426 488 444 548 474 584 C492 600 528 600 546 584 C576 548 592 488 588 426 C584 366 554 320 508 322 Z" />
    </g>
    {/* контровой свет слева по капюшону и плечу */}
    <path fill="none" stroke="#5a5a5a" strokeWidth="10" opacity="0.35" filter={`url(#${id}-rim)`} d="M470 222 C420 240 384 300 372 380 M352 668 C290 690 234 724 206 790" />
    <circle cx="486" cy="452" r="2.4" fill="#d8d8d8" opacity="0.65" />
    <circle cx="532" cy="453" r="2.4" fill="#d8d8d8" opacity="0.65" />
  </svg>
);

// Своя фигура: вырезанная из фото (тёмным силуэтом) или видео/фото целиком, тёмное и контрастное
const Figure: React.FC<{ p: BgPic | null; W: number; H: number; id: string }> = ({ p, W, H, id }) => {
  if (!p) return <Hood W={W} H={H} id={id} />;
  const st: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 35%" };
  if (p.kind === "video") return <Video src={p.src} muted loop objectFit="cover" style={{ ...st, filter: "grayscale(1) contrast(1.5) brightness(1.3)" }} />;
  if (p.cut) return <Img src={p.cut} style={{ ...st, objectFit: "contain", objectPosition: "50% 100%", filter: "grayscale(1) brightness(0.22) contrast(1.6)" }} />;
  return <Img src={p.src} style={{ ...st, filter: "grayscale(1) contrast(1.5) brightness(1.3)" }} />;
};

// Второй вариант — «Силуэт: проход» (как в референсе на 0,9–2,3 с): огромная размытая фигура
// проходит через кадр слева направо и стробит — то видна, то пропадает через пару кадров.
const PASS_LEN = 1.5; // сек: проход через весь кадр
const passAt = (t: number) => {
  // проходы раз в 2,6–3,6 с, первый — через секунду
  let t0 = 1;
  for (let n = 0; n < 400; n++) {
    if (t < t0) return null;
    if (t < t0 + PASS_LEN) return { p: (t - t0) / PASS_LEN, n };
    t0 += PASS_LEN + 1.1 + rnd(`sil-pass${n}`) * 1;
  }
  return null;
};

type SubProps = { lyrics: LyricsProps; duration: number; audioSrc: string | null; audioStart: number; beats?: number[] };
export const SilhouettePassVideo: React.FC<SubProps> = (p) => <SilhouetteVideo {...p} pass />;

export const SilhouetteVideo: React.FC<SubProps & { pass?: boolean }> = ({
  lyrics,
  duration,
  audioSrc,
  audioStart,
  pass = false,
}) => {
  useOwnFonts();
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const off = useOff();
  const words = lyrics.words;
  const fixed = off.has("colors");
  const bySyl = !off.has("cuts");
  const shots = React.useMemo(() => buildShots(words, fixed, bySyl), [words, fixed, bySyl]);
  const si = shotAt(shots, t);
  const shot = si >= 0 ? shots[si] : null;
  const live = shot && t < shot.t1 ? shot : null;
  // в паузе и до первого слова — цвета последней склейки (или чёрный)
  const sc = shot?.sc ?? SCHEMES[1];
  const key = shot?.key ?? "start";
  const r = (k: string) => rnd(`sil-${k}${key}`);
  const a = shot ? t - shot.t0 : t; // сколько склейка на экране

  // свои картинки/видео: фигура — вырезанные из фона фото, иначе первое; остальные видео/фото — мрачный фон
  const pics = lyrics.pics ?? [];
  const cutPics = pics.filter((p) => p.cut);
  const figPool = cutPics.length ? cutPics : pics.slice(0, 1);
  const bgPool = pics.filter((p) => !figPool.includes(p));
  const wi = shot?.wi ?? 0;
  const lineNo = Math.max(0, words.slice(0, wi + 1).filter((w, j) => j === 0 || w.br).length - 1);
  const pic = figPool.length ? figPool[lineNo % figPool.length] : null;
  const bgPic = bgPool.length ? bgPool[lineNo % bgPool.length] : null;
  const gloom = GLOOMS[(lineNo + Math.floor(rnd("sil-gl0") * 4)) % GLOOMS.length];

  let body: React.ReactNode = null;
  if (live && live.text) {
    const full = live.full;
    // размер — по всему слову: слог стоит на своём месте и размере
    const fs = Math.min((W * 0.92) / Math.max(1, textWidth(full, FONT, 100) / 100), (H * 0.84) / TALL);
    const wObj = words[live.wi];
    const ink = wObj?.kw?.color ?? sc.ink;
    const seed = Math.floor(r("s") * 900);
    const id = `sil-torn-${live.n}`;
    const soft = r("f") < 0.2 ? 1.5 + r("ff") * 2.5 : 0.6; // иногда слово не в фокусе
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
    const dx = tailW / 2 + (r("x") - 0.5) * W * 0.03;
    const dy = (r("y") - 0.5) * H * 0.04;
    const push = 1 + 0.02 * a + r("z") * 0.04; // слово чуть наезжает за склейку
    body = (
      <AbsoluteFill style={{ translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px`, scale: push.toFixed(4), filter: `blur(${soft.toFixed(1)}px) ${glow}` }}>
        <Torn id={id} fs={fs} seed={seed} holes={!off.has("holes")} />
        {ghost && word({ opacity: 0.35, translate: `${(fs * (r("gx") - 0.5) * 0.25).toFixed(1)}px ${(fs * 0.03).toFixed(1)}px`, filter: `blur(${(fs * 0.03).toFixed(1)}px)` })}
        {word()}
      </AbsoluteFill>
    );
  }

  // фигура: еле плывёт, на каждой склейке чуть другая крупность и место
  const fx = W * (0.01 * drift(t * 0.6, 4) + (r("fx") - 0.5) * 0.06);
  const fy = H * (0.006 * drift(t * 0.5, 5) + r("fy") * 0.03);
  const fz = 1 + r("fz") * 0.08 + 0.006 * Math.sin(t * 1.3);
  const double = !off.has("double") && r("d") < 0.4; // огромная размытая тень сбоку
  const dside = r("ds") < 0.5 ? -1 : 1;

  // тряска: толчок на склейке + мелкая дрожь камеры всё время
  let sx = 0;
  let sy = 0;
  let sr = 0;
  if (!off.has("shake")) {
    const j = r("j") < 0.65 ? Math.exp(-a / 0.07) : 0;
    const ang = r("ja") * Math.PI * 2;
    sx = Math.cos(ang) * W * 0.014 * j + W * 0.0035 * (Math.sin(t * 23.1) + 0.6 * Math.sin(t * 37.7 + 1));
    sy = Math.sin(ang) * H * 0.02 * j + H * 0.004 * (Math.sin(t * 19.3 + 2) + 0.5 * Math.sin(t * 41.9));
    sr = (r("jr") - 0.5) * 1.6 * j + 0.25 * Math.sin(t * 13.7);
  }

  // глитч: на части склеек первые кадры + редкие короткие сбои посреди склейки
  const gOn = !off.has("glitch");
  const gCut = gOn && r("g") < 0.28 ? clamp01(1 - a / 0.2) : 0;
  const gMicro = gOn && rnd(`sil-mg${Math.floor(frame / 2)}`) < 0.035 ? 0.45 : 0;
  const gk = Math.max(gCut, gMicro);
  const glitchId = "sil-glitch";
  const invert = gk > 0.6 && r("inv") < 0.35 && a < 1.5 / fps; // кадр в негатив
  const blocks =
    gk > 0.25
      ? Array.from({ length: 5 }, (_, j) => {
          const q = (k: string) => rnd(`sil-bk${frame}${j}${k}`);
          return { x: q("x") * W, y: q("y") * H, w: W * (0.08 + q("w") * 0.35), h: H * (0.015 + q("h") * 0.07), c: ["#00e5ff", "#ff1f3d", "#ffffff", "#2b2b2b"][Math.floor(q("c") * 4)] };
        })
      : [];
  const lines = gk > 0 ? [0, 1, 2, 3].map((j) => ({ y: rnd(`sil-ln${frame}${j}`), red: rnd(`sil-lr${frame}${j}`) < 0.5 })) : [];

  const flick = 1 + 0.06 * (rnd(`sil-fl${Math.floor(frame / 2)}`) - 0.5);
  const dark = fadeDark(t, duration, lyrics.fadeIn ?? 0, lyrics.fadeOut ?? 0);
  // мрачное видео на фоне: еле видно, холоднее основного фона — своё пятно, а не грязь фона
  const gloomOp = sc.kind === "dark" ? 0.34 : sc.kind === "paper" ? 0.26 : 0.24;
  return (
    <AbsoluteFill style={{ background: sc.bg2, overflow: "hidden" }}>
      {gk > 0 && <Glitch id={glitchId} W={W} k={gk} seed={frame % 60} split={W * 0.012 * gk} />}
      <AbsoluteFill
        style={{
          filter: `${gk > 0 ? `url(#${glitchId}) ` : ""}brightness(${flick.toFixed(3)})${invert ? " invert(1)" : ""}`,
          transform: `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) rotate(${sr.toFixed(3)}deg) scale(1.05)`,
        }}
      >
        {/* фон: неровный свет и грязь, своя на каждой склейке */}
        <AbsoluteFill style={{ background: `radial-gradient(ellipse at ${40 + 20 * r("lx")}% ${35 + 20 * r("ly")}%, ${sc.bg} 0%, ${sc.bg} 22%, ${sc.bg2} 110%)` }} />
        <BgTex W={W} H={H} kind={sc.kind} seed={Math.floor(r("t") * 500)} id={`sil-tex-${si}`} shift={-a * W * 0.01} />
        {!off.has("gloom") && (
          <AbsoluteFill
            style={{
              opacity: gloomOp,
              filter: "grayscale(0.7) sepia(0.15) hue-rotate(170deg) contrast(1.15)",
              WebkitMaskImage: "radial-gradient(ellipse at 50% 50%, #000 45%, transparent 85%)",
              maskImage: "radial-gradient(ellipse at 50% 50%, #000 45%, transparent 85%)",
            }}
          >
            {bgPic ? <Pic p={bgPic} style={{ filter: "grayscale(1) contrast(1.2) brightness(0.8)" }} /> : <Gloom kind={gloom} t={t} W={W} H={H} />}
          </AbsoluteFill>
        )}
        {double && !off.has("figure") && (
          <AbsoluteFill
            style={{ mixBlendMode: "multiply", opacity: 0.45, translate: `${(dside * W * 0.3).toFixed(1)}px ${(H * 0.1).toFixed(1)}px`, scale: "1.9", filter: `blur(${(W * 0.012).toFixed(1)}px)` }}
          >
            <Figure p={pic} W={W} H={H} id="sil-fig2" />
          </AbsoluteFill>
        )}
        {body}
        {pass && !off.has("figure") && (() => {
          const ps = passAt(t);
          if (!ps) return null;
          // стробит: видна кусками по 2–3 кадра, к краям кадра пропадает чаще
          const chunk = Math.floor(frame / 2);
          const on = off.has("strobe") || rnd(`sil-st${chunk}`) < 0.72 - 0.25 * Math.abs(ps.p - 0.5);
          if (!on) return null;
          const e = ps.p < 0.5 ? 2 * ps.p * ps.p : 1 - Math.pow(-2 * ps.p + 2, 2) / 2;
          const x = (-0.55 + 1.1 * (0.15 + 0.7 * ps.p + 0.15 * e)) * W;
          const bob = Math.abs(Math.sin(ps.p * Math.PI * 4)) * H * 0.02; // шаги
          return (
            <AbsoluteFill
              style={{
                mixBlendMode: "multiply",
                opacity: sc.kind === "dark" ? 0.95 : 0.85,
                translate: `${x.toFixed(1)}px ${(H * 0.28 - bob).toFixed(1)}px`,
                scale: "2.1",
                filter: `blur(${(W * 0.004).toFixed(1)}px)${sc.kind === "dark" ? " drop-shadow(0 0 " + (W * 0.01).toFixed(1) + "px rgba(255,255,255,0.18))" : ""}`,
              }}
            >
              <Figure p={pic} W={W} H={H} id="sil-fig3" />
            </AbsoluteFill>
          );
        })()}
        {/* фигура поверх букв: тёмная, буквы просвечивают сквозь неё */}
        {!off.has("figure") && (
          <AbsoluteFill style={{ mixBlendMode: "multiply", opacity: 0.9, translate: `${fx.toFixed(1)}px ${fy.toFixed(1)}px`, scale: fz.toFixed(4) }}>
            <Figure p={pic} W={W} H={H} id="sil-fig" />
          </AbsoluteFill>
        )}
        {blocks.map((b, j) => (
          <div key={j} style={{ position: "absolute", left: b.x, top: b.y, width: b.w, height: b.h, background: b.c, mixBlendMode: "difference", opacity: 0.85 }} />
        ))}
      </AbsoluteFill>
      {gk > 0 && (
        <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.4) 0px, rgba(0,0,0,0.4) 2px, transparent 2px, transparent 4px)", opacity: gk }} />
      )}
      {lines.map((l, j) => (
        <div key={j} style={{ position: "absolute", left: 0, right: 0, top: l.y * H, height: Math.max(1, H * 0.003), background: l.red ? "rgba(255,40,60,0.8)" : "rgba(120,240,255,0.6)" }} />
      ))}
      <Grain W={W} H={H} frame={frame} opacity={0.28} freq={0.8} id="sil-grain" />
      <Vignette k={0.7} />
      {dark > 0 && <AbsoluteFill style={{ background: "#000", opacity: dark }} />}
      <LyricsAudio src={audioSrc} start={audioStart} duration={duration} fadeOut={lyrics.fadeOut ?? 0} />
    </AbsoluteFill>
  );
};
