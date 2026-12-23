import type { Segment } from "../remotion/BeatVideo";
import type { Box, HeadTrack } from "../remotion/framing";
import { GRID, Rhythm, hitsOf, rateFor } from "./videoRhythm";
import { fitMedia } from "../remotion/framing";

export type Clip = {
  name: string;
  url: string;
  kind: "video" | "image";
  duration: number; // для картинок — бесконечность
  width?: number;
  height?: number;
  face?: Box | null; // где лицо, доли 0..1
  faceManual?: boolean; // поставлено кликом вручную
  faceVer?: number; // какой версией автопоиска проверено
  head?: HeadTrack | null; // где голова в каждый момент клипа (по позе человека)
  headVer?: number; // какой версией слежения проверено
  luma?: number; // средняя яркость 0..1 — для ровной «плёнки»
  rhythm?: Rhythm | null; // темп, биты и движение видео
  speed?: number; // ручная правка скорости: множитель к автоматической (1 — как есть)
  momentAt?: number; // ручной выбор момента: секунда клипа, с которой брать кусок
  rejected?: number[]; // отрывки (начала, сек), которые Кирилл забраковал через помощника — их больше не берём
  auto?: string; // картинку нашла сама студия (id в Wikimedia Commons) — её можно заменить другой
  credit?: string; // автор и лицензия найденного фото (для CC BY — указать в описании ролика)
  autoSub?: string; // для какого подстиля найдена (у «Психеи» — статуи, у «Панелек» — дворы и т.д.)
  role?: string; // для фона подстилей: "hero" — главная картинка, "texture" — просвечивает фоном
  cut?: string; // статуя, вырезанная из фона (PNG с прозрачностью); "" — пробовали, не отделилась
  crop?: number[]; // поля скана у найденной картинки (доли: слева, сверху, справа, снизу)
  autoTrack?: string; // для какого трека найдена: новый трек в «Силуэте» — новые картинки
  cutW?: number;
  cutH?: number;
  tiktok?: string; // танец, который студия сама скачала с аккаунта из dances.json (id видео в TikTok)
  author?: string; // ник автора этого танца
};

// Лучший кусок видео длиной need (сек видео): много движения и громкая
// музыка (дроп), начало — на бите видео с резким рывком. Уже взятые куски
// штрафуем, чтобы не повторяться
// Состояние движения клипа в момент t (сек клипа): где в итоговом кадре главная
// масса движения, куда и как быстро она едет, сила движения, карта движения.
// Нужно, чтобы конец одного куска «перетекал» в начало следующего
type Motion = { x: number; y: number; vx: number; vy: number; e: number; g: number[] };
const motionAt = (
  clip: Clip,
  r: Rhythm,
  t: number,
  rate: number,
  frame: [number, number],
): Motion | null => {
  if (!r.cx || !r.cy || !r.grid || !clip.width || !clip.height) return null;
  const n = r.cx.length;
  const k = Math.max(1, Math.min(n - 2, Math.round(t / r.step)));
  const f = fitMedia(clip.width, clip.height, frame[0], frame[1], clip.face);
  const toX = (cx: number) => (f.left + cx * clip.width! * f.scale) / frame[0];
  const toY = (cy: number) => (f.top + cy * clip.height! * f.scale) / frame[1];
  const dt = (2 * r.step) / rate; // реальные секунды между k-1 и k+1
  const g = r.grid.slice(k * GRID * GRID, (k + 1) * GRID * GRID);
  return {
    x: toX(r.cx[k]),
    y: toY(r.cy[k]),
    vx: (toX(r.cx[k + 1]) - toX(r.cx[k - 1])) / dt,
    vy: (toY(r.cy[k + 1]) - toY(r.cy[k - 1])) / dt,
    e: r.motion[k] ?? 0,
    g: g.length === GRID * GRID ? g : new Array(GRID * GRID).fill(1000 / (GRID * GRID)),
  };
};

// Насколько плохо конец A стыкуется с началом B (0 — идеально)
const joinCost = (a: Motion, b: Motion) => {
  const pos = Math.hypot(a.x - b.x, a.y - b.y);
  const vel = Math.min(1.5, Math.hypot(a.vx - b.vx, a.vy - b.vy));
  const en = Math.abs(a.e - b.e);
  let gd = 0;
  for (let i = 0; i < a.g.length; i++) gd += Math.abs(a.g[i] - b.g[i]);
  gd /= 2000; // 0..1
  return 1.0 * pos + 0.7 * vel + 0.5 * en + 1.4 * gd;
};

// Все возможные начала куска (на битах клипа) с оценкой «насколько там танцуют»
const startCandidates = (r: Rhythm, duration: number, need: number) => {
  const hits = hitsOf(r.motion);
  const maxHit = Math.max(...hits, 1e-6);
  const at = (arr: number[], t: number) => arr[Math.round(t / r.step)] ?? 0;
  const mean = (arr: number[], a: number, b: number) => {
    const i0 = Math.max(0, Math.round(a / r.step));
    const i1 = Math.min(arr.length, Math.round(b / r.step));
    let s = 0;
    for (let i = i0; i < i1; i++) s += arr[i];
    return i1 > i0 ? s / (i1 - i0) : 0;
  };
  const out: { b: number; base: number }[] = [];
  for (const b of r.beats) {
    if (b + need > duration - 0.05) break;
    if (skipIntro(b, need, duration)) continue;
    const hit = Math.max(at(hits, b - r.step), at(hits, b), at(hits, b + r.step)) / maxHit;
    const energy = mean(r.motion, b, b + need) * 0.65 + mean(r.loud, b, b + need) * 0.35;
    const edge = (b < 1 ? 0.25 : 0) + (b + need > duration - 0.5 ? 0.15 : 0);
    out.push({ b, base: energy + 0.35 * hit - edge });
  }
  return out;
};

// Первые секунды видео — обычно заход в кадр, присел, подошёл: танец ещё не начался.
// Такие места не берём (если видео достаточно длинное, чтобы было из чего выбирать)
const INTRO = 3;
const skipIntro = (b: number, need: number, duration: number) => b < INTRO && duration > need + INTRO + 3;

const pickMoment = (
  r: Rhythm,
  duration: number,
  need: number,
  used: [number, number][],
  // Если задано — подбираем начало так, чтобы оно продолжало движение предыдущего куска
  join?: (start: number) => number,
) => {
  const hits = hitsOf(r.motion);
  const maxHit = Math.max(...hits, 1e-6);
  const at = (arr: number[], t: number) => arr[Math.round(t / r.step)] ?? 0;
  const mean = (arr: number[], a: number, b: number) => {
    const i0 = Math.max(0, Math.round(a / r.step));
    const i1 = Math.min(arr.length, Math.round(b / r.step));
    let s = 0;
    for (let i = i0; i < i1; i++) s += arr[i];
    return i1 > i0 ? s / (i1 - i0) : 0;
  };
  let best: number | null = null;
  let bestScore = -Infinity;
  for (const b of r.beats) {
    if (b + need > duration - 0.05) break;
    if (skipIntro(b, need, duration)) continue;
    // Рывок на самом ударе (±1 кадр анализа)
    const hit = Math.max(at(hits, b - r.step), at(hits, b), at(hits, b + r.step)) / maxHit;
    const energy = mean(r.motion, b, b + need) * 0.65 + mean(r.loud, b, b + need) * 0.35;
    const overlap = used.reduce(
      (s, [u0, u1]) => s + Math.max(0, Math.min(u1, b + need) - Math.max(u0, b)),
      0,
    );
    // Самое начало и самый конец видео — обычно ещё/уже не танцуют
    const edge = (b < 1 ? 0.25 : 0) + (b + need > duration - 0.5 ? 0.15 : 0);
    const score = (energy + 0.35 * hit - (overlap / need) * 0.8 - edge) * (join ? 0.6 : 1) - (join ? join(b) : 0);
    if (score > bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return best;
};

// Другой хороший момент клипа (для просьбы «возьми другой момент»): лучший по оценке из тех,
// что почти не пересекаются с текущим куском [cur, cur+need]
export const alternativeMoment = (clip: Clip, need: number, cur: number, skip: number[] = []): number | null => {
  const r = clip.kind === "video" ? clip.rhythm : null;
  if (!r) return null;
  const list = startCandidates(r, clip.duration, need)
    .filter(({ b }) => [cur, ...skip].every((c) => Math.abs(b - c) >= 0.5 * need))
    .sort((a, b) => b.base - a.base);
  if (list.length) return list[0].b;
  // Все хорошие уже забракованы — берём бит подальше от забракованных, лишь бы не то же самое
  const far = startCandidates(r, clip.duration, need)
    .map(({ b }) => ({ b, d: Math.min(...[cur, ...skip].map((c) => Math.abs(b - c))) }))
    .filter(({ d }) => d >= 0.25 * need)
    .sort((a, b) => b.d - a.d);
  return far.length ? far[0].b : null;
};

// Лучшие места клипа для помощника: начала на бите, где танцуют, с оценкой 0–10,
// не ближе половины куска друг к другу (чтобы это были разные отрывки)
export const goodMoments = (clip: Clip, need: number, max = 8): { at: number; score: number }[] => {
  const r = clip.kind === "video" ? clip.rhythm : null;
  if (!r) return [];
  const all = startCandidates(r, clip.duration, need).sort((a, b) => b.base - a.base);
  if (!all.length) return [];
  const top = all[0].base;
  const low = all[all.length - 1].base;
  const picked: typeof all = [];
  for (const c of all) {
    if (picked.length >= max) break;
    if (picked.every((p) => Math.abs(p.b - c.b) >= 0.5 * need)) picked.push(c);
  }
  return picked
    .map(({ b, base }) => ({ at: Math.round(b * 10) / 10, score: Math.round(top > low ? ((base - low) / (top - low)) * 10 : 10) }))
    .sort((a, b) => a.at - b.at);
};

// Секунда, которую назвал помощник, — ставим на ближайший бит клипа (если он в пределах 0,6 с),
// чтобы кусок начинался на ударе, а не посреди движения
export const snapMoment = (clip: Clip, t: number): number => {
  const beats = clip.kind === "video" ? clip.rhythm?.beats : null;
  if (!beats?.length) return t;
  const near = beats.reduce((m, b) => (Math.abs(b - t) < Math.abs(m - t) ? b : m), beats[0]);
  return Math.abs(near - t) <= 0.6 ? near : t;
};

// Простой генератор случайных чисел с «зерном»: одна и та же кнопка
// «перемешать» даёт одинаковый результат в предпросмотре и в рендере
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

// Рамка кадрирования для куска. Лицо, отмеченное на миниатюре, может быть из
// другого места видео (заход в кадр, присел), а в самом танце танцор ниже.
// Сдвигаем рамку к центру движения в этом куске — наполовину, чтобы было видно танец.
// Только для первого клипа: остальные Кирилл просил не трогать
const framingFace = (clip: Clip, r: Rhythm | null | undefined, trim: number, need: number): Box | null => {
  if (!clip.face) return clip.kind === "video" ? { x: 0, y: 0, w: 1, h: 1 } : null;
  if (!r || !r.cy || clip.kind !== "video") return clip.face;
  const a = Math.max(0, Math.round(trim / r.step));
  const b = Math.min(r.cy.length, Math.round((trim + need) / r.step));
  if (b <= a) return clip.face;
  let sum = 0;
  for (let i = a; i < b; i++) sum += r.cy[i];
  const move = sum / (b - a);
  const f = clip.face;
  const diff = move - (f.y + f.h / 2);
  if (Math.abs(diff) < 0.1) return f;
  const y = Math.min(1 - f.h, Math.max(0, f.y + diff * 0.5));
  return { ...f, y };
};

export const buildSegments = (opts: {
  clips: Clip[];
  beats: number[]; // секунды трека
  start: number;
  length: number;
  cutEvery: number; // склейка каждые N битов
  shuffle: number; // 0 — по порядку, иначе зерно
  from?: number; // клипы начинаются отсюда (после интро), сек
  to?: number; // и кончаются здесь (перед обрывом в чёрное)
  trackBpm?: number; // темп трека — под него подгоняем скорость видео
  tempoSync?: boolean; // подгонять скорость видео под темп
  bestMoment?: boolean; // брать самый «танцевальный» кусок на бите
  matchCuts?: boolean; // подбирать начало куска так, чтобы движение продолжалось через склейку
  frame?: [number, number]; // размер ролика (для положения танцора в кадре)
}): { segments: Segment[]; relBeats: number[] } => {
  const { clips, beats, start, length, cutEvery, shuffle } = opts;
  const from = opts.from ?? 0;
  const to = opts.to ?? length;
  const relBeats = beats
    .map((b) => b - start)
    .filter((b) => b >= -0.001 && b < length);

  // Склейки считаем от первого удара куска: если он стоит прямо в начале
  // (в пределах 0,15 с), то он — первая доля такта, и первая склейка
  // приходится ровно через cutEvery долей после него
  const inRange = relBeats.filter((b) => b > from - 0.001 && b < to - 0.001);
  const anchored = inRange.length > 0 && inRange[0] - from < 0.15;
  const cuts = [from];
  inRange.forEach((b, i) => {
    const idx = anchored ? i : i + 1; // номер бита от начала такта
    if (idx > 0 && idx % cutEvery === 0 && b - cuts[cuts.length - 1] > 0.15) {
      cuts.push(b);
    }
  });
  if (to - cuts[cuts.length - 1] < 0.15 && cuts.length > 1) cuts.pop();
  cuts.push(to);

  if (clips.length === 0) return { segments: [], relBeats };

  const rand = rng(shuffle || 1);
  const order = clips.map((_, i) => i);
  const cursor = clips.map((c) =>
    shuffle && c.kind === "video" ? rand() * Math.max(0, c.duration - 1) : 0,
  );

  const used: [number, number][][] = clips.map(() => []);
  const segments: Segment[] = [];
  // Какой клип в каком куске (порядок или случайно) — выбираем заранее
  const picks: number[] = [];
  {
    let p = -1;
    for (let i = 0; i < cuts.length - 1; i++) {
      let idx = order[i % order.length];
      if (shuffle && clips.length > 1) {
        do idx = Math.floor(rand() * clips.length);
        while (idx === p);
      }
      p = idx;
      picks.push(idx);
    }
  }
  const nSeg = picks.length;
  const frame = opts.frame ?? [1080, 1080];
  const infos = picks.map((idx, i) => {
    const clip = clips[idx];
    const r = clip.kind === "video" ? clip.rhythm : null;
    let rate = 1;
    if (r && opts.tempoSync && opts.trackBpm) rate = rateFor(r.bpm, opts.trackBpm);
    if (clip.kind === "video" && clip.speed) rate *= clip.speed;
    return { idx, clip, r, rate, need: (cuts[i + 1] - cuts[i]) * rate };
  });

  // Стыки по движению: моменты для ВСЕЙ цепочки выбираем сразу, чтобы конец
  // каждого куска вёл в начало следующего (в том числе у первого клипа:
  // он подбирается под второй, а не сам по себе)
  const pre: (number | null)[] = new Array(nSeg).fill(null);
  if (opts.matchCuts) {
    const cands = infos.map(({ clip, r, rate, need }) => {
      if (!r || clip.momentAt != null) return null; // момент задан вручную — в подбор стыков не входит
      const list = startCandidates(r, clip.duration, need)
        .map(({ b, base }) => ({
          b,
          base,
          start: motionAt(clip, r, b + 0.1 * rate, rate, frame),
          end: motionAt(clip, r, b + need - 0.1 * rate, rate, frame),
        }))
        .filter((c) => c.start && c.end);
      return list.length ? list : null;
    });
    let i = 0;
    while (i < nSeg) {
      if (!cands[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < nSeg && cands[j + 1]) j++;
      // Viterbi по участку i..j: максимум (польза момента − плохой стык)
      const dp: number[][] = [];
      const back: number[][] = [];
      for (let k = i; k <= j; k++) {
        const cur = cands[k]!;
        dp.push(cur.map(() => -Infinity));
        back.push(cur.map(() => -1));
        cur.forEach((c, ci) => {
          if (k === i) {
            dp[k - i][ci] = 0.6 * c.base;
            return;
          }
          cands[k - 1]!.forEach((pc, pi) => {
            const v = dp[k - 1 - i][pi] - joinCost(pc.end!, c.start!) + 0.6 * c.base;
            if (v > dp[k - i][ci]) {
              dp[k - i][ci] = v;
              back[k - i][ci] = pi;
            }
          });
        });
      }
      let bi = dp[j - i].reduce((m, v, x, arr) => (v > arr[m] ? x : m), 0);
      for (let k = j; k >= i; k--) {
        pre[k] = cands[k]![bi].b;
        bi = back[k - i][bi];
      }
      i = j + 1;
    }
  }

  // Где закончился предыдущий кусок: состояние движения в его последних кадрах
  let prevEnd: Motion | null = null;
  for (let i = 0; i < cuts.length - 1; i++) {
    const { idx, clip, r, rate, need } = infos[i];
    let trim = 0;
    // Подбор стыка: начало этого куска должно продолжать движение предыдущего
    const join =
      r && opts.matchCuts && prevEnd
        ? (start: number) => {
            const m = motionAt(clip, r, start + 0.1 * rate, rate, frame);
            return m ? joinCost(prevEnd!, m) : 0;
          }
        : undefined;
    // Момент из общей цепочки стыков; если клип уже брали в этом месте — ищем заново
    const planned = pre[i];
    const planOverlap =
      planned == null
        ? 0
        : used[idx].reduce(
            (sum, [u0, u1]) => sum + Math.max(0, Math.min(u1, planned + need) - Math.max(u0, planned)),
            0,
          );
    const fixed =
      clip.kind === "video" && clip.momentAt != null
        ? Math.max(0, Math.min(clip.momentAt, Math.max(0, clip.duration - need)))
        : null;
    const moment =
      fixed != null
        ? fixed
        : planned != null && planOverlap < 0.4 * need
        ? planned
        : r && (opts.bestMoment || join)
          ? pickMoment(r, clip.duration, need, used[idx], join)
          : null;
    if (moment != null) {
      trim = moment;
      used[idx].push([moment, moment + need]);
    } else if (clip.kind === "video") {
      // Каждый раз берём следующий кусок клипа, а не одно и то же начало
      if (cursor[idx] + need > clip.duration) cursor[idx] = 0;
      trim = Math.max(0, Math.min(cursor[idx], clip.duration - need));
      cursor[idx] += need;
    }
    // Состояние движения в последних кадрах этого куска — для стыка со следующим
    prevEnd = r ? motionAt(clip, r, trim + need - 0.1 * rate, rate, frame) : null;
    segments.push({
      src: clip.url,
      kind: clip.kind,
      start: cuts[i],
      end: cuts[i + 1],
      trim,
      loop: clip.kind === "video" && trim + need > clip.duration - 0.05,
      rate,
      track: r && r.cx && r.cy ? { step: r.step, cx: r.cx, cy: r.cy } : null,
      iw: clip.width,
      ih: clip.height,
      // Видео без найденного лица (танцы в полный рост, силуэты, шлемы):
      // показываем кадр целиком, чтобы не срезать голову
      rawFace: clip.face ?? (clip.kind === "video" ? { x: 0, y: 0, w: 1, h: 1 } : null),
      face: i === 0 ? framingFace(clip, r, trim, need) : (clip.face ?? (clip.kind === "video" ? { x: 0, y: 0, w: 1, h: 1 } : null)),
      head: clip.head ?? null,
      luma: clip.luma,
    });
  }
  return { segments, relBeats: relBeats.filter((b) => b >= 0) };
};

// Рывок в бит: внутри каждого бита видео сначала бежит быстрее, потом
// замедляется (в среднем скорость та же, поэтому куски по-прежнему попадают
// в сетку). Ход танца «щёлкает» ровно на ударе трека. Каждый бит — отдельный
// короткий кусок с своей скоростью; sub — «не склейка», эффекты на нём не срабатывают
export const beatSnap = (segments: Segment[], relBeats: number[], strength: number): Segment[] => {
  if (strength <= 0) return segments;
  const out: Segment[] = [];
  for (const s of segments) {
    if (s.kind !== "video" || s.loop) {
      out.push(s);
      continue;
    }
    const rate = s.rate ?? 1;
    // Рывок начинаем чуть раньше удара (на ~2 кадра): глаз и ухо ждут щелчок на самом ударе
    const lead = 0.08;
    const marks = [
      s.start,
      ...relBeats.filter((b) => b > s.start + 0.12 + lead && b < s.end - 0.12).map((b) => b - lead),
      s.end,
    ];
    const onBeat = (u: number) => u === s.start ? relBeats.some((b) => Math.abs(b - u) < 0.04) : true;
    let vt = s.trim; // где сейчас в клипе
    let first = true;
    for (let i = 0; i < marks.length - 1; i++) {
      const u0 = marks[i];
      const u1 = marks[i + 1];
      const D = u1 - u0;
      const V = D * rate; // сколько видео проходит за этот бит
      if (D < 0.3 || !onBeat(u0)) {
        out.push({ ...s, start: u0, end: u1, trim: vt, rate, sub: !first });
        first = false;
        vt += V;
        continue;
      }
      const a = 0.25 + 0.3 * strength; // доля видео, которая проходит в первую четверть бита
      const uA = u0 + D * 0.25;
      out.push({ ...s, start: u0, end: uA, trim: vt, rate: (a * V) / (D * 0.25), sub: !first });
      out.push({ ...s, start: uA, end: u1, trim: vt + a * V, rate: ((1 - a) * V) / (D * 0.75), sub: true });
      first = false;
      vt += V;
    }
  }
  return out;
};
