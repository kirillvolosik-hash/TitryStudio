// Слежка камеры: где в клипе центр движения (танцор) в каждый момент.
// Данные считает анализ видео (app/videoRhythm.ts): cx, cy — доли кадра 0..1
// с шагом step секунд. Камера едет не за самой точкой, а за её отклонением
// от среднего положения по клипу — так кадр не «уезжает» насовсем.
export type Track = { step: number; cx: number[]; cy: number[] };

const at = (a: number[], t: number, step: number) => {
  const f = Math.max(0, t / step);
  const i = Math.min(a.length - 1, Math.floor(f));
  const j = Math.min(a.length - 1, i + 1);
  const k = f - i;
  return a[i] * (1 - k) + a[j] * k;
};

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
const cache = new WeakMap<Track, { mx: number; my: number }>();

// t — секунды клипа. Возвращает отклонение от среднего (доли кадра)
// и горизонтальную скорость (долей кадра в секунду) — для лёгкого крена
export const trackAt = (tr: Track, t: number) => {
  let m = cache.get(tr);
  if (!m) {
    m = { mx: mean(tr.cx), my: mean(tr.cy) };
    cache.set(tr, m);
  }
  const dur = tr.cx.length * tr.step;
  const tt = dur > 0 ? ((t % dur) + dur) % dur : 0;
  const x = at(tr.cx, tt, tr.step);
  const y = at(tr.cy, tt, tr.step);
  const x2 = at(tr.cx, Math.min(dur, tt + 0.15), tr.step);
  const x1 = at(tr.cx, Math.max(0, tt - 0.15), tr.step);
  return { dx: x - m.mx, dy: y - m.my, vx: (x2 - x1) / 0.3 };
};
