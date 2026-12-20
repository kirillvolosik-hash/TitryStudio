// Как вписать картинку/видео любого размера в кадр ролика:
// всегда закрываем весь кадр (лишнее обрезается), без растягивания.
// Обрезка идёт вокруг лица (или главного места), чтобы оно осталось в кадре.

export type Box = { x: number; y: number; w: number; h: number }; // доли 0..1

export type Fit = {
  scale: number;
  left: number; // положение картинки в кадре, px
  top: number;
  covers: boolean; // картинка закрывает весь кадр (фон не нужен)
};

// Без лица держим в кадре центральную верхнюю часть: на артах и фото
// голова почти всегда там
const DEFAULT_FOCUS: Box = { x: 0.2, y: 0.12, w: 0.6, h: 0.5 };

// Лицо найдено по глазам/носу — добавляем волосы, подбородок и воздух
export const expandFace = (f: Box): Box => {
  const w = f.w * 1.7;
  const h = f.h * 1.9;
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2 - f.h * 0.12; // чуть вверх — к волосам
  const x = Math.max(0, cx - w / 2);
  const y = Math.max(0, cy - h / 2);
  return { x, y, w: Math.min(1 - x, w), h: Math.min(1 - y, h) };
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const fitMedia = (
  iw: number,
  ih: number,
  W: number,
  H: number,
  face?: Box | null,
): Fit => {
  const f = face ? expandFace(face) : DEFAULT_FOCUS;
  const scale = Math.max(W / iw, H / ih);

  const dw = iw * scale;
  const dh = ih * scale;
  const fx = (f.x + f.w / 2) * dw;
  const fy = (f.y + f.h / 2) * dh;

  // Лицо — по центру по горизонтали и чуть выше середины по вертикали
  const left = dw >= W ? clamp(W / 2 - fx, W - dw, 0) : (W - dw) / 2;
  const top = dh >= H ? clamp(H * 0.42 - fy, H - dh, 0) : (H - dh) / 2;

  return { scale, left, top, covers: dw >= W - 1 && dh >= H - 1 };
};

// Где голова в каждый момент клипа (считает app/headTrack.ts по позе человека).
// Рамки в долях кадра, по одной на step секунд: [x, y, w, h]. Кадр следует за
// головой, поэтому она не теряется, даже когда танцор приседает или прыгает.
export type HeadTrack = { step: number; v: number[][] };

export const headAt = (tr: HeadTrack, t: number): Box => {
  const n = tr.v.length;
  const dur = n * tr.step;
  const tt = dur > 0 ? ((t % dur) + dur) % dur : 0;
  const f = Math.min(n - 1, tt / tr.step);
  const i = Math.floor(f);
  const j = Math.min(n - 1, i + 1);
  const k = f - i;
  const a = tr.v[i];
  const b = tr.v[j];
  const m = (q: number) => a[q] * (1 - k) + b[q] * k;
  return { x: m(0), y: m(1), w: m(2), h: m(3) };
};
