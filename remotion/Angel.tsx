import React from "react";
import { AbsoluteFill, Easing, Img, Sequence, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio, Video } from "@remotion/media";
import { Grain, clamp01, drift } from "./subkit";
import type { RatingProps } from "./Rating";

// «Оценка трека» → «Ангел-судья» (своя идея вместо копии @spikerates): трек «оценивает»
// каменный кладбищенский ангел. До дропа — холодная лунная ночь, ангел спит, по камню
// в бит ползут трещины, в глазах мелькает свет. На дропе цвет взрывается: кровавая луна,
// бирюзовые тени, глаза и трещины раскалены, ореол, лучи, искры; фон — нарезка в бит.
// Внизу — табличка на надгробии (обложка, название, вердикт) или «фонк-метр»
// (стрелочный прибор: mid → hard → evil → KIRXSHA), смотря какой вариант.
// Сетка 1080×1920, время до дропа растягивается под трек.

export type AngelInfo = { src: string; w: number; h: number; face: [number, number]; eyes: [number, number][]; eye: number };

const S = 1080;
const SOFT = Easing.bezier(0.16, 1, 0.3, 1);
const INOUT = Easing.bezier(0.65, 0, 0.35, 1);
const k = (t: number, a: number, d: number, e = SOFT) => interpolate(t, [a, a + d], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const SANS = "'Avenir Next', Avenir, 'Helvetica Neue', sans-serif";

// ---------- Цветокор: лунная ночь (g=0) → кровавая луна (g=1) ----------
// Картинка переводится в яркость, потом яркость раскрашивается по трём точкам: тени / середина / света
const NIGHT = { r: [0.01, 0.07, 0.3, 0.82], g: [0.02, 0.11, 0.38, 0.9], b: [0.05, 0.2, 0.53, 1.0] };
// тени бирюзовые, середина малиновая, света тёплые — «кровавая луна»
const BLOOD = { r: [0.0, 0.3, 0.82, 1.0], g: [0.11, 0.06, 0.1, 0.86], b: [0.15, 0.1, 0.12, 0.76] };
const Grade: React.FC<{ id: string; g: number; lift?: number }> = ({ id, g, lift = 0 }) => {
  const tv = (a: number[], b: number[]) => a.map((x, i) => Math.min(1, lerp(x, b[i], g) + lift * (i === 0 ? 0.04 : 0))).map((x) => x.toFixed(3)).join(" ");
  return (
    <svg width={0} height={0} style={{ position: "absolute" }}>
      <filter id={id} colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values="0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0 0 0 1 0" />
        <feComponentTransfer>
          <feFuncR type="table" tableValues={tv(NIGHT.r, BLOOD.r)} />
          <feFuncG type="table" tableValues={tv(NIGHT.g, BLOOD.g)} />
          <feFuncB type="table" tableValues={tv(NIGHT.b, BLOOD.b)} />
        </feComponentTransfer>
      </filter>
    </svg>
  );
};

// ---------- Трещины: ломаные от нескольких точек статуи, с ветками ----------
type Crack = { pts: [number, number][]; at: number; w: number };
const makeCracks = (W: number, H: number, times: number[]): Crack[] => {
  const starts: [number, number, number][] = [
    [0.52, 0.115, 1.2], // щека
    [0.47, 0.035, 2.4], // лоб
    [0.44, 0.24, 0.6], // грудь
    [0.22, 0.3, 1.9], // крыло
    [0.63, 0.2, -0.3], // рука
    [0.5, 0.45, 1.4], // складки
    [0.3, 0.55, 2.0], // крыло ниже
    [0.58, 0.33, 0.9],
  ];
  const out: Crack[] = [];
  starts.forEach(([x, y, a0], i) => {
    const at = times[Math.min(times.length - 1, i)] ?? 0;
    let px = x * W, py = y * H, a = a0;
    const pts: [number, number][] = [[px, py]];
    const steps = 6 + Math.floor(random(`cs${i}`) * 5);
    for (let s = 0; s < steps; s++) {
      a += (random(`ca${i}-${s}`) - 0.5) * 1.3;
      const len = W * (0.02 + random(`cl${i}-${s}`) * 0.035);
      px += Math.cos(a) * len;
      py += Math.sin(a) * len;
      pts.push([px, py]);
      // ветка
      if (s === 2 || s === 4) {
        let bx = px, by = py, ba = a + (random(`cb${i}-${s}`) > 0.5 ? 0.9 : -0.9);
        const bp: [number, number][] = [[bx, by]];
        for (let q = 0; q < 3; q++) {
          ba += (random(`cq${i}-${s}-${q}`) - 0.5);
          const l = W * (0.012 + random(`cr${i}-${s}-${q}`) * 0.02);
          bx += Math.cos(ba) * l;
          by += Math.sin(ba) * l;
          bp.push([bx, by]);
        }
        out.push({ pts: bp, at: at + 0.12, w: 0.6 });
      }
    }
    out.push({ pts, at, w: 1 });
  });
  return out;
};

// ---------- Частицы: пылинки в лунном свете / искры после дропа ----------
const Motes: React.FC<{ t: number; n: number; ember: number; H: number }> = ({ t, n, ember, H }) => (
  <>
    {Array.from({ length: n }, (_, i) => {
      const sp = 0.4 + random(`ms${i}`) * 0.8;
      const x0 = random(`mx${i}`) * S;
      const rise = ember > 0.5 ? 140 * sp : 18 * sp; // искры летят вверх, пыль еле плывёт
      const y = ((random(`my${i}`) * H - t * rise) % H + H) % H;
      const x = x0 + Math.sin(t * 0.6 * sp + i) * 30;
      const r = (ember > 0.5 ? 2.5 : 2) + random(`mr${i}`) * (ember > 0.5 ? 4 : 3);
      const tw = 0.5 + 0.5 * Math.sin(t * 3 * sp + i * 1.7);
      const col = ember > 0.5 ? `rgba(255,${Math.round(90 + 80 * random(`mc${i}`))},60,${(0.55 + 0.45 * tw).toFixed(2)})` : `rgba(200,220,255,${(0.15 + 0.3 * tw).toFixed(2)})`;
      return <div key={i} style={{ position: "absolute", left: x, top: y, width: r * 2, height: r * 2, borderRadius: "50%", background: col, boxShadow: `0 0 ${r * 4}px ${col}`, filter: `blur(${ember > 0.5 ? 0.3 : 1.2}px)` }} />;
    })}
  </>
);

const BgVideo: React.FC<{ src: string; style?: React.CSSProperties; trim?: number }> = ({ src, style, trim = 0 }) => {
  const { fps } = useVideoConfig();
  return <Video src={src} muted loop trimBefore={Math.round(trim * fps)} objectFit="cover" style={{ width: "100%", height: "100%", ...style }} />;
};

// Мягкое появление слов (как в «Оценке трека»): из размытия и чуть снизу, ширина строки не меняется
const softStyle = (t: number, at: number, d = 0.6): React.CSSProperties => {
  const p = k(t, at, d);
  return { display: "inline-block", opacity: p, filter: p < 0.99 ? `blur(${((1 - p) * 12).toFixed(1)}px)` : undefined, transform: `translateY(${((1 - p) * 22).toFixed(1)}px)` };
};
const Words: React.FC<{ text: string; t: number; t0: number; gap: number; d?: number }> = ({ text, t, t0, gap, d }) => (
  <>
    {text.split(/\s+/).filter(Boolean).map((w, i, a) => (
      <React.Fragment key={i}>
        <span style={softStyle(t, t0 + i * gap, d)}>{w}</span>
        {i < a.length - 1 ? " " : ""}
      </React.Fragment>
    ))}
  </>
);

// ---------- Фонк-метр: стрелочный прибор со шкалой словами ----------
const Meter: React.FC<{ t: number; D: number; value: number; scale: string[]; cover: string | null; title: string; sub: string; hot: number; lamp: number; crack: number; beat: number; font: string }> = ({
  t, value, scale, cover, title, sub, hot, lamp, crack, beat, font,
}) => {
  const w = 900, h = 440;
  const cx = w / 2, cy = 400, R = 300;
  const A0 = -58, A1 = 58; // градусы шкалы
  const ang = lerp(A0, A1, value);
  const pt = (a: number, r: number) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
  const ticks = Array.from({ length: 25 }, (_, i) => lerp(A0, A1, i / 24));
  const redFrom = lerp(A0, A1, 0.75);
  const [nx, ny] = pt(ang, R - 10);
  return (
    <div style={{ position: "absolute", left: (S - w) / 2, top: 1390, width: w, height: h }}>
      {/* корпус */}
      <div style={{ position: "absolute", inset: 0, borderRadius: 34, background: "linear-gradient(170deg, #2a2a2e, #0c0c0e)", boxShadow: `0 30px 80px rgba(0,0,0,0.7), 0 0 ${60 * hot}px rgba(255,40,30,${(0.35 * hot).toFixed(2)}), inset 0 1px 0 rgba(255,255,255,0.12)` }} />
      {/* шкала */}
      <div style={{ position: "absolute", left: 26, top: 26, right: 26, bottom: 74, borderRadius: 18, overflow: "hidden", background: `radial-gradient(ellipse at 50% 100%, rgb(${Math.round(lerp(214, 255, hot))},${Math.round(lerp(220, 196, hot))},${Math.round(lerp(212, 170, hot))}), rgb(${Math.round(lerp(150, 190, hot))},${Math.round(lerp(158, 90, hot))},${Math.round(lerp(160, 70, hot))}))`, boxShadow: "inset 0 6px 24px rgba(0,0,0,0.55)" }}>
        <svg width={w - 52} height={h - 100} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
          <g transform="translate(-26 -26)">
            <path d={`M ${pt(redFrom, R).join(" ")} A ${R} ${R} 0 0 1 ${pt(A1, R).join(" ")}`} stroke="#c0141b" strokeWidth={14} fill="none" />
            <path d={`M ${pt(A0, R).join(" ")} A ${R} ${R} 0 0 1 ${pt(A1, R).join(" ")}`} stroke="#1b1b1b" strokeWidth={2.5} fill="none" />
            {ticks.map((a, i) => {
              const [x1, y1] = pt(a, R + 4);
              const [x2, y2] = pt(a, R + (i % 6 === 0 ? 34 : 18));
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={a >= redFrom ? "#c0141b" : "#1b1b1b"} strokeWidth={i % 6 === 0 ? 4 : 2} />;
            })}
            {scale.slice(0, 4).map((s, i) => {
              const a = lerp(A0, A1, [0.08, 0.36, 0.64, 0.93][i]);
              const [x, y] = pt(a, R + 66);
              return (
                <text key={i} x={x} y={y} textAnchor="middle" transform={`rotate(${a} ${x} ${y})`} style={{ fontFamily: i === 3 ? font : SANS, fontStyle: i === 3 ? "italic" : "normal", fontWeight: i === 3 ? 700 : 600, fontSize: i === 3 ? 40 : 30, letterSpacing: i === 3 ? 0 : 3 }} fill={i === 3 ? "#b00d15" : "#1b1b1b"}>
                  {i === 3 ? s : s.toUpperCase()}
                </text>
              );
            })}
            <text x={cx} y={cy - 110} textAnchor="middle" style={{ fontFamily: SANS, fontWeight: 700, fontSize: 22, letterSpacing: 8 }} fill="rgba(0,0,0,0.55)">
              PHONK METER
            </text>
            {/* стрелка */}
            <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#111" strokeWidth={6} strokeLinecap="round" style={{ filter: "drop-shadow(4px 6px 3px rgba(0,0,0,0.35))" }} />
            <line x1={lerp(cx, nx, 0.82)} y1={lerp(cy, ny, 0.82)} x2={nx} y2={ny} stroke="#d0141c" strokeWidth={6} strokeLinecap="round" />
            <circle cx={cx} cy={cy} r={22} fill="#151515" />
            {/* трещины стекла от удара стрелки */}
            {crack > 0 && (
              <g stroke="rgba(255,255,255,0.85)" strokeWidth={2} fill="none" opacity={crack}>
                {Array.from({ length: 9 }, (_, i) => {
                  const [sx, sy] = pt(A1 - 3, R - 20);
                  let x = sx, y = sy, a = (i / 9) * Math.PI * 2;
                  let d = `M${x} ${y}`;
                  for (let s = 0; s < 4; s++) {
                    a += (random(`mg${i}-${s}`) - 0.5) * 0.8;
                    const l = (30 + random(`ml${i}-${s}`) * 70) * crack;
                    x += Math.cos(a) * l;
                    y += Math.sin(a) * l;
                    d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
                  }
                  return <path key={i} d={d} />;
                })}
              </g>
            )}
          </g>
        </svg>
        {/* блик стекла */}
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(160deg, rgba(255,255,255,0.35), transparent 38%, transparent 70%, rgba(255,255,255,0.08))" }} />
      </div>
      {/* лампа */}
      <div style={{ position: "absolute", right: 46, top: 46, width: 46, height: 46, borderRadius: "50%", background: lamp > 0.05 ? `radial-gradient(circle at 40% 35%, #fff2e8, #ff2a1f 45%, #7a0005)` : "radial-gradient(circle at 40% 35%, #6a3a3a, #2a0a0a)", boxShadow: lamp > 0.05 ? `0 0 ${30 + 30 * beat}px rgba(255,40,30,${(0.6 * lamp + 0.3 * beat).toFixed(2)})` : "inset 0 2px 6px rgba(0,0,0,0.6)", opacity: 0.9 + 0.1 * lamp }} />
      {/* наклейка-обложка */}
      {cover && (
        <div style={{ position: "absolute", left: -18, top: -46, padding: 8, background: "#f1efe9", transform: "rotate(-7deg)", boxShadow: "0 10px 26px rgba(0,0,0,0.55)" }}>
          <Img src={cover} style={{ width: 150, height: 150, objectFit: "cover", display: "block" }} />
        </div>
      )}
      {/* название на корпусе */}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 18, textAlign: "center", fontFamily: SANS, color: "rgba(235,235,240,0.85)", fontSize: 24, letterSpacing: 6, fontWeight: 600 }}>
        {title.toUpperCase()} <span style={{ opacity: 0.5 }}>·</span> {sub.toUpperCase()}
      </div>
    </div>
  );
};

export const AngelVideo: React.FC<{ r: RatingProps; duration: number; audioSrc: string | null; audioStart: number }> = ({ r, duration, audioSrc, audioStart }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const z = W / S;
  const HH = H / z;
  const D = r.drop;
  const pk = D / 6.95;
  const pre = (x: number) => x * pk;
  const A = (x: number) => D + x;
  const meter = r.variant === "meter";
  const font = r.font || "Didot, 'Bodoni 72', serif";
  const ang: AngelInfo | null = r.angel ?? null;
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, "");

  // ---------- Время и ритм ----------
  const after = t >= D;
  const beats = r.beats;
  let lastBeat = -9;
  for (const b of beats) if (b <= t) lastBeat = b;
  const sinceBeat = t - lastBeat;
  const beatK = Math.pow(1 - clamp01(sinceBeat / 0.3), 2);
  // трещины ползут на последних 6 долях перед дропом
  const preBeats = beats.filter((b) => b < D - 0.05).slice(-6);
  const crackBeat = preBeats.length && t >= preBeats[0] && t < D ? beatK : 0;
  const g = k(t, D - 0.02, 0.18, Easing.linear); // цвет: ночь → кровь
  const flash = after ? Math.pow(1 - clamp01((t - D) / 0.45), 2) : 0;
  const wake = k(t, D, 0.35); // глаза, ореол, свечение трещин
  const outro = k(t, A(5.95), 0.4, INOUT);

  // ---------- Камера: медленный наезд, на трещинах лёгкий толчок, на дропе удар к лицу ----------
  const faceX = 540, faceY = 450;
  const push = 1 + 0.06 * clamp01(t / D);
  const dropZoom = after ? 0.22 * Math.pow(1 - clamp01((t - D) / 0.7), 3) : 0;
  const beatZoom = after ? 0.018 * beatK : 0;
  const shake = crackBeat * 7 + flash * 14;
  const camX = Math.sin(t * 41) * shake + drift(t * 0.5, 4) * 6;
  const camY = Math.cos(t * 37) * shake + drift(t * 0.5, 7) * 5;
  const cam = `translate(${camX.toFixed(1)}px, ${camY.toFixed(1)}px) scale(${(push + dropZoom + beatZoom).toFixed(4)})`;

  // ---------- Статуя ----------
  const Hs = 2000;
  const Ws = ang ? (Hs * ang.w) / ang.h : 1200;
  const sl = faceX - (ang ? ang.face[0] : 0.5) * Ws;
  const st = 285;
  const eyes = ang ? ang.eyes.map(([x, y]) => [sl + x * Ws, st + y * Hs]) : [];
  const eyeR = ang ? ang.eye * Ws : 30;
  const crackTimes = [...preBeats, D].slice(0, 8);
  const cracks = React.useMemo(() => makeCracks(Ws, Hs, crackTimes), [Ws, crackTimes.join(",")]);

  // ---------- Фон ----------
  const cutNow = r.cuts.find((c) => t >= c.from && t < c.to);
  const sinceCut = cutNow ? t - cutNow.from : 9;
  const punch = after ? 1 - k(sinceCut, 0, 0.3) : 0;

  // глаза перед дропом «почти просыпаются»: мерцают на трещинах
  const glimmer = Math.max(crackBeat * 0.45 * clamp01((t - (D - 3)) / 3), 0);
  const eyeGlow = Math.max(wake, glimmer);

  // ---------- Тексты ----------
  const hook = r.hook.trim();
  const hw = hook.split(/\s+/);
  const cut2 = Math.ceil(hw.length * 0.55);
  const hook1 = hw.slice(0, cut2).join(" ");
  const hook2 = hw.slice(cut2).join(" ");
  const hookOut = k(t, pre(3.6), 0.7, INOUT);
  const waitIn = preBeats.length ? preBeats[Math.max(0, preBeats.length - 3)] : D - 1.5;
  const waitOut = k(t, D - 0.1, 0.15);
  const scaleWords = (r.scale || "mid, hard, evil, KIRXSHA").split(",").map((x) => x.trim()).filter(Boolean);

  // фонк-метр: стрелка ходит по громкости, до дропа застревает на «mid–hard», на дропе бьёт в край
  const waveAt = (x: number) => {
    const w = r.wave ?? [];
    if (!w.length) return 0.3;
    const i = clamp01(x / duration) * (w.length - 1);
    const a = Math.floor(i);
    return lerp(w[a], w[Math.min(w.length - 1, a + 1)], i - a);
  };
  const preVal = 0.1 + 0.22 * waveAt(t) + 0.12 * clamp01((t - (D - 3)) / 3) + 0.05 * crackBeat + 0.012 * Math.sin(t * 23);
  const slam = after ? 1 + 0.05 * Math.sin((t - D) * 26) * Math.exp(-(t - D) * 5) : 0;
  const pinned = 0.97 + 0.03 * beatK + 0.006 * Math.sin(t * 31);
  const mVal = after ? Math.min(1.03, (t - D < 0.12 ? lerp(preVal, 1.03, (t - D) / 0.12) : pinned * slam)) : preVal;

  const ctaAt = A(3.0);
  const textGlow = after ? "rgba(255,70,50,0.55)" : "rgba(190,210,255,0.45)";
  const sub = [r.artist, r.version].filter(Boolean).join(" · ");

  return (
    <AbsoluteFill style={{ background: "#000", overflow: "hidden" }}>
      <Grade id={`ag-${uid}`} g={g} />
      <div style={{ position: "absolute", left: 0, top: 0, width: S, height: HH, transform: `scale(${z})`, transformOrigin: "0 0" }}>
        {/* ===== сцена в цветокоре ===== */}
        <div style={{ position: "absolute", inset: 0, filter: `url(#ag-${uid})`, transform: cam, transformOrigin: `${faceX}px ${faceY}px` }}>
          {/* фон до дропа: туман/дым */}
          <div style={{ position: "absolute", inset: -60, opacity: after ? 0 : 1 }}>
            {r.before && <BgVideo src={r.before} style={{ filter: "brightness(0.5) contrast(1.15) blur(4px)" }} />}
          </div>
          {/* фон после дропа: нарезка в бит */}
          <div style={{ position: "absolute", inset: -60, transform: `scale(${1 + 0.1 * punch})`, filter: `blur(${(2 + 8 * punch).toFixed(1)}px) brightness(0.55) contrast(1.2)` }}>
            {r.cuts.map((c, i) => (
              <Sequence key={i} from={Math.round(c.from * fps)} durationInFrames={Math.max(1, Math.round((c.to - c.from) * fps))} premountFor={fps}>
                <AbsoluteFill>
                  <BgVideo src={c.src} trim={c.trim ?? 0} />
                </AbsoluteFill>
              </Sequence>
            ))}
          </div>
          {/* луна за головой */}
          <div style={{ position: "absolute", left: faceX - 420, top: faceY - 480, width: 840, height: 840, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.55) 34%, rgba(255,255,255,0.12) 55%, transparent 70%)", opacity: after ? 0.55 + 0.25 * beatK : 0.7 }} />
          {/* статуя */}
          {ang && (
            <div style={{ position: "absolute", left: sl, top: st, width: Ws, height: Hs }}>
              <Img src={ang.src} style={{ width: "100%", height: "100%", filter: `contrast(1.15) brightness(${(0.95 + 0.25 * flash).toFixed(2)})` }} />
              {/* тени по краям камня — объём */}
              <div style={{ position: "absolute", inset: 0, WebkitMaskImage: `url(${ang.src})`, WebkitMaskSize: "100% 100%", background: "radial-gradient(ellipse at 52% 12%, transparent 22%, rgba(0,0,0,0.55) 75%)" }} />
              {/* трещины (тёмные), только по камню */}
              <svg width={Ws} height={Hs} style={{ position: "absolute", inset: 0, WebkitMaskImage: `url(${ang.src})`, WebkitMaskSize: "100% 100%" }}>
                {cracks.map((c, i) => {
                  const p = k(t, c.at, 0.35);
                  if (p <= 0) return null;
                  const d = "M" + c.pts.map((q) => q.map((v) => v.toFixed(1)).join(" ")).join(" L");
                  return <path key={i} d={d} stroke="rgba(10,10,14,0.92)" strokeWidth={5 * c.w} fill="none" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={`${p} 1`} />;
                })}
              </svg>
            </div>
          )}
          {/* туман спереди */}
          <div style={{ position: "absolute", left: -100, right: -100, bottom: -80, height: 700, background: "linear-gradient(transparent, rgba(255,255,255,0.18) 60%, rgba(255,255,255,0.28))", filter: "blur(30px)", transform: `translateX(${(drift(t * 0.3, 9) * 40).toFixed(1)}px)` }} />
        </div>

        {/* ===== свет поверх цветокора (свой цвет) ===== */}
        {/* лучи из-за головы */}
        {wake > 0 && (
          <div style={{ position: "absolute", left: faceX - 900, top: faceY - 900, width: 1800, height: 1800, borderRadius: "50%", background: "repeating-conic-gradient(from 0deg, rgba(255,60,40,0.22) 0deg 4deg, transparent 4deg 14deg)", WebkitMaskImage: "radial-gradient(circle, black 10%, transparent 60%)", transform: `rotate(${(t * 6).toFixed(1)}deg)`, opacity: wake * (1 - outro) * (0.6 + 0.4 * beatK), mixBlendMode: "screen", filter: "blur(6px)" }} />
        )}
        {/* ореол */}
        {wake > 0 && (
          <div style={{ position: "absolute", left: faceX - 240, top: faceY - 275, width: 480, height: 150, borderRadius: "50%", border: "7px solid rgba(255,140,110,0.95)", boxShadow: `0 0 40px rgba(255,40,30,0.9), inset 0 0 30px rgba(255,40,30,0.8)`, transform: `perspective(600px) rotateX(62deg) scale(${(0.6 + 0.4 * wake + 0.04 * beatK).toFixed(3)})`, opacity: wake * (1 - outro) }} />
        )}
        {/* раскалённые трещины */}
        {ang && wake > 0 && (
          <svg width={Ws} height={Hs} style={{ position: "absolute", left: sl, top: st, transform: cam, transformOrigin: `${faceX - sl}px ${faceY - st}px`, WebkitMaskImage: `url(${ang.src})`, WebkitMaskSize: "100% 100%", mixBlendMode: "screen", opacity: (0.75 + 0.25 * beatK) * (1 - outro * 0.5) }}>
            {cracks.map((c, i) => {
              const d = "M" + c.pts.map((q) => q.map((v) => v.toFixed(1)).join(" ")).join(" L");
              const p = Math.min(1, wake * 1.4);
              return (
                <g key={i}>
                  <path d={d} stroke="rgba(255,50,30,0.55)" strokeWidth={16 * c.w} fill="none" strokeLinecap="round" style={{ filter: "blur(6px)" }} pathLength={1} strokeDasharray={`${p} 1`} />
                  <path d={d} stroke="rgba(255,220,180,0.95)" strokeWidth={3 * c.w} fill="none" strokeLinecap="round" pathLength={1} strokeDasharray={`${p} 1`} />
                </g>
              );
            })}
          </svg>
        )}
        {/* глаза */}
        {eyeGlow > 0.01 &&
          eyes.map(([x, y], i) => {
            const cx = faceX + (x - faceX) * (push + dropZoom + beatZoom) + camX;
            const cy = faceY + (y - faceY) * (push + dropZoom + beatZoom) + camY;
            const s = (push + dropZoom + beatZoom) * eyeR;
            return (
              <React.Fragment key={i}>
                <div style={{ position: "absolute", left: cx - s * 3, top: cy - s * 3, width: s * 6, height: s * 6, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,250,240,1) 0%, rgba(255,90,60,0.95) 18%, rgba(255,20,20,0.35) 45%, transparent 70%)", opacity: eyeGlow, mixBlendMode: "screen" }} />
                {/* вспышка-полоса как у объектива */}
                <div style={{ position: "absolute", left: cx - s * 11, top: cy - s * 0.35, width: s * 22, height: s * 0.7, borderRadius: s, background: "linear-gradient(90deg, transparent, rgba(255,80,60,0.6), rgba(255,240,230,0.95), rgba(255,80,60,0.6), transparent)", opacity: eyeGlow * (wake > 0 ? 0.55 + 0.45 * beatK : 0.5), mixBlendMode: "screen", filter: "blur(2px)" }} />
              </React.Fragment>
            );
          })}
        {/* ударная волна из глаз на дропе */}
        {after && t - D < 0.8 && (
          <svg width={S} height={HH} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
            <circle cx={faceX} cy={faceY} r={40 + Math.pow((t - D) / 0.8, 0.6) * 1100} fill="none" stroke="rgba(255,200,180,0.9)" strokeWidth={5 * (1 - (t - D) / 0.8) + 1} style={{ filter: "drop-shadow(0 0 10px rgba(255,60,40,0.9))" }} opacity={1 - (t - D) / 0.8} />
          </svg>
        )}
        {/* частицы */}
        <div style={{ position: "absolute", inset: 0, opacity: 1 - outro * 0.6 }}>
          <Motes t={t} n={after ? 44 : 26} ember={after ? 1 : 0} H={HH} />
        </div>

        {/* ===== тексты ===== */}
        {/* до дропа: «the angel doesn't wake up / for mid tracks» */}
        {hookOut < 1 && (
          <div style={{ position: "absolute", left: 0, width: S, top: 120, textAlign: "center", color: "white", fontFamily: font, fontSize: 78, lineHeight: 1.08, opacity: 1 - hookOut, filter: `blur(${(hookOut * 10).toFixed(1)}px) drop-shadow(0 0 18px ${textGlow})` }}>
            <div><Words text={hook1} t={t} t0={pre(0.3)} gap={pre(0.17)} /></div>
            <div style={{ fontStyle: "italic" }}><Words text={hook2} t={t} t0={pre(0.3) + cut2 * pre(0.17) + 0.1} gap={pre(0.17)} /></div>
          </div>
        )}
        {/* перед дропом: «wait.» */}
        {r.wait && t > waitIn - 0.05 && waitOut < 1 && (
          <div style={{ position: "absolute", left: 0, width: S, top: 175, textAlign: "center", color: "white", fontFamily: font, fontStyle: "italic", fontSize: 70, opacity: 1 - waitOut, filter: `drop-shadow(0 0 16px ${textGlow})` }}>
            <Words text={r.wait} t={t} t0={waitIn} gap={0.2} d={0.5} />
          </div>
        )}
        {/* после дропа: «it woke up.» */}
        {after && outro < 1 && (
          <div style={{ position: "absolute", left: 0, width: S, top: 52, textAlign: "center", color: "#fff4ef", fontFamily: font, fontSize: 92, fontStyle: "italic", opacity: 1 - outro, filter: `blur(${(outro * 10).toFixed(1)}px) drop-shadow(0 0 22px rgba(255,50,40,0.8))` }}>
            <Words text={r.awake ?? "it woke up."} t={t} t0={A(0.45)} gap={0.16} d={0.55} />
          </div>
        )}

        {/* ===== низ: табличка на надгробии или фонк-метр ===== */}
        {!meter ? (
          <div style={{ position: "absolute", left: 90, width: 900, top: 1470, height: 330, borderRadius: 10, background: `linear-gradient(170deg, rgb(${Math.round(lerp(58, 62, g))},${Math.round(lerp(62, 40, g))},${Math.round(lerp(72, 40, g))}), rgb(${Math.round(lerp(22, 26, g))},${Math.round(lerp(24, 12, g))},${Math.round(lerp(30, 14, g))}))`, boxShadow: `0 30px 80px rgba(0,0,0,0.75), inset 0 2px 0 rgba(255,255,255,0.14), inset 0 -3px 0 rgba(0,0,0,0.5), 0 0 ${(70 * wake).toFixed(0)}px rgba(255,40,30,${(0.35 * wake * (0.7 + 0.3 * beatK)).toFixed(2)})`, opacity: k(t, pre(0.9), 0.9) * (1 - outro * 0.0), transform: `translateY(${((1 - k(t, pre(0.9), 0.9)) * 40).toFixed(1)}px)` }}>
            <div style={{ position: "absolute", inset: 14, border: "2px solid rgba(255,255,255,0.12)", borderRadius: 6 }} />
            {r.cover && <Img src={r.cover} style={{ position: "absolute", left: 40, top: 40, width: 250, height: 250, objectFit: "cover", borderRadius: 4, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.5), 0 6px 20px rgba(0,0,0,0.6)", filter: `saturate(${lerp(0.25, 1, g).toFixed(2)})` }} />}
            <div style={{ position: "absolute", left: 330, right: 40, top: 52 }}>
              <div style={{ fontFamily: font, fontSize: 66, letterSpacing: "0.1em", color: after ? "rgba(255,226,214,0.95)" : "rgba(214,222,236,0.9)", textShadow: `0 -2px 0 rgba(0,0,0,0.75), 0 1px 0 rgba(255,255,255,0.18)${after ? ", 0 0 20px rgba(255,60,40,0.6)" : ""}`, whiteSpace: "nowrap", overflow: "hidden" }}>{r.title}</div>
              <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 22, letterSpacing: "0.32em", color: "rgba(230,230,240,0.7)", marginTop: 10, whiteSpace: "nowrap" }}>{sub.toUpperCase()}</div>
              <div style={{ height: 2, background: "rgba(255,255,255,0.12)", margin: "30px 0 22px" }} />
              {/* вердикт высекается светом после дропа */}
              <div style={{ position: "relative", fontFamily: SANS, fontSize: 22, letterSpacing: "0.34em", color: "rgba(230,230,240,0.5)" }}>
                VERDICT
                <span
                  style={{
                    position: "absolute",
                    left: 160,
                    top: -18,
                    fontFamily: font,
                    fontStyle: "italic",
                    fontSize: 58,
                    letterSpacing: "0.04em",
                    color: "#ffd9cc",
                    textShadow: "0 0 18px rgba(255,50,40,0.95), 0 0 40px rgba(255,30,20,0.6)",
                    clipPath: `inset(0 ${(100 - 100 * k(t, A(1.6), 0.9, INOUT)).toFixed(1)}% 0 0)`,
                    whiteSpace: "nowrap",
                  }}
                >
                  {r.verdict ?? "awake"}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div style={{ opacity: k(t, pre(0.9), 0.9), transform: `translateY(${((1 - k(t, pre(0.9), 0.9)) * 40).toFixed(1)}px)` }}>
            <Meter t={t} D={D} value={mVal} scale={scaleWords} cover={r.cover} title={r.title} sub={sub} hot={wake} lamp={wake} crack={k(t, D + 0.04, 0.25)} beat={beatK} font={font} />
          </div>
        )}

        {/* призыв: над табличкой */}
        {t > ctaAt && (
          <div style={{ position: "absolute", left: 0, width: S, top: meter ? 1225 : 1300, textAlign: "center", color: "white" }}>
            <div style={{ fontFamily: font, fontStyle: "italic", fontSize: 64, filter: "drop-shadow(0 0 14px rgba(255,60,40,0.7))" }}>
              <Words text={r.cta} t={t} t0={ctaAt} gap={0.11} d={0.55} />
            </div>
            {r.cta2 && (
              <div style={{ marginTop: 8, fontFamily: SANS, fontSize: 24, letterSpacing: "0.3em", opacity: 0.8 * k(t, ctaAt + 0.8, 0.6) }}>{r.cta2.toUpperCase()}</div>
            )}
          </div>
        )}
      </div>

      {/* вспышка дропа — глянцевая, из глаз */}
      {flash > 0.01 && <AbsoluteFill style={{ background: `radial-gradient(circle at 50% ${((faceY / HH) * 100).toFixed(1)}%, rgba(255,245,240,${flash.toFixed(2)}), rgba(255,60,40,${(flash * 0.5).toFixed(2)}) 40%, transparent 80%)`, mixBlendMode: "screen" }} />}
      {/* плёнка: зерно, виньетка */}
      <Grain W={W} H={H} frame={frame} opacity={0.16} id={`ag-grain-${uid}`} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 40%, transparent 45%, rgba(0,0,0,0.75) 100%)", pointerEvents: "none" }} />
      <AbsoluteFill style={{ background: "black", opacity: Math.max(1 - k(t, 0, 0.4, Easing.linear), k(t, duration - 0.4, 0.4, Easing.linear)), pointerEvents: "none" }} />
      {audioSrc ? (
        <Audio src={audioSrc} trimBefore={Math.round(audioStart * fps)} volume={(f) => Math.min(1, f / (0.2 * fps)) * (1 - clamp01((f / fps - (duration - 0.4)) / 0.4))} />
      ) : null}
    </AbsoluteFill>
  );
};
