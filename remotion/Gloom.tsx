import React from "react";
import { random } from "remotion";

// Мрачные «видео» на фоне «Силуэта» (как в референсе @belery_official — еле видны, но дают вайб).
// Своих стоковых видео в программе нет, поэтому сцены рисуются здесь и двигаются от времени ролика:
// лес из голых деревьев в тумане, дождь под фонарём, свет сквозь жалюзи, огни ночной дороги.
// Своё видео из «Клипов» (кроме того, что стало фигурой) встаёт вместо них.

export type GloomKind = "forest" | "rain" | "blinds" | "lights";
export const GLOOMS: GloomKind[] = ["forest", "rain", "blinds", "lights"];

const rr = (k: string) => random(`gloom-${k}`);

// ---- лес в тумане: три слоя деревьев, камера медленно плывёт вбок ----
type Seg = { x1: number; y1: number; x2: number; y2: number; w: number };
const treeSegs = (seed: string, x: number, base: number, h: number, w0: number) => {
  const out: Seg[] = [];
  const grow = (x1: number, y1: number, ang: number, len: number, w: number, d: number, k: string) => {
    const x2 = x1 + Math.sin(ang) * len;
    const y2 = y1 - Math.cos(ang) * len;
    out.push({ x1, y1, x2, y2, w });
    if (d >= 5 || len < 6) return;
    const n = d < 2 ? 2 : 2 + Math.floor(rr(`${k}n`) * 2);
    for (let i = 0; i < n; i++) {
      const spread = 0.35 + rr(`${k}s${i}`) * 0.5;
      const a2 = ang + (i - (n - 1) / 2) * spread + (rr(`${k}a${i}`) - 0.5) * 0.3;
      grow(x2, y2, a2, len * (0.62 + rr(`${k}l${i}`) * 0.2), w * 0.62, d + 1, `${k}${i}`);
    }
  };
  grow(x, base, (rr(`${seed}lean`) - 0.5) * 0.12, h * 0.42, w0, 0, seed);
  return out;
};

const Forest: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const layers = React.useMemo(
    () =>
      [0, 1, 2].map((L) =>
        Array.from({ length: 7 }, (_, i) => treeSegs(`f${L}-${i}`, (i / 7) * W * 1.7 + rr(`fx${L}${i}`) * W * 0.18, H * (1.02 + L * 0.02), H * (0.75 + L * 0.25 + rr(`fh${L}${i}`) * 0.3), W * (0.006 + L * 0.006))).flat(),
      ),
    [W, H],
  );
  const cols = ["#4a4f55", "#24272b", "#060707"];
  return (
    <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
      <defs>
        <linearGradient id="gloom-fog" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7b8187" />
          <stop offset="0.6" stopColor="#4c5257" />
          <stop offset="1" stopColor="#1d2023" />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill="url(#gloom-fog)" />
      {layers.map((segs, L) => (
        <g key={L} transform={`translate(${(-((t * W * 0.012 * (L + 1)) % (W * 0.6))).toFixed(1)},0)`} opacity={0.75 + L * 0.12}>
          {segs.map((s, i) => (
            <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={cols[L]} strokeWidth={Math.max(0.8, s.w)} strokeLinecap="round" />
          ))}
          {/* туман между слоями */}
          <rect width={W * 2} height={H} fill="#6f757b" opacity={0.18 - L * 0.05} />
        </g>
      ))}
    </svg>
  );
};

// ---- дождь под фонарём ----
const Rain: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const drops = React.useMemo(() => Array.from({ length: 170 }, (_, i) => ({ x: rr(`rx${i}`) * W * 1.25, y: rr(`ry${i}`) * H, v: 1.6 + rr(`rv${i}`) * 1.2, l: 0.03 + rr(`rl${i}`) * 0.05 })), [W, H]);
  const flick = 0.85 + 0.15 * Math.sin(t * 31) * Math.sin(t * 7.3);
  return (
    <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
      <defs>
        <radialGradient id="gloom-lamp" cx="0.78" cy="0.12" r="0.75">
          <stop offset="0" stopColor="#d9d4c6" stopOpacity={0.9 * flick} />
          <stop offset="0.25" stopColor="#6d6a62" stopOpacity={0.6 * flick} />
          <stop offset="1" stopColor="#101214" stopOpacity="1" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill="#101214" />
      <rect width={W} height={H} fill="url(#gloom-lamp)" />
      {/* столб фонаря */}
      <rect x={W * 0.795} y={H * 0.1} width={W * 0.008} height={H * 0.95} fill="#050505" />
      <rect x={W * 0.74} y={H * 0.09} width={W * 0.07} height={H * 0.012} fill="#050505" />
      {drops.map((d, i) => {
        const y = ((d.y + t * d.v * H) % (H * 1.15)) - H * 0.1;
        const x = d.x - y * 0.18;
        return <line key={i} x1={x} y1={y} x2={x - H * d.l * 0.18} y2={y + H * d.l} stroke="#c8d0d8" strokeOpacity={0.35} strokeWidth={1.4} />;
      })}
      {/* мокрый асфальт: блики */}
      <rect x={0} y={H * 0.86} width={W} height={H * 0.14} fill="#9aa0a6" opacity={0.08 * flick} />
    </svg>
  );
};

// ---- свет сквозь жалюзи на стене, медленно ползёт ----
const Blinds: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const flick = 0.75 + 0.25 * (Math.sin(t * 2.1) * 0.5 + 0.5) * (random(`gl-bf${Math.floor(t * 12)}`) < 0.08 ? 0.3 : 1);
  const shift = (t * H * 0.02) % (H * 0.12);
  return (
    <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
      <defs>
        <filter id="gloom-bl-soft">
          <feGaussianBlur stdDeviation={H * 0.006} />
        </filter>
        <radialGradient id="gloom-bl-wall" cx="0.4" cy="0.45" r="0.8">
          <stop offset="0" stopColor="#3a3833" />
          <stop offset="1" stopColor="#0c0c0b" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill="url(#gloom-bl-wall)" />
      <g transform={`rotate(-18 ${W / 2} ${H / 2}) translate(0 ${shift.toFixed(1)})`} filter="url(#gloom-bl-soft)" opacity={flick}>
        {Array.from({ length: 16 }, (_, i) => (
          <rect key={i} x={W * 0.1} y={-H * 0.3 + i * H * 0.12} width={W * 0.7} height={H * 0.055} fill="#d8cfb8" opacity={0.55 - Math.abs(i - 8) * 0.05} />
        ))}
      </g>
      {/* тень от рамы окна */}
      <rect x={W * 0.44} y={0} width={W * 0.025} height={H} fill="#080808" opacity={0.7} filter="url(#gloom-bl-soft)" />
    </svg>
  );
};

// ---- огни ночной дороги: размытые фонари плывут вбок ----
const Lights: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const ls = React.useMemo(
    () => Array.from({ length: 28 }, (_, i) => ({ x: rr(`lx${i}`), y: 0.2 + rr(`ly${i}`) * 0.6, r: 0.02 + rr(`lr${i}`) * 0.06, v: 0.05 + rr(`lv${i}`) * 0.25, warm: rr(`lw${i}`) < 0.6 })),
    [],
  );
  return (
    <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
      <defs>
        <filter id="gloom-li-blur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation={W * 0.012} />
        </filter>
      </defs>
      <rect width={W} height={H} fill="#0a0b0d" />
      <g filter="url(#gloom-li-blur)">
        {ls.map((l, i) => {
          const x = (((l.x - t * l.v) % 1) + 1) % 1;
          return <circle key={i} cx={x * W * 1.2 - W * 0.1} cy={l.y * H} r={l.r * H} fill={l.warm ? "#d9a55a" : "#9fb2c8"} opacity={0.35 + 0.25 * Math.sin(t * 3 + i)} />;
        })}
      </g>
      {/* проплывающий фонарь — полоса света */}
      <rect x={((1.3 - ((t * 0.35) % 1.6)) * W).toFixed(1)} y={0} width={W * 0.08} height={H} fill="#d8d0c0" opacity={0.12} filter="url(#gloom-li-blur)" />
    </svg>
  );
};

export const Gloom: React.FC<{ kind: GloomKind; t: number; W: number; H: number }> = ({ kind, t, W, H }) =>
  kind === "forest" ? <Forest t={t} W={W} H={H} /> : kind === "rain" ? <Rain t={t} W={W} H={H} /> : kind === "blinds" ? <Blinds t={t} W={W} H={H} /> : <Lights t={t} W={W} H={H} />;
