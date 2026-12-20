// Шрифты для названия в интро и надписи на ролике. Только те, что есть в macOS
// (рендер идёт в браузере на этом же компьютере). Пиксельный — свой, нарисован в Intro.tsx.
export type IntroFont = string; // ключ из TEXT_FONTS

export type TextFont = {
  key: string;
  label: string;
  family: string;
  weight: number; // обычная жирность
  track: number; // расстояние между буквами по умолчанию, в em
  pixel?: boolean;
};

export const TEXT_FONTS: TextFont[] = [
  { key: "pixel", label: "Пиксель (как в ролике)", family: "monospace", weight: 400, track: 0, pixel: true },
  { key: "futura", label: "Futura", family: "Futura, 'Avenir Next', 'Helvetica Neue', sans-serif", weight: 500, track: 0.34 },
  { key: "didot", label: "Didot", family: "Didot, 'Bodoni 72', Georgia, serif", weight: 400, track: 0.26 },
  { key: "helvetica", label: "Helvetica Neue", family: "'Helvetica Neue', Helvetica, Arial, sans-serif", weight: 500, track: 0.22 },
  { key: "avenir", label: "Avenir Next", family: "'Avenir Next', Avenir, 'Helvetica Neue', sans-serif", weight: 600, track: 0.28 },
  { key: "optima", label: "Optima", family: "Optima, 'Gill Sans', sans-serif", weight: 500, track: 0.28 },
  { key: "copperplate", label: "Copperplate", family: "Copperplate, 'Copperplate Gothic Light', serif", weight: 400, track: 0.3 },
  { key: "bodoni", label: "Bodoni 72", family: "'Bodoni 72', Didot, serif", weight: 400, track: 0.2 },
  { key: "baskerville", label: "Baskerville", family: "Baskerville, Georgia, serif", weight: 400, track: 0.2 },
  { key: "georgia", label: "Georgia", family: "Georgia, 'Times New Roman', serif", weight: 700, track: 0.12 },
  { key: "impact", label: "Impact", family: "Impact, 'Arial Narrow Bold', sans-serif", weight: 400, track: 0.12 },
  { key: "din", label: "DIN Condensed", family: "'DIN Condensed', 'DIN Alternate', Impact, sans-serif", weight: 700, track: 0.2 },
  { key: "arialblack", label: "Arial Black", family: "'Arial Black', 'Helvetica Neue', sans-serif", weight: 400, track: 0.08 },
  { key: "rockwell", label: "Rockwell", family: "Rockwell, Georgia, serif", weight: 700, track: 0.14 },
  { key: "phosphate", label: "Phosphate", family: "Phosphate, Impact, sans-serif", weight: 400, track: 0.1 },
  { key: "silom", label: "Silom", family: "Silom, 'Arial Black', sans-serif", weight: 400, track: 0.16 },
  { key: "courier", label: "Courier New", family: "'Courier New', Courier, monospace", weight: 700, track: 0.25 },
  { key: "menlo", label: "Menlo (моно)", family: "Menlo, Monaco, monospace", weight: 700, track: 0.2 },
];

export const fontByKey = (key: string): TextFont => TEXT_FONTS.find((f) => f.key === key) ?? TEXT_FONTS[1];

// Вид названия в интро (всё, что можно менять в меню «Текст и шрифты»)
export type IntroStyle = {
  font: IntroFont;
  size: number; // множитель размера, 1 — как в образце
  spacing: number; // множитель расстояния между буквами
  glow: number; // сила свечения
  depth: number; // объём (3D), 0 — плоский
  y: number; // положение по высоте, доля кадра
  caps: boolean; // все буквы заглавные
  bold: boolean; // жирнее (кроме пиксельного)
  shake: number; // сила тряски букв, 0 — нет
  shakeSpeed: number; // скорость тряски
};

export const DEFAULT_INTRO_STYLE: IntroStyle = { font: "pixel", size: 1, spacing: 1, glow: 1, depth: 1, y: 0.45, caps: true, bold: false, shake: 1, shakeSpeed: 1 };
