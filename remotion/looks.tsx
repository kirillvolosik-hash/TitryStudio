// Цвета картинки, которые нельзя сделать простым CSS-фильтром: свечение,
// обводка, ксерокс, холодный, а также по образцам @shorks41 — космос, засвет,
// красный ореол, кино. Каждый — SVG-фильтр на слой с клипами (плеер и надписи
// он не трогает), плюс у некоторых — накладка поверх (виньетка, растр).
import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { NEBULA, STARS } from "./cosmosTex";

export type SvgLook = "glow" | "outline" | "xerox" | "ice" | "cosmos" | "washed" | "redglow" | "cinema";
export const SVG_LOOKS: SvgLook[] = ["glow", "outline", "xerox", "ice", "cosmos", "washed", "redglow", "cinema"];
export const isSvgLook = (l: string): l is SvgLook => (SVG_LOOKS as string[]).includes(l);

// Одна и та же кривая на три канала
const Curve: React.FC<{ in: string; result: string; t: string } | { in: string; result: string; r: string; g: string; b: string }> = (p) => {
  const [r, g, b] = "t" in p ? [p.t, p.t, p.t] : [p.r, p.g, p.b];
  return (
    <feComponentTransfer in={p.in} result={p.result}>
      <feFuncR type="table" tableValues={r} />
      <feFuncG type="table" tableValues={g} />
      <feFuncB type="table" tableValues={b} />
    </feComponentTransfer>
  );
};

// Яркость картинки (ч/б по восприятию глаза, не просто среднее). Всегда непрозрачная:
// у шума feTurbulence своя прозрачность, и без этого он «просвечивает»
const Luma: React.FC<{ in?: string; result: string }> = ({ in: src = "SourceGraphic", result }) => (
  <feColorMatrix
    in={src}
    type="matrix"
    values="0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0 0 0 0 1"
    result={result}
  />
);

// «Экран»: светлое добавляется к картинке, но не выжигает её в белое (a + s·b − s·a·b)
const Screen: React.FC<{ in: string; in2: string; s: number; result?: string }> = ({ in: a, in2: b, s, result }) => (
  <feComposite in={a} in2={b} operator="arithmetic" k1={-s} k2={1} k3={s} result={result} />
);

// Свет вокруг ярких мест: порог по яркости → ближний и дальний ореол
const Bloom: React.FC<{ in: string; result: string; from: number; near: number; far: number; mix?: number }> = ({
  in: src,
  result,
  from,
  near,
  far,
  mix = 0.6,
}) => (
  <>
    <feComponentTransfer in={src} result={result + "h"}>
      <feFuncR type="linear" slope={1 / (1 - from)} intercept={-from / (1 - from)} />
      <feFuncG type="linear" slope={1 / (1 - from)} intercept={-from / (1 - from)} />
      <feFuncB type="linear" slope={1 / (1 - from)} intercept={-from / (1 - from)} />
    </feComponentTransfer>
    <feGaussianBlur in={result + "h"} stdDeviation={near} result={result + "n"} />
    <feGaussianBlur in={result + "h"} stdDeviation={far} result={result + "f"} />
    <feComposite in={result + "n"} in2={result + "f"} operator="arithmetic" k2={1 - mix} k3={mix} result={result} />
  </>
);

// Края силуэтов: разница двух размытых копий яркости (|g1 − g2|) без потери
// непрозрачности. Мелкий шум телефона отсекается порогом cut
const Edges: React.FC<{ in: string; result: string; a: number; b: number; gain: number; cut: number }> = ({ in: src, result, a, b, gain, cut }) => (
  <>
    <feGaussianBlur in={src} stdDeviation={a} result={result + "1"} />
    <feGaussianBlur in={src} stdDeviation={b} result={result + "2"} />
    <Curve in={result + "2"} result={result + "i"} t="1 0" />
    <feComposite in={result + "1"} in2={result + "i"} operator="arithmetic" k2={0.5} k3={0.5} result={result + "m"} />
    <Curve in={result + "m"} result={result + "a"} t="1 0 1" />
    <feComponentTransfer in={result + "a"} result={result}>
      <feFuncR type="linear" slope={gain} intercept={-cut} />
      <feFuncG type="linear" slope={gain} intercept={-cut} />
      <feFuncB type="linear" slope={gain} intercept={-cut} />
    </feComponentTransfer>
  </>
);

// Зерно плёнки: каждый кадр новое, серое вокруг 0,5
const Grain: React.FC<{ in: string; result: string; amount: number; t: number; size?: number }> = ({ in: src, result, amount, t, size = 1 }) => {
  const { width } = useVideoConfig();
  return (
    <>
      <feTurbulence
        type="fractalNoise"
        baseFrequency={(0.85 * (1080 / width)) / size}
        numOctaves={1}
        seed={1 + (Math.floor(t * 24) % 500)}
        result={result + "n"}
      />
      <Luma in={result + "n"} result={result + "g"} />
      <feComposite in={src} in2={result + "g"} operator="arithmetic" k2={1} k3={amount} k4={-amount / 2} result={result} />
    </>
  );
};

// pulse — 0..1, вспышка на ударе бита (сильнее свечение)
export const LookFilter: React.FC<{ id: string; look: SvgLook; pulse: number; t: number }> = ({ id, look, pulse, t }) => {
  const { width, height } = useVideoConfig();
  const u = width / 1080; // всё в долях кадра: одинаково в предпросмотре и в готовом ролике
  const amt = 1 + 0.45 * pulse;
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
        {look === "glow" && (
          <>
            {/* Ч/б с мягкой плёночной кривой: глубокие, но не мёртвые тени */}
            <Luma result="l" />
            <Curve in="l" result="base" t="0.02 0.05 0.14 0.32 0.55 0.76 0.9 0.97" />
            {/* Свет «растекается» из светлых мест — как от линзы с пыльцой */}
            <Bloom in="base" result="bl" from={0.55} near={8 * u} far={46 * u} mix={0.55} />
            <Screen in="base" in2="bl" s={0.95 * amt} result="g1" />
            {/* лёгкий серебристый холодок в свете */}
            <feColorMatrix in="g1" type="matrix" values="0.97 0 0 0 0  0 0.99 0 0 0.005  0 0 1.03 0 0.012  0 0 0 1 0" result="g2" />
            <Grain in="g2" result="g3" amount={0.07} t={t} />
          </>
        )}
        {look === "outline" && (
          <>
            {/* Сама картинка — тёмная и холодная, но читается */}
            <Luma result="l" />
            <feGaussianBlur in="l" stdDeviation={1.2 * u} result="ls" />
            <Curve in="ls" result="dim" r="0 0.03 0.1 0.22 0.38 0.5" g="0 0.035 0.11 0.24 0.4 0.52" b="0.01 0.05 0.15 0.3 0.48 0.6" />
            {/* Контур: только сильные границы, тонкой чистой линией */}
            <Edges in="ls" result="e" a={1.3 * u} b={4 * u} gain={8} cut={0.32} />
            <Curve in="e" result="line" t="0 0.15 0.75 1 1" />
            {/* неоновый ореол вокруг линии: близкий белый и широкий голубоватый */}
            <feGaussianBlur in="line" stdDeviation={3 * u} result="gn" />
            <feGaussianBlur in="line" stdDeviation={14 * u} result="gf" />
            <feColorMatrix in="gf" type="matrix" values="0.55 0 0 0 0  0 0.75 0 0 0  0 0 1 0 0  0 0 0 1 0" result="gfc" />
            <Screen in="dim" in2="gfc" s={1.3 * amt} result="o1" />
            <Screen in="o1" in2="gn" s={1.1 * amt} result="o2" />
            <Screen in="o2" in2="line" s={1} result="o3" />
            <Grain in="o3" result="o4" amount={0.05} t={t} />
          </>
        )}
        {look === "xerox" && (
          <>
            {/* Ксерокопия: тонер ложится пятнами, полутона — точками шума, бумага не белая */}
            <Luma result="l" />
            <feGaussianBlur in="l" stdDeviation={0.9 * u} result="ls" />
            <Curve in="ls" result="c" t="0 0.03 0.2 0.55 0.85 1" />
            <feTurbulence
              type="fractalNoise"
              baseFrequency={0.75 / u}
              numOctaves={2}
              seed={1 + (Math.floor(t * 12) % 500)}
              result="n"
            />
            <Luma in="n" result="ng" />
            <feComposite in="c" in2="ng" operator="arithmetic" k2={1} k3={0.26} k4={-0.13} result="d" />
            {/* порог: тонер / серый растр / бумага */}
            <feComponentTransfer in="d" result="th">
              <feFuncR type="discrete" tableValues="0.06 0.06 0.06 0.42 0.92 0.92 0.92" />
              <feFuncG type="discrete" tableValues="0.06 0.06 0.06 0.41 0.9 0.9 0.9" />
              <feFuncB type="discrete" tableValues="0.07 0.07 0.07 0.39 0.86 0.86 0.86" />
            </feComponentTransfer>
            {/* тонер чуть расплывается по бумаге */}
            <feGaussianBlur in="th" stdDeviation={0.6 * u} result="x1" />
            {/* бумага: едва заметная неровность */}
            <feTurbulence type="fractalNoise" baseFrequency={0.02 / u} numOctaves={2} seed={5} result="pp" />
            <Luma in="pp" result="ppg" />
            <feComposite in="x1" in2="ppg" operator="arithmetic" k2={1} k3={0.08} k4={-0.04} />
          </>
        )}
        {look === "ice" && (
          <>
            {/* Почти ч/б, но в тенях ночная синева, а свет — серебристо-ледяной */}
            <feColorMatrix in="SourceGraphic" type="saturate" values="0.1" result="ds" />
            <Curve
              in="ds"
              result="tone"
              r="0 0.005 0.03 0.1 0.28 0.55 0.82 0.96"
              g="0.01 0.03 0.08 0.2 0.42 0.7 0.92 0.99"
              b="0.05 0.12 0.24 0.4 0.62 0.84 0.98 1"
            />
            <Bloom in="tone" result="bl" from={0.55} near={7 * u} far={44 * u} mix={0.6} />
            <feColorMatrix in="bl" type="matrix" values="0.45 0 0 0 0  0 0.85 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blc" />
            <Screen in="tone" in2="blc" s={1 * amt} result="i1" />
            <Grain in="i1" result="i2" amount={0.05} t={t} />
          </>
        )}
        {look === "cosmos" && (
          <>
            {/* Космос: светлое небо становится ночным космосом с туманностью и звёздами,
                а люди остаются в лавандовом свете, и космос светится по их краям */}
            <Luma result="l" />
            <Curve
              in="l"
              result="tone"
              r="0.02 0.08 0.2 0.38 0.6 0.84 0.97"
              g="0 0.01 0.05 0.14 0.3 0.58 0.88"
              b="0.05 0.16 0.34 0.54 0.76 0.93 1"
            />
            {/* где небо: всё светлое, с мягкой границей */}
            <feGaussianBlur in="l" stdDeviation={2.5 * u} result="lb" />
            <Curve in="lb" result="sky" t="0 0 0.02 0.3 0.9 1 1" />
            {/* туманность медленно плывёт; и она, и звёзды — готовые картинки (remotion/cosmosTex.ts),
                шум на каждом кадре считался бы в разы дольше */}
            <feImage
              href={NEBULA}
              x={-0.45 * width + t * 6 * u}
              y={-0.35 * height - t * 2.5 * u}
              width={1.6 * width}
              height={1.6 * height}
              preserveAspectRatio="none"
              result="nb1"
            />
            <Luma in="nb1" result="nb2" />
            <Curve in="nb2" result="nb3" t="0 0 0.01 0.2 0.75 1 1" />
            <Curve in="nb3" result="neb" r="0.01 0.06 0.32 0.72 0.95" g="0.005 0.01 0.05 0.2 0.55" b="0.03 0.12 0.48 0.88 1" />
            <feImage href={STARS} x={0} y={0} width={width} height={height} preserveAspectRatio="none" result="st0" />
            <Luma in="st0" result="stars" />
            <Screen in="neb" in2="stars" s={1} result="space" />
            {/* tone·(1 − sky) + space·sky */}
            <feComposite in="tone" in2="sky" operator="arithmetic" k1={1} result="ts" />
            <feComposite in="tone" in2="ts" operator="arithmetic" k2={1} k3={-1} result="tk" />
            <feComposite in="space" in2="sky" operator="arithmetic" k1={1} result="ss" />
            <feComposite in="tk" in2="ss" operator="arithmetic" k2={1} k3={1} result="c1" />
            {/* свет космоса затекает на края людей — розово-фиолетовый контур */}
            <feGaussianBlur in="sky" stdDeviation={9 * u} result="skb" />
            <feComposite in="skb" in2="sky" operator="arithmetic" k2={1} k3={-1} result="rim0" />
            <feColorMatrix in="rim0" type="matrix" values="4.5 0 0 0 0  1.8 0 0 0 0  5.5 0 0 0 0  0 0 0 0 1" result="rim" />
            <Screen in="c1" in2="rim" s={1 * amt} result="c2" />
            <Bloom in="c2" result="bl" from={0.65} near={6 * u} far={34 * u} mix={0.6} />
            <Screen in="c2" in2="bl" s={0.45 * amt} />
          </>
        )}
        {look === "washed" && (
          <>
            {/* Засвет как на старой мыльнице: тени подняты, цвета выцвели, свет мягко «плывёт» */}
            <feColorMatrix in="SourceGraphic" type="saturate" values="0.6" result="ds" />
            <Curve
              in="ds"
              result="lift"
              r="0.1 0.2 0.36 0.55 0.73 0.87 0.95"
              g="0.09 0.19 0.35 0.54 0.71 0.85 0.93"
              b="0.12 0.22 0.37 0.54 0.69 0.81 0.88"
            />
            <Bloom in="lift" result="bl" from={0.5} near={12 * u} far={60 * u} mix={0.65} />
            {/* засвет тёплый, как свет в объектив */}
            <feColorMatrix in="bl" type="matrix" values="1 0 0 0 0  0 0.93 0 0 0  0 0 0.82 0 0  0 0 0 1 0" result="blw" />
            <Screen in="lift" in2="blw" s={0.75 * amt} result="w1" />
            {/* лёгкое двоение: красный чуть вправо, синий чуть влево */}
            <feColorMatrix in="w1" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="fr" />
            <feColorMatrix in="w1" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="fgb" />
            <feOffset in="fr" dx={3 * u} dy={0} result="fr1" />
            <feComposite in="fr1" in2="fr" operator="over" result="fr2" />
            <feComposite in="fr2" in2="fgb" operator="arithmetic" k2={1} k3={1} result="wf" />
            {/* двоение: призрачная копия кадра чуть в стороне */}
            <feOffset in="wf" dx={16 * u} dy={-6 * u} result="gh0" />
            <feComposite in="gh0" in2="wf" operator="over" result="gh" />
            <Screen in="wf" in2="gh" s={0.28} result="w2" />
            <Grain in="w2" result="w3" amount={0.06} t={t} />
          </>
        )}
        {look === "redglow" && (
          <>
            {/* Картинка тёмная и контрастная, цвета приглушены — чтобы красный горел */}
            <feColorMatrix in="SourceGraphic" type="saturate" values="0.8" result="ds" />
            <Curve in="ds" result="base" t="0 0.02 0.07 0.17 0.34 0.55 0.75 0.9" />
            {/* Ореол идёт только от крупных силуэтов: края ищем на сглаженной картинке */}
            <Luma in="SourceGraphic" result="l" />
            <feGaussianBlur in="l" stdDeviation={2.2 * u} result="ls" />
            <Edges in="ls" result="e" a={2.5 * u} b={9 * u} gain={8} cut={0.45} />
            <feGaussianBlur in="e" stdDeviation={4 * u} result="en" />
            <feGaussianBlur in="e" stdDeviation={34 * u} result="ef" />
            <feComposite in="en" in2="ef" operator="arithmetic" k2={0.7} k3={2.2} result="eg" />
            {/* светится не сам человек, а воздух вокруг него: ореол только на светлой стороне границы */}
            <Curve in="ls" result="side" t="0.05 0.25 0.7 1 1" />
            <feComposite in="eg" in2="side" operator="arithmetic" k1={1.9 * amt} result="m" />
            {/* картинка уступает место красному свету: base·(1 − m) + цвет·m */}
            <feComposite in="base" in2="m" operator="arithmetic" k1={1} result="bm" />
            <feComposite in="base" in2="bm" operator="arithmetic" k2={1} k3={-1} result="bk" />
            <feColorMatrix in="m" type="matrix" values="1 0 0 0 0  0.06 0 0 0 0  0.2 0 0 0 0  0 0 0 1 0" result="red" />
            <feComposite in="bk" in2="red" operator="arithmetic" k2={1} k3={1} result="r0" />
            {/* в самой середине ореола — горячее розово-белое ядро */}
            <Curve in="m" result="core" r="0 0 0 0.5 1" g="0 0 0 0.2 0.6" b="0 0 0 0.25 0.65" />
            <Screen in="r0" in2="core" s={0.8} result="r1" />
            <Grain in="r1" result="r2" amount={0.05} t={t} />
          </>
        )}
        {look === "cinema" && (
          <>
            {/* резкость: картинка минус немного её размытой копии */}
            <feGaussianBlur in="SourceGraphic" stdDeviation={1.6 * u} result="sb" />
            <feComposite in="SourceGraphic" in2="sb" operator="arithmetic" k2={1.6} k3={-0.6} result="sharp" />
            <feColorMatrix in="sharp" type="saturate" values="0.85" result="ds" />
            {/* киношная раскраска: тени в бирюзу, кожа и свет — в тёплое золото, мягкое плечо в светах */}
            <Curve
              in="ds"
              result="tone"
              r="0.01 0.05 0.16 0.36 0.6 0.8 0.92 0.98"
              g="0.03 0.1 0.22 0.4 0.58 0.75 0.87 0.95"
              b="0.06 0.15 0.27 0.4 0.52 0.64 0.76 0.86"
            />
            {/* ореол плёнки: свет подсвечивает края красно-оранжевым */}
            <Bloom in="tone" result="bl" from={0.7} near={5 * u} far={22 * u} mix={0.5} />
            <feColorMatrix in="bl" type="matrix" values="1 0 0 0 0  0 0.45 0 0 0  0 0 0.2 0 0  0 0 0 1 0" result="hal" />
            <Screen in="tone" in2="hal" s={0.75 * amt} result="c1" />
            <Grain in="c1" result="c2" amount={0.06} t={t} />
          </>
        )}
      </filter>
    </svg>
  );
};

// Накладки поверх клипов (под плеером): виньетка и растр
export const LookOverlay: React.FC<{ look: string; t: number }> = ({ look }) => {
  const { width } = useVideoConfig();
  const vignette = (a: number) => (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,${a}) 100%)` }} />
  );
  if (look === "cinema" || look === "glow" || look === "redglow" || look === "outline") return vignette(look === "cinema" ? 0.55 : 0.45);
  if (look === "cosmos")
    return (
      <>
        {vignette(0.5)}
        {/* мелкий растр, как в образце: полупрозрачный, не перекрывает картинку */}
        <AbsoluteFill
          style={{
            backgroundImage: "radial-gradient(circle, rgba(0,0,0,0.55) 30%, transparent 46%)",
            backgroundSize: `${(width * 0.0055).toFixed(2)}px ${(width * 0.0055).toFixed(2)}px`,
            mixBlendMode: "multiply",
            opacity: 0.35,
          }}
        />
      </>
    );
  return null;
};
