// Плеер как в эдитах udie.music: тёмная плашка с обложкой трека, названием,
// автором и бегущей волной звука. Плавает над головой в верхней части кадра
// весь ролик, кроме интро: врывается на дропе вместе с первым клипом (под всеми
// эффектами ролика) и уезжает вверх, когда ролик начинает гаснуть.
import React from "react";
import { Img, useCurrentFrame, useVideoConfig } from "remotion";

// Вид волны в плеере (выбирается во вкладке «Плеер»)
export type PlateWave = "eq" | "bars" | "line" | "dots" | "track";
export const PLATE_WAVES: { id: PlateWave; name: string }[] = [
  { id: "eq", name: "Эквалайзер" },
  { id: "bars", name: "Столбики" },
  { id: "line", name: "Линия" },
  { id: "dots", name: "Точки" },
  { id: "track", name: "Дорожка" },
];

export type PlateProps = {
  title: string;
  artist: string;
  cover: string | null; // картинка обложки; нет — нейтральная заглушка
  wave: number[]; // громкость трека 40 раз/с, 0..1, с начала звука в ролике
  waveRate: number;
  spec?: number[]; // спектр: bands полос на кадр, waveRate кадров/с, 0..100, с начала звука в ролике
  bands?: number;
  appearAt: number; // когда врывается (начало дропа), сек ролика
  hideAt: number; // когда начинает уезжать, сек ролика
  waveStyle?: PlateWave;
};

// Плавная кривая через точки (Catmull-Rom → кривые Безье)
const curve = (pts: [number, number][]) =>
  pts
    .map(([x, y], i) => {
      if (i === 0) return `M${x},${y}`;
      const p0 = pts[i - 2] ?? pts[i - 1];
      const p1 = pts[i - 1];
      const p3 = pts[i + 1] ?? [x, y];
      const c1x = p1[0] + (x - p0[0]) / 6;
      const c1y = p1[1] + (y - p0[1]) / 6;
      const c2x = x - (p3[0] - p1[0]) / 6;
      const c2y = y - (p3[1] - p1[1]) / 6;
      return `C${c1x},${c1y} ${c2x},${c2y} ${x},${y}`;
    })
    .join(" ");

const easeOut = (x: number, p = 3) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), p);
const easeIn = (x: number) => Math.pow(Math.min(1, Math.max(0, x)), 2.2);

const BARS = 44;
const DOTS = 6; // точек в столбике (вид «Точки»)
const SPAN = 2.2; // секунд волны в плашке
const OUT = 0.6; // сек ухода

// cam — общий зум картинки (зум-удар, качка, искажение): плеер лежит внутри неё и получает все эффекты,
// но чтобы при ударе его не выкидывало за край, держим его место и почти не даём вырасти
export const NowPlaying: React.FC<{ plate: PlateProps; pulse: number; cam?: number }> = ({ plate, pulse, cam = 1 }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const { appearAt, hideAt } = plate;

  // Не выезжает, а врывается ровно на дропе: как начало видео, без плавного входа
  const enter = t >= appearAt - 1e-6 ? 1 : 0;
  const leave = easeIn((t - hideAt) / OUT);
  const shown = enter * (1 - leave);
  if (shown <= 0.001) return null;

  const u = Math.min(width, height);
  const h = u * 0.125;
  // Выезд сверху и уход обратно вверх; пока на месте — плавает
  const slide = leave * -(h * 1.3);
  const bob = Math.sin((t * Math.PI * 2) / 3.4) * u * 0.0065;
  const drift = Math.sin((t * Math.PI * 2) / 5.3 + 1.1) * u * 0.004;
  const tilt = Math.sin((t * Math.PI * 2) / 4.4 + 0.4) * 0.35;
  const blur = (1 - shown) * u * 0.012;
  const keep = Math.pow(cam, -0.75); // сам плеер вырастает лишь на четверть зума
  const yc = height * 0.045 + h / 2;
  const hold = (yc - height / 2) * (1 / cam - 1); // возвращает центр на то же место

  // Эквалайзер по настоящему спектру: быстро вверх, медленно вниз.
  // Нет спектра — старая волна по громкости.
  const NB = plate.bands ?? 0;
  const eq =
    plate.spec && NB > 0
      ? Array.from({ length: NB }, (_, b) => {
          const at = (k: number) => (plate.spec![Math.max(0, Math.round(t * plate.waveRate) - k) * NB + b] ?? 0) / 100;
          let level = 0;
          for (let k = 0; k < 14; k++) {
            level = Math.max(level, at(k) * Math.pow(0.76, k));
          }
          return { level };
        })
      : null;
  // Немного сглаживаем соседей, чтобы волна была органичной, а не «зубцами»
  const smooth = eq?.map((e, i) => {
    const l = eq[i - 1]?.level ?? e.level;
    const r = eq[i + 1]?.level ?? e.level;
    return { level: l * 0.2 + e.level * 0.6 + r * 0.2 };
  });
  const style: PlateWave = plate.waveStyle ?? "eq";
  // Уровни полос 0..1: к краям чуть ниже (форма «холма»), без провалов в ноль
  const lv = smooth?.map((e, i) => {
    const mid = 1 - Math.abs(i / (NB - 1) - 0.5) * 0.35;
    const v = Math.max(0.07, Math.min(1, Math.pow(e.level * mid, 1.4)));
    // Эквалайзер растёт от середины в обе стороны и так выглядит полным; остальным видам — живее
    return style === "eq" ? v : Math.min(1, Math.pow(v, 0.7));
  });
  const bars = Array.from({ length: BARS }, (_, i) => {
    const sec = t - SPAN / 2 + (i / BARS) * SPAN;
    const v = plate.wave[Math.round(sec * plate.waveRate)] ?? 0;
    return { v, played: sec <= t };
  });

  return (
    <div
      style={{
        position: "absolute",
        left: width * 0.06,
        right: width * 0.06,
        top: height * 0.045,
        height: h,
        borderRadius: h * 0.34,
        background: "rgba(10,10,12,0.72)",
        border: `${Math.max(1, u / 540)}px solid rgba(255,255,255,0.16)`,
        display: "flex",
        alignItems: "center",
        padding: `0 ${h * 0.2}px`,
        gap: h * 0.2,
        fontFamily: "-apple-system, 'Helvetica Neue', Arial, sans-serif",
        boxShadow: `0 ${h * 0.12}px ${h * 0.45}px rgba(0,0,0,0.55)`,
        opacity: shown,
        filter: blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : undefined,
        transform: `translate(${drift.toFixed(2)}px, ${(slide + bob + hold).toFixed(2)}px) rotate(${tilt.toFixed(2)}deg) scale(${((0.97 + 0.03 * shown) * keep).toFixed(4)})`,
        willChange: "transform",
      }}
    >
      <div
        style={{
          width: h * 0.64,
          height: h * 0.64,
          borderRadius: h * 0.16,
          overflow: "hidden",
          flexShrink: 0,
          background: "linear-gradient(135deg,#f2f2f2,#8f8f8f)",
          display: "grid",
          placeItems: "center",
          transform: `scale(${(1 + 0.05 * pulse).toFixed(4)})`,
        }}
      >
        {plate.cover ? (
          <Img src={plate.cover} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <div
            style={{
              width: 0,
              height: 0,
              borderTop: `${h * 0.12}px solid transparent`,
              borderBottom: `${h * 0.12}px solid transparent`,
              borderLeft: `${h * 0.2}px solid #151515`,
              marginLeft: h * 0.04,
            }}
          />
        )}
      </div>
      <div style={{ minWidth: 0, maxWidth: "38%", flexShrink: 0 }}>
        <div
          style={{
            color: "white",
            fontWeight: 700,
            fontSize: h * 0.26,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {plate.title}
        </div>
        <div
          style={{
            color: "rgba(255,255,255,0.6)",
            fontSize: h * 0.2,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {plate.artist}
        </div>
      </div>
      {style === "eq" && lv && (
        <div style={{ flex: 1, height: h * 0.72, display: "flex", alignItems: "center", gap: h * 0.028 }}>
          {lv.map((v, i) => (
            <div key={i} style={{ flex: 1, height: "100%", position: "relative" }}>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: `${50 - v * 50}%`,
                  height: `${v * 100}%`,
                  borderRadius: h,
                  background: `linear-gradient(180deg, rgba(255,255,255,${(0.55 + 0.45 * v).toFixed(2)}), rgba(255,255,255,${(0.35 + 0.5 * v).toFixed(2)}))`,
                  boxShadow: v > 0.6 ? `0 0 ${h * 0.12}px rgba(255,255,255,${((v - 0.6) * 1.2).toFixed(2)})` : undefined,
                }}
              />
            </div>
          ))}
        </div>
      )}
      {style === "bars" && lv && (
        // Столбики растут снизу, как у классического эквалайзера
        <div style={{ flex: 1, height: h * 0.6, display: "flex", alignItems: "flex-end", gap: h * 0.04 }}>
          {lv.map((v, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                height: `${Math.max(6, v * 100)}%`,
                borderRadius: `${h * 0.05}px ${h * 0.05}px ${h * 0.015}px ${h * 0.015}px`,
                background: `linear-gradient(0deg, rgba(255,255,255,0.45), rgba(255,255,255,${(0.6 + 0.4 * v).toFixed(2)}))`,
              }}
            />
          ))}
        </div>
      )}
      {style === "line" && lv && (
        // Линия: плавная кривая по спектру, отражённая от середины, с мягкой заливкой
        <svg viewBox={`0 0 ${lv.length - 1} 100`} preserveAspectRatio="none" style={{ flex: 1, height: h * 0.72, overflow: "visible" }}>
          <defs>
            <linearGradient id="npLine" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0.05" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.5" />
              <stop offset="1" stopColor="#fff" stopOpacity="0.05" />
            </linearGradient>
          </defs>
          {(() => {
            const top = lv.map((v, i) => [i, 50 - Math.max(0.03, v) * 47] as [number, number]);
            const bot = lv.map((v, i) => [i, 50 + Math.max(0.03, v) * 47] as [number, number]);
            const up = curve(top);
            const down = curve([...bot].reverse()).replace(/^M/, "L");
            const sw = Math.max(1, u / 600);
            return (
              <>
                <path d={`${up} ${down} Z`} fill="url(#npLine)" />
                <path d={up} fill="none" stroke="#fff" strokeWidth={sw} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
                <path d={curve(bot)} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth={sw} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
              </>
            );
          })()}
        </svg>
      )}
      {style === "dots" && lv && (
        // Точки: столбики из светящихся точек, как индикатор на пульте
        <div style={{ flex: 1, height: h * 0.66, display: "flex", alignItems: "stretch", gap: h * 0.05 }}>
          {lv.map((v, i) => (
            <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column-reverse", justifyContent: "space-between", alignItems: "center" }}>
              {Array.from({ length: DOTS }, (_, j) => {
                const on = (j + 0.5) / DOTS <= v || j === 0;
                return (
                  <div
                    key={j}
                    style={{
                      width: h * 0.075,
                      height: h * 0.075,
                      borderRadius: "50%",
                      background: on ? "#fff" : "rgba(255,255,255,0.13)",
                      boxShadow: on && j >= DOTS - 2 ? `0 0 ${h * 0.08}px rgba(255,255,255,0.7)` : undefined,
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      )}
      {(style === "track" || !lv) && (
        // Дорожка: громкость трека бежит слева направо, сыгранное — белое
        <div style={{ flex: 1, height: h * 0.55, display: "flex", alignItems: "center", gap: h * 0.035 }}>
          {bars.map((b, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                height: `${Math.max(8, Math.min(100, b.v * 100))}%`,
                borderRadius: h,
                background: b.played ? "white" : "rgba(255,255,255,0.32)",
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
