// Эффекты в стиле фонк-эдитов (по разбору примера udie.music):
// строб на склейке, рваные кадры, зум-удар, плёнка (ч/б + растр + зерно),
// глитч-полосы.
import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

// Детерминированный «случай»: один и тот же кадр всегда даёт одно и то же
export const rand = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// Плавные кривые: быстро в начале, мягко в конце (и наоборот)
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const easeIn = (p: number, k = 3) => clamp01(p) ** k;
export const easeOut = (p: number, k = 3) => 1 - (1 - clamp01(p)) ** k;
const expoOut = (p: number) => (p >= 1 ? 1 : 1 - 2 ** (-10 * clamp01(p)));

// ---------- Засвет на склейке (вместо мигающего строба) ----------
// К удару картинка разгорается в белое, склейка прячется в пике,
// белое плавно уходит, а лёгкое эхо-вспышка сохраняет характер строба.
// Тайминги — «энергичный» пресет: 0,2 с вход, 0,35 с выход.
export type Burn = { white: number; bright: number; tear: number; d: number; n: number };

export const burnAt = (t: number, cuts: number[]): Burn => {
  let best: Burn = { white: 0, bright: 1, tear: 0, d: 99, n: 0 };
  for (let ci = 0; ci < cuts.length; ci++) {
    const c = cuts[ci];
    const d = t - c;
    if (d < -0.2 || d > 0.65) continue;
    let white: number;
    let bright: number;
    if (d < 0) {
      const p = (d + 0.2) / 0.2;
      white = 0.5 * easeIn(p, 3);
      bright = 1 + 0.2 * easeIn(p, 2);
    } else {
      const q = d / 0.6;
      const echo = 0.28 * Math.exp(-(((d - 0.13) / 0.035) ** 2));
      white = 0.5 * (1 - easeOut(q, 3)) + echo * 0.6;
      bright = 1 + 0.15 * (1 - easeOut(d / 0.4, 2));
    }
    // Рваность — короткий всплеск вокруг удара
    const tear = Math.exp(-Math.abs(d) / 0.05);
    if (white > best.white) best = { white: Math.min(1, white), bright, tear, d, n: ci };
  }
  return best;
};

// ---------- Глянцевая вспышка ----------
// Не плоская белая заливка, а свет, который добавляется к картинке
// (режим «screen»): мягкое свечение из центра + диагональный блик,
// проезжающий по кадру, как отблеск на глянце, и тонкий второй блик.
// d — время от удара (сек): блик едет от левого верхнего угла к правому нижнему.
// Четыре разных блика по кругу (на каждой склейке следующий), а при
// повторении геометрия чуть меняется (угол, положение, ширина) — цикл
// узнаётся, но не выглядит копией.
type GlossVariant = {
  angle: number; // угол полос
  reverse: boolean; // едет в обратную сторону
  glow: [number, number]; // откуда идёт свечение, % кадра
  main: number; // ширина главной полосы
  second: number; // ширина второй
  extra: boolean; // третья тонкая полоса
  glowPower: number;
};
const VARIANTS: GlossVariant[] = [
  { angle: 115, reverse: false, glow: [50, 42], main: 28, second: 7, extra: true, glowPower: 1 },
  { angle: 65, reverse: true, glow: [28, 32], main: 20, second: 10, extra: false, glowPower: 0.9 },
  { angle: 160, reverse: false, glow: [72, 62], main: 34, second: 5, extra: true, glowPower: 1.1 },
  { angle: 20, reverse: true, glow: [50, 74], main: 24, second: 12, extra: false, glowPower: 0.95 },
];

export const GlossFlash: React.FC<{ intensity: number; d: number; n?: number }> = ({
  intensity,
  d,
  n = 0,
}) => {
  if (intensity < 0.01) return null;
  const base = VARIANTS[((n % 4) + 4) % 4];
  const round = Math.floor(n / 4); // какой по счёту круг из четырёх
  const j = (k: number, amp: number) => (rand(n * 7.31 + k * 13.1 + round * 3.3) - 0.5) * 2 * amp;
  const v = {
    ...base,
    angle: base.angle + j(1, 12),
    glow: [base.glow[0] + j(2, 8), base.glow[1] + j(3, 8)] as [number, number],
    main: base.main * (1 + j(4, 0.18)),
    second: base.second * (1 + j(5, 0.25)),
  };
  const I = Math.min(1, intensity * 1.3 * (1 + j(6, 0.08)));
  // Блик проезжает за ~0,55 с вокруг удара
  const p = Math.min(1, Math.max(0, (d + 0.2) / 0.55));
  const travel = -25 + easeOut(p, 2) * 150; // % вдоль направления полос
  const pos = v.reverse ? 100 - travel : travel;
  const drain = d <= 0 ? -20 : -20 + easeIn(Math.min(1, d / 0.62), 1.6) * 150; // % высоты
  const dir = v.reverse ? -1 : 1;
  const w = (a: number) => `rgba(255,255,255,${(a * I).toFixed(3)})`;
  const streak = (at: number, width: number, peak: number) =>
    `linear-gradient(${v.angle.toFixed(1)}deg, transparent ${at - width}%, ${w(peak * 0.25)} ${at - width * 0.4}%, ${w(peak)} ${at}%, ${w(peak * 0.25)} ${at + width * 0.4}%, transparent ${at + width}%)`;
  return (
    <AbsoluteFill
      style={{
        mixBlendMode: "screen",
        backgroundImage: [
          streak(pos, v.main, 1),
          streak(pos + dir * 30, v.second, 1),
          ...(v.extra ? [streak(pos - dir * 36, 5, 0.75)] : []),
          `radial-gradient(ellipse 75% 60% at ${v.glow[0].toFixed(0)}% ${v.glow[1].toFixed(0)}%, ${w(0.5 * v.glowPower)} 0%, ${w(0.25 * v.glowPower)} 45%, ${w(0.07 * v.glowPower)} 80%, transparent 100%)`,
          // Белая «вода» стекает сверху вниз: край уходит за ~0,6 с
          `linear-gradient(180deg, transparent ${drain - 2}%, ${w(0.12)} ${drain + 18}%, ${w(0.12)} 100%)`,
        ].join(", "),
      }}
    />
  );
};

// ---------- Рваный кадр ----------
// Полосы картинки сдвигаются вбок; сила плавно растёт и спадает
export const TearFilter: React.FC<{ id: string; amount: number }> = ({ id, amount }) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  return (
    <svg width="0" height="0" style={{ position: "absolute" }}>
      <filter id={id} x="-10%" y="0" width="120%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence
          type="turbulence"
          baseFrequency="0.0008 0.035"
          numOctaves={1}
          seed={Math.floor(frame / 2) % 97}
          result="noise"
        />
        {/* Вертикально не двигаем: зелёный канал = 0.5 */}
        <feColorMatrix
          in="noise"
          type="matrix"
          values="1 0 0 0 0  0 0 0 0 0.5  0 0 0 0 0  0 0 0 0 1"
          result="map"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="map"
          scale={width * 0.07 * amount}
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </svg>
  );
};

// ---------- Зум-удар ----------
// Новая сцена влетает крупнее и мягко «садится» на место за ~0,8 с
// strength: 1 = стандарт (+50%), 0.3 — едва заметно, 2 — очень сильно (+100%)
export const punchAt = (sinceCut: number, width: number, strength = 1) => {
  const scale = 1 + 0.5 * strength * (1 - expoOut(sinceCut / 0.8));
  const blur = width * 0.011 * Math.min(1.6, strength) * (1 - easeOut(sinceCut / 0.32, 2));
  return { scale, blur: Math.max(0, blur) };
};

// ---------- Покачивание ----------
// Едва заметное «живое» движение всё время, как камера в руках:
// медленный дрейф + лёгкая дрожь. Без рывков — только плавные синусы
// с несовпадающими частотами, поэтому движение не повторяется.
// strength — сила (0..2), speed — скорость (0.25..2.5),
// smooth — плавность (0 — живое дрожание, 1 — только мягкий дрейф)
export type SwayOptions = { strength: number; speed: number; smooth: number };

export const swayAt = (
  t: number,
  width: number,
  { strength, speed, smooth }: SwayOptions = { strength: 1, speed: 1, smooth: 0.7 },
) => {
  const T = t * speed;
  const tremor = 1 - Math.min(1, Math.max(0, smooth)); // доля быстрой дрожи
  const wave = (a: number, b: number, c: number, d: number, e: number) =>
    Math.sin(T * a) * 0.6 +
    Math.sin(T * b + 1.3) * 0.3 +
    Math.sin(T * c + 2.1) * 0.1 +
    // дрожь: быстрые мелкие колебания, их добавляет «плавность» ниже 1
    (Math.sin(T * d + 0.7) * 0.22 + Math.sin(T * e + 2.6) * 0.13) * tremor;
  const dx = wave(1.3, 2.9, 8.1, 14.3, 23.7) * width * 0.006 * strength;
  const dy = wave(1.7, 3.4, 7.3, 12.9, 21.1) * width * 0.005 * strength;
  const rot = wave(1.1, 2.3, 6.7, 11.7, 19.3) * 0.45 * strength; // градусы
  // Увеличиваем ровно настолько, чтобы при сдвиге и наклоне не было видно краёв
  return { dx, dy, rot, scale: 1 + 0.05 * strength };
};

// Выравнивание яркости для «плёнки»: светлые картинки приглушаем,
// тёмные осветляем — чтобы все кадры были читаемыми
export const filmBrightness = (luma?: number) => {
  if (luma == null) return 1.3;
  return Math.min(1.45, Math.max(0.82, 1.4 - (luma - 0.3) * 1.25));
};

// ---------- Плёнка: растр + зерно ----------
// Лёгкое размытие по периметру кадра: четыре полосы (сверху, снизу, слева,
// справа), размытие плавно сходит на нет к центру. На углах полосы складываются
export const EdgeBlur: React.FC<{ width: number; height: number; amount?: number }> = ({
  width,
  height,
  amount = 1,
}) => {
  const blur = Math.max(1, width * 0.006 * amount);
  const band = (dir: "top" | "bottom" | "left" | "right") => {
    const horizontal = dir === "top" || dir === "bottom";
    const size = (horizontal ? height : width) * 0.1;
    const style: React.CSSProperties = {
      position: "absolute",
      backdropFilter: `blur(${blur.toFixed(1)}px)`,
      WebkitBackdropFilter: `blur(${blur.toFixed(1)}px)`,
      maskImage: `linear-gradient(to ${dir === "top" ? "bottom" : dir === "bottom" ? "top" : dir === "left" ? "right" : "left"}, black, transparent)`,
      WebkitMaskImage: `linear-gradient(to ${dir === "top" ? "bottom" : dir === "bottom" ? "top" : dir === "left" ? "right" : "left"}, black, transparent)`,
      pointerEvents: "none",
      ...(horizontal
        ? { left: 0, right: 0, height: size, [dir]: 0 }
        : { top: 0, bottom: 0, width: size, [dir]: 0 }),
    };
    return <div key={dir} style={style} />;
  };
  return <>{(["top", "bottom", "left", "right"] as const).map(band)}</>;
};

export const FilmOverlay: React.FC = () => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  // Плитка шума один раз на ролик
  const noise = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d")!;
    const img = g.createImageData(256, 256);
    for (let i = 0; i < 256 * 256; i++) {
      const v = Math.floor(rand(i + 1) * 255);
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL();
  }, []);
  const halfCell = Math.max(4, Math.round(width / 125)); // шаг растра (как в примере)
  return (
    <>
      {/* Растр как в примере: ровная сетка точек под 45° по всему кадру */}
      <AbsoluteFill style={{ overflow: "hidden", mixBlendMode: "multiply", opacity: 0.25 }}>
        <div
          style={{
            position: "absolute",
            left: "-25%",
            top: "-25%",
            width: "150%",
            height: "150%",
            transform: "rotate(45deg)",
            backgroundImage: `radial-gradient(circle, rgba(0,0,0,0.9) 30%, transparent 40%)`,
            backgroundSize: `${halfCell}px ${halfCell}px`,
          }}
        />
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          backgroundImage: `url(${noise})`,
          backgroundSize: `${Math.round(width / 4)}px`,
          backgroundPosition: `${Math.floor(rand(frame) * 256)}px ${Math.floor(rand(frame + 7) * 256)}px`,
          mixBlendMode: "overlay",
          opacity: 0.35,
        }}
      />
    </>
  );
};

// ---------- Глитч-полосы ----------
export const GlitchLines: React.FC<{ boost: boolean }> = ({ boost }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const count = boost ? 2 : rand(Math.floor(frame / 2) * 3.1) < 0.08 ? 1 : 0;
  return (
    <>
      {Array.from({ length: count }, (_, i) => {
        const f2 = Math.floor(frame / 2); // линия держится 2 кадра, а не мелькает
        const y = rand(f2 * 5.3 + i) * height;
        const h = Math.max(2, Math.round((1 + rand(f2 + i * 9) * 2) * (width / 540)));
        const white = rand(f2 * 1.7 + i) > 0.4;
        const x0 = rand(f2 * 2.9 + i) * width * 0.4;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x0,
              right: rand(f2 * 4.1 + i) * width * 0.2,
              top: y,
              height: h,
              background: white ? "rgba(255,255,255,0.55)" : "rgba(0,0,0,0.6)",
            }}
          />
        );
      })}
    </>
  );
};

// ---------- Нимб за головой ----------
// Мягкий светящийся круг с тонким кольцом над найденным лицом
export const Halo: React.FC<{ cx: number; cy: number; r: number; pulse: number }> = ({ cx, cy, r, pulse }) => {
  const R = r * (1 + 0.06 * pulse);
  return (
    <div
      style={{
        position: "absolute",
        left: cx - R,
        top: cy - R,
        width: R * 2,
        height: R * 2,
        borderRadius: "50%",
        mixBlendMode: "screen",
        background: "radial-gradient(circle, rgba(255,70,110,0.42) 0%, rgba(255,70,110,0.28) 62%, rgba(255,160,190,0.0) 100%)",
        boxShadow: `inset 0 0 0 ${Math.max(2, r * 0.025)}px rgba(255,190,205,${0.5 + 0.3 * pulse})`,
      }}
    />
  );
};

// ---------- Искажение на склейке ----------
// Кадр на склейке «ведёт»: строки картинки резко уезжают вбок волнами (рисунок волн
// меняется ~16 раз в секунду, поэтому выглядит как сбой сигнала, а не как жидкость),
// плюс короткая линза — края кадра выпячиваются. Без бликов и мягких пятен.
// Порядок: за долю секунды до удара нарастает, на склейке — пик, потом быстро затухает.
// (В настройках по-прежнему называется water — чтобы не ломать сохранённые пресеты.)
export const distortAt = (t: number, cuts: number[]) => {
  let env = 0;
  for (const c of cuts) {
    const d = t - c;
    if (d < -0.12 || d > 0.6) continue;
    const e =
      d < 0
        ? easeIn((d + 0.12) / 0.12, 2)
        : (1 - easeOut(d / 0.6, 2.2)) * (0.86 + 0.14 * Math.cos(d * 34));
    env = Math.max(env, e);
  }
  return env;
};

// Карты для линзы: по горизонтали и вертикали значение уходит от центра к краям
// нелинейно (у краёв круче) — так получается выпуклость, а не простой зум
const lensMap = (axis: "x" | "y") => {
  const stops = [255, 168, 128, 88, 0];
  const c = (v: number) => (axis === "x" ? `rgb(${v},128,128)` : `rgb(128,${v},128)`);
  return (
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 1 1" preserveAspectRatio="none">` +
        `<defs><linearGradient id="g" x1="0" y1="0" x2="${axis === "x" ? 1 : 0}" y2="${axis === "y" ? 1 : 0}">` +
        stops.map((v, i) => `<stop offset="${i / 4}" stop-color="${c(v)}"/>`).join("") +
        `</linearGradient></defs><rect width="1" height="1" fill="url(#g)"/></svg>`,
    )
  );
};

export const DistortFilter: React.FC<{ id: string; env: number; t: number; mode?: "wave" | "steps" }> = ({ id, env, t, mode = "wave" }) => {
  const { width, height } = useVideoConfig();
  const mx = useMemo(() => lensMap("x"), []);
  const my = useMemo(() => lensMap("y"), []);
  // Рисунок волн «щёлкает» ~16 раз в секунду: каждый раз другой
  const seed = 11 + (Math.floor(t * 16) % 997);
  const steps = mode === "steps";
  const fx = (steps ? 0.3 : 1.2) / width;
  const fy = (steps ? 20 : 13) / height;
  return (
    <svg width="0" height="0" style={{ position: "absolute" }}>
      <filter
        id={id}
        filterUnits="userSpaceOnUse"
        primitiveUnits="userSpaceOnUse"
        x={0}
        y={0}
        width={width}
        height={height}
        colorInterpolationFilters="sRGB"
      >
        {/* Строчные волны: шум растянут по горизонтали, значит соседние строки уезжают
            на разную величину; по вертикали сдвига нет (G зафиксирован) */}
        <feTurbulence type="fractalNoise" baseFrequency={`${fx} ${fy}`} numOctaves={steps ? 1 : 2} seed={seed} result="n" />
        <feColorMatrix
          in="n"
          type="matrix"
          values="2.6 0 0 0 -0.8  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 1"
          result="rows0"
        />
        {/* Ступени: сдвиг полос не плавный, а скачками (как сбой развёртки) */}
        {steps ? (
          <feComponentTransfer in="rows0" result="rows">
            <feFuncR type="discrete" tableValues="0.04 0.18 0.34 0.46 0.54 0.66 0.82 0.96" />
          </feComponentTransfer>
        ) : (
          <feOffset in="rows0" dx={0} dy={0} result="rows" />
        )}
        <feDisplacementMap
          in="SourceGraphic"
          in2="rows"
          scale={width * (steps ? 0.12 : 0.1) * env}
          xChannelSelector="R"
          yChannelSelector="G"
          result="waved"
        />
        {/* Линза: края кадра подтягиваются наружу */}
        <feImage href={mx} x={0} y={0} width={width} height={height} preserveAspectRatio="none" result="lx" />
        <feImage href={my} x={0} y={0} width={width} height={height} preserveAspectRatio="none" result="ly" />
        <feColorMatrix in="lx" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0 1" result="lx2" />
        <feColorMatrix in="ly" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 0 1" result="ly2" />
        <feComposite in="lx2" in2="ly2" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="lens" />
        <feDisplacementMap
          in="waved"
          in2="lens"
          scale={width * 0.2 * env}
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </svg>
  );
};


// ---------- Мелкие глитчи ----------
// Крошечные чёрно-белые сбои по всему ролику: редко, на 2 кадра; чуть чаще
// у склейки. Лежат под эффектами (внутри картинки), поэтому вода и рваные
// полосы их тоже искажают.
export const SmallGlitches: React.FC<{ cuts: number[] }> = ({ cuts }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const t = frame / fps;
  const f2 = Math.floor(frame / 2);
  let nearCut = false;
  for (const c of cuts) if (t - c > -0.1 && t - c < 0.3) nearCut = true;
  const chance = nearCut ? 0.45 : 0.06;
  if (rand(f2 * 3.7 + 1.3) > chance) return null;
  const count = 1 + Math.floor(rand(f2 * 1.9) * (nearCut ? 3 : 2));
  const cell = Math.max(4, Math.round(width / 64));
  const items: React.ReactNode[] = [];
  for (let i = 0; i < count; i++) {
    const r = (k: number) => rand(f2 * 17.3 + i * 9.7 + k * 3.9);
    const bw = (0.03 + r(1) ** 2 * 0.17) * width;
    const bh = (0.003 + r(2) * 0.011) * height;
    const kind = r(5);
    items.push(
      <div
        key={`b${i}`}
        style={{
          position: "absolute",
          left: r(3) * (width - bw),
          top: r(4) * height,
          width: bw,
          height: bh,
          ...(kind < 0.5
            ? { backdropFilter: "invert(1)" }
            : kind < 0.8
              ? { background: "rgba(255,255,255,0.6)" }
              : { background: "rgba(0,0,0,0.6)" }),
        }}
      />,
    );
  }
  if (rand(f2 * 6.1) < 0.4) {
    const r = (k: number) => rand(f2 * 11.9 + k * 5.7);
    items.push(
      <div
        key="sq"
        style={{
          position: "absolute",
          left: Math.floor((r(1) * width) / cell) * cell,
          top: Math.floor((r(2) * height) / cell) * cell,
          width: cell * (1 + Math.floor(r(3) * 2)),
          height: cell,
          background: r(4) > 0.5 ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.7)",
        }}
      />,
    );
  }
  return <>{items}</>;
};

// ---------- Частицы ----------
// Светящиеся частицы кружатся вокруг персонажа по наклонным орбитам (3D):
// те, что ближе к камере, крупнее и ярче, дальние — мельче и тусклее;
// проходят то перед героем, то за ним. Формы как в примере: резкие точки
// с ореолом, мягкие диски (боке) и скруглённые «таблетки» вдоль движения.
// Края мягкие, без обводки. Режим «difference»: на тёмном — светлые,
// на светлом — тёмные и размытые (как пыль не в фокусе).
// drop — если задан, это интро перед дропом: частиц больше обычного (count), перед
// дропом все они втягиваются к центру (как вдох), на дропе — взрыв: «лишние»
// (номера от 24) вылетают наружу полосами и гаснут, остальные отлетают и
// возвращаются на свои орбиты. Поэтому после дропа частиц и становится меньше.
export const FloatingDust: React.FC<{
  t: number;
  cx: number;
  cy: number;
  count?: number;
  drop?: { at: number; beat: number };
}> = ({ t, cx, cy, count = 24, drop }) => {
  const { width, height } = useVideoConfig();
  const items: React.ReactNode[] = [];
  for (let i = 0; i < count; i++) {
    const q = (k: number) => rand(i * 7.7 + k * 3.1 + 0.5);
    const kind = i % 13 === 0 || i % 13 === 7 ? "pill" : i % 5 === 1 ? "disc" : "dot";
    const R = width * (0.22 + q(1) * 0.55); // радиус орбиты: до самых краёв кадра
    const dir = q(2) > 0.5 ? 1 : -1;
    const omega = dir * (0.35 + q(3) * 0.75); // рад/с
    const a = q(4) * Math.PI * 2 + omega * t;
    const tilt = (q(5) - 0.5) * 1.5; // наклон плоскости орбиты
    const lift = (q(6) - 0.5) * height * 1.5; // выше/ниже центра: на всю высоту
    // Положение на орбите и поворот плоскости (вокруг горизонтальной оси)
    const x3 = R * Math.cos(a);
    const z0 = R * Math.sin(a); // + к камере
    const y3 = lift * 0.6;
    const y2 = y3 * Math.cos(tilt) - z0 * Math.sin(tilt) * 0.55;
    const z3 = y3 * Math.sin(tilt) + z0 * Math.cos(tilt);
    // Перспектива: ближе — крупнее и расходится от центра сильнее
    const D = width * 1.1;
    const s = Math.min(2, Math.max(0.45, D / (D - z3)));
    const X = cx + x3 * s;
    const Y = cy + y2 * s;
    const depth = (z3 / (width * 0.55) + 1) / 2; // 0 — далеко, 1 — близко
    const dd = Math.min(1, Math.max(0, depth));
    const flick = 0.75 + 0.25 * rand(i * 3.3 + Math.floor(t * 24) * 1.7);
    const op = (0.25 + 0.6 * dd) * flick; // тише: не бросаются в глаза
    // Направление движения на экране — для «таблеток»
    const ang = (Math.atan2(Math.cos(a) * (dir < 0 ? 1 : -1) * 0.5, -Math.sin(a) * dir) * 180) / Math.PI;
    let w: number;
    let h: number;
    let bg: string;
    let rot = 0;
    const base = 0.55 + 0.9 * dd; // размер от глубины
    // Все края мягкие (градиент до нуля), без обводки и жёстких границ
    const soft = "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.6) 38%, rgba(255,255,255,0.18) 66%, transparent 100%)";
    if (kind === "dot") {
      w = h = Math.max(5, width * (0.007 + q(7) * 0.009) * base);
      bg = soft;
    } else if (kind === "disc") {
      w = h = width * (0.02 + q(7) * 0.02) * base;
      bg = "radial-gradient(circle, rgba(255,255,255,0.5) 0%, rgba(255,255,255,0.4) 45%, rgba(255,255,255,0.12) 75%, transparent 100%)";
    } else {
      w = width * (0.04 + q(7) * 0.02) * base;
      h = width * (0.012 + q(8) * 0.006) * base;
      // Мягкая «таблетка»: эллиптический градиент, вытянутый вдоль движения
      bg = "radial-gradient(ellipse, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0.55) 40%, rgba(255,255,255,0.15) 70%, transparent 100%)";
      rot = ang;
    }
    let Xf = X;
    let Yf = Y;
    let wf = w;
    let hf = h;
    let opf = Math.min(1, op);
    let rotf = rot;
    let bgf = bg;
    if (drop) {
      const pullLen = drop.beat * 2;
      const pre = t < drop.at ? easeIn((t - (drop.at - pullLen)) / pullLen, 2) : 0;
      const e = t - drop.at;
      const extra = i >= 24;
      // Втягивание к центру до дропа; после — те, что остаются, пружинят обратно
      let k = 1;
      if (t < drop.at) k = 1 - 0.5 * pre;
      else if (!extra) k = 1 - 0.5 * (1 - easeOut(e / 0.35, 3));
      Xf = cx + (X - cx) * k;
      Yf = cy + (Y - cy) * k;
      opf = Math.min(1, op * (1 + 0.6 * pre));
      if (t >= drop.at && extra) {
        // Взрыв: от стянутого положения наружу, вытягиваясь в полосу и гаснув
        const life = 0.9;
        if (e > life) continue;
        const dx = X - cx;
        const dy = Y - cy;
        const len = Math.hypot(dx, dy) || 1;
        const dist = width * 1.5 * easeOut(e / 0.8, 2.4);
        Xf = cx + dx * 0.5 + (dx / len) * dist;
        Yf = cy + dy * 0.5 + (dy / len) * dist;
        wf = Math.max(w, width * 0.012) * (1 + 7 * (1 - e / life));
        hf = Math.max(3, h * 0.7);
        rotf = (Math.atan2(dy, dx) * 180) / Math.PI;
        bgf = "radial-gradient(ellipse, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.5) 45%, transparent 100%)";
        opf = Math.min(1, Math.max(0.35, op) * 1.4) * (1 - easeIn(e / life, 1.6));
      }
    }
    if (Xf < -wf || Xf > width + wf || Yf < -hf || Yf > height + hf) continue;
    items.push(
      <div
        key={i}
        style={{
          position: "absolute",
          left: Xf - wf / 2,
          top: Yf - hf / 2,
          width: wf,
          height: hf,
          opacity: opf,
          background: bgf,
          transform: `rotate(${rotf}deg)`,
        }}
      />,
    );
  }
  // Взрыв: яркие полосы-лучи разлетаются от центра (их видно и на тёмном, и на белом фоне)
  if (drop) {
    const e = t - drop.at;
    const life = 0.8;
    if (e >= 0 && e < life) {
      for (let k = 0; k < 30; k++) {
        const r = (m: number) => rand(k * 5.3 + m * 2.1 + 9.1);
        const ang = r(1) * Math.PI * 2;
        const sp = 0.55 + r(2) * 0.7;
        const dist = (0.04 + 1.15 * easeOut(e / life, 2.2) * sp) * width;
        const len = width * (0.05 + 0.16 * (1 - e / life)) * (0.6 + r(3));
        const thick = Math.max(2, width * (0.003 + r(4) * 0.006));
        const px = cx + Math.cos(ang) * dist;
        const py = cy + Math.sin(ang) * dist;
        items.push(
          <div
            key={`b${k}`}
            style={{
              position: "absolute",
              left: px - len / 2,
              top: py - thick / 2,
              width: len,
              height: thick,
              borderRadius: thick,
              background: "linear-gradient(90deg, transparent, rgba(255,255,255,1) 70%)",
              opacity: 0.95 * (1 - e / life) ** 1.2,
              transform: `rotate(${(ang * 180) / Math.PI}deg)`,
            }}
          />,
        );
      }
    }
  }
  // Ударная волна на дропе: тонкое кольцо от центра
  let ring: React.ReactNode = null;
  if (drop) {
    const e = t - drop.at;
    if (e >= 0 && e < 0.75) {
      const p = e / 0.75;
      ring = (
        <svg width={width} height={height} style={{ position: "absolute", left: 0, top: 0 }}>
          <circle
            cx={cx}
            cy={cy}
            r={easeOut(p, 2.2) * width * 0.95}
            fill="none"
            stroke="white"
            strokeWidth={Math.max(1.5, width * 0.004 * (1 - p))}
            opacity={0.55 * (1 - p) ** 1.4}
          />
        </svg>
      );
    }
  }
  return (
    <AbsoluteFill style={{ mixBlendMode: "difference", pointerEvents: "none" }}>
      {items}
      {ring}
    </AbsoluteFill>
  );
};
