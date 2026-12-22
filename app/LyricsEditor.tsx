import React, { useEffect, useRef, useState } from "react";
import { ALT_KEY, TOUCH, eatNextClick } from "./flavor";
import type { PlayerRef } from "@remotion/player";
import { FPS } from "../remotion/BeatVideo";
import { Keyword, LyricWord, toLines } from "../remotion/Lyrics";
import type { CamKey, FxBlock, LineDir } from "../remotion/director";

// Правка распознанных слов и строк руками (стиль «Титры»).
// Правки лежат отдельно от распознавания, ключ слова — время его начала в треке.
// Слова: { ключ: новый текст }; пусто — слово убрано; несколько слов — делят время исходного поровну.
// Сдвиг по времени (перетаскивание на таймлайне): t { ключ: новое начало и конец слова }.
// Строки (ножницы на таймлайне): br { ключ: true — с этого слова новая строка, false — склеено с прошлой },
//         end { ключ первого слова строки: время в треке, когда строка гаснет } — пока без кнопок.

export type LyricEdits = Record<string, string>;
export type LyricLayout = {
  br?: Record<string, boolean>;
  end?: Record<string, number>;
  t?: Record<string, { s: number; e: number }>; // слово передвинуто руками на таймлайне (секунды трека)
  slide?: Record<string, boolean>; // ключ первого слова строки: строка наезжает снизу (Shift+клик)
  kw?: Record<string, Keyword>; // ключевые слова (тройной клик в предпросмотре)
  dir?: Record<string, LineDir>; // режиссура строки (ключ первого слова строки): место, размер, наклон, порядок…
  fx?: FxBlock[]; // эффекты на дорожке (секунды трека)
  cam?: CamKey[]; // точки камеры (секунды трека)
};
export const wordKey = (w: { s: number }) => w.s.toFixed(2);

export const applyLayout = (words: LyricWord[], layout: LyricLayout): LyricWord[] =>
  words
    .map((w) => {
      const k = wordKey(w); // ключ — по времени до правок, чтобы правки не терялись после сдвига
      const b = layout.br?.[k];
      const end = layout.end?.[k];
      const t = layout.t?.[k];
      return {
        ...w,
        ...(t ?? {}),
        k,
        slide: layout.slide?.[k] || undefined,
        kw: layout.kw?.[k],
        ...(b === undefined && end === undefined
          ? {}
          : { br: b === undefined ? w.br : b, nobr: b === false || undefined, fixed: b === true || undefined, end }),
      };
    })
    .sort((a, b) => a.s - b.s);

export const applyEdits = (words: LyricWord[], edits: LyricEdits): LyricWord[] => {
  if (!Object.keys(edits).length) return words;
  const out: LyricWord[] = [];
  for (const w of words) {
    const v = edits[w.k ?? wordKey(w)];
    if (v === undefined) {
      out.push(w);
      continue;
    }
    const parts = v.split(/\s+/).filter(Boolean);
    const step = (w.e - w.s) / Math.max(1, parts.length);
    // первое слово наследует метки строки (новая строка, склейка, когда гаснет)
    parts.forEach((p, i) =>
      out.push(i === 0 ? { ...w, w: p, e: w.s + step } : { w: p, s: w.s + step * i, e: w.s + step * (i + 1) }),
    );
  }
  return out;
};

type EdWord = LyricWord & { k: string }; // k — ключ слова по времени в треке (wordKey)

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

export const LyricsEditor: React.FC<{
  words: EdWord[]; // исходные слова выбранного куска (с моими строками), время — от начала ролика
  edits: LyricEdits;
  changed: boolean; // есть мои правки слов или строк
  onEdit: (key: string, value: string | null) => void; // null — вернуть как было
  onReset: () => void;
  playerRef: React.RefObject<PlayerRef | null>;
  focus: { t: number; n: number } | null; // клик по строке на таймлайне
  onKeyword: (k: string) => void; // тройной клик по слову — акцент
}> = ({ words, edits, changed, onEdit, onReset, playerRef, focus, onKeyword }) => {
  // Тройной клик: первый клик уже открывает правку слова, следующие два приходят в поле ввода
  const taps = useRef<{ k: string; n: number; at: number }>({ k: "", n: 0, at: 0 });
  const tap = (k: string) => {
    const now = performance.now();
    const t = taps.current;
    taps.current = t.k === k && now - t.at < 650 ? { k, n: t.n + 1, at: now } : { k, n: 1, at: now };
    if (taps.current.n === 3) {
      cancel.current = true; // правку не сохраняем
      setEditing(null);
      onKeyword(k);
    }
  };
  // Пальцем: долгое нажатие на слово — ключевое (вместо тройного клика)
  const hold = useRef<{ timer: number; fired: boolean }>({ timer: 0, fired: false });
  const holdStart = (k: string) => {
    window.clearTimeout(hold.current.timer);
    hold.current.fired = false;
    hold.current.timer = window.setTimeout(() => {
      hold.current.fired = true;
      navigator.vibrate?.(15);
      eatNextClick();
      onKeyword(k);
    }, 550);
  };
  const holdEnd = () => window.clearTimeout(hold.current.timer);
  const lines = React.useMemo(() => toLines(words), [words]);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [now, setNow] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef(false);

  // Подсвечиваем строку, которая сейчас звучит
  useEffect(() => {
    const pl = playerRef.current;
    if (!pl) return;
    const on = (e: { detail: { frame: number } }) => setNow(e.detail.frame / FPS);
    pl.addEventListener("frameupdate", on);
    return () => pl.removeEventListener("frameupdate", on);
  }, [playerRef]);

  // Клик по строке на таймлайне — прокручиваем к ней
  useEffect(() => {
    if (!focus) return;
    const i = Math.max(0, lines.findIndex((l) => focus.t >= l.from && focus.t < l.to + 0.05));
    const el = box.current?.querySelector<HTMLElement>(`[data-line="${i}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.classList.remove("flash");
    void el?.offsetWidth;
    el?.classList.add("flash");
  }, [focus, lines]);

  const seek = (t: number) => playerRef.current?.seekTo(Math.max(0, Math.round(t * FPS)));

  const start = (w: EdWord) => {
    cancel.current = false;
    setEditing(w.k);
    setDraft(edits[w.k] ?? w.w);
    playerRef.current?.pause();
    seek(w.s - 0.4); // ставим ролик чуть до слова — можно сразу послушать
  };
  const commit = (w: EdWord) => {
    if (cancel.current) {
      cancel.current = false;
      setEditing(null);
      return;
    }
    const v = draft.trim().replace(/\s+/g, " ");
    onEdit(w.k, v === w.w ? null : v);
    setEditing(null);
  };

  if (!words.length) return null;

  return (
    <div className="lyrEdit">
      <div className="lyrHead">
        <span className="label">Слова</span>
        {changed && (
          <button className="lyrReset" onClick={onReset} title="Убрать все мои исправления слов и разрезы строк">
            Вернуть как было
          </button>
        )}
      </div>
      {TOUCH ? (
        <div className="muted small">
          Нажми на слово — исправить (сотри всё — слово уберётся). Подержи палец на слове — сделать ключевым, ещё раз — убрать.
          На дорожке кнопки «Двигать», «Резать», «Наезд», «Акцент» меняют, что делает касание строки.
        </div>
      ) : (
        <div className="muted small">
          Нажми на слово — исправить. На дорожке внизу: тяни строку — сдвинуть, {ALT_KEY} + клик — разрезать (по разрезу — склеить),
          ⇧ Shift + клик по строке — наезд снизу. Тройной клик по слову (в ролике, тут или на дорожке) — сделать ключевым; ещё раз тройной клик — убрать.
        </div>
      )}
      <div className="lyrLines" ref={box}>
        {lines.map((l, i) => (
          <div key={i} data-line={i} className={`lyrLine ${now >= l.from && now < l.to ? "on" : ""}`}>
            <div className="lyrRow">
              <button className="lyrTime" onClick={() => seek(l.from)} title="Перейти к этой строке">
                {clock(Math.max(0, l.from))}
              </button>
              <div className="lyrWords">
                {(l.words as EdWord[]).map((w) => {
                  const k = w.k;
                  const v = edits[k];
                  if (editing === k)
                    return (
                      <input
                        key={k}
                        className="lyrInput"
                        autoFocus
                        value={draft}
                        size={Math.max(3, draft.length + 1)}
                        onChange={(e) => setDraft(e.target.value)}
                        onFocus={(e) => e.target.select()}
                        onBlur={() => commit(w)}
                        onPointerDown={() => tap(k)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          if (e.key === "Escape") {
                            cancel.current = true;
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                      />
                    );
                  return (
                    <button
                      key={k}
                      className={`lyrWord ${v !== undefined ? (v ? "fixed" : "gone") : ""} ${w.kw ? "kw" : ""}`}
                      onPointerDown={() => {
                        tap(k);
                        if (TOUCH) holdStart(k);
                      }}
                      onPointerUp={holdEnd}
                      onPointerCancel={holdEnd}
                      onPointerLeave={holdEnd}
                      onContextMenu={(e) => TOUCH && e.preventDefault()}
                      onClick={() => {
                        if (hold.current.fired) return void (hold.current.fired = false);
                        start(w);
                      }}
                      title={v !== undefined ? `Было: ${w.w}` : "Исправить"}
                    >
                      {v === undefined ? w.w : v || w.w}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// Ножницы на таймлайне: что будет, если нажать в момент t (секунды от начала ролика).
// Рядом с границей строк (ближе tol) — склеить; внутри строки — разрезать перед первым
// словом, которое начинается после t (строка заканчивается последним уже прозвучавшим словом).
export type CutPlan = { kind: "cut" | "glue"; at: number; left: string; right: string };
export const planCut = (words: LyricWord[], t: number, tol: number): CutPlan | null => {
  const lines = toLines(words);
  for (let i = 1; i < lines.length; i++) {
    const w = lines[i].words[0];
    if (Math.abs(w.s - t) < tol) {
      const prev = lines[i - 1].words;
      return { kind: "glue", at: w.s, left: prev[prev.length - 1].w, right: w.w };
    }
  }
  for (const l of lines) {
    const j = l.words.findIndex((w) => w.s > t);
    if (j > 0 && t > l.words[0].s) return { kind: "cut", at: l.words[j].s, left: l.words[j - 1].w, right: l.words[j].w };
  }
  return null;
};
