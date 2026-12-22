import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, random } from "remotion";
import { Video } from "@remotion/media";
import { BgPic, EARLY, Line, LyricWord } from "./Lyrics";
import { useOff } from "./director";

// Общие детали для подстилей «Титров» по референсам (Panel, Nostalgia, Objects, Pechat, Ipod):
// фото/видео фона, камера «с рук», зерно, VHS, появление слов и букв во времени.
// Всё считается от времени ролика — в mp4 так же, как в предпросмотре.

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const SOFT = Easing.bezier(0.16, 1, 0.3, 1);
export const k01 = (a: number, d: number, easing = SOFT) =>
  interpolate(a, [0, d], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });
export const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};

// Плавный «шум» без дрожи: сумма синусов с несоизмеримыми частотами (−1…1)
export const drift = (t: number, seed: number) =>
  0.55 * Math.sin(t * 0.73 + seed * 1.7) + 0.3 * Math.sin(t * 1.31 + seed * 3.1) + 0.15 * Math.sin(t * 2.17 + seed * 0.7);

// Камера с рук: медленно плывёт и чуть покачивается — как домашняя съёмка
export const handheld = (t: number, W: number, H: number, k = 1) => ({
  x: W * 0.012 * k * drift(t, 1),
  y: H * 0.01 * k * drift(t, 2),
  r: 0.5 * k * drift(t, 3),
});

// Картинка или видео на весь кадр
export const Pic: React.FC<{ p: BgPic; style?: React.CSSProperties; pos?: string }> = ({ p, style, pos = "50% 45%" }) => {
  const st: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", objectPosition: pos, ...style };
  return p.kind === "video" ? <Video src={p.src} muted loop objectFit="cover" style={st} /> : <Img src={p.src} style={st} />;
};

// Плёночное зерно (меняется каждый кадр, как настоящее)
export const Grain: React.FC<{ W: number; H: number; frame: number; opacity?: number; freq?: number; id: string }> = ({
  W,
  H,
  frame,
  opacity = 0.12,
  freq = 0.9,
  id,
}) =>
  useOff().has("grain") ? null : (
  <svg width={W} height={H} style={{ position: "absolute", inset: 0, opacity, mixBlendMode: "overlay", pointerEvents: "none" }}>
    <filter id={id}>
      <feTurbulence type="fractalNoise" baseFrequency={freq} numOctaves={2} seed={frame % 97} />
      <feColorMatrix type="saturate" values="0" />
    </filter>
    <rect width="100%" height="100%" filter={`url(#${id})`} />
  </svg>
);

// Виньетка
export const Vignette: React.FC<{ k?: number; color?: string }> = ({ k = 0.6, color = "0,0,0" }) =>
  useOff().has("vignette") ? null : (
  <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 50%, transparent 50%, rgba(${color},${k}) 100%)`, pointerEvents: "none" }} />
);

// Какая строка сейчас и какая была последней (её фон держится в паузе)
export const lineAt = (lines: Line[], t: number) => {
  let last = -1;
  for (let j = 0; j < lines.length && lines[j].from <= t; j++) last = j;
  const line = lines.find((l) => t >= l.from && t < l.to) ?? null;
  return { line, idx: line ? lines.indexOf(line) : -1, last };
};

// Сколько букв слова уже напечатано: буквы идут ровно за время пения слова
export const typedCount = (w: LyricWord, t: number, n: number, maxPer = 0.12, minPer = 0.025) => {
  const a = t - (w.s - EARLY);
  if (a < 0) return 0;
  // буквы набираются в первой половине звучания слова — так текст попадает в голос, а не догоняет его
  const per = Math.min(maxPer, Math.max(minPer, (0.5 * (w.e - w.s)) / Math.max(1, n)));
  return Math.min(n, Math.floor(a / per) + 1);
};

// Знаки препинания в этих стилях не пишем — как в референсах
export const bare = (w: string) => w.replace(/[.,!?;:…«»"“”()]/g, "").trim() || w;

// Случайное число 0..1, стабильное для строки/слова
export const rnd = (k: string) => random(k);
