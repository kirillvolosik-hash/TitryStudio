import React from "react";
import { LYRIC_ANIMS } from "../remotion/Lyrics";
import { CamKey, FX_KINDS, FxBlock, FxKind, LINE_ORDERS, LineDir, fxLabel } from "../remotion/director";

// Панели режиссуры у ролика (как панель акцента): строка, эффект на дорожке, точка камеры.
// Всё меняется сразу, ролик стоит на нужном кадре.

const Row: React.FC<{ label: string; min: number; max: number; step: number; value: number; show: string; onChange: (v: number) => void }> = ({
  label,
  min,
  max,
  step,
  value,
  show,
  onChange,
}) => (
  <div className="kwRow">
    <span className="kwLbl">{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    <span className="kwVal">{show}</span>
  </div>
);

const Head: React.FC<{ title: string; onClose: () => void }> = ({ title, onClose }) => (
  <div className="kwHead">
    <b>{title}</b>
    <button className="kwX" onClick={onClose} title="Закрыть (Esc)">
      ×
    </button>
  </div>
);

const pct = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;

export const LinePanel: React.FC<{
  words: { k: string; w: string }[]; // слова строки
  dir: LineDir;
  onChange: (d: LineDir, replay?: boolean) => void;
  onReset: () => void;
  onClose: () => void;
}> = ({ words, dir, onChange, onReset, onClose }) => {
  const set = (p: Partial<LineDir>, replay = false) => onChange({ ...dir, ...p }, replay);
  const order = dir.order ?? "sung";
  const seq = dir.seq ?? [];
  return (
    <div className="kwPanel dirPanel" onPointerDown={(e) => e.stopPropagation()}>
      <Head title={`Строка: «${words.map((w) => w.w).join(" ").slice(0, 40)}»`} onClose={onClose} />
      <div className="kwNote">Строку можно тянуть прямо на ролике.</div>
      <Row label="Влево-вправо" min={-0.45} max={0.45} step={0.01} value={dir.x ?? 0} show={pct(dir.x ?? 0)} onChange={(x) => set({ x })} />
      <Row label="Вверх-вниз" min={-0.45} max={0.45} step={0.01} value={dir.y ?? 0} show={pct(dir.y ?? 0)} onChange={(y) => set({ y })} />
      <Row label="Размер" min={0.4} max={3} step={0.05} value={dir.size ?? 1} show={`${Math.round((dir.size ?? 1) * 100)}%`} onChange={(size) => set({ size })} />
      <Row label="Наклон" min={-45} max={45} step={1} value={dir.rot ?? 0} show={`${dir.rot ?? 0}°`} onChange={(rot) => set({ rot })} />

      <span className="kwLbl">Выравнивание</span>
      <div className="kwAnims">
        {(
          [
            ["", "Как у всех"],
            ["left", "Влево"],
            ["center", "По центру"],
            ["right", "Вправо"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={`kwChip ${(dir.align ?? "") === k ? "on" : ""}`} onClick={() => set({ align: k || undefined })}>
            {l}
          </button>
        ))}
      </div>

      <span className="kwLbl">Фон строки</span>
      <div className="kwAnims">
        {(
          [
            ["", "Как у всех"],
            ["white", "Белый"],
            ["black", "Чёрный"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={`kwChip ${(dir.bg ?? "") === k ? "on" : ""}`} onClick={() => set({ bg: k || undefined })}>
            {l}
          </button>
        ))}
      </div>

      <span className="kwLbl">Очерёдность слов</span>
      <div className="kwAnims">
        {LINE_ORDERS.map((o) => (
          <button key={o.key} className={`kwChip ${order === o.key ? "on" : ""}`} title={o.hint} onClick={() => set({ order: o.key, seq: o.key === "custom" ? [] : undefined }, true)}>
            {o.label}
          </button>
        ))}
      </div>
      {order === "custom" && (
        <>
          <div className="kwNote">
            Нажимай слова по очереди — так они и появятся. {seq.length ? `Выбрано ${seq.length} из ${words.length}.` : ""}
          </div>
          <div className="kwAnims">
            {words.map((w) => {
              const n = seq.indexOf(w.k);
              return (
                <button
                  key={w.k}
                  className={`kwChip ${n >= 0 ? "on" : ""}`}
                  onClick={() => set({ seq: n >= 0 ? seq.filter((k) => k !== w.k) : [...seq, w.k] }, true)}
                >
                  {n >= 0 && <b className="dirNum">{n + 1}</b>}
                  {w.w}
                </button>
              );
            })}
          </div>
        </>
      )}

      <span className="kwLbl">Появление слов</span>
      <div className="kwAnims">
        <button className={`kwChip ${!dir.anim ? "on" : ""}`} onClick={() => set({ anim: undefined }, true)}>
          Как у всех
        </button>
        {LYRIC_ANIMS.map((a) => (
          <button key={a.key} className={`kwChip ${dir.anim === a.key ? "on" : ""}`} onClick={() => set({ anim: a.key }, true)} title={a.hint}>
            {a.key === "none" ? "Сразу" : a.label}
          </button>
        ))}
      </div>

      <button className="kwRemove" onClick={onReset}>
        Вернуть строку как было
      </button>
    </div>
  );
};

export const FxPanel: React.FC<{
  fx: FxBlock;
  onChange: (f: FxBlock, replay?: boolean) => void;
  onRemove: () => void;
  onClose: () => void;
}> = ({ fx, onChange, onRemove, onClose }) => {
  const set = (p: Partial<FxBlock>, replay = true) => onChange({ ...fx, ...p }, replay);
  return (
    <div className="kwPanel dirPanel" onPointerDown={(e) => e.stopPropagation()}>
      <Head title={`Эффект: ${fxLabel(fx.kind)}`} onClose={onClose} />
      <div className="kwNote">На дорожке «Эффекты» блок можно тянуть, края — длина.</div>
      <span className="kwLbl">Что</span>
      <div className="kwAnims">
        {FX_KINDS.map((k) => (
          <button key={k.key} className={`kwChip ${fx.kind === k.key ? "on" : ""}`} title={k.hint} onClick={() => set({ kind: k.key as FxKind })}>
            {k.label}
          </button>
        ))}
      </div>
      <Row label="Сила" min={0.2} max={2} step={0.05} value={fx.k} show={`${Math.round(fx.k * 100)}%`} onChange={(k) => set({ k })} />
      <Row label="Длина" min={0.05} max={4} step={0.05} value={fx.d} show={`${fx.d.toFixed(2)} с`} onChange={(d) => set({ d })} />
      <button className="kwRemove" onClick={onRemove}>
        Убрать эффект <span className="kwHint">· или Delete</span>
      </button>
    </div>
  );
};

export const CamPanel: React.FC<{
  cam: CamKey;
  onChange: (c: CamKey) => void;
  onRemove: () => void;
  onClose: () => void;
}> = ({ cam, onChange, onRemove, onClose }) => {
  const set = (p: Partial<CamKey>) => onChange({ ...cam, ...p });
  return (
    <div className="kwPanel dirPanel" onPointerDown={(e) => e.stopPropagation()}>
      <Head title={`Камера · ${cam.t.toFixed(2)} с`} onClose={onClose} />
      <div className="kwNote">Между точками камера едет плавно. Точку на дорожке можно тянуть.</div>
      <Row label="Приближение" min={1} max={3} step={0.01} value={cam.z} show={`${Math.round(cam.z * 100)}%`} onChange={(z) => set({ z })} />
      <Row label="Влево-вправо" min={-0.5} max={0.5} step={0.01} value={cam.x} show={pct(cam.x)} onChange={(x) => set({ x })} />
      <Row label="Вверх-вниз" min={-0.5} max={0.5} step={0.01} value={cam.y} show={pct(cam.y)} onChange={(y) => set({ y })} />
      <Row label="Поворот" min={-30} max={30} step={0.5} value={cam.r} show={`${cam.r}°`} onChange={(r) => set({ r })} />
      {cam.z <= 1.001 && (cam.x || cam.y) ? <div className="kwNote">Сдвиг виден, когда кадр приближен.</div> : null}
      <button className="kwRemove" onClick={onRemove}>
        Убрать точку <span className="kwHint">· или Delete</span>
      </button>
    </div>
  );
};
