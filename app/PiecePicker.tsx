import React, { useEffect, useRef, useState } from "react";
import type { Analysis, Drop } from "./beats";

// Выбор отрывка трека, как в видеоредакторе: на волне всего трека рамка —
// тянешь её — отрывок сдвигается, тянешь край — меняется длина, клик мимо рамки — перенести туда.
// Края прилипают к битам. Под волной — время, длина (можно вписать) и кнопки длины.

type Piece = { start: number; end: number };
type Drag = { mode: "move" | "l" | "r"; t0: number; p0: Piece };

const MIN = 3; // самый короткий ролик, сек
const LENS = [7, 10, 15, 30, 60];

const fmt = (s: number) => {
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
};

export const PiecePicker: React.FC<{
  analysis: Analysis;
  beats: number[];
  drops: Drop[];
  start: number;
  length: number;
  auto: boolean; // отрывок выбран студией, а не вручную
  autoLabel: string; // что значит «Авто» (дроп / где поют)
  onChange: (p: Piece) => void;
  onAuto: () => void;
  onListen: () => void;
  listening: boolean;
}> = ({ analysis, beats, drops, start, length, auto, autoLabel, onChange, onAuto, onListen, listening }) => {
  const dur = analysis.duration;
  const cv = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  // Пока тянешь — двигаем только рамку; ролик пересчитываем, когда отпустил
  const [draft, setDraft] = useState<Piece | null>(null);
  const p = draft ?? { start, end: start + length };
  const len = p.end - p.start;
  const [lenText, setLenText] = useState("");
  useEffect(() => setLenText(len.toFixed(1)), [len]);

  const snap = (t: number) => {
    if (!beats.length) return t;
    const b = beats.reduce((m, x) => (Math.abs(x - t) < Math.abs(m - t) ? x : m), beats[0]);
    return Math.abs(b - t) < 0.35 ? b : t;
  };
  const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
  const tAt = (clientX: number) => {
    const r = wrap.current!.getBoundingClientRect();
    return clamp((clientX - r.left) / r.width, 0, 1) * dur;
  };

  // Волна: весь трек тусклым, отрывок — цветом; зоны дропов с номерами
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth * dpr;
    const H = c.clientHeight * dpr;
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue("--accent").trim() || "#c41f52";
    const dim = css.getPropertyValue("--wave").trim() || "#555";
    const ink = css.getPropertyValue("--ink-rgb").trim() || "255, 255, 255";
    const x0 = (p.start / dur) * W;
    const x1 = (p.end / dur) * W;
    g.clearRect(0, 0, W, H);
    drops.forEach((dr, k) => {
      const a0 = (dr.start / dur) * W;
      g.fillStyle = `rgba(${ink}, 0.07)`;
      g.fillRect(a0, 0, ((dr.end - dr.start) / dur) * W, H);
      g.fillStyle = `rgba(${ink}, 0.6)`;
      g.font = `600 ${10 * dpr}px system-ui, sans-serif`;
      g.fillText(`дроп ${k + 1}`, a0 + 4 * dpr, H - 5 * dpr);
    });
    const n = analysis.peaks.length;
    for (let i = 0; i < n; i++) {
      const x = (i / n) * W;
      const ph = Math.max(1, analysis.peaks[i] * H * 0.8);
      g.fillStyle = x >= x0 && x <= x1 ? accent : dim;
      g.fillRect(x, (H - ph) / 2, Math.max(1, W / n - 0.5), ph);
    }
  }, [analysis, drops, p.start, p.end, dur]);

  const down = (e: React.PointerEvent, mode: Drag["mode"] | "jump") => {
    e.stopPropagation();
    e.preventDefault();
    const t = tAt(e.clientX);
    let p0 = p;
    if (mode === "jump") {
      // клик мимо рамки — переносим отрывок сюда (той же длины), дальше можно тянуть
      const s = clamp(snap(t - len / 2), 0, dur - len);
      p0 = { start: s, end: s + len };
      setDraft(p0);
    }
    drag.current = { mode: mode === "jump" ? "move" : mode, t0: t, p0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const t = tAt(e.clientX);
    const L = d.p0.end - d.p0.start;
    if (d.mode === "move") {
      const s = clamp(snap(d.p0.start + t - d.t0), 0, dur - L);
      setDraft({ start: s, end: s + L });
    } else if (d.mode === "l") setDraft({ start: clamp(snap(t), 0, d.p0.end - MIN), end: d.p0.end });
    else setDraft({ start: d.p0.start, end: clamp(snap(t), d.p0.start + MIN, dur) });
  };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    if (draft) onChange(draft);
    setDraft(null);
  };

  const setLen = (L: number) => {
    const l = clamp(L, MIN, dur);
    const s = Math.min(p.start, dur - l);
    onChange({ start: s, end: s + l });
  };
  const lenOn = auto ? -1 : LENS.find((x) => Math.abs(len - x) < 0.05) ?? -1;
  const pct = (x: number) => `${(x / dur) * 100}%`;

  return (
    <div className="piece">
      <div className="pieceWave" ref={wrap} onPointerDown={(e) => down(e, "jump")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <canvas ref={cv} />
        <div
          className={`pieceBox ${draft ? "drag" : ""}`}
          style={{ left: pct(p.start), width: pct(len) }}
          onPointerDown={(e) => down(e, "move")}
          title="Тяни — сдвинуть отрывок"
        >
          <i className="pieceEdge l" onPointerDown={(e) => down(e, "l")} title="Тяни — изменить начало" />
          <i className="pieceEdge r" onPointerDown={(e) => down(e, "r")} title="Тяни — изменить конец" />
        </div>
      </div>
      <div className="pieceInfo">
        <button className={`piecePlay ${listening ? "on" : ""}`} onClick={onListen} title="Послушать отрывок">
          {listening ? "■" : "▶"}
        </button>
        <div className="pieceTime">
          <b>
            {fmt(p.start)} – {fmt(p.end)}
          </b>
          <span className="muted small">{auto ? `выбрано само: ${autoLabel}` : "выбрано тобой"}</span>
        </div>
        <label className="pieceLen" title="Длина ролика в секундах — можно вписать">
          <input
            inputMode="decimal"
            value={lenText}
            onChange={(e) => setLenText(e.target.value)}
            onBlur={() => {
              const v = parseFloat(lenText.replace(",", "."));
              if (v > 0 && Math.abs(v - len) > 0.05) setLen(v);
              else setLenText(len.toFixed(1));
            }}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
          <span>с</span>
        </label>
      </div>
      <div className="pieceLens">
        <button className={auto ? "on" : ""} onClick={onAuto} title={`Студия выбирает сама: ${autoLabel}`}>
          Авто
        </button>
        {LENS.filter((x) => x <= dur).map((x) => (
          <button key={x} className={lenOn === x ? "on" : ""} onClick={() => setLen(x)}>
            {x} с
          </button>
        ))}
      </div>
      <div className="muted small">Тяни рамку — сдвинуть отрывок, края — изменить длину. Нажми на волну — перенести отрывок туда.</div>
    </div>
  );
};
