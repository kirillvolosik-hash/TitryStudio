import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { EARLY, Line, LyricsAudio, LyricsProps, beatPos, fadeDark, textWidth, toLines } from "./Lyrics";
import { useOff } from "./director";
import { bare, drift, handheld, k01, lineAt, rnd } from "./subkit";

// Подстиль «Титров» — «Экран» (референс TikTok @s.o_.l, PureSnow «Rock Bottom», media/substyles/6).
// Тёмная комната, лежит iPhone 16 боком (старый плеер Кирилл забраковал 2026-11-29), его экран — единственный свет (светит на всё вокруг).
// На экране «швейцарская» типографика: жирные узкие заглавные плотным блоком, ряды на всю ширину,
// каждое слово растянуто на свою ячейку. Новое слово сначала серое с шумом, через миг — яркое.
// Фон экрана меняется: чёрный / белый на каждой строке. Одиночное длинное слово — на весь экран,
// серое и зернистое (как «THE NOISE», «UNEMPLOYED»). Буквы с лёгким зерном. Камера чуть дышит.

const FONT = { family: "'Helvetica Neue', 'Arial Narrow', Impact, sans-serif", weight: 800 };
const GREY = 0.28; // сек: новое слово серое, потом загорается

// Ряды строки: по 2 слова (короткие — по 3), каждый ряд растянут на всю ширину экрана
const rowsOf = (l: Line) => {
  const rows: number[][] = [];
  let cur: number[] = [];
  l.words.forEach((w, i) => {
    const short = cur.every((j) => bare(l.words[j].w).length <= 4) && bare(w.w).length <= 4;
    if (cur.length >= (short ? 3 : 2)) {
      rows.push(cur);
      cur = [];
    }
    cur.push(i);
  });
  if (cur.length) rows.push(cur);
  return rows;
};

const Screen: React.FC<{ l: Line | null; idx: number; t: number; sw: number; sh: number; frame: number }> = ({ l, idx, t, sw, sh, frame }) => {
  const black = idx % 2 === 0;
  const ink = black ? "#f2f2f2" : "#0c0c0c";
  const grey = black ? "#7a7a7a" : "#9a9a9a";
  const bg = black ? "#060606" : "#f4f4f2";
  if (!l) return <AbsoluteFill style={{ background: bg }} />;
  const words = l.words.map((w) => bare(w.w).toUpperCase());
  // строка из 1–2 слов — на весь экран (как «THE NOISE»), каждое слово своим рядом, серое с зерном
  // строка из 1–2 слов — крупнее (как «THE NOISE»), каждое слово своим рядом, серое с зерном
  const solo = l.words.length <= 2;
  const rows = solo ? l.words.map((_, i) => [i]) : rowsOf(l);
  const pad = sw * 0.07;
  const padL = sw * 0.1; // слева шире — там «таблетка» камеры
  // высота ряда: обычная строка — как будто на экране 5 рядов, короткая — 3 (текст не на весь экран)
  const rowH = (sh - pad * 2) / Math.max(solo ? 3 : 4.5, rows.length);
  const fsz = rowH * 1.08;
  const NARROW = 0.84; // узкий плотный гротеск, как в примере
  const avail = sw - pad - padL;
  return (
    <AbsoluteFill style={{ background: bg, overflow: "hidden" }}>
      {rows.map((r, ri) => {
        const shown = r.filter((i) => t >= l.words[i].s - EARLY);
        if (!shown.length) return null;
        // слова ряда стоят как обычный текст, с пробелом между ними; не влезает — ряд чуть сжимается
        const ws = r.map((i) => (textWidth(words[i], FONT, 100) * fsz * NARROW) / 100);
        const gap = fsz * 0.24;
        const natural = ws.reduce((a, b) => a + b, 0) + gap * (r.length - 1);
        const k = Math.min(1, avail / natural);
        let x = 0;
        return (
          <div key={ri} style={{ position: "absolute", left: padL, top: pad + ri * rowH, height: rowH, width: avail }}>
            {r.map((i, j) => {
              const left = x;
              x += (ws[j] + gap) * k;
              const w = l.words[i];
              const a = t - (w.s - EARLY);
              if (a < 0) return null;
              const lit = solo ? 0 : k01(a - GREY, 0.08);
              return (
                <div
                  key={w.k ?? i}
                  data-k={w.k}
                  style={{
                    position: "absolute",
                    left,
                    top: -rowH * 0.08,
                    fontFamily: FONT.family,
                    fontWeight: FONT.weight,
                    fontSize: fsz,
                    lineHeight: 1,
                    whiteSpace: "nowrap",
                    transform: `scaleX(${(NARROW * k).toFixed(4)})`,
                    transformOrigin: "0 0",
                    color: lit >= 1 ? ink : grey,
                    filter: lit >= 1 ? "url(#ipod-grain-soft)" : "url(#ipod-grain)",
                  }}
                >
                  {words[i]}
                </div>
              );
            })}
          </div>
        );
      })}
      {/* зерно и полосы самого экрана */}
      <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.05) 0 1px, transparent 1px 3px)", pointerEvents: "none" }} />
      <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
        <filter id="ipod-grain">
          <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves={1} seed={frame % 37} result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.25" result="m" />
          <feComposite in="SourceGraphic" in2="m" operator="in" />
        </filter>
        <filter id="ipod-grain-soft">
          <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves={1} seed={frame % 37} result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.6 1.15" result="m" />
          <feComposite in="SourceGraphic" in2="m" operator="in" />
        </filter>
      </svg>
    </AbsoluteFill>
  );
};

export const IpodVideo: React.FC<{ lyrics: LyricsProps; duration: number; audioSrc: string | null; audioStart: number; beats?: number[] }> = ({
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
  const { line, idx, last } = lineAt(lines, t);
  const shown = line;
  const off = useOff();
  const screenIdx = line ? idx : Math.max(0, last);
  const black = screenIdx % 2 === 0;
  // устройство лежит боком: корпус и экран; ширина почти на весь кадр
  // iPhone 16 боком (147,6 × 71,6 мм): тонкая алюминиевая рамка, чёрное стекло, узкие рамки экрана
  const dw = Math.min(W * 0.98, H * 0.92);
  const dh = dw * 0.485;
  const R = dh * 0.16; // скругление корпуса
  const ft = dh * 0.016; // толщина рамки
  const bz = dh * 0.034; // чёрная рамка вокруг экрана
  const sw = dw - 2 * (ft + bz);
  const sh = dh - 2 * (ft + bz);
  const cam = handheld(t, W, H, 0.5);
  const bp = beats.length > 1 ? beatPos(t, beats) : 0;
  const kick = beats.length > 1 && bp >= 0 ? Math.exp(-(bp - Math.floor(bp)) * 9) : 0;
  const glow = black ? 0.22 : 0.85; // белый экран светит на комнату сильнее
  const blink = !off.has("blink") && line && t - line.from >= 0 && t - line.from < 0.08 ? 1 - (t - line.from) / 0.08 : 0;
  // раз в такт (4 доли) экран на миг выворачивается в негатив — как сбой подсветки, в бит
  const inv = !off.has("neg") && beats.length > 1 && bp >= 0 && Math.floor(bp) % 4 === 0 && bp - Math.floor(bp) < 0.07;
  // устройство лежит на кровати, снято сверху под углом: наклон плавно «дышит»
  const tiltX = off.has("tilt") ? 0 : 22 + 3 * drift(t * 0.5, 7);
  const tiltZ = off.has("tilt") ? 0 : -5 + 2 * drift(t * 0.4, 8);
  const dark = fadeDark(t, duration, lyrics.fadeIn ?? 0, lyrics.fadeOut ?? 0);
  // без рамки — только экран на весь кадр (фон экрана меняется так же: чёрный / белый)
  if (off.has("frame"))
    return (
      <AbsoluteFill style={{ background: black ? "#000" : "#fff", overflow: "hidden" }}>
        <AbsoluteFill style={{ filter: inv ? "invert(1)" : undefined }}>
          <Screen l={shown} idx={screenIdx} t={t} sw={W} sh={H} frame={frame} />
        </AbsoluteFill>
        {blink > 0 && <AbsoluteFill style={{ background: black ? "#ffffff" : "#000000", opacity: 0.8 * blink }} />}
        {dark > 0 && <AbsoluteFill style={{ background: "#000", opacity: dark }} />}
        <LyricsAudio src={audioSrc} start={audioStart} duration={duration} fadeOut={lyrics.fadeOut ?? 0} />
      </AbsoluteFill>
    );
  return (
    <AbsoluteFill style={{ background: "#050607", overflow: "hidden" }}>
      {/* ткань под устройством: мягкие складки, их видно только там, где светит экран */}
      <AbsoluteFill
        style={{
          background:
            "repeating-linear-gradient(118deg, rgba(255,255,255,0.035) 0px, rgba(0,0,0,0.05) 40px, rgba(255,255,255,0.02) 85px, rgba(0,0,0,0.06) 140px)",
          WebkitMaskImage: `radial-gradient(ellipse ${dw * 0.9}px ${dh * 2}px at 50% 55%, #000 0%, transparent 75%)`,
          maskImage: `radial-gradient(ellipse ${dw * 0.9}px ${dh * 2}px at 50% 55%, #000 0%, transparent 75%)`,
          opacity: 0.4 + 0.6 * glow,
        }}
      />
      {/* свет от экрана на поверхности и в комнате */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse ${dw * 0.75}px ${dh * 1.6}px at 50% 56%, rgba(190,200,215,${(0.32 * glow + 0.03 * kick).toFixed(3)}) 0%, rgba(80,90,105,${(0.14 * glow).toFixed(3)}) 45%, transparent 75%)`,
        }}
      />
      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          transform: `translate(${cam.x.toFixed(1)}px, ${cam.y.toFixed(1)}px) perspective(${(H * 1.4).toFixed(0)}px) rotateX(${tiltX.toFixed(2)}deg) rotateZ(${(tiltZ + cam.r * 0.6).toFixed(3)}deg)`,
        }}
      >
        {/* отражение экрана на столе и тень под устройством */}
        <div
          style={{
            position: "absolute",
            width: dw * 1.05,
            height: dh * 0.55,
            top: `calc(50% + ${dh * 0.42}px)`,
            borderRadius: "50%",
            background: `radial-gradient(ellipse at 50% 20%, rgba(${black ? "120,125,135" : "230,232,238"},${(0.28 * glow + 0.04).toFixed(3)}) 0%, transparent 70%)`,
            filter: `blur(${(dh * 0.08).toFixed(1)}px)`,
          }}
        />
        <div
          style={{
            position: "absolute",
            width: dw * 0.96,
            height: dh * 0.1,
            top: `calc(50% + ${dh * 0.47}px)`,
            borderRadius: "50%",
            background: "rgba(0,0,0,0.7)",
            filter: `blur(${(dh * 0.03).toFixed(1)}px)`,
          }}
        />
        {/* корпус: алюминиевая рамка, кнопки на гранях, чёрное стекло спереди */}
        <div
          style={{
            position: "relative",
            width: dw,
            height: dh,
            borderRadius: R,
            background: "linear-gradient(180deg, #5a5c61 0%, #2c2d31 18%, #1d1e21 60%, #3b3c41 100%)",
            boxShadow: `0 ${dh * 0.06}px ${dh * 0.18}px rgba(0,0,0,0.65), inset 0 ${dh * 0.004}px ${dh * 0.006}px rgba(255,255,255,0.35)`,
            filter: `brightness(${(0.6 + 0.5 * glow).toFixed(3)})`,
          }}
        >
          {/* кнопки: сверху — боковая и «Управление камерой», снизу — громкость и кнопка действия */}
          {[
            [0.2, 0.11, -1],
            [0.62, 0.07, -1],
            [0.16, 0.04, 1],
            [0.25, 0.075, 1],
            [0.345, 0.075, 1],
          ].map(([x, w, side]) => (
            <div
              key={`${x}${side}`}
              style={{
                position: "absolute",
                left: dw * x,
                ...(side < 0 ? { top: -dh * 0.009 } : { bottom: -dh * 0.009 }),
                width: dw * w,
                height: dh * 0.014,
                borderRadius: dh * 0.007,
                background: "linear-gradient(180deg, #55575c, #2a2b2f)",
              }}
            />
          ))}
          <div style={{ position: "absolute", inset: ft, borderRadius: R - ft, background: "#030303", boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.06)" }} />
        </div>
        {/* экран — сам светится, поверх корпуса */}
        <div
          style={{
            position: "absolute",
            width: sw,
            height: sh,
            borderRadius: R - ft - bz * 0.6,
            overflow: "hidden",
            boxShadow: `0 0 ${dh * 0.25}px rgba(220,225,235,${(0.35 * glow).toFixed(3)})`,
            filter: `brightness(${(0.97 + 0.05 * kick).toFixed(3)})`,
          }}
        >
          <AbsoluteFill style={{ filter: inv ? "invert(1)" : undefined }}>
            <Screen l={shown} idx={screenIdx} t={t} sw={sw} sh={sh} frame={frame} />
          </AbsoluteFill>
          {/* Dynamic Island — чёрная «таблетка» с камерой у короткой стороны экрана */}
          <div
            style={{
              position: "absolute",
              left: dh * 0.03,
              top: sh / 2 - dh * 0.125,
              width: dh * 0.068,
              height: dh * 0.25,
              borderRadius: dh * 0.034,
              background: "#000",
            }}
          >
            <div
              style={{
                position: "absolute",
                left: dh * 0.019,
                bottom: dh * 0.022,
                width: dh * 0.03,
                height: dh * 0.03,
                borderRadius: "50%",
                background: "radial-gradient(circle at 35% 35%, #2a3550 0%, #0a0c12 60%)",
              }}
            />
          </div>
          {/* видно пиксели экрана — тонкая сетка RGB */}
          <AbsoluteFill
            style={{
              background: "repeating-linear-gradient(90deg, rgba(255,0,0,0.05) 0 1px, rgba(0,255,0,0.05) 1px 2px, rgba(0,0,255,0.05) 2px 3px)",
              mixBlendMode: "multiply",
              pointerEvents: "none",
            }}
          />
          {/* смена строки — экран коротко моргает */}
          {blink > 0 && <AbsoluteFill style={{ background: black ? "#ffffff" : "#000000", opacity: 0.8 * blink }} />}
          {/* блик на стекле и тень рамки по краю экрана */}
          <AbsoluteFill
            style={{
              background: "linear-gradient(115deg, rgba(255,255,255,0) 30%, rgba(255,255,255,0.10) 42%, rgba(255,255,255,0.03) 50%, rgba(255,255,255,0) 58%)",
              boxShadow: `inset 0 0 ${dh * 0.03}px rgba(0,0,0,0.45)`,
              pointerEvents: "none",
            }}
          />
        </div>
      </AbsoluteFill>
      {/* пылинки медленно плывут в свете экрана */}
      {Array.from({ length: off.has("dust") ? 0 : 26 }, (_, i) => {
        const x = W * (0.15 + 0.7 * rnd(`ipd${i}x`)) + W * 0.03 * drift(t * 0.3, i);
        const y = H * (0.3 + 0.35 * rnd(`ipd${i}y`)) - ((t * H * 0.006 * (1 + rnd(`ipd${i}v`))) % (H * 0.3));
        const s = W * (0.002 + 0.004 * rnd(`ipd${i}s`));
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: s,
              height: s,
              borderRadius: "50%",
              background: "rgba(235,240,250,0.8)",
              filter: `blur(${(s * 0.4).toFixed(1)}px)`,
              opacity: (0.15 + 0.5 * glow) * (0.5 + 0.5 * Math.sin(t * 1.3 + i)),
            }}
          />
        );
      })}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse ${dw * 0.7}px ${dh * 0.9}px at 50% 50%, rgba(230,235,245,${(0.1 * glow + 0.03 * kick).toFixed(3)}) 0%, transparent 70%)`,
          mixBlendMode: "screen",
          pointerEvents: "none",
        }}
      />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 50%, transparent 40%, rgba(0,0,0,0.8) 100%)", pointerEvents: "none" }} />
      {dark > 0 && <AbsoluteFill style={{ background: "#000", opacity: dark }} />}
      <LyricsAudio src={audioSrc} start={audioStart} duration={duration} fadeOut={lyrics.fadeOut ?? 0} />
    </AbsoluteFill>
  );
};

