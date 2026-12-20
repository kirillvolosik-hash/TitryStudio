import React from "react";
import { KW_TEXTURES, Keyword, LYRIC_ANIMS, LYRIC_FONTS, texStyle } from "../remotion/Lyrics";

// Панель ключевого слова: открывается прямо у ролика тройным кликом по слову.
// Всё меняется сразу — ролик стоит на кадре, где слово видно.

const COLORS = ["#c4001a", "#ff2d55", "#ff7a00", "#ffd000", "#39ff14", "#00c2ff", "#7a5cff", "#ff3fd8", "#000000", "#ffffff"];

export const KeywordPanel: React.FC<{
  word: string;
  kw: Keyword;
  onChange: (kw: Keyword, replay?: boolean) => void; // replay — показать появление заново
  onRemove: () => void;
  onClose: () => void;
}> = ({ word, kw, onChange, onRemove, onClose }) => {
  const set = (p: Partial<Keyword>, replay = false) => onChange({ ...kw, ...p }, replay);
  const texColor = KW_TEXTURES.find((x) => x.key === kw.tex)?.color;
  return (
    <div className="kwPanel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="kwHead">
        <b>Акцент: «{word}»</b>
        <button className="kwX" onClick={onClose} title="Закрыть (Esc)">
          ×
        </button>
      </div>

      <div className="kwRow">
        <span className="kwLbl">Размер</span>
        <input type="range" min={1} max={3} step={0.05} value={kw.size} onChange={(e) => set({ size: +e.target.value })} />
        <span className="kwVal">{Math.round(kw.size * 100)}%</span>
      </div>

      <div className="kwRow">
        <span className="kwLbl">Цвет</span>
        <div className="kwColors">
          {COLORS.map((c) => (
            <button
              key={c}
              className={`kwSw ${kw.color === c ? "on" : ""}`}
              style={{ background: c }}
              onClick={() => set({ color: c })}
              title={c}
            />
          ))}
          <label className="kwSw kwPick" title="Свой цвет">
            <input type="color" value={kw.color} onChange={(e) => set({ color: e.target.value })} />
          </label>
        </div>
        <button className={`kwChip ${kw.bold ? "on" : ""}`} onClick={() => set({ bold: !kw.bold })} title="Жирнее">
          <b>Ж</b>
        </button>
      </div>
      {!texColor && <div className="kwNote">У этой текстуры свои цвета — цвет действует на «Цвет», «Неон», «Глитч» и др.</div>}

      <span className="kwLbl">Шрифт</span>
      <div className="kwFonts">
        <button className={`kwFont ${!kw.font ? "on" : ""}`} onClick={() => set({ font: "" })} title="Как у остального текста">
          <span>Аа</span>
          <i>как у текста</i>
        </button>
        {LYRIC_FONTS.map((f) => (
          <button key={f.key} className={`kwFont ${kw.font === f.key ? "on" : ""}`} onClick={() => set({ font: f.key })} title={f.label}>
            <span
              style={{
                fontFamily: f.family,
                fontWeight: kw.bold ? Math.max(700, f.weight) : f.weight,
                fontStyle: f.italic ? "italic" : "normal",
                textTransform: f.caps ? "uppercase" : "none",
              }}
            >
              {word.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 7) || "Аа"}
            </span>
            <i>{f.label}</i>
          </button>
        ))}
      </div>

      <span className="kwLbl">Текстура</span>
      <div className="kwTex">
        {KW_TEXTURES.map((x) => (
          <button key={x.key} className={`kwTile ${kw.tex === x.key ? "on" : ""}`} onClick={() => set({ tex: x.key }, true)}>
            <span className="kwSample" style={texStyle(x.key, kw.color, 1, x.key)}>
              Аа
            </span>
            <span className="kwName">{x.label}</span>
          </button>
        ))}
      </div>

      <span className="kwLbl">Появление</span>
      <div className="kwAnims">
        <button className={`kwChip ${kw.anim === "" ? "on" : ""}`} onClick={() => set({ anim: "" }, true)}>
          Как у всех
        </button>
        {LYRIC_ANIMS.map((a) => (
          <button key={a.key} className={`kwChip ${kw.anim === a.key ? "on" : ""}`} onClick={() => set({ anim: a.key }, true)} title={a.hint}>
            {a.key === "none" ? "Сразу" : a.label}
          </button>
        ))}
      </div>

      <button className="kwRemove" onClick={onRemove} title="Ещё так: тройной клик по слову или клавиша Delete">
        Убрать акцент <span className="kwHint">· тройной клик или Delete</span>
      </button>
    </div>
  );
};
