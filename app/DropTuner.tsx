import React, { useEffect, useRef, useState } from "react";
import type { Analysis } from "./beats";
import { FINE_RATE, burstIn, hitNear } from "./hits";

// «Начало дропа»: крупная волна вокруг дропа. Нажал или потянул — дроп встал туда,
// длина ролика не меняется. Линия липнет к настоящим ударам в звуке, а не к сетке битов.

const VIEWS = [4, 8, 16]; // сколько секунд видно
const FINE = 0.01;
const MIN = 3; // самый короткий ролик, сек

const fmt = (t: number) => {
  const c = Math.round(t * 100); // сначала округляем, чтобы не вышло 0:60.00
  return `${Math.floor(c / 6000)}:${((c % 6000) / 100).toFixed(2).padStart(5, "0")}`;
};

const magnetOn = () => localStorage.getItem("dropMagnet") !== "0";
// Нажали на слух, пока играет: палец всегда опаздывает — берём удар, который врывается чуть раньше
export const heard = (a: Analysis, t: number) => (magnetOn() ? burstIn(a, t - 0.35, t + 0.12) : null) ?? t;
// Тянут мышью: липнем к близкому удару
export const sticky = (a: Analysis, t: number, reach: number) => (magnetOn() ? hitNear(a, t, reach) : null) ?? t;

export const DropTuner: React.FC<{
  analysis: Analysis;
  beats: number[];
  drop: number;
  fromDrop: boolean | null; // биты считаем от дропа; null — дроп и так на бите
  onFromDrop: (v: boolean) => void;
  playing: boolean;
  audio: React.RefObject<HTMLAudioElement | null>;
  onChange: (t: number) => void;
  onPlay: (from: number) => void;
  onStop: () => void;
  range?: [number, number]; // дроп внутри отрывка («Силуэт: проход»): дальше не пускаем
}> = ({ analysis, beats, drop, fromDrop, onFromDrop, playing, audio, onChange, onPlay, onStop, range }) => {
  const [magnet, setMagnet] = useState(magnetOn);
  const [view, setView] = useState(8);
  const [center, setCenter] = useState(drop);
  const [draft, setDraft] = useState<number | null>(null); // пока тянешь — двигаем только линию
  const [now, setNow] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const cv = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const at = draft ?? drop;
  const from = center - view / 2;
  const first = range?.[0] ?? 0;
  const last = Math.max(first, range?.[1] ?? analysis.duration - MIN);
  const clamp = (t: number) => Math.min(last, Math.max(first, t));

  useEffect(() => setCenter(drop), [drop, analysis]);
  useEffect(() => localStorage.setItem("dropMagnet", magnet ? "1" : "0"), [magnet]);

  // Ушли с вкладки — звук не должен играть дальше
  const stop = useRef(onStop);
  stop.current = onStop;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  useEffect(() => () => void (playingRef.current && stop.current()), []);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Бегунок; если он вышел за край — листаем волну за ним
  useEffect(() => {
    if (!playing) {
      setNow(null);
      return;
    }
    let id = 0;
    const tick = () => {
      const el = audio.current;
      if (el && !el.seeking) {
        const t = el.currentTime;
        setNow(t);
        setCenter((c) => (t > c + view / 2 ? t + view / 2 : t < c - view / 2 ? t : c));
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, view, audio]);

  useEffect(() => {
    const c = cv.current;
    if (!c || !width) return;
    const dpr = window.devicePixelRatio || 1;
    const W = (c.width = Math.round(width * dpr));
    const H = (c.height = Math.round(c.clientHeight * dpr));
    const g = c.getContext("2d")!;
    const css = getComputedStyle(c);
    const accent = css.getPropertyValue("--accent").trim();
    const dim = css.getPropertyValue("--accent-lo").trim();
    const ink = css.getPropertyValue("--ink-rgb").trim();
    const x = (t: number) => ((t - from) / view) * W;
    g.clearRect(0, 0, W, H);
    g.fillStyle = `rgba(${ink}, 0.16)`;
    for (const b of beats) if (b >= from && b <= from + view) g.fillRect(x(b), 0, dpr, H);
    for (let px = 0; px < W; px++) {
      const t = from + (px / W) * view;
      const i0 = Math.floor(t * FINE_RATE);
      const i1 = Math.max(i0 + 1, Math.floor((t + view / W) * FINE_RATE));
      let m = 0;
      for (let i = i0; i < i1; i++) m = Math.max(m, analysis.fine[i] ?? 0);
      if (t < 0 || t > analysis.duration) continue;
      const h = Math.max(dpr, m * H * 0.86);
      g.fillStyle = t >= at - view / W ? accent : dim;
      g.fillRect(px, (H - h) / 2, 1, h);
    }
  }, [analysis, beats, from, view, at, width]);

  const snap = (t: number) => clamp((magnet ? hitNear(analysis, t, view * 0.025) : null) ?? t);
  const commit = (t: number) => {
    const v = clamp(t);
    if (Math.abs(v - drop) > 0.0005) onChange(v);
    // Слушаем — сразу играем заново, чтобы услышать новое место
    if (playing) onPlay(v);
  };
  const toBeat = (dir: -1 | 1) => {
    const b = dir > 0 ? beats.find((x) => x > drop + 0.005) : beats.filter((x) => x < drop - 0.005).pop();
    if (b !== undefined) commit(b);
  };
  const hit = () => {
    if (!playing || !audio.current) return;
    // нажимают чуть позже, чем слышат, — ищем, где врывается, немного раньше нажатия
    const t = audio.current.currentTime;
    commit(heard(analysis, t));
  };
  const toHit = () => {
    const near = 1.2 * (60 / analysis.bpm);
    const t = burstIn(analysis, drop - near, drop + near);
    if (t !== null) commit(t);
  };

  const tAt = (clientX: number) => {
    const r = wrap.current!.getBoundingClientRect();
    return from + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * view;
  };
  const pct = (t: number) => `${((t - from) / view) * 100}%`;
  const seen = (t: number) => t >= from && t <= from + view;

  return (
    <div className="dt">
      <div className="dtHead">
        <span className="label">Начало дропа</span>
        <b>{fmt(at)}</b>
      </div>
      <div
        className="dtWave"
        ref={wrap}
        tabIndex={0}
        role="slider"
        aria-label="Начало дропа"
        aria-valuemin={first}
        aria-valuemax={last}
        aria-valuenow={at}
        aria-valuetext={fmt(at)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDraft(snap(tAt(e.clientX)));
        }}
        onPointerMove={(e) => draft !== null && setDraft(snap(tAt(e.clientX)))}
        onPointerUp={() => {
          if (draft === null) return;
          commit(draft);
          setDraft(null);
        }}
        onPointerCancel={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter") hit();
          else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            const dir = e.key === "ArrowLeft" ? -1 : 1;
            if (e.shiftKey) commit(drop + dir * FINE);
            else toBeat(dir);
          } else return;
          e.preventDefault();
        }}
      >
        <canvas ref={cv} />
        {seen(at) && (
          <div className="dtLine" style={{ left: pct(at) }}>
            <span>дроп</span>
          </div>
        )}
        {now !== null && seen(now) && <div className="dtNow" style={{ left: pct(now) }} />}
      </div>
      <button className="toggle dtBig" onClick={toHit} title="Найти рядом удар, на котором врывается дроп">
        Поставить точно в удар
      </button>
      <div className="dtRow dtMove">
        <button className="toggle" onClick={() => toBeat(-1)} title="На бит раньше (←)">
          ← бит
        </button>
        <button className="toggle" onClick={() => commit(drop - FINE)} title="На 0,01 с раньше (Shift + ←)">
          −0,01
        </button>
        <button className="toggle" onClick={() => commit(drop + FINE)} title="На 0,01 с позже (Shift + →)">
          +0,01
        </button>
        <button className="toggle" onClick={() => toBeat(1)} title="На бит позже (→)">
          бит →
        </button>
      </div>
      <div className="dtRow">
        <button className="toggle" onClick={() => (playing ? onStop() : onPlay(drop))} title="Играет с 3 секунд до дропа">
          {playing ? "■ Стоп" : "▶ Слушать"}
        </button>
        <button className="toggle dtHit" disabled={!playing} onPointerDown={hit} onClick={(e) => e.detail === 0 && hit()}>
          Дроп здесь
        </button>
      </div>
      <div className="dtRow dtOpts">
        <button className={`toggle ${magnet ? "on" : ""}`} aria-pressed={magnet} onClick={() => setMagnet(!magnet)}>
          Липнуть к ударам
        </button>
        <span className="dtZoom">
          {VIEWS.map((v) => (
            <button key={v} className={`toggle ${v === view ? "on" : ""}`} onClick={() => setView(v)} title={`Видно ${v} секунд`}>
              {v} с
            </button>
          ))}
        </span>
      </div>
      {fromDrop !== null && (
        <div className="dtRow">
          <button className={`toggle ${fromDrop ? "on" : ""}`} onClick={() => onFromDrop(true)} title="Первый бит — сам дроп, склейки считаются от него">
            Биты от дропа
          </button>
          <button className={`toggle ${fromDrop ? "" : "on"}`} onClick={() => onFromDrop(false)} title="Склейки по общей сетке трека">
            Биты трека
          </button>
        </div>
      )}
      <div className="muted small">
        {fromDrop !== null && "Дроп стоит между битами трека. Если склейки идут мимо ударов — переключи биты. "}
        Нажми на волну или потяни линию. На слух: включи «Слушать» и нажми «Дроп здесь», когда он врывается.
      </div>
    </div>
  );
};
