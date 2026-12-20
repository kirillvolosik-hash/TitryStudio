// Стиль «Оценка трека» (референс TikTok @spikerates, media/ref-cover/ref.mp4): всё, что окно
// готовит для ролика remotion/Rating.tsx — тексты с подстановками, кусок трека вокруг дропа,
// клипы фона по долям. Клипы студия берёт из своей нарезки media/rating/{before,after}
// (кусочки аниме-эдитов из TikTok, порезаны вертикально 720×1280; список — pieces.json).
import { useEffect, useState } from "react";
import type { Analysis } from "./beats";
import type { RatingProps } from "../remotion/Rating";

export type RateSet = {
  hook: string; // фраза под комментарием, последнее слово обводится
  low: number; // где оценка «застревает» до дропа
  score: number; // итоговая оценка после дропа
  review: string; // отзыв, *так* — маркер
  handle: string; // подпись под отзывом
  cta: string; // призыв в конце
  labelL: string;
  labelR: string;
  sticker: string;
  year: string;
  version: string; // пусто — из имени файла трека, «(super slowed)» → Super Slowed
  seed: number; // какие клипы фона брать
  font: string; // шрифт фразы и призыва (ключ из RATE_FONTS)
  variant: "angel" | "meter" | "card"; // ангел-судья / ангел + фонк-метр / карточка как в примере
  angelHook: string;
  wait: string;
  awake: string;
  verdict: string;
  angelCta: string;
  cta2: string;
  scale: string; // слова фонк-метра через запятую
  palette: string; // цвет после дропа: ember (Угли) / neon / gold — PALETTES в remotion/Rating.tsx
};

export const RATE_VARIANTS: { key: RateSet["variant"]; label: string; hint: string }[] = [
  // «Ангел-судья» и «Ангел + фонк-метр» (remotion/Angel.tsx) забракованы 2026-12-01 — скрыты
  { key: "card", label: "Карточка", hint: "стеклянная карточка с оценкой" },
];

// Шрифты фразы, подписей и призыва (только те, что есть в macOS)
export const RATE_FONTS: { key: string; label: string; family: string }[] = [
  { key: "didot", label: "Didot", family: "Didot, 'Bodoni 72', serif" },
  { key: "bodoni", label: "Bodoni", family: "'Bodoni 72', Didot, serif" },
  { key: "baskerville", label: "Baskerville", family: "Baskerville, Georgia, serif" },
  { key: "avenir", label: "Avenir", family: "'Avenir Next', Avenir, sans-serif" },
];

export const RATE_DEFAULTS: RateSet = {
  hook: "the drop changed my score",
  low: 5.2,
  score: 8.9,
  review: "*{title} drags, honestly.* three of you asked. *{drop} almost saves it.*",
  handle: "@kirxsha",
  cta: "drop your track in the comments",
  labelL: "full take",
  labelR: "classic",
  sticker: "peak",
  year: String(new Date().getFullYear()),
  version: "",
  seed: 1,
  font: "didot",
  variant: "card",
  angelHook: "the angel doesn't wake up for mid tracks",
  wait: "wait.",
  awake: "it woke up.",
  verdict: "awake",
  angelCta: "did it wake you up?",
  cta2: "rate it 1–10 in the comments",
  scale: "mid, hard, evil, {artist}",
  palette: "ember",
};

// Поля во вкладке «Стиль» (по порядку, как они появляются в ролике)
export const RATE_FIELDS: { key: keyof RateSet; label: string; num?: true; long?: true; only?: RateSet["variant"][] }[] = [
  { key: "angelHook", label: "Фраза", only: ["angel", "meter"] },
  { key: "wait", label: "Перед дропом", only: ["angel", "meter"] },
  { key: "awake", label: "После дропа", only: ["angel", "meter"] },
  { key: "verdict", label: "Вердикт", only: ["angel"] },
  { key: "scale", label: "Шкала прибора", only: ["meter"] },
  { key: "angelCta", label: "Призыв", only: ["angel", "meter"] },
  { key: "cta2", label: "Мелко под призывом", only: ["angel", "meter"] },
  { key: "version", label: "Версия трека" },
  { key: "hook", label: "Фраза", only: ["card"] },
  { key: "year", label: "Год", only: ["card"] },
  { key: "low", label: "Оценка до дропа", num: true, only: ["card"] },
  { key: "score", label: "Оценка после", num: true, only: ["card"] },
  { key: "sticker", label: "Наклейка", only: ["card"] },
  { key: "labelL", label: "Подпись слева", only: ["card"] },
  { key: "labelR", label: "Подпись справа", only: ["card"] },
  { key: "review", label: "Отзыв", long: true, only: ["card"] },
  { key: "handle", label: "Подпись отзыва", only: ["card"] },
  { key: "cta", label: "Призыв в конце", only: ["card"] },
];

const PRE = 6.95; // сек до дропа, как в примере
const POST = 7.0; // сек после

// Кусок трека: от доли ~7 с до дропа до доли ~7 с после
export const ratingPiece = (a: Analysis, dropAt: number | null) => {
  const bs = a.beats;
  const near = (t: number) => (bs.length ? bs.reduce((m, b) => (Math.abs(b - t) < Math.abs(m - t) ? b : m), bs[0]) : t);
  const drop = near(dropAt ?? Math.min(a.duration * 0.3, 30));
  const start = Math.max(0, near(drop - PRE));
  const end = Math.min(a.duration, Math.max(drop + 3, near(drop + POST)));
  return { start, drop, end };
};

type AngelPic = { src: string; w: number; h: number; face: [number, number]; eyes: [number, number][]; eye: number };
type Lib = { before: string[]; after: { src: string; dur: number }[]; angels: AngelPic[] };
// Нарезка фона: студия читает списки из media/rating/*/pieces.json
export const useRatingLibrary = (on: boolean): Lib => {
  const [lib, setLib] = useState<Lib>({ before: [], after: [], angels: [] });
  useEffect(() => {
    if (!on || lib.after.length) return;
    let gone = false;
    const get = (d: string) =>
      fetch(`/media/rating/${d}/pieces.json`)
        .then((r) => r.json())
        .then((xs: { file: string; dur: number }[]) => xs.map((x) => ({ src: `/media/rating/${d}/${x.file}`, dur: x.dur })))
        .catch(() => []);
    const angels = fetch("/media/rating/angel/angels.json")
      .then((r) => r.json())
      .then((xs: (Omit<AngelPic, "src"> & { file: string })[]) => xs.map((x) => ({ ...x, src: `/media/rating/angel/${x.file}` })))
      .catch(() => [] as AngelPic[]);
    void Promise.all([get("before"), get("after"), angels]).then(([b, a, an]) => !gone && setLib({ before: b.map((x) => x.src), after: a, angels: an }));
    return () => {
      gone = true;
    };
  }, [on, lib.after.length]);
  return lib;
};

// Перемешивание, одинаковое для одного и того же seed
const shuffled = <T,>(xs: T[], seed: number) => {
  const a = [...xs];
  let x = (seed * 2654435761) >>> 0 || 1;
  for (let i = a.length - 1; i > 0; i--) {
    x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0;
    const j = x % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const titleCase = (s: string) => s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
export const versionFromTrack = (name: string) => {
  const m = name.match(/[([{]([^)\]}]+)[)\]}]/);
  return m ? titleCase(m[1].replace(/_/g, " ").trim()) : "";
};

// Волна куска столбиками: максимум в каждом отрезке, громкий столбик = 1
const bars = (w: number[], n: number) => {
  if (w.length < n) return [];
  const out = Array.from({ length: n }, (_, i) => Math.max(...w.slice(Math.floor((i * w.length) / n), Math.floor(((i + 1) * w.length) / n))));
  const top = Math.max(...out, 0.001);
  return out.map((x) => +(x / top).toFixed(3));
};

export const buildRating = (o: {
  rate: RateSet;
  piece: { start: number; drop: number; end: number };
  beats: number[];
  lib: Lib;
  own: string[];
  cover: string | null;
  title: string;
  artist: string;
  trackName: string;
  wave: number[]; // громкость куска 40 раз в секунду
}): RatingProps => {
  const { rate, piece } = o;
  const version = rate.version.trim() || versionFromTrack(o.trackName);
  const dropLabel = mmss(piece.drop);
  const fill = (s: string, lowTitle = false) =>
    s
      .replace(/-\{version\}/g, version ? `-${version}` : "")
      .replace(/\{title\}/g, lowTitle ? o.title.toLowerCase() : o.title)
      .replace(/\{artist\}/g, o.artist)
      .replace(/\{version\}/g, version)
      .replace(/\{drop\}/g, dropLabel);
  const dur = piece.end - piece.start;
  const D = piece.drop - piece.start;
  // после дропа — новый кусок на каждой доле
  const bs = o.beats.map((b) => b - piece.start).filter((b) => b >= D - 0.01 && b < dur - 0.05);
  if (!bs.length || bs[0] > D + 0.01) bs.unshift(D);
  const pool = o.own.length ? o.own.map((src) => ({ src, dur: 99 })) : o.lib.after;
  const order = shuffled(pool, rate.seed);
  const cuts = bs.map((b, i) => {
    const p = order.length ? order[i % order.length] : null;
    const to = i + 1 < bs.length ? bs[i + 1] : dur;
    // свои клипы длинные: каждый раз берём новое место
    return p ? { src: p.src, from: b, to, trim: o.own.length ? (i * 1.7) % 6 : 0 } : null;
  }).filter((c): c is NonNullable<typeof c> => !!c);
  const before = o.lib.before.length ? shuffled(o.lib.before, rate.seed + 7)[0] : null;
  return {
    drop: D,
    before,
    cuts, // адреса /media/… — для рендера сервер делает их полными
    beats: o.beats.map((b) => b - piece.start).filter((b) => b >= 0 && b <= dur),
    cover: o.cover,
    title: o.title,
    artist: o.artist,
    year: rate.year,
    version,
    wave: bars(o.wave, 64),
    font: (RATE_FONTS.find((f) => f.key === rate.font) ?? RATE_FONTS[0]).family,
    hook: fill(rate.variant === "card" ? rate.hook : rate.angelHook),
    variant: rate.variant,
    palette: rate.palette,
    angel: o.lib.angels.length ? shuffled(o.lib.angels, rate.seed + 3)[0] : null,
    wait: fill(rate.wait),
    awake: fill(rate.awake),
    verdict: fill(rate.verdict),
    cta2: fill(rate.cta2),
    scale: fill(rate.scale),
    low: rate.low,
    score: rate.score,
    review: fill(rate.review, true),
    handle: fill(rate.handle),
    cta: fill(rate.variant === "card" ? rate.cta : rate.angelCta),
    labelL: rate.labelL,
    labelR: rate.labelR,
    sticker: rate.sticker,
    fromLabel: mmss(piece.start),
    toLabel: mmss(piece.end),
  };
};
