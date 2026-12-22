import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { EARLY, Line, LyricsAudio, LyricsProps, fadeDark, toLines } from "./Lyrics";
import { Grain, Pic, Vignette, bare, handheld, k01, lineAt, rnd } from "./subkit";
import { useOff } from "./director";

// Подстиль «Титров» — «Ностальгия» (референс TikTok @skymuslove, media/substyles/3).
// На каждую строку — свой тёплый «домашний» кадр (закат, огни города, поезд, кот, река; фото студия
// находит сама, свои фото и видео тоже можно скинуть): снято будто на старую цифровую камеру с рук —
// камера плывёт, кадр чуть приближается, света мягко «светятся», цвет тёплый, лёгкое зерно.
// Текст — узкий белый с мягкой тенью, по центру; слова появляются по одному, а буквы всё время
// еле заметно «дышат» (каждая чуть растёт и тает в своём ритме).

const FONT = "'Avenir Next Condensed', 'Arial Narrow', 'PT Sans Narrow', sans-serif";

const Breathing: React.FC<{ l: Line; t: number; H: number; size: number }> = ({ l, t, H, size }) => {
  const fs = H * 0.054 * size;
  let gi = 0;
  return (
    <div
      style={{
        maxWidth: "84%",
        textAlign: "center",
        fontFamily: FONT,
        fontWeight: 500,
        fontSize: fs,
        lineHeight: 1.15,
        color: "#fbfaf7",
        textShadow: "0 1px 2px rgba(0,0,0,0.55), 0 0 14px rgba(0,0,0,0.35)",
        textWrap: "balance",
      }}
    >
      {l.words.map((w, wi) => {
        const a = t - (w.s - EARLY);
        const chars = [...bare(w.w).toLowerCase()];
        const start = gi;
        gi += chars.length;
        if (a < 0) return null;
        return (
          <span
            key={w.k ?? wi}
            data-k={w.k}
            style={{
              display: "inline-block",
              marginRight: "0.26em",
              opacity: k01(a, 0.16),
              filter: a < 0.25 ? `blur(${((1 - k01(a, 0.25)) * 0.12).toFixed(3)}em)` : undefined,
              transform: `translateY(${((1 - k01(a, 0.3)) * 0.18).toFixed(3)}em)`,
              color: w.kw?.color,
            }}
          >
            {chars.map((c, i) => {
              // у каждой буквы своё медленное дыхание: чуть растёт и становится прозрачнее
              const ph = (start + i) * 0.9;
              const s = 1 + 0.035 * Math.sin(t * 2.1 + ph);
              const o = 0.88 + 0.12 * Math.sin(t * 1.7 + ph * 1.3);
              return (
                <span key={i} style={{ display: "inline-block", whiteSpace: "pre", transform: `scale(${s.toFixed(4)})`, opacity: o }}>
                  {c}
                </span>
              );
            })}
          </span>
        );
      })}
    </div>
  );
};

export const NostalgiaVideo: React.FC<{ lyrics: LyricsProps; duration: number; audioSrc: string | null; audioStart: number; beats?: number[] }> = ({
  lyrics,
  duration,
  audioSrc,
  audioStart,
  beats = [],
}) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const lines = React.useMemo(() => toLines(lyrics.words), [lyrics.words]);
  const pics = lyrics.pics ?? [];
  const { line, last } = lineAt(lines, t);
  // свой кадр на каждую строку; в паузе держится кадр последней строки
  const shot = Math.max(0, last);
  const from = last >= 0 ? lines[last].from : 0;
  const age = Math.max(0, t - from);
  const p = pics.length ? pics[shot % pics.length] : null;
  const off = useOff();
  const cam = handheld(t + shot * 7, W, H, off.has("hand") ? 0 : 1.5);
  const zoom = 1.12 + Math.min(0.08, age * 0.018);
  // засвет «прожигает» кадр на смене сцены и потом медленно уползает
  const burn = last >= 0 && !off.has("leak") ? Math.max(0, 1 - age / 0.6) : 0;
  const leakX = (rnd(`nl${shot}`) < 0.5 ? -0.2 : 1.2) * W + (rnd(`nl${shot}`) < 0.5 ? 1 : -1) * W * 0.25 * Math.min(1, age / 4);
  // смена кадра — короткая вспышка света, как у старой камеры при включении
  const flash = last >= 0 && age < 0.25 && !off.has("flash") ? 1 - age / 0.25 : 0;
  const dark = fadeDark(t, duration, lyrics.fadeIn ?? 0, lyrics.fadeOut ?? 0);
  const out = line ? Math.min(1, Math.max(0, (line.to - t) / 0.2)) : 0;

  const picEl = p && (
    <AbsoluteFill style={{ transform: `translate(${cam.x.toFixed(1)}px, ${cam.y.toFixed(1)}px) rotate(${cam.r.toFixed(3)}deg) scale(${zoom.toFixed(4)})` }}>
      <Pic p={p} />
    </AbsoluteFill>
  );
  return (
    <AbsoluteFill style={{ background: "#0d0b0a", overflow: "hidden" }}>
      {/* тёплая цифровая плёнка: мягкий контраст, тёплые света */}
      <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
        <filter id="nos-cam" colorInterpolationFilters="sRGB">
          <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
          <feOffset in="r" dx={W * 0.0012} result="r2" />
          <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="gb" />
          <feBlend in="r2" in2="gb" mode="screen" />
        </filter>
      </svg>
      <AbsoluteFill
        style={{
          filter: `url(#nos-cam) blur(${(W * 0.0011).toFixed(2)}px) saturate(0.92) contrast(0.9) brightness(${(0.95 + 0.25 * flash).toFixed(3)}) sepia(0.14)`,
        }}
      >
        {picEl}
        {/* засвеченные света, как у дешёвой камеры: та же картинка размыта и наложена «светом» */}
        {p && (
          <AbsoluteFill style={{ filter: `blur(${(W * 0.014).toFixed(1)}px) brightness(1.25) contrast(1.3)`, mixBlendMode: "screen", opacity: 0.4 }}>{picEl}</AbsoluteFill>
        )}
        <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.05) 0 1px, transparent 1px 3px)" }} />
        <AbsoluteFill style={{ background: "linear-gradient(160deg, rgba(255,170,90,0.14), rgba(40,60,90,0.12))", mixBlendMode: "soft-light" }} />
      </AbsoluteFill>
      {/* тёплый засвет с края кадра: сильный на смене сцены, потом тихо дышит */}
      {!off.has("leak") && <div
        style={{
          position: "absolute",
          left: leakX - W * 0.55,
          top: -H * 0.2,
          width: W * 1.1,
          height: H * 1.4,
          borderRadius: "50%",
          background: "radial-gradient(ellipse at 50% 50%, rgba(255,120,40,0.85) 0%, rgba(255,70,30,0.4) 30%, transparent 65%)",
          mixBlendMode: "screen",
          opacity: 0.18 + 0.65 * burn + 0.08 * Math.sin(t * 0.9 + shot),
          filter: `blur(${(W * 0.04).toFixed(0)}px)`,
        }}
      />}
      {burn > 0 && <AbsoluteFill style={{ background: `rgba(255,236,210,${(0.55 * burn * burn).toFixed(3)})`, mixBlendMode: "screen" }} />}
      {/* пыль и царапины плёнки — меняются каждый кадр, их мало */}
      {Array.from({ length: 4 }, (_, i) =>
        rnd(`nd${frame}${i}`) < 0.35 ? (
          <div
            key={i}
            style={{
              position: "absolute",
              left: rnd(`ndx${frame}${i}`) * W,
              top: rnd(`ndy${frame}${i}`) * H,
              width: i < 2 ? Math.max(1, W * 0.0012) : W * 0.004,
              height: i < 2 ? H * (0.1 + 0.4 * rnd(`ndh${frame}${i}`)) : W * 0.004,
              borderRadius: i < 2 ? 0 : "50%",
              background: i % 2 ? "rgba(20,16,12,0.55)" : "rgba(255,250,240,0.45)",
            }}
          />
        ) : null,
      )}
      <Vignette k={0.55} />
      <Grain W={W} H={H} frame={frame} opacity={0.12} id="nos-grain" />
      {line && (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: out }}>
          <Breathing l={line} t={t} H={H} size={lyrics.size ?? 1} />
        </AbsoluteFill>
      )}
      {dark > 0 && <AbsoluteFill style={{ background: "#000", opacity: dark }} />}
      <LyricsAudio src={audioSrc} start={audioStart} duration={duration} fadeOut={lyrics.fadeOut ?? 0} />
    </AbsoluteFill>
  );
};
