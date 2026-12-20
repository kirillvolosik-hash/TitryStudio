import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { EARLY, Line, LyricsAudio, LyricsProps, fadeDark, toLines } from "./Lyrics";
import { Grain, Pic, Vignette, bare, drift, k01, lineAt, rnd } from "./subkit";

// Подстиль «Титров» — «Перевод» (референс TikTok @does.not.exist.x, media/substyles/4).
// Фон — тёмные чёрно-белые фото вещей (наушники, плеер, кеды, кровать, цветы, окно в дождь;
// студия находит сама), меняются в такт (раз в две доли, ~1 с), каждое медленно приближается,
// сильная виньетка, мелкое зерно, в начале — проявление из чёрного.
// Текст — мелкий аккуратный, по центру: строка песни и под ней перевод в [скобках]
// (переводит Claude в студии, см. /api/translate); обе печатаются по словам вместе с голосом.

const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";
export const lineText = (l: Line) => l.words.map((w) => bare(w.w)).join(" ");

const Sub: React.FC<{ l: Line; t: number; H: number; size: number; tr?: string }> = ({ l, t, H, size, tr }) => {
  const fs = H * 0.034 * size;
  const sung = l.words.filter((w) => t >= w.s - EARLY).length;
  // перевод проявляется по словам в той же доле, что и строка
  const trWords = (tr ?? "").split(/\s+/).filter(Boolean);
  const done = l.words.length ? sung / l.words.length : 0;
  const lastW = l.words[Math.max(0, sung - 1)];
  const partial = lastW ? k01(t - (lastW.s - EARLY), Math.max(0.15, lastW.e - lastW.s)) : 0;
  const trShown = Math.round(trWords.length * Math.min(1, done - (1 - partial) / Math.max(1, l.words.length)));
  return (
    <div style={{ textAlign: "center", fontFamily: FONT, fontWeight: 600, fontSize: fs, lineHeight: 1.45, color: "#f2f2f2", textShadow: "0 1px 3px rgba(0,0,0,0.8)" }}>
      <div>
        {l.words.map((w, i) =>
          t >= w.s - EARLY ? (
            <span key={w.k ?? i} data-k={w.k} style={{ opacity: k01(t - (w.s - EARLY), 0.15), color: w.kw?.color }}>
              {bare(w.w).toLowerCase()}{" "}
            </span>
          ) : null,
        )}
      </div>
      {trWords.length > 0 && trShown > 0 && (
        <div style={{ fontWeight: 500, opacity: 0.92 }}>[{trWords.slice(0, Math.max(1, trShown)).join(" ")}]</div>
      )}
    </div>
  );
};

export const ObjectsVideo: React.FC<{ lyrics: LyricsProps; duration: number; audioSrc: string | null; audioStart: number; beats?: number[] }> = ({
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
  const { line } = lineAt(lines, t);
  // Смена фото — только в сильные моменты: на начале каждой строки и на спетых словах,
  // которые попадают в удар (доля трека рядом со словом), не чаще раза в 0,8 с
  const cuts = React.useMemo(() => {
    const out: number[] = [];
    const push = (x: number) => {
      if (!out.length || x - out[out.length - 1] >= 0.8) out.push(x);
    };
    const near = (x: number) => beats.some((b) => Math.abs(b - x) < 0.09);
    for (const l of lines) {
      push(l.words[0].s - EARLY);
      for (const w of l.words.slice(1)) if (beats.length < 2 ? w.e - w.s > 0.5 : near(w.s)) push(w.s - EARLY);
    }
    return out;
  }, [lines, beats]);
  let shot = 0;
  while (shot + 1 < cuts.length && cuts[shot + 1] <= t) shot++;
  const since = cuts.length && t >= cuts[0] ? t - cuts[shot] : t;
  const next = cuts[shot + 1] ?? duration;
  const p = pics.length ? pics[(t >= (cuts[0] ?? 0) ? shot + 1 : 0) % pics.length] : null;
  const age = Math.min(1, since / Math.max(0.8, next - cuts[shot]));
  const zoom = 1.04 + 0.05 * age;
  // на смене — короткий удар: кадр чуть крупнее и ярче, сразу оседает
  const hit = cuts.length && t >= cuts[0] ? Math.max(0, 1 - since / 0.18) : 0;
  // старая плёнка: свет еле мерцает, кадр чуть «гуляет» в рамке; между фото — короткое затемнение
  const flick = 1 + 0.05 * (rnd(`objf${frame}`) - 0.5);
  const weave = { x: W * 0.0018 * drift(t * 3, 5), y: H * 0.0022 * drift(t * 3, 6) };
  // перед сменой — пара кадров темноты (как склейка на плёнке)
  const dip = Math.max(0, 1 - (next - t) / 0.07);
  const dark = fadeDark(t, duration, Math.max(1.2, lyrics.fadeIn ?? 0), lyrics.fadeOut ?? 0);
  const out = line ? Math.min(1, Math.max(0, (line.to - t) / 0.15)) : 0;
  const tr = line ? lyrics.trans?.[lineText(line)] : undefined;
  return (
    <AbsoluteFill style={{ background: "#050505", overflow: "hidden" }}>
      {p && (
        <AbsoluteFill
          style={{
            transform: `translate(${weave.x.toFixed(1)}px, ${weave.y.toFixed(1)}px) scale(${(zoom + 0.04 * hit).toFixed(4)})`,
            filter: `grayscale(1) contrast(1.15) brightness(${(0.62 * flick * (1 + 0.35 * hit)).toFixed(3)})`,
          }}
        >
          <Pic p={p} />
        </AbsoluteFill>
      )}
      <Vignette k={0.85} />
      {dip > 0 && <AbsoluteFill style={{ background: "#000", opacity: 0.7 * Math.min(1, dip) }} />}
      <Grain W={W} H={H} frame={frame} opacity={0.16} freq={1.1} id="obj-grain" />
      {line && (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingTop: H * 0.08, opacity: out }}>
          <Sub l={line} t={t} H={H} size={lyrics.size ?? 1} tr={tr} />
        </AbsoluteFill>
      )}
      {dark > 0 && <AbsoluteFill style={{ background: "#000", opacity: dark }} />}
      <LyricsAudio src={audioSrc} start={audioStart} duration={duration} fadeOut={lyrics.fadeOut ?? 0} />
    </AbsoluteFill>
  );
};
