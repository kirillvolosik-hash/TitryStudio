import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { EARLY, Line, LyricWord, LyricsAudio, LyricsProps, fadeDark, textWidth, toLines, useOwnFonts } from "./Lyrics";
import { Grain, Pic, Vignette, bare, clamp01, drift, handheld, k01, lineAt, rnd } from "./subkit";
import { useOff } from "./director";

// Подстиль «Титров» — «Панельки» (по референсу TikTok @pras18.09, media/substyles/2).
// Вечер в спальном районе: панельки (фото находит студия), камера с рук медленно плывёт, падает снег
// в несколько слоёв, тёплые пятна фонарей, тёмное холодное небо, лёгкое зерно — без VHS-помех и надписей.
// Текст как в примере: некрупный тонкий белый шрифт строчными с тёмной обводкой; слова идут лесенкой
// (каждое ниже и правее) и спокойно проявляются в голос; старая строка тихо тает.
// Последнее слово ролика — большое и вытянутое в высоту, тёмное с белой обводкой → белое.
// (2026-11-29 по просьбе Кирилла убраны: VHS-фильтр, «PLAY ▶»/дата/таймкод, помехи, растянутое
// проявление слов с цветной кромкой, срыв строки — «шрифт не коннектится, VHS убогий, анимация ужасная».)

const FONT = { family: "Arial, 'Helvetica Neue', sans-serif", weight: 400 };
const OUT = 0.25; // сек: строка тает

type Lay = { x: number; y: number; step: number; perRow: number; fs: number };
const layOf = (l: Line, idx: number, W: number, H: number, size: number): Lay => {
  const r = (k: string) => rnd(`pan${idx}${k}`);
  const n = l.words.length;
  const perRow = n <= 3 ? 1 : n <= 6 ? 2 : 3; // короткая строка — по слову в ряд, длинная — по 2–3
  const rows = Math.ceil(n / perRow);
  let fs = H * 0.062 * size;
  const step = W * (0.035 + 0.025 * r("st"));
  // самый широкий ряд (с учётом сдвига лесенкой) должен влезть
  for (let k = 0; k < rows; k++) {
    const wr = textWidth(l.words.slice(k * perRow, (k + 1) * perRow).map((w) => bare(w.w).toLowerCase()).join(" "), FONT, fs);
    const lim = W * 0.6 - k * step;
    if (wr > lim) fs *= lim / wr;
  }
  const x = W * (0.1 + 0.14 * r("x"));
  const y = H * 0.48 - (rows * fs * 1.12) / 2 + H * 0.1 * (r("y") - 0.5);
  return { x, y, step, perRow, fs };
};

// Тонкая тёмная обводка и мягкая тень — белый текст читается на любом фоне, как в примере
const INKED: React.CSSProperties = {
  color: "#f7f7f4",
  WebkitTextStroke: "0.045em rgba(12,16,22,0.9)",
  paintOrder: "stroke fill",
  textShadow: "0 0 0.35em rgba(0,0,0,0.35)",
};

const Word: React.FC<{ w: LyricWord; t: number }> = ({ w, t }) => {
  const a = t - (w.s - EARLY);
  if (a < 0) return null;
  const p = k01(a, 0.18);
  return (
    <span
      data-k={w.k}
      style={{
        display: "inline-block",
        marginRight: "0.26em",
        opacity: p,
        transform: `translateY(${((1 - p) * 0.12).toFixed(3)}em)`,
        color: w.kw?.color ?? INKED.color,
      }}
    >
      {bare(w.w).toLowerCase()}
    </span>
  );
};

const LineText: React.FC<{ l: Line; lay: Lay; t: number }> = ({ l, lay, t }) => {
  const out = clamp01((t - (l.to - OUT)) / OUT);
  return (
    <div
      style={{
        ...INKED,
        position: "absolute",
        left: lay.x,
        top: lay.y,
        fontFamily: FONT.family,
        fontWeight: FONT.weight,
        fontSize: lay.fs,
        lineHeight: 1.12,
        whiteSpace: "nowrap",
        opacity: 1 - out,
      }}
    >
      {Array.from({ length: Math.ceil(l.words.length / lay.perRow) }, (_, r) => (
        <div key={r} style={{ marginLeft: r * lay.step }}>
          {l.words.slice(r * lay.perRow, (r + 1) * lay.perRow).map((w, i) => (
            <Word key={w.k ?? i} w={w} t={t} />
          ))}
        </div>
      ))}
    </div>
  );
};

// Последнее слово — большое, вытянутое в высоту (как «тобой» в примере): сначала тёмное с белой
// обводкой, потом плавно становится белым с тёмной
const GiantWord: React.FC<{ w: LyricWord; t: number; W: number; H: number }> = ({ w, t, W, H }) => {
  const text = bare(w.w).toLowerCase();
  const a = t - (w.s - EARLY);
  const w1 = textWidth(text, FONT, 100) / 100;
  const fs = (W * 0.7) / Math.max(0.1, w1);
  const sy = Math.min(2.4, Math.max(1, (H * 0.62) / (0.72 * fs)));
  const p = k01(a, 0.4);
  const white = k01(a - 0.7, 0.5);
  const mix = (x: number, y: number) => Math.round(x + (y - x) * white);
  const fill = `rgb(${mix(16, 247)},${mix(18, 247)},${mix(22, 244)})`;
  const line = `rgba(${mix(245, 12)},${mix(245, 16)},${mix(245, 22)},0.95)`;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: p }}>
      <div
        data-k={w.k}
        style={{
          fontFamily: FONT.family,
          fontWeight: FONT.weight,
          fontSize: fs,
          lineHeight: 1,
          whiteSpace: "nowrap",
          color: fill,
          WebkitTextStroke: `0.02em ${line}`,
          paintOrder: "stroke fill",
          transform: `scale(${(0.94 + 0.06 * p).toFixed(4)}) scaleY(${sy.toFixed(3)})`,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

// Снег в три слоя: дальний мелкий и медленный, ближний крупный, быстрый и размытый
const Snow: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    {Array.from({ length: 90 }, (_, i) => {
      const z = i < 45 ? 0 : i < 75 ? 1 : 2; // слой
      const size = W * [0.003, 0.0065, 0.014][z] * (0.7 + 0.6 * rnd(`sns${i}`));
      const speed = H * [0.05, 0.1, 0.2][z] * (0.8 + 0.4 * rnd(`snv${i}`));
      const y = ((rnd(`sny${i}`) * H * 1.2 + speed * t) % (H * 1.2)) - H * 0.1;
      const x = rnd(`snx${i}`) * W + W * 0.02 * Math.sin(t * (0.6 + z * 0.3) + i) + W * 0.015 * z * drift(t, i);
      return (
        <div
          key={i}
          style={{
            position: "absolute",
            left: x,
            top: y,
            width: size,
            height: size,
            borderRadius: "50%",
            background: "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.5) 45%, transparent 75%)",
            filter: z === 2 ? `blur(${(size * 0.25).toFixed(1)}px)` : undefined,
            opacity: [0.55, 0.75, 0.85][z],
          }}
        />
      );
    })}
  </AbsoluteFill>
);

// Фон: фото спального района, камера с рук плывёт; ближний план едет быстрее (объём)
const Footage: React.FC<{ pics: { src: string; kind: "image" | "video" }[]; shot: number; age: number; dir: number; t: number; W: number; H: number }> = ({
  pics,
  shot,
  age,
  dir,
  t,
  W,
  H,
}) => {
  const cam = handheld(t, W, H, useOff().has("hand") ? 0 : 1.3);
  const pan = dir * W * 0.05 * (Math.min(age, 6) / 6 - 0.5);
  const p = pics.length ? pics[shot % pics.length] : null;
  return (
    <AbsoluteFill style={{ background: "linear-gradient(180deg, #1c2a3a 0%, #142029 55%, #0b1116 100%)" }}>
      {p && (
        <AbsoluteFill style={{ transform: `translate(${(cam.x + pan).toFixed(1)}px, ${cam.y.toFixed(1)}px) rotate(${cam.r.toFixed(3)}deg) scale(1.22)` }}>
          <Pic p={p} />
        </AbsoluteFill>
      )}
      {p && (
        <AbsoluteFill
          style={{
            transform: `translate(${(cam.x * 1.5 + pan * 1.7).toFixed(1)}px, ${(cam.y * 1.3).toFixed(1)}px) rotate(${cam.r.toFixed(3)}deg) scale(1.26)`,
            WebkitMaskImage: "linear-gradient(to top, #000 0%, #000 22%, transparent 48%)",
            maskImage: "linear-gradient(to top, #000 0%, #000 22%, transparent 48%)",
          }}
        >
          <Pic p={p} />
        </AbsoluteFill>
      )}
      {/* ночь: небо тёмное, внизу тёплые фонари (свои для каждого кадра), лёгкий туман у земли */}
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(4,10,24,0.7) 0%, rgba(6,14,30,0.25) 42%, transparent 62%)" }} />
      {[0, 1, 2].map((k) => {
        const x = W * (0.1 + 0.8 * rnd(`lamp${shot}x${k}`));
        const y = H * (0.55 + 0.3 * rnd(`lamp${shot}y${k}`));
        const s = W * (0.09 + 0.1 * rnd(`lamp${shot}s${k}`));
        const fl = 0.85 + 0.15 * Math.sin(t * (3 + k) + k * 2);
        return (
          <div
            key={k}
            style={{
              position: "absolute",
              left: x - s + cam.x + pan,
              top: y - s + cam.y,
              width: s * 2,
              height: s * 2,
              borderRadius: "50%",
              background: "radial-gradient(circle, rgba(255,185,105,0.8) 0%, rgba(255,145,65,0.3) 25%, transparent 65%)",
              mixBlendMode: "screen",
              opacity: fl,
            }}
          />
        );
      })}
      <AbsoluteFill style={{ background: "linear-gradient(0deg, rgba(170,190,215,0.16) 0%, transparent 45%)", mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};

export const PanelVideo: React.FC<{ lyrics: LyricsProps; duration: number; audioSrc: string | null; audioStart: number; beats?: number[] }> = ({
  lyrics,
  duration,
  audioSrc,
  audioStart,
}) => {
  const fontsVer = useOwnFonts();
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const size = lyrics.size ?? 1;
  const lines = React.useMemo(() => toLines(lyrics.words), [lyrics.words]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lays = React.useMemo(() => lines.map((l, i) => layOf(l, i, W, H, size)), [lines, W, H, size, fontsVer]);
  const pics = lyrics.pics ?? [];
  const { line, idx, last } = lineAt(lines, t);

  // Кадр меняется каждые две строки (длинная съёмка, как в примере)
  const shot = Math.floor(Math.max(0, last) / 2);
  const shotStart = last >= 0 ? lines[shot * 2]?.from ?? 0 : 0;
  const age = t - shotStart;
  const inRoll = lyrics.words.filter((w) => w.s < duration);
  const lastW = inRoll[inRoll.length - 1];
  const off = useOff();
  const giant = !off.has("giant") && !!lastW && bare(lastW.w).length >= 3 && t >= lastW.s - EARLY;
  const dark = fadeDark(t, duration, lyrics.fadeIn ?? 0, lyrics.fadeOut ?? 0);

  return (
    <AbsoluteFill style={{ background: "#0b1116", overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          // вечер: приглушённый холодный цвет, чуть мягче резкость — как любительская съёмка
          filter: `saturate(0.7) contrast(1.06) brightness(0.74) blur(${(W * 0.0005).toFixed(2)}px)`,
        }}
      >
        <Footage pics={pics} shot={shot} age={age} dir={shot % 2 ? -1 : 1} t={t} W={W} H={H} />
        <AbsoluteFill style={{ background: "rgba(30,70,110,0.3)", mixBlendMode: "soft-light" }} />
        {!off.has("snow") && <Snow t={t} W={W} H={H} />}
      </AbsoluteFill>
      {giant ? <GiantWord w={lastW} t={t} W={W} H={H} /> : line && <LineText l={line} lay={lays[idx]} t={t} />}
      <Grain W={W} H={H} frame={frame} opacity={0.12} id="pan-grain" />
      <Vignette k={0.5} />
      {dark > 0 && <AbsoluteFill style={{ background: "#000", opacity: dark }} />}
      <LyricsAudio src={audioSrc} start={audioStart} duration={duration} fadeOut={lyrics.fadeOut ?? 0} />
    </AbsoluteFill>
  );
};
