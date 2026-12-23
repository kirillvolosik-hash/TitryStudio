// Поиск темпа и битов по настоящим ударам в треке.
//
// Как это работает:
// 1) «Сила удара» в каждый момент — как резко выросла громкость низов
//    (бочка, 808) и всего звука по сравнению с предыдущими долями секунды.
// 2) Для каждого темпа от 60 до 200 BPM представляем сетку битов и смотрим,
//    какая в среднем сила удара приходится на её узлы. Правильный темп —
//    тот, где узлы лежат прямо на ударах.
// 3) Половинный/целый темп: у сетки вдвое реже узлов меньше, и они почти всегда
//    попадают на самые сильные удары — поэтому такой вариант получал бы лишние
//    очки. Выравниваем это мягким предпочтением к темпам около 110 BPM.
// 4) Темп и сдвиг уточняются мелким шагом.
// 4а) В пережатых дропах (808 «в кирпич») громкость почти не меняется и удары
//    по ней не видны. Поэтому для точной подстройки к силе ударов добавляется
//    «второй слух» — всплески именно в басу (бочка/808) по спектру.
// 5) Сетка целиком сдвигается к настоящим ударам (общий сдвиг по всему треку).
//    Отдельные биты НЕ подтягиваются: треки делаются в FL с ровным темпом,
//    а подтяжка цеплялась за 808 и хэты, и биты «прыгали» на 50–130 мс.

// Всплески по спектру: насколько выросла громкость каждой частоты до maxHz
// по сравнению с прошлым кадром. В отличие от общей громкости
// видны и в пережатом дропе. Сетку ставим только по басу (150 Гц): верхние тянули её на клэпы.
const bandFlux = (x: Float32Array, sr: number, hop: number, frames: number, maxHz: number): number[] => {
  const N = 1024;
  const bits = Math.log2(N);
  const hann = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  const rev = new Uint16Array(N);
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  const twr = new Float32Array(N / 2).map((_, k) => Math.cos((-2 * Math.PI * k) / N));
  const twi = new Float32Array(N / 2).map((_, k) => Math.sin((-2 * Math.PI * k) / N));
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const top = Math.min(N / 2, Math.max(2, Math.round((maxHz / sr) * N)));
  let prev = new Float32Array(top);
  let cur = new Float32Array(top);
  // окно чуть позже кадра: иначе широкое окно «слышит» удар раньше (~12 мс)
  const lag = Math.round(0.012 * sr);
  const out: number[] = new Array(frames).fill(0);
  for (let f = 0; f < frames; f++) {
    const at = f * hop + Math.round(hop / 2) - N / 2 - lag;
    for (let i = 0; i < N; i++) {
      const j = at + i;
      re[rev[i]] = j >= 0 && j < x.length ? x[j] * hann[i] : 0;
      im[rev[i]] = 0;
    }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1;
      const step = N / size;
      for (let i = 0; i < N; i += size) {
        for (let k = 0; k < half; k++) {
          const wr = twr[k * step];
          const wi = twi[k * step];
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
    let sum = 0;
    for (let k = 1; k < top; k++) {
      cur[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
      const d = f > 0 ? cur[k] - prev[k] : 0;
      if (d > 0) sum += d;
    }
    out[f] = sum / top;
    [prev, cur] = [cur, prev];
  }
  return out;
};

export type TempoResult = { bpm: number; beats: number[] };

// fixed — темп, вписанный вручную («Темп из FL»): тогда темп не угадывается,
// он только уточняется в пределах ±1% и по звуку ставится сетка на удары
export const trackBeats = (x: Float32Array, sr: number, fixed?: number): TempoResult => {
  // ---------- 1) сила ударов ----------
  const k = 1 - Math.exp((-2 * Math.PI * 150) / sr); // фильтр низов ~150 Гц
  let y = 0;
  const lo = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    y += k * (x[i] - y);
    lo[i] = y;
  }
  const hop = Math.round(sr * 0.01);
  const fr = sr / hop; // кадров в секунду (≈100)
  const eb: number[] = [];
  const ea: number[] = [];
  for (let i = 0; i + hop < x.length; i += hop) {
    let mb = 0;
    let ma = 0;
    for (let j = i; j < i + hop; j++) {
      mb = Math.max(mb, Math.abs(lo[j]));
      ma = Math.max(ma, Math.abs(x[j]));
    }
    eb.push(Math.log1p(40 * mb));
    ea.push(Math.log1p(40 * ma));
  }
  const rise = (e: number[]) =>
    e.map((v, i) => Math.max(0, v - Math.max(e[i - 3] ?? v, e[i - 2] ?? v, e[i - 1] ?? v)));
  const rb = rise(eb);
  const ra = rise(ea);
  const mb = rb.reduce((m, v) => Math.max(m, v), 1e-9);
  const ma = ra.reduce((m, v) => Math.max(m, v), 1e-9);
  const env = rb.map((v, i) => v / mb + (0.4 * ra[i]) / ma);
  if (env.length < fr * 4) return { bpm: 120, beats: [] };

  const at = (t: number) => {
    const i = Math.floor(t);
    const f = t - i;
    return (env[i] ?? 0) * (1 - f) + (env[i + 1] ?? 0) * f;
  };
  // Средняя сила удара на узлах сетки при лучшем сдвиге
  const score = (bpm: number, phaseSteps: number) => {
    const period = (fr * 60) / bpm;
    let best = -1;
    let bestPhase = 0;
    for (let s = 0; s < phaseSteps; s++) {
      const p = (s / phaseSteps) * period;
      let sum = 0;
      let n = 0;
      for (let t = p; t < env.length - 1; t += period) {
        sum += at(t);
        n++;
      }
      const v = sum / Math.max(1, n);
      if (v > best) {
        best = v;
        bestPhase = p;
      }
    }
    return { score: best, phase: bestPhase };
  };

  // «Судья»: удары по всем частотам (бочка, клэп, хэт). Видит удары и там,
  // где громкость стоит на месте (пережатый дроп). Только сравнивает готовые
  // темпы между собой — сетку по нему не ставим (тянет её на клэпы)
  let allFlux: number[] | null = null;
  const judge = (bpm: number) => {
    const all = (allFlux ??= bandFlux(x, sr, hop, env.length, 16000));
    const period = (fr * 60) / bpm;
    let best = 0;
    for (let p = 0; p < period; p += 0.5) {
      let s = 0;
      let n = 0;
      for (let t = p; t < all.length - 2; t += period) {
        const i = Math.round(t);
        s += Math.max(all[i - 1] ?? 0, all[i], all[i + 1] ?? 0);
        n++;
      }
      best = Math.max(best, s / Math.max(1, n));
    }
    return best;
  };

  const useFixed = fixed != null && fixed >= 30 && fixed <= 300;
  let bestB = useFixed ? fixed : 100;
  if (!useFixed) bestB = guessTempo();
  function guessTempo(): number {
  // ---------- 2) + 3) грубый поиск темпа с предпочтением ~110 BPM ----------
  const prior = (bpm: number) => Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.6) ** 2);
  const raw = new Map<number, number>();
  for (let bpm = 60; bpm <= 200; bpm += 0.5) {
    raw.set(bpm, score(bpm, Math.max(8, Math.round((fr * 60) / bpm))).score);
  }
  const sc = (b: number) => {
    let m = 0;
    for (let d = -1; d <= 1; d += 0.5) m = Math.max(m, raw.get(Math.round((b + d) * 2) / 2) ?? 0);
    return m;
  };
  // Настоящий темп поддерживают его гармоники: половинная сетка (каждый
  // второй бит) и удвоенная (с долями между битами)
  let bestB = 100;
  let bestS = -1;
  for (let bpm = 60; bpm <= 200; bpm += 0.5) {
    const support = sc(bpm) + (bpm / 2 >= 60 ? 0.5 * sc(bpm / 2) : 0) + (bpm * 2 <= 200 ? 0.25 * sc(bpm * 2) : 0);
    const weighted = support * prior(bpm);
    if (weighted > bestS) {
      bestS = weighted;
      bestB = bpm;
    }
  }

  // ---------- 3б) проверка «тройками» ----------
  // В фонке хэты часто идут тройками: тогда сетка в 1,5 (или 4/3, 5/4) раза
  // быстрее настоящей тоже попадает на удары (CELESTIAL TikTok: 137 вместо 91).
  // Отличие — настоящий темп повторяется и на уровне тактов: удары через 1, 2 и
  // 4 бита похожи друг на друга. Берём соседний темп, только если он так же
  // хорошо ложится на удары и заметно лучше повторяется по тактам.
  const mean = env.reduce((a, v) => a + v, 0) / env.length;
  const xc = env.map((v) => v - mean);
  const acCache = new Map<number, number>();
  const acAt = (l: number) => {
    let v = acCache.get(l);
    if (v == null) {
      v = 0;
      for (let i = 0; i + l < xc.length; i++) v += xc[i] * xc[i + l];
      v /= xc.length - l;
      acCache.set(l, v);
    }
    return v;
  };
  const acL = (lag: number) => {
    const i = Math.floor(lag);
    const f = lag - i;
    return acAt(i) * (1 - f) + acAt(i + 1) * f;
  };
  const ac0 = acAt(0) || 1e-9;
  // с допуском ±1% по темпу, чтобы мелкая неточность не меняла решение
  const bar = (bpm: number) => {
    let m = -Infinity;
    for (let d = -0.01; d <= 0.0101; d += 0.0025) {
      const L = (fr * 60) / (bpm * (1 + d));
      m = Math.max(m, (acL(L) + acL(2 * L) + acL(4 * L)) / 3 / ac0);
    }
    return m;
  };
  const chosen = bestB;
  let bestW = -Infinity;
  for (const r of [2 / 3, 3 / 2, 3 / 4, 4 / 3, 4 / 5, 5 / 4]) {
    const alt = Math.round(chosen * r * 2) / 2;
    if (alt < 60 || alt > 200) continue;
    const b = bar(alt);
    // Обычно соседний темп должен ложиться на удары почти так же (≥85%).
    // Исключение — темп ×3/4 при очень сильном выигрыше по тактам (+0,15):
    // хватает и 50%. Так бывает, когда 808 играет рисунком «3-3-2» (фанк) и
    // сам образует ложную сетку в 4/3 раза быстрее (FAVELA LENTA: 101,5 вместо 76)
    const gridOk = sc(alt) >= (r === 3 / 4 && b > bar(chosen) + 0.15 ? 0.5 : 0.85) * sc(chosen);
    if (b > bar(chosen) + 0.025 && b * prior(alt) > bestW && gridOk) {
      bestW = b * prior(alt);
      bestB = alt;
    }
  }

    // ---------- 3в) проверка «дыры» ----------
    // Бонус за гармоники (шаг 2–3) считается в пределах 60–200, и у темпов
    // 100–120 его нет вовсе: и половинный, и двойной выпадают за край. Из-за
    // этого настоящий 105,8 проигрывал 120,5 (CELESTIAL 2). Если есть темп, не
    // кратный выбранному, который лучше ложится на удары и лучше повторяется
    // по тактам, — между ними решает судья. На коротких отрывках (15 с) сами
    // очки шаткие и зависят даже от декодера mp3, поэтому без судьи нельзя.
    {
      const c0 = bestB;
      const cands: number[] = [];
      for (let bpm = 60; bpm <= 200; bpm += 0.5) {
        const r = bpm / c0;
        if ([1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 4 / 3, 3 / 2, 2, 3].some((h) => Math.abs(r / h - 1) < 0.03)) continue;
        const v = sc(bpm);
        if (v < sc(c0) || v < sc(bpm - 0.5) || v < sc(bpm + 0.5)) continue;
        if (bar(bpm) <= bar(c0)) continue;
        cands.push(bpm);
      }
      if (cands.length) {
        const jp = (b: number) => judge(b) * prior(b);
        let bj = Math.max(jp(c0 - 0.5), jp(c0), jp(c0 + 0.5)) * 1.05; // чтобы сменить, кандидат должен быть лучше на 5%
        for (const c of cands) {
          const j = jp(c);
          if (j > bj) {
            bj = j;
            bestB = c;
          }
        }
      }
    }

    // ---------- 3г) «кирпич» ----------
    // Трек пережат так, что громкость не повторяется вообще ни на каком темпе (heg: 140 вместо 105).
    // Тогда повторение по тактам сравниваем по спектру — там бочка, клэп и хэты видны.
    if (bar(bestB) < 0.1) {
      const all = (allFlux ??= bandFlux(x, sr, hop, env.length, 16000));
      const mid = all.reduce((q, v) => q + v, 0) / all.length;
      const z = all.map((v) => v - mid);
      const z0 = z.reduce((q, v) => q + v * v, 0) / z.length || 1e-9;
      const cache = new Map<number, number>();
      const ac = (l: number) => {
        let v = cache.get(l);
        if (v == null) {
          v = 0;
          for (let i = 0; i + l < z.length; i++) v += z[i] * z[i + l];
          v /= (z.length - l) * z0;
          cache.set(l, v);
        }
        return v;
      };
      const rep = (bpm: number) => {
        let m = -Infinity;
        for (let d = -0.01; d <= 0.0101; d += 0.0025) {
          const L = (fr * 60) / (bpm * (1 + d));
          m = Math.max(m, (ac(Math.round(L)) + ac(Math.round(2 * L)) + ac(Math.round(4 * L))) / 3);
        }
        return m;
      };
      const c0 = bestB;
      let top = rep(c0) + 0.08; // менять — только при явном выигрыше
      for (const r of [3 / 4, 4 / 3, 2 / 3, 3 / 2]) {
        const alt = Math.round(c0 * r * 2) / 2;
        if (alt < 60 || alt > 200 || sc(alt) < 0.85 * sc(c0) || judge(alt) < judge(c0)) continue;
        const v = rep(alt);
        if (v > top) {
          top = v;
          bestB = alt;
        }
      }
    }

    return bestB;
  }

  // ---------- 4) точный темп и сдвиг ----------
  const span = useFixed ? bestB * 0.01 : 1.5;
  const fine = () => {
    let fb = bestB;
    let fScore = -1;
    let fPhase = 0;
    for (let bpm = bestB - span; bpm <= bestB + span; bpm += 0.01) {
      const r = score(bpm, Math.max(24, Math.round((fr * 60) / bpm) * 3));
      if (r.score > fScore) {
        fScore = r.score;
        fb = bpm;
        fPhase = r.phase;
      }
    }
    return { fb, fPhase };
  };
  let { fb, fPhase } = fine();

  // ---------- 4а) запасной «слух» по басу ----------
  // Ещё раз уточняем, добавив всплески баса. Если ответ почти тот же (до 0,3%) —
  // обычный трек, оставляем как было (сетка проверена на слух). Если заметно
  // другой — громкость удары не видела (пережатый дроп), берём новый.
  {
    const base = env.slice();
    const fl = bandFlux(x, sr, hop, env.length, 150);
    const srt = fl.slice().sort((p, q) => p - q);
    const fm = srt[Math.floor(srt.length * 0.99)] || 1e-9;
    for (let i = 0; i < env.length; i++) env[i] += 0.25 * Math.min(1.5, fl[i] / fm);
    const alt = fine();
    let useAlt = false;
    if (Math.abs(alt.fb / fb - 1) > 0.003) {
      useAlt = judge(alt.fb) > judge(fb);
    }
    if (useAlt) ({ fb, fPhase } = alt);
    else for (let i = 0; i < env.length; i++) env[i] = base[i];
  }
  const period = (fr * 60) / fb;
  // ---------- 4б) не стоит ли сетка на полбита мимо ----------
  // В плотном треке средняя сила на узлах почти одинакова, и сетка могла встать между битами (heg).
  // Сравниваем с допуском ±40 мс; двигаем, только если согласны и громкость, и бас
  {
    const on = (e: number[], from: number) => {
      let sum = 0;
      let n = 0;
      for (let t = from; t < e.length - 5; t += period) {
        const i = Math.round(t);
        let m = 0;
        for (let d = -4; d <= 4; d++) m = Math.max(m, e[i + d] ?? 0);
        sum += m;
        n++;
      }
      return sum / Math.max(1, n);
    };
    const half = (e: number[]) => on(e, fPhase + period / 2) / (on(e, fPhase) || 1e-9);
    if (half(env) > 1.08 && half(bandFlux(x, sr, hop, env.length, 150)) > 1.03) fPhase = (fPhase + period / 2) % period;
  }

  // ---------- 5) общий сдвиг сетки к настоящим ударам ----------
  const win = Math.round(0.07 * fr);
  const grid: number[] = [];
  for (let t = fPhase; t < env.length - 1; t += period) grid.push(t);
  const offs = grid.map((t) => {
    let bi = -1;
    let bv = 0;
    for (let d = -win; d <= win; d++) {
      const v = env[Math.round(t) + d] ?? 0;
      if (v > bv) {
        bv = v;
        bi = d;
      }
    }
    return bv > 0.15 ? bi : null;
  });
  const median = (a: number[]) => a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)];
  const found = offs.filter((v): v is number => v != null);
  const o = found.length ? median(found) : 0;
  // чуть раньше удара: склейка на кадр раньше незаметна, а опоздание видно
  const beats = grid.map((t) => (t + o) / fr - 0.005);

  return { bpm: (60 * fr) / period, beats };
};
