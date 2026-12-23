// Поиск битов в треке прямо в браузере.
// Идея: считаем, где резко растёт громкость по частотам (удары),
// по повторяемости этих ударов находим темп, потом сдвигаем сетку битов
// так, чтобы она легла на удары.

import { findHits, type HitData } from "./hits";
import { trackBeats } from "./tempo";

export type Analysis = {
  bpm: number;
  beats: number[]; // секунды от начала трека
  duration: number;
  peaks: number[]; // для отрисовки волны, 0..1
  loudness: number[]; // громкость каждые 0.1 с, 0..1
  bright: number[]; // громкость верхов (хэты, тарелки) каждые 0.1 с, 0..1 — по ней тоже виден дроп
  wave: number[]; // громкость 40 раз в секунду, 0..1 — для плашки трека
  spec: number[]; // спектр для плеера: SPEC_BANDS полос на кадр, 40 кадров в секунду, 0..100
} & HitData; // точные удары — app/hits.ts

export const SPEC_BANDS = 28;

// Спектр по полосам (от баса до верхов, по логарифму), чтобы волна в плеере
// играла настоящими частотами, а не только громкостью
const spectrum = (mono: Float32Array, sr: number, duration: number): number[] => {
  const N = 1024;
  const hann = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  const edges = Array.from({ length: SPEC_BANDS + 1 }, (_, i) => 45 * Math.pow(9500 / 45, i / SPEC_BANDS));
  const bin = (f: number) => Math.min(N / 2 - 1, Math.max(1, Math.round((f / sr) * N)));
  const ranges = Array.from({ length: SPEC_BANDS }, (_, b) => [bin(edges[b]), Math.max(bin(edges[b]) + 1, bin(edges[b + 1]))]);
  const frames = Math.floor(duration * 40);
  const raw = new Float32Array(frames * SPEC_BANDS);
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const rev = new Uint16Array(N);
  for (let i = 0, bits = Math.log2(N); i < N; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  for (let f = 0; f < frames; f++) {
    const at = Math.floor((f / 40) * sr) - N / 2;
    for (let i = 0; i < N; i++) {
      const j = at + i;
      re[rev[i]] = j >= 0 && j < mono.length ? mono[j] * hann[i] : 0;
      im[rev[i]] = 0;
    }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1;
      const ang = (-2 * Math.PI) / size;
      for (let i = 0; i < N; i += size) {
        for (let k = 0; k < half; k++) {
          const wr = Math.cos(ang * k);
          const wi = Math.sin(ang * k);
          const a = i + k;
          const b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
    for (let b = 0; b < SPEC_BANDS; b++) {
      let e = 0;
      const [lo, hi] = ranges[b];
      for (let k = lo; k < hi; k++) e += Math.hypot(re[k], im[k]);
      raw[f * SPEC_BANDS + b] = Math.log1p((e / (hi - lo)) * 40);
    }
  }
  // Каждую полосу приводим к своей громкости (тихое — внизу, громкое — вверху),
  // потом выделяем «всплески» относительно среднего за секунду: полосы играют, а не стоят на максимуме
  const out: number[] = new Array(frames * SPEC_BANDS);
  for (let b = 0; b < SPEC_BANDS; b++) {
    const col = Array.from({ length: frames }, (_, f) => raw[f * SPEC_BANDS + b]);
    const sorted = [...col].sort((x, y) => x - y);
    const lo = sorted[Math.floor(frames * 0.1)] ?? 0;
    const hi = sorted[Math.floor(frames * 0.98)] ?? 1;
    const n = col.map((c) => Math.min(1.2, Math.max(0, (c - lo) / (hi - lo + 1e-9))));
    const pre = [0];
    n.forEach((v, i) => pre.push(pre[i] + v));
    for (let f = 0; f < frames; f++) {
      const a0 = Math.max(0, f - 20);
      const b0 = Math.min(frames, f + 21);
      const loc = (pre[b0] - pre[a0]) / (b0 - a0);
      const v = 0.5 + 1.6 * (n[f] - loc) + 0.25 * (n[f] - 0.5);
      out[f * SPEC_BANDS + b] = Math.round(100 * Math.min(1, Math.max(0, v)));
    }
  }
  return out;
};

// fixedBpm — темп, вписанный вручную («Темп из FL»), если есть
export const analyzeTrack = async (url: string, fixedBpm?: number): Promise<Analysis> => {
  const data = await (await fetch(url)).arrayBuffer();
  const ctx = new AudioContext();
  const buf = await ctx.decodeAudioData(data);
  void ctx.close();

  // Моно и примерно 22 кГц — для поиска ударов этого хватает
  const step = Math.max(1, Math.round(buf.sampleRate / 22050));
  const sr = buf.sampleRate / step;
  const len = Math.floor(buf.length / step);
  const mono = new Float32Array(len);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < len; i++) mono[i] += ch[i * step] / buf.numberOfChannels;
  }

  // Громкость по кадрам (для волны и поиска громкого куска)
  const hop = 256;
  const N = 1024;
  const fr = sr / hop; // кадров огибающей в секунду
  const frames = Math.max(0, Math.floor((len - N) / hop));
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let e = 0;
    for (let i = 0; i < N; i++) {
      const v = mono[f * hop + i];
      e += v * v;
    }
    rms[f] = Math.sqrt(e / N);
  }

  // Темп и биты — по настоящим ударам
  const { bpm, beats } = trackBeats(mono, sr, fixedBpm);

  const duration = buf.duration;
  const maxRms = rms.reduce((m, v) => Math.max(m, v), 1e-9);

  const PEAKS = 1200;
  const peaks: number[] = [];
  for (let i = 0; i < PEAKS; i++) {
    const a = Math.floor((i / PEAKS) * len);
    const b = Math.floor(((i + 1) / PEAKS) * len);
    let m = 0;
    for (let j = a; j < b; j += 4) m = Math.max(m, Math.abs(mono[j]));
    peaks.push(m);
  }
  const maxPeak = Math.max(...peaks, 1e-9);

  const loudness: number[] = [];
  for (let t = 0; t < duration; t += 0.1) {
    const a = Math.floor(t * fr);
    const b = Math.min(frames, Math.floor((t + 0.1) * fr) + 1);
    let s = 0;
    for (let f = a; f < b; f++) s += rms[f];
    loudness.push(b > a ? s / (b - a) / maxRms : 0);
  }

  // Верхи (выше ~5 кГц): хэты и тарелки. На дропе они обычно резко врываются,
  // даже если общая громкость почти не меняется
  const bright: number[] = [];
  {
    const kh = 1 - Math.exp((-2 * Math.PI * 5000) / sr);
    const per = Math.max(1, Math.round(sr * 0.1));
    let yl = 0;
    let acc = 0;
    let cnt = 0;
    for (let i = 0; i < len; i++) {
      yl += kh * (mono[i] - yl);
      const h = mono[i] - yl;
      acc += h * h;
      if (++cnt === per) {
        bright.push(Math.sqrt(acc / cnt));
        acc = 0;
        cnt = 0;
      }
    }
    const mx = bright.reduce((m, v) => Math.max(m, v), 1e-9);
    for (let i = 0; i < bright.length; i++) bright[i] /= mx;
  }

  // Волна для плашки: громкость 40 раз в секунду, с запасом по яркости
  const wave: number[] = [];
  for (let t = 0; t < duration; t += 1 / 40) {
    const a = Math.floor(t * fr);
    const b = Math.min(frames, Math.floor((t + 1 / 40) * fr) + 1);
    let m = 0;
    for (let f = a; f < b; f++) m = Math.max(m, rms[f]);
    wave.push(Math.min(1, Math.pow(m / maxRms, 0.7)));
  }

  return {
    ...findHits(mono, sr, duration),
    wave,
    spec: spectrum(mono, sr, duration),
    bpm,
    beats,
    duration,
    peaks: peaks.map((p) => p / maxPeak),
    loudness,
    bright,
  };
};

// Дроп целиком. Начало — бит, где энергия трека прыгает сильнее всего:
// громкость + верхи (хэты, тарелки), среднее за 4 с после бита против 4 с до.
// Так находится дроп и когда вступление тише на 15 дБ (CELESTIAL), и когда бас
// играет с первой секунды, а на дропе врываются ударные (FAVELA LENTA).
// Конец — где энергия падает на 4 дБ ниже уровня дропа дольше чем на 2 с.
// findDrops возвращает ВСЕ дропы трека по порядку (для выбора вручную),
// у рекомендуемого best = true; findDrop — только рекомендуемый.
export type Drop = { start: number; end: number; strength: number; best: boolean };

export const findDrops = (a: Analysis): Drop[] => {
  const L = a.loudness;
  if (L.length < 100 || !a.beats.length) return [];
  const B = a.bright ?? [];
  const toDb = (v: number) => 20 * Math.log10(Math.max(v, 1e-4));
  const raw0 = L.map((v, i) => toDb(v) + 0.5 * toDb(B[i] ?? v));
  // тишину (начало, конец, паузы) поднимаем до «тихого уровня» трека, чтобы
  // появление звука из тишины не принималось за дроп
  const sorted = [...raw0].sort((x, y) => x - y);
  const med = sorted[Math.floor(sorted.length / 2)];
  const audible = sorted.filter((v) => v > med - 30);
  const floor = audible[Math.floor(audible.length * 0.1)] ?? med;
  const raw = raw0.map((v) => Math.max(v, floor));
  // сглаживаем на ~1 с
  const E = raw.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = -5; k <= 5; k++) {
      if (raw[i + k] != null) {
        s += raw[i + k];
        n++;
      }
    }
    return s / n;
  });
  const W = 40; // 4 с
  const avg = (i0: number, i1: number) => {
    let s = 0;
    let n = 0;
    for (let i = Math.max(0, i0); i < Math.min(E.length, i1); i++) {
      s += E[i];
      n++;
    }
    return n ? s / n : -Infinity;
  };
  // насколько прыгает энергия на каждом бите (не в первые 4 с — там рост из тишины)
  const allRises = a.beats
    .map((t) => {
      const i = Math.round(t * 10);
      return { t, i, rise: i >= W && i + W <= E.length ? avg(i, i + W) - avg(i - W, i) : -Infinity };
    })
    .filter((c) => Number.isFinite(c.rise));
  // Тихое начало короче 4 с: звук просто включился, это не дроп (heg: бас вступает на 2-й секунде,
  // и «дроп» растягивался с 0:04 на весь трек). Есть прыжки дальше — берём их
  const loudMed = toDb([...L].sort((x, y) => x - y)[Math.floor(L.length / 2)]);
  const on = L.findIndex((_, i) => L.slice(i, i + 5).every((v) => toDb(v) > loudMed - 8));
  const later = on > 5 && on < W ? allRises.filter((c) => c.i >= on + W + 5) : allRises;
  const rises = later.some((c) => c.rise >= 1.5) ? later : allRises;
  if (!rises.length) return [];
  const maxRise = Math.max(...rises.map((c) => c.rise));
  if (maxRise < 1.5) return [];
  // конец громкого куска после начала
  const endOf = (i: number) => {
    const level = avg(i, i + W);
    let low = 0;
    for (let j = i + W; j < E.length; j++) {
      low = E[j] < level - 4 ? low + 1 : 0;
      if (low >= 20) return (j - 19) * 0.1;
    }
    // до конца звучания (без тишины в самом конце)
    let j = E.length - 1;
    while (j > i && E[j] < level - 20) j--;
    return (j + 1) * 0.1;
  };
  // Уточняем по громкости без сглаживания (сглаживание сдвигает границы на бит):
  // начало — самый ранний бит рядом, где сразу громко, а перед ним тише;
  // конец — первый бит после последнего громкого удара (удар не обрезаем)
  const dbL = L.map(toDb);
  const mean = (t0: number, t1: number) => {
    let s = 0;
    let n = 0;
    for (let i = Math.max(0, Math.round(t0 * 10)); i < Math.min(dbL.length, Math.round(t1 * 10)); i++) {
      s += dbL[i];
      n++;
    }
    return n ? s / n : -Infinity;
  };
  const beatLen = a.beats.length > 1 ? (a.beats[a.beats.length - 1] - a.beats[0]) / (a.beats.length - 1) : 0.5;
  // Перед дропом бас часто на миг пропадает — где он врывается обратно, там и дроп
  const lowDb = L.map((_, i) => {
    let s = 0;
    for (let k = 0; k < 20; k++) s += (a.low[i * 20 + k] ?? 0) ** 2;
    return toDb(Math.sqrt(s / 20));
  });
  const lowMean = (i0: number, i1: number) => {
    let s = 0;
    for (let i = i0; i < i1; i++) s += lowDb[i] ?? -80;
    return s / (i1 - i0);
  };
  const bassBack = (t: number) => {
    let best: { b: number; d: number } | null = null;
    for (const b of a.beats) {
      const i = Math.round(b * 10);
      if (Math.abs(b - t) > 2.2 || i < 8) continue;
      const d = lowMean(i, i + 20) - lowMean(i - 8, i - 1);
      if (d >= 7 && (!best || d > best.d)) best = { b, d };
    }
    return best?.b;
  };
  const refine = (c: { t: number; end: number }) => {
    const level = mean(c.t, c.t + 4);
    const start =
      bassBack(c.t) ??
      a.beats.find(
        (b) => b >= c.t - 2.5 * beatLen && b <= c.t && mean(b, b + 0.3) >= level - 3 && mean(b - 0.5, b) < level - 6,
      ) ?? c.t;
    let lastLoud = c.end;
    for (let i = Math.round(c.end * 10); i > Math.round(start * 10); i--) {
      if ((dbL[i] ?? -Infinity) >= level - 6) {
        lastLoud = i * 0.1;
        break;
      }
    }
    let end = a.beats.find((b) => b > lastLoud + 0.1) ?? a.duration;
    if (end <= start + 3) end = Math.min(a.duration, c.end);
    return { start, end: Math.min(end, a.duration) };
  };
  // Все заметные прыжки (от 1,5 дБ и не слабее 25% самого сильного), по одному
  // на участок 8 с; громко после них хотя бы 6 с; дроп внутри другого не считаем
  const cands = rises
    .filter((c) => c.rise >= Math.max(1.5, 0.25 * maxRise))
    .filter((c, _, arr) => !arr.some((d) => d !== c && Math.abs(d.t - c.t) < 8 && d.rise > c.rise))
    .map((c) => ({ ...c, end: endOf(c.i) }))
    .sort((x, y) => x.t - y.t);
  // Рекомендуемый: первый сильный (не слабее 60%), после которого громко ≥ 8 с
  const strong = cands.filter((c) => c.rise >= 0.6 * maxRise);
  const pick = strong.find((c) => c.end - c.t >= 8) ?? strong[0];
  const out: Drop[] = [];
  for (const c of cands) {
    const r = refine(c);
    if (c !== pick && r.end - r.start < 6) continue;
    const over = out.find((d) => r.start >= d.start - 0.1 && r.start < d.end - 0.1);
    if (c !== pick && over) {
      // такой же сильный дроп дальше по треку — отдельный, прошлый кончается на нём
      if (c.rise < 0.6 * maxRise || r.start - over.start < 12) continue;
      over.end = r.start;
    }
    // если рекомендуемый попал внутрь предыдущего — предыдущий убираем
    if (c === pick) for (let k = out.length - 1; k >= 0; k--) if (r.start < out[k].end - 0.1) out.splice(k, 1);
    out.push({ ...r, strength: c.rise / maxRise, best: c === pick });
  }
  return out;
};

export const findDrop = (a: Analysis): { start: number; end: number } | null => {
  const d = findDrops(a).find((x) => x.best);
  return d ? { start: d.start, end: d.end } : null;
};

// Самый громкий кусок нужной длины (обычно это дроп), начало — на бите
export const suggestStart = (a: Analysis, length: number) => {
  let best = 0;
  let bestScore = -Infinity;
  for (const b of a.beats) {
    if (b + length > a.duration) break;
    const from = Math.floor(b * 10);
    const to = Math.floor((b + length) * 10);
    let s = 0;
    for (let i = from; i < to; i++) s += a.loudness[i] ?? 0;
    if (s > bestScore) {
      bestScore = s;
      best = b;
    }
  }
  return best;
};
