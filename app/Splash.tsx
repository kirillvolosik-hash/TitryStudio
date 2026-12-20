import React, { useEffect, useRef, useState } from "react";

// Заставка при запуске — плавная и лёгкая:
//   1) из темноты мягко разгорается свет;
//   2) две половинки знака плавно сходятся по линии разреза в треугольник;
//   3) один мягкий «удар» — знак чуть вздыхает вместе со светом, по нему проходит глянцевый блик;
//   4) всё растворяется, знак чуть подлетает к зрителю, проступает студия.
// Двигаются только прозрачность и сдвиг/масштаб небольших слоёв — браузер делает это без лагов
// (никаких масок на весь экран, шума и фильтров в движении).
// Стартует, когда окно загрузилось и «затихло»; уход — когда знак доиграл. Клик или клавиша — пропустить.
const SETTLE = 350; // мс тишины перед началом, после загрузки окна
const HOLD_AFTER = 250; // мс паузы после блика до ухода
const OUT = 900; // мс: сколько растворяется

// Знак как в иконке: размеры в её системе 1024×1024
const PATH = "M352 262 Q330 249 330 275 V749 Q330 775 352 762 L758 527 Q780 512 758 497 Z";
const TOP = "0,0 1024,0 1024,180 0,760"; // верхняя половина (разрез — просвет между двумя параллельными линиями)
const BOT = "0,800 1024,220 1024,1024 0,1024";
const C = { x: 544, y: 512 }; // середина знака
const SLOPE = 0.5664; // наклон разреза
const NORM = Math.hypot(1, SLOPE);

const Half: React.FC<{ id: string; clip: string }> = ({ id, clip }) => (
  <svg viewBox="0 0 1024 1024" width="100%" height="100%">
    <defs>
      <clipPath id={`${id}c`}>
        <polygon points={clip} />
      </clipPath>
      <clipPath id={`${id}m`}>
        <path d={PATH} />
      </clipPath>
      <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1="330" y1="249" x2="780" y2="775">
        <stop offset="0" style={{ stopColor: "var(--accent-hi)" }} />
        <stop offset="1" style={{ stopColor: "var(--accent-lo)" }} />
      </linearGradient>
      <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fff" stopOpacity="0" />
        <stop offset="0.5" stopColor="#fff" stopOpacity="0.9" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
    </defs>
    <g clipPath={`url(#${id}c)`}>
      <path d={PATH} fill={`url(#${id}g)`} />
      <g clipPath={`url(#${id}m)`}>
        <g transform="rotate(18 512 512)">
          <rect className="spSheen" x="-300" y="120" width="240" height="800" fill={`url(#${id}s)`} />
        </g>
      </g>
    </g>
  </svg>
);

export const Splash: React.FC<{ onReveal: () => void; onDone: () => void }> = ({ onReveal, onDone }) => {
  const [go, setGo] = useState(false);
  const [arm, setArm] = useState(false); // окно загрузилось — можно играть
  const cb = useRef({ onReveal, onDone });
  cb.current = { onReveal, onDone };
  const started = useRef(false);

  // Размер окна меняется при открытии (браузер «доезжает» до полного размера) — следим за ним
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const fit = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", fit);
    fit();
    return () => window.removeEventListener("resize", fit);
  }, []);
  const s = Math.max(0.16, Math.min(0.34, Math.min(size.w, size.h) / 2500)); // масштаб знака
  const L = 1024 * s;
  // Откуда сходятся половинки: вдоль нормали к разрезу (верхняя — вверх-влево, нижняя — вниз-вправо)
  const d = L * 0.16;
  const vars = {
    "--L": `${L}px`,
    "--ox": `${(-SLOPE / NORM) * d}px`,
    "--oy": `${(-1 / NORM) * d}px`,
    "--mx": `${C.x * s}px`,
    "--my": `${C.y * s}px`,
  } as React.CSSProperties;

  const start = () => {
    if (started.current) return;
    started.current = true;
    setGo(true);
    cb.current.onReveal();
    // window.__splashHold = true или ?splash&hold — для проверки кадров: заставка не исчезает сама
    window.setTimeout(() => {
      if (!(window as unknown as { __splashHold?: boolean }).__splashHold && !location.search.includes("hold")) cb.current.onDone();
    }, OUT);
  };

  useEffect(() => {
    let t = 0;
    const arm1 = () => {
      const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      const go2 = () => {
        t = window.setTimeout(() => setArm(true), SETTLE);
      };
      if (idle) idle(go2, { timeout: 1500 });
      else go2();
    };
    if (document.readyState === "complete") arm1();
    else window.addEventListener("load", arm1, { once: true });
    const key = () => start();
    window.addEventListener("keydown", key);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("load", arm1);
      window.removeEventListener("keydown", key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Страховка: если знак по какой-то причине не «доиграл», всё равно открываемся
  useEffect(() => {
    if (!arm) return;
    const t = window.setTimeout(start, 5000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arm]);

  return (
    <div className={`splash ${arm ? "arm" : ""} ${go ? "go" : ""}`} style={vars} onClick={start} aria-hidden>
      <div className="spBg" />
      <div className="spGlow" />
      <div className="spMark" style={{ left: `calc(50% - ${C.x * s}px)`, top: `calc(50% - ${C.y * s}px)` }}>
        <div className="spPulse">
          <div className="spHalf top">
            <Half id="spT" clip={TOP} />
          </div>
          <div
            className="spHalf bot"
            onAnimationEnd={(e) => {
              if (e.animationName === "spSheen") window.setTimeout(start, HOLD_AFTER);
            }}
          >
            <Half id="spB" clip={BOT} />
          </div>
        </div>
      </div>
    </div>
  );
};
