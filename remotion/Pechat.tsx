import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { EARLY, Line, LyricsAudio, LyricsProps, fadeDark, textWidth, toLines } from "./Lyrics";
import { Grain, bare, clamp01, k01, lineAt } from "./subkit";

// Подстиль «Титров» — «Печать» (по референсу TikTok @d1nz1k, media/substyles/5).
// Светлая бумага с лёгким зерном. Один узкий шрифт (Arial Narrow), некрупно, по центру.
// Буквы появляются ровно в голос — просто возникают одна за другой, без «прыжков».
// Новый ряд — короткий рывок вниз со смазом; в конце фразы блок уходит вверх со смазом.
// (2026-11-29 по просьбе Кирилла: убраны курсив-акцент с засечками, «впечатывание» букв,
// курсор, след прошлой строки и наезд — «текст большой, анимация странная, смена шрифта странная».)

const FONT = { family: "'Arial Narrow', Arial, sans-serif", weight: 400 };
const INK = "#141312";
const FLY = 0.22; // сек: последняя строка фразы уходит вверх
const JERK = 0.12; // сек: рывок со смазом на новом ряду
const LH = 1.14;

// Строка → ряды по ширине
const rowsOf = (l: Line, fs: number, maxW: number) => {
  const rows: number[][] = [[]];
  let w = 0;
  l.words.forEach((x, i) => {
    const ww = textWidth(bare(x.w).toLowerCase() + " ", FONT, fs);
    if (rows[rows.length - 1].length && w + ww > maxW) {
      rows.push([]);
      w = 0;
    }
    rows[rows.length - 1].push(i);
    w += ww;
  });
  return rows;
};

// Вертикальный смаз: свой SVG-фильтр (размытие только по высоте)
const Smear: React.FC<{ id: string; k: number }> = ({ id, k }) => (
  <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
    <filter id={id} x="-10%" y="-60%" width="120%" height="220%">
      <feGaussianBlur stdDeviation={`${(k * 0.12).toFixed(2)} ${k.toFixed(2)}`} />
    </filter>
  </svg>
);

const Block: React.FC<{ l: Line; rows: number[][]; t: number; fs: number }> = ({ l, rows, t, fs }) => (
  <div style={{ textAlign: "center", color: INK, fontFamily: FONT.family, fontWeight: FONT.weight, fontSize: fs, lineHeight: `${fs * LH}px` }}>
    {rows.map((r, ri) =>
      t >= l.words[r[0]].s - EARLY ? (
        <div key={ri} style={{ whiteSpace: "nowrap" }}>
          {r.map((i) => {
            const w = l.words[i];
            const chars = [...bare(w.w).toLowerCase()];
            const a = t - (w.s - EARLY);
            if (a < 0) return null;
            // буквы набираются за первую половину звучания слова — текст идёт в голос
            const per = Math.min(0.06, Math.max(0.018, (0.5 * (w.e - w.s)) / Math.max(1, chars.length)));
            return (
              <span key={w.k ?? i} data-k={w.k} style={{ color: w.kw?.color }}>
                {/* видны только напечатанные буквы — строка держится по центру, как в примере */}
                {chars.map((c, ci) => {
                  const b = a - ci * per;
                  return b < 0 ? null : (
                    <span key={ci} style={{ whiteSpace: "pre", opacity: k01(b, 0.04) }}>
                      {c}
                    </span>
                  );
                })}{a - chars.length * per >= 0 ? " " : null}
              </span>
            );
          })}
        </div>
      ) : null,
    )}
  </div>
);

export const PechatVideo: React.FC<{ lyrics: LyricsProps; duration: number; audioSrc: string | null; audioStart: number; beats?: number[] }> = ({
  lyrics,
  duration,
  audioSrc,
  audioStart,
}) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const fs = Math.min(W, H) * 0.058 * (lyrics.size ?? 1);
  const lines = React.useMemo(() => toLines(lyrics.words), [lyrics.words]);
  const { line, idx } = lineAt(lines, t);
  const dark = fadeDark(t, duration, lyrics.fadeIn ?? 0, lyrics.fadeOut ?? 0);
  let body: React.ReactNode = null;
  if (line) {
    const rows = rowsOf(line, fs, W * 0.6);
    const lh = fs * LH;
    const rowStart = rows.map((r) => line.words[r[0]].s - EARLY);
    const started = Math.max(1, rowStart.filter((s) => t >= s).length);
    const lastRowAt = rowStart[started - 1];
    const jerk = started > 1 ? clamp01(1 - (t - lastRowAt) / JERK) : 0;
    // уходит вверх, только если дальше пауза (иначе её место займёт следующая строка)
    const nextL = lines[idx + 1];
    const endsPhrase = !nextL || nextL.from - line.to > 0.3;
    const fly = endsPhrase ? clamp01((t - (line.to - FLY)) / FLY) : 0;
    const smear = fs * (0.25 * jerk + 0.8 * fly);
    // блок держится по центру: каждый новый ряд сдвигает его на полряда вверх
    const shift = -((started - 1) * lh) / 2 + jerk * lh * 0.3 - fly * H * 0.2;
    const id = `pech-sm-${idx}`;
    body = (
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        {smear > 0.3 && <Smear id={id} k={smear} />}
        <div
          style={{
            translate: `0 ${(shift + (rows.length - 1) * lh * 0.5).toFixed(1)}px`,
            filter: smear > 0.3 ? `url(#${id})` : undefined,
            opacity: 1 - fly,
          }}
        >
          <Block l={line} rows={rows} t={t} fs={fs} />
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: "#f4f2ec", overflow: "hidden" }}>
      {/* бумага: лёгкая неровность света и зерно */}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(255,255,255,0.6) 0%, rgba(0,0,0,0) 60%, rgba(60,45,30,0.08) 100%)" }} />
      <Grain W={W} H={H} frame={Math.floor(frame / 2)} opacity={0.08} freq={1.2} id="pech-grain" />
      {body}
      {dark > 0 && <AbsoluteFill style={{ background: "#000", opacity: dark }} />}
      <LyricsAudio src={audioSrc} start={audioStart} duration={duration} fadeOut={lyrics.fadeOut ?? 0} />
    </AbsoluteFill>
  );
};
