import type { Analysis } from "./beats";

// Настоящие удары в звуке с точностью ~5 мс. Сетка битов ровная, а дроп часто
// врывается мимо неё — поэтому начало дропа ставим по звуку, а не по сетке.

export const FINE_RATE = 200; // значений в секунду у fine / low / attack
const LEAD = 0.005; // чуть раньше удара, как и сетка битов: опоздание видно, опережение нет

export type HitData = {
  fine: number[]; // громкость (пик), 0..1
  low: number[]; // то же только в басу (бочка, 808)
  attack: number[]; // насколько резко выросло именно сейчас, 0..1
  hits: { t: number; power: number }[];
};

export const findHits = (x: Float32Array, sr: number, duration: number): HitData => {
  const n = Math.floor(duration * FINE_RATE);
  const fine: number[] = new Array(n).fill(0);
  const low: number[] = new Array(n).fill(0);
  const k = 1 - Math.exp((-2 * Math.PI * 150) / sr);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += k * (x[i] - y);
    const f = Math.floor((i / sr) * FINE_RATE);
    if (f >= n) break;
    fine[f] = Math.max(fine[f], Math.abs(x[i]));
    low[f] = Math.max(low[f], Math.abs(y));
  }
  const norm = (a: number[]) => {
    const m = a.reduce((p, v) => Math.max(p, v), 1e-9);
    for (let i = 0; i < a.length; i++) a[i] /= m;
  };
  norm(fine);
  norm(low);
  // Рост за 15 мс против самого громкого за прошлые 40 мс (волна баса сама колеблется)
  const rise = (e: number[]) => {
    const l = e.map((v) => Math.log1p(20 * v));
    const out = l.map((_, i) => {
      let before = 0;
      for (let j = Math.max(0, i - 8); j < i; j++) before = Math.max(before, l[j]);
      return Math.max(0, Math.max(l[i], l[i + 1] ?? 0, l[i + 2] ?? 0) - before);
    });
    norm(out);
    return out;
  };
  const rl = rise(low);
  const rf = rise(fine);
  const attack = rl.map((v, i) => v + 0.6 * rf[i]);
  norm(attack);
  const hits: HitData["hits"] = [];
  for (let i = 0; i < n; i++) {
    const v = attack[i];
    if (v < 0.12) continue;
    let top = true;
    for (let j = i - 10; j <= i + 10 && top; j++) if (j !== i && ((attack[j] ?? 0) > v || (attack[j] === v && j < i))) top = false;
    if (!top) continue;
    // рост видно на 1–2 шага вперёд — ставим на первый по-настоящему громкий
    let a = i;
    const goal = 0.5 * Math.max(fine[i], fine[i + 1] ?? 0, fine[i + 2] ?? 0);
    while (a < i + 2 && fine[a] < goal) a++;
    hits.push({ t: Math.max(0, a / FINE_RATE - LEAD), power: v });
  }
  return { fine, low, attack, hits };
};

const mean = (a: number[], t0: number, t1: number) => {
  const i0 = Math.max(0, Math.round(t0 * FINE_RATE));
  const i1 = Math.min(a.length, Math.round(t1 * FINE_RATE));
  let s = 0;
  for (let i = i0; i < i1; i++) s += a[i];
  return i1 > i0 ? s / (i1 - i0) : 0;
};

// Насколько сильно трек «врывается» в этот момент: стало громче и басовитее, чем было
const burst = (a: Analysis, t: number, power: number) => {
  const m = t + LEAD;
  return (
    mean(a.fine, m, m + 0.3) - mean(a.fine, m - 0.3, m) + (mean(a.low, m, m + 0.3) - mean(a.low, m - 0.3, m)) + 0.4 * power
  );
};

// Удар, на котором врывается дроп, в пределах from..to; null — ударов там нет
export const burstIn = (a: Analysis, from: number, to: number): number | null => {
  let best: { t: number; v: number } | null = null;
  for (const h of a.hits) {
    if (h.t < from || h.t > to) continue;
    const v = burst(a, h.t, h.power);
    if (!best || v > best.v) best = { t: h.t, v };
  }
  return best?.t ?? null;
};

// Ближайший удар для «липнуть»: сильный удар притягивает чуть сильнее слабого
export const hitNear = (a: Analysis, t: number, reach: number): number | null => {
  let best: number | null = null;
  let bv = -Infinity;
  for (const h of a.hits) {
    const d = Math.abs(h.t - t);
    if (d > reach) continue;
    const v = 0.6 * h.power - d / reach;
    if (v > bv) {
      bv = v;
      best = h.t;
    }
  }
  return best;
};

// На сколько дроп стоит мимо сетки (сек, со знаком)
export const offGrid = (beats: number[], drop: number) =>
  beats.length ? beats.reduce((m, b) => (Math.abs(drop - b) < Math.abs(m) ? drop - b : m), Infinity) : 0;

// До этого расхождения сетку просто подводим к дропу, не спрашивая
export const GRID_NEAR = 0.06;

// Где после дропа бьют удары: по сетке трека или по сетке, начатой от дропа?
// Сравниваем силу ударов на 16 битах; при спорном счёте верим сетке трека: дроп часто
// врывается ударом раньше бита (KALAMA), и сдвиг увёл бы мимо все склейки
export const beatsFromDrop = (a: Analysis, beats: number[], drop: number): boolean => {
  const d = offGrid(beats, drop);
  if (Math.abs(d) <= GRID_NEAR) return true;
  // сам дроп не считаем: он громкий в любом случае
  const after = beats.filter((b) => b > drop + 0.1).slice(0, 16);
  const power = (shift: number) => {
    let s = 0;
    for (const b of after) {
      const c = Math.round((b + shift + LEAD) * FINE_RATE);
      let m = 0;
      for (let j = c - 6; j <= c + 6; j++) m = Math.max(m, a.attack[j] ?? 0);
      s += m;
    }
    return s;
  };
  return power(d) > power(0) * 1.1;
};
