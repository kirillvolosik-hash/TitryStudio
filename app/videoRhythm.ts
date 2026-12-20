// Ритм танцевального видео: темп, биты, где больше всего движения.
// 1) Песня внутри видео: люди танцуют под неё, поэтому её биты — самые
//    точные (тот же поиск битов, что и для трека).
// 2) Движение: насколько сильно меняется картинка от кадра к кадру.
//    Резкий всплеск движения — это «рывок»/«шлепок», который мы ставим на удар.
// Если в видео нет музыки, темп и биты ищем по движению.
import { analyzeTrack } from "./beats";

export const RHYTHM_VER = 6;
export const GRID = 6; // карта движения GRID×GRID

export type Rhythm = {
  ver: number;
  bpm: number;
  beats: number[]; // секунды видео
  source: "music" | "motion";
  step: number; // шаг для motion/loud, сек
  motion: number[]; // движение 0..1
  loud: number[]; // громкость песни в видео 0..1 (если есть)
  cx?: number[]; // центр движения (танцор) по горизонтали, доли кадра 0..1
  cy?: number[]; // и по вертикали — для слежки камеры
  grid?: number[]; // по GRID*GRID значений на шаг: где в кадре идёт движение (сумма ≈ 1, ×1000)
};

const STEP = 1 / 12;

// Движение: разница между соседними кадрами (уменьшенными до 48×48)
const measureMotion = async (url: string) => {
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  v.src = url;
  await new Promise((r, j) => {
    v.onloadeddata = r;
    v.onerror = j;
  });
  const c = document.createElement("canvas");
  c.width = c.height = 48;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const motion: number[] = [];
  const rawX: number[] = [];
  const rawY: number[] = [];
  const mass: number[] = [];
  const grids: number[] = [];
  let prev: Uint8ClampedArray | null = null;
  const dur = v.duration || 0;
  for (let t = 0; t < dur; t += STEP) {
    v.currentTime = t;
    await new Promise((r) => (v.onseeked = r));
    g.drawImage(v, 0, 0, 48, 48);
    const d = g.getImageData(0, 0, 48, 48).data;
    let sum = 0;
    let wx = 0;
    let wy = 0;
    let wm = 0;
    const cell = new Array(GRID * GRID).fill(0);
    if (prev) {
      for (let i = 0; i < d.length; i += 4) {
        const a = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
        const b = 0.3 * prev[i] + 0.59 * prev[i + 1] + 0.11 * prev[i + 2];
        const df = Math.abs(a - b);
        sum += df;
        if (df > 14) {
          // Берём только заметные изменения: центр масс движения
          const px = (i / 4) % 48;
          const py = Math.floor(i / 4 / 48);
          wx += df * (px + 0.5);
          wy += df * (py + 0.5);
          wm += df;
          cell[Math.floor(py / (48 / GRID)) * GRID + Math.floor(px / (48 / GRID))] += df;
        }
      }
    }
    // Карта движения: доли от общего (форма движения без привязки к яркости)
    for (let k = 0; k < cell.length; k++) grids.push(wm > 0 ? Math.round((cell[k] / wm) * 1000) : Math.round(1000 / cell.length));
    motion.push(sum / (48 * 48 * 255));
    mass.push(wm);
    rawX.push(wm > 0 ? wx / wm / 48 : NaN);
    rawY.push(wm > 0 ? wy / wm / 48 : NaN);
    prev = d;
  }
  // Сглаживаем дрожь и нормируем к 0..1
  const sm = motion.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = -1; k <= 1; k++) {
      const x = motion[i + k];
      if (x != null) {
        s += x;
        n++;
      }
    }
    return s / n;
  });
  const max = Math.max(...sm, 1e-6);
  // Центр движения: сглаживаем по времени (кадры с большим движением весят больше),
  // где движения нет — держим предыдущее положение
  const smooth = (raw: number[]) => {
    let last = 0.5;
    const filled = raw.map((v) => (Number.isNaN(v) ? last : (last = v)));
    return filled.map((_, i) => {
      let s = 0;
      let n = 0;
      for (let k = -3; k <= 3; k++) {
        const j = i + k;
        if (j < 0 || j >= filled.length) continue;
        const w = (mass[j] + 1) * (1 - Math.abs(k) / 5);
        s += filled[j] * w;
        n += w;
      }
      return +(s / n).toFixed(3);
    });
  };
  return {
    motion: sm.map((x) => +(x / max).toFixed(3)),
    duration: dur,
    cx: smooth(rawX),
    cy: smooth(rawY),
    grid: grids,
  };
};

// Рывки: насколько движение выросло по сравнению с предыдущими кадрами
export const hitsOf = (motion: number[]) =>
  motion.map((m, i) => {
    const before = (motion[i - 1] ?? m) + (motion[i - 2] ?? m) + (motion[i - 3] ?? m);
    return Math.max(0, m - before / 3);
  });

// Темп по движению (если в видео нет музыки)
const tempoFromMotion = (motion: number[], duration: number) => {
  const env = hitsOf(motion);
  const fr = 1 / STEP;
  const lagMin = Math.floor((fr * 60) / 180);
  const lagMax = Math.ceil((fr * 60) / 70);
  let bestLag = lagMin;
  let best = -Infinity;
  for (let l = lagMin; l <= lagMax; l++) {
    let s = 0;
    for (let i = 0; i + l < env.length; i++) s += env[i] * env[i + l];
    const bpm = (60 * fr) / l;
    s *= Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.7) ** 2);
    if (s > best) {
      best = s;
      bestLag = l;
    }
  }
  const period = bestLag * STEP;
  let phase = 0;
  let bestPhase = -Infinity;
  for (let p = 0; p < period; p += STEP / 2) {
    let s = 0;
    for (let t = p; t < duration; t += period) s += env[Math.round(t / STEP)] ?? 0;
    if (s > bestPhase) {
      bestPhase = s;
      phase = p;
    }
  }
  const beats: number[] = [];
  for (let t = phase; t < duration; t += period) beats.push(+t.toFixed(3));
  return { bpm: 60 / period, beats };
};

// Проверка сетки по танцу: если резкие движения чаще приходятся между
// битами, а не на них — сдвигаем сетку на полдоли
const alignToMoves = (beats: number[], motion: number[]) => {
  if (beats.length < 4) return beats;
  const h = hitsOf(motion);
  const at = (t: number) => {
    const k = Math.round(t / STEP);
    return Math.max(h[k - 1] ?? 0, h[k] ?? 0, h[k + 1] ?? 0);
  };
  const on = beats.reduce((s, b) => s + at(b), 0) / beats.length;
  const half = beats.slice(0, -1).map((b, i) => (b + beats[i + 1]) / 2);
  const between = half.reduce((s, b) => s + at(b), 0) / half.length;
  if (between <= on * 1.1) return beats;
  const step = (beats[beats.length - 1] - beats[0]) / (beats.length - 1);
  return [beats[0] - step / 2, ...half, beats[beats.length - 1] + step / 2]
    .filter((b) => b >= 0)
    .map((b) => +b.toFixed(3));
};

export const analyzeVideoRhythm = async (url: string): Promise<Rhythm | null> => {
  try {
    const { motion, duration, cx, cy, grid } = await measureMotion(url);
    // Песня внутри видео
    let music: Awaited<ReturnType<typeof analyzeTrack>> | null = null;
    try {
      music = await analyzeTrack(url);
    } catch {
      music = null;
    }
    const loudAvg = music
      ? music.loudness.reduce((a, b) => a + b, 0) / Math.max(1, music.loudness.length)
      : 0;
    const hasMusic = !!music && music.beats.length > 8 && loudAvg > 0.08;
    // Громкость в той же сетке, что и движение
    const loud = motion.map((_, i) =>
      music ? +(music.loudness[Math.floor((i * STEP) / 0.1)] ?? 0).toFixed(3) : 0,
    );
    if (hasMusic) {
      return {
        ver: RHYTHM_VER,
        bpm: music!.bpm,
        beats: alignToMoves(
          music!.beats.filter((b) => b < duration).map((b) => +b.toFixed(3)),
          motion,
        ).filter((b) => b < duration),
        source: "music",
        step: STEP,
        motion,
        loud,
        cx,
        cy,
        grid,
      };
    }
    const m = tempoFromMotion(motion, duration);
    return { ver: RHYTHM_VER, ...m, source: "motion", step: STEP, motion, loud, cx, cy, grid };
  } catch {
    return null;
  }
};

// Скорость, чтобы темп видео совпал с темпом трека. Можно подогнать к темпу,
// к половине или к двойному — каждое движение всё равно попадает на удар.
// Из вариантов берём ближайший к ×1, но ускорение считаем вдвое «дороже»
// замедления: ускоренный танец выглядит суетливо, а замедленный — как слоумо.
// Раньше замедлять сильнее ×0,72 было нельзя, и танцы под быстрые песни
// (145–160 BPM) на треке 105 ускорялись до ×1,3–1,4 — «видео спешат».
export const rateFor = (videoBpm: number, trackBpm: number) => {
  const base = trackBpm / videoBpm;
  const cost = (c: number) => (c > 1 ? 2 * Math.log2(c) : -Math.log2(c));
  let r = base;
  for (let k = -3; k <= 3; k++) {
    const c = base * 2 ** k;
    if (cost(c) < cost(r)) r = c;
  }
  return Math.min(1.25, Math.max(0.55, r));
};
