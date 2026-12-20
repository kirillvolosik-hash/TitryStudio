import React, { useLayoutEffect, useRef } from "react";
import { random } from "remotion";

// «Плавящиеся» буквы (текстуры Кровь и Токсик).
// Слово рисуется на холсте, и по пикселям ищется, где буквы касаются низа строки («ножки»:
// низ стоек, низ «о» и т. п.). Подтёки — это сами буквы, растянутые вниз по столбцам пикселей:
// струя ровно той ширины, что ножка буквы, и выглядит её продолжением; низ всех букв слегка оседает.
// На конце струи — тяжёлая капля; у длинных струй капли раз за разом срываются и падают.
// Слово плавится всё время, пока оно на экране (life — сколько секунд оно там стоит): буквы оседают,
// струи тянутся дальше, появляются новые, под словом набирается лужа. Чем дольше слово стоит,
// тем глубже оно уходит — у очень долгого к концу почти ничего не остаётся (но не до нуля).
// Холст — только белая форма; цвет, «толща», объём, блики и тень делает SVG-фильтр (MeltFilter):
// размытие + порог сливают буквы, струи и капли в одну жидкость.
// Всё зависит только от времени a (секунды с появления слова) — кадры в mp4 совпадают с предпросмотром.

export type MeltKind = "blood" | "toxic";
export type MeltFont = { family: string; weight: number; italic?: boolean; track?: number };

type Glyphs = {
  dpr: number;
  W: number; // размер холста в пикселях устройства
  H: number;
  Wc: number; // размер холста в CSS px
  Hc: number;
  padX: number; // холст выходит за слово на столько CSS px слева и сверху
  padTop: number;
  src: HTMLCanvasElement; // слово как есть (белым)
  base: number; // линия букв, пиксели устройства от верха холста
  yt: Int16Array; // верхний закрашенный пиксель в каждом столбце
  yb: Int16Array; // нижний закрашенный пиксель в каждом столбце (-1 — пусто)
  band: Int16Array; // сколько пикселей низа столбца тянуть вниз
  foot: Uint8Array; // 1 — столбец касается низа строки (тут буква может течь)
  feet: { x0: number; x1: number }[];
};

// Струя. Первые (from = 0) вытекают сразу после появления слова (t0, dur), остальные —
// когда слово расплавится до from. Капли срываются раз в period секунд, начиная с phase.
type Drip = { xc: number; hw: number; L: number; t0: number; dur: number; from: number; detach: boolean; phase: number; period: number };

const glyphCache = new Map<string, Glyphs>();
const planCache = new Map<string, Drip[]>();

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (u: number) => u * u * (3 - 2 * u);
const easeOut = (u: number) => 1 - (1 - u) * (1 - u) * (1 - u);

// Плавный одномерный шум (для неровного оседания низа букв)
const noise1 = (x: number, seed: string) => {
  const i = Math.floor(x);
  const f = smooth(x - i);
  return random(`${seed}n${i}`) * (1 - f) + random(`${seed}n${i + 1}`) * f;
};

const getGlyphs = (text: string, font: string, px: number, ls: number): Glyphs => {
  const dpr = Math.max(1, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const key = `${text}|${font}|${ls}|${dpr}`;
  const hit = glyphCache.get(key);
  if (hit) return hit;

  const m = document.createElement("canvas").getContext("2d")!;
  m.font = font;
  m.letterSpacing = `${ls}px`;
  const met = m.measureText(text);
  const lineH = px * 1.18; // как line-height текста титров
  const asc = met.fontBoundingBoxAscent || px * 0.95;
  const desc = met.fontBoundingBoxDescent || px * 0.22;
  const base = (lineH - (asc + desc)) / 2 + asc; // линия букв от верха строки, CSS px
  const padX = px * 0.4;
  const padTop = px * 0.3;
  const Wc = met.width + padX * 2;
  const Hc = padTop + lineH + px * 3.4; // место под струи и падающие капли
  const W = Math.ceil(Wc * dpr);
  const H = Math.ceil(Hc * dpr);

  const src = document.createElement("canvas");
  src.width = W;
  src.height = H;
  const g = src.getContext("2d", { willReadFrequently: true })!;
  g.scale(dpr, dpr);
  g.font = font;
  g.letterSpacing = `${ls}px`;
  g.textBaseline = "alphabetic";
  g.fillStyle = "#ffffff";
  g.fillText(text, padX, padTop + base);

  const data = g.getImageData(0, 0, W, H).data;
  const yt = new Int16Array(W);
  const yb = new Int16Array(W).fill(-1);
  const band = new Int16Array(W);
  const foot = new Uint8Array(W);
  const em = px * dpr;
  const baseDev = Math.round((padTop + base) * dpr);
  const scanFrom = Math.min(H - 1, Math.round((padTop + lineH) * dpr));
  for (let x = 0; x < W; x++) {
    let y = scanFrom;
    while (y >= 0 && data[(y * W + x) * 4 + 3] < 128) y--;
    if (y < 0) continue;
    yb[x] = y;
    let top = 0;
    while (top < y && data[(top * W + x) * 4 + 3] < 128) top++;
    yt[x] = top;
    let th = 0;
    while (y - th >= 0 && data[((y - th) * W + x) * 4 + 3] >= 128) th++;
    band[x] = Math.max(Math.round(2 * dpr), Math.min(Math.round(th * 0.55), Math.round(em * 0.07)));
    // течь может только то, что стоит на линии букв (хвосты «р», «у» ниже линии — тоже)
    if (y >= baseDev - em * 0.13) foot[x] = 1;
  }
  // знаки препинания не текут (струя из запятой выглядит лишней буквой)
  const chars = [...text];
  chars.forEach((ch, i) => {
    if (/[\p{L}\p{N}]/u.test(ch)) return;
    const pre = chars.slice(0, i).join("");
    const x0 = Math.floor((padX + (i ? m.measureText(pre).width : 0)) * dpr);
    const x1 = Math.ceil((padX + m.measureText(pre + ch).width) * dpr);
    for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) foot[x] = 0;
  });
  const feet: { x0: number; x1: number }[] = [];
  for (let x = 0; x < W; x++) {
    if (!foot[x]) continue;
    let e = x;
    while (e + 1 < W && foot[e + 1]) e++;
    if (e - x >= em * 0.035) feet.push({ x0: x, x1: e });
    x = e;
  }
  const out: Glyphs = { dpr, W, H, Wc, Hc, padX, padTop, src, base: baseDev, yt, yb, band, foot, feet };
  glyphCache.set(key, out);
  return out;
};

// Какие ножки текут, какой толщины и длины струи — случайно, но одинаково в каждом кадре.
// Первые струи вытекают сразу, остальные добавляются по мере того, как слово плавится.
const getPlan = (G: Glyphs, seed: string, px: number, key: string): Drip[] => {
  const k = `${key}|${seed}`;
  const hit = planCache.get(k);
  if (hit) return hit;
  const em = px * G.dpr;
  const order = G.feet.map((_, i) => i).sort((i, j) => random(`${seed}f${i}`) - random(`${seed}f${j}`));
  const first = Math.max(2, Math.min(7, Math.round(G.feet.length * 0.5)));
  const most = Math.max(first, Math.min(16, G.feet.length));
  const drips: Drip[] = [];
  for (const i of order) {
    if (drips.length >= most) break;
    const f = G.feet[i];
    const w = f.x1 - f.x0 + 1;
    const xc = (f.x0 + f.x1) / 2 + (random(`${seed}j${i}`) - 0.5) * w * 0.25;
    const early = drips.length < first;
    if (drips.some((d) => Math.abs(d.xc - xc) < em * (early ? 0.24 : 0.17))) continue;
    const r = random(`${seed}d${i}`);
    const hw = Math.max(em * 0.032, Math.min(w * 0.5, em * 0.1) * (0.6 + 0.4 * random(`${seed}w${i}`)));
    const t0 = 0.03 + random(`${seed}t${i}`) * 0.22;
    const dur = 0.45 + r * 0.85;
    drips.push({
      xc,
      hw,
      L: early ? em * (0.18 + 1.05 * r * r) : em * (0.08 + 0.3 * r), // чаще короткие, иногда длинные
      t0,
      dur,
      from: early ? 0 : 0.06 + 0.66 * random(`${seed}m${i}`),
      detach: random(`${seed}x${i}`) < 0.65,
      phase: early ? t0 + dur * 0.92 : 0.6 + random(`${seed}p${i}`) * 1.6,
      period: 1.3 + 1.4 * random(`${seed}q${i}`),
    });
  }
  planCache.set(k, drips);
  return drips;
};

// Насколько слово расплавилось к моменту a (0…1). Плавится всё время, пока стоит на экране,
// и не останавливается до конца; чем дольше стоит, тем глубже: 2 с — на треть,
// 6 с — примерно на три четверти, дальше — почти в ноль
export const meltDepth = (a: number, life: number) => {
  const T = Math.max(0.6, life);
  const end = 0.93 * (1 - Math.exp(-T / 4));
  const q = clamp01(a / T);
  return end * (0.5 * q + 0.5 * (1 - (1 - q) * (1 - q)));
};

// Длина струи: первые растут сразу (t0, dur), поздние — когда слово расплавится до from;
// дальше все тянутся вместе с тем, как плавится слово
const dripLen = (d: Drip, a: number, D: number, em: number) => {
  const u = d.from === 0 ? smooth(clamp01((a - d.t0) / d.dur)) : smooth(clamp01((D - d.from) / 0.12));
  const more = Math.max(0, D - d.from) / (1 - d.from);
  return u * (d.L + em * 1.8 * Math.pow(more, 1.15));
};

const G_FALL = 16; // ускорение падающей капли, em/с²

const draw = (ctx: CanvasRenderingContext2D, G: Glyphs, drips: Drip[], a: number, life: number, px: number, seed: string) => {
  const { W, H } = G;
  const em = px * G.dpr;
  const D = meltDepth(a, life);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);

  // Сколько пикселей добавить снизу каждому столбцу (низ ножек оседает, неровно; со временем
  // всё сильнее) и насколько буквы осели к линии букв (как размякший воск): точка на высоте y
  // опускается на K·(высота над линией). K плавно меняется вдоль слова — верх садится волной
  const L = new Float32Array(W);
  const K = new Float32Array(W);
  const sag = em * (0.05 * easeOut(clamp01((a - 0.03) / 1.0)) + 0.3 * Math.pow(D, 1.3));
  const slump = 0.38 * Math.pow(D, 1.5);
  for (let x = 0; x < W; x++) {
    if (G.yb[x] < 0) continue;
    if (G.foot[x]) L[x] = sag * (0.3 + 0.7 * noise1(x / (em * 0.2), seed));
    K[x] = slump * (0.65 + 0.7 * noise1(x / (em * 0.55), `${seed}s`));
  }

  const blobs: { x: number; y: number; rx: number; ry: number }[] = [];
  for (const d of drips) {
    let len = dripLen(d, a, D, em);
    const xi = Math.round(d.xc);
    const yc = G.yb[xi];
    if (len <= 0 || yc < 0) continue;
    const rb0 = d.hw * 1.32;
    let rb = rb0 * (d.from === 0 ? clamp01((a - d.t0) / 0.3) : clamp01(len / (em * 0.15)));
    if (d.detach && a > d.phase) {
      // капли срываются раз в period секунд, если струя к тому моменту длинная
      const td = d.phase + Math.floor((a - d.phase) / d.period) * d.period;
      const len0 = dripLen(d, td, meltDepth(td, life), em);
      if (len0 > em * 0.7) {
        const fall = a - td;
        // струя чуть подтягивается после срыва и снова набирает
        const back = easeOut(clamp01(fall / 0.28)) * (1 - smooth(clamp01((fall - 0.3) / (d.period * 0.7))));
        len *= 1 - 0.22 * back;
        // сорвавшаяся капля вытягивается в падении
        blobs.push({ x: d.xc, y: yc + len0 + 0.5 * G_FALL * fall * fall * em, rx: rb0 * 0.92, ry: rb0 * (1.12 + Math.min(1, fall * 2.4)) });
        rb = rb0 * (0.35 + 0.65 * clamp01(fall / (d.period * 0.8))); // на конце набирается новая
      }
    }
    const x0 = Math.max(0, Math.floor(d.xc - d.hw));
    const x1 = Math.min(W - 1, Math.ceil(d.xc + d.hw));
    for (let x = x0; x <= x1; x++) {
      const v = (x - d.xc) / d.hw;
      const prof = Math.pow(Math.max(0, 1 - v * v), 0.35); // струя почти ровной ширины, края скруглены
      L[x] = Math.max(L[x], len * prof);
    }
    blobs.push({ x: d.xc, y: yc + len - rb * 0.15, rx: rb, ry: rb * 1.18 });
  }

  // Растянуть низ букв вниз столбец за столбцом — так течёт сама буква.
  // Когда буквы уже садятся, каждый столбец рисуется заново: всё выше линии сжимается к ней,
  // низ тянется вниз
  const deep = slump > 0.004;
  if (!deep) ctx.drawImage(G.src, 0, 0);
  for (let x = 0; x < W; x++) {
    const yb = G.yb[x];
    if (yb < 0) continue;
    const add = L[x];
    const h = G.band[x];
    const ys = yb - h + 1;
    if (deep) {
      const f = (y: number) => y + K[x] * Math.max(0, G.base - y);
      const bh = ys - G.yt[x];
      if (bh > 0) ctx.drawImage(G.src, x, G.yt[x], 1, bh, x, f(G.yt[x]), 1, f(ys) - f(G.yt[x]));
      ctx.drawImage(G.src, x, ys, 1, h, x, f(ys), 1, f(yb + 1) + add - f(ys));
    } else if (add >= 0.5) ctx.drawImage(G.src, x, ys, 1, h, x, ys, 1, h + add);
  }

  ctx.fillStyle = "#ffffff";
  // Лужа: когда слово расплавилось заметно, под ним набирается и растекается в стороны
  const pool = smooth(clamp01((D - 0.28) / 0.6));
  if (pool > 0.01 && G.feet.length) {
    const spread = em * 0.22 * pool;
    const xl = G.feet[0].x0 - spread;
    const xr = G.feet[G.feet.length - 1].x1 + spread;
    const yc = G.base + em * 0.03;
    const step = Math.max(1, Math.round(G.dpr * 2));
    const th = (x: number) =>
      em * pool * (0.06 + 0.13 * noise1(x / (em * 0.45), `${seed}p`)) * Math.sqrt(clamp01(Math.min(x - xl, xr - x) / (em * 0.3)));
    ctx.beginPath();
    ctx.moveTo(xl, yc);
    for (let x = xl; x <= xr; x += step) ctx.lineTo(x, yc - th(x) * 0.4);
    ctx.lineTo(xr, yc);
    for (let x = xr; x >= xl; x -= step) ctx.lineTo(x, yc + th(x) * 0.6);
    ctx.closePath();
    ctx.fill();
  }
  for (const b of blobs) {
    if (b.y - b.ry > H) continue;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.rx, b.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
};

// Цвет по «толще» жидкости: края светлее, середина темнее; блики; тень на фоне
const PALS: Record<MeltKind, { r: string; g: string; b: string; rim: string; shadow: string; shadowOp: number }> = {
  blood: { r: "0.80 0.58 0.34", g: "0.04 0.01 0.004", b: "0.08 0.03 0.02", rim: "#ff8a8a", shadow: "#3a0000", shadowOp: 0.2 },
  toxic: { r: "0.88 0.5 0.16", g: "1.0 0.95 0.66", b: "0.32 0.12 0.02", rim: "#d8ff9a", shadow: "#0d3300", shadowOp: 0.2 },
};

const MeltFilter: React.FC<{ id: string; px: number; p: number; D: number; kind: MeltKind }> = ({ id, px, p, D, kind }) => {
  const e = px;
  const pal = PALS[kind];
  return (
    <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
      <defs>
        <filter id={id} x="-8%" y="-8%" width="116%" height="116%" colorInterpolationFilters="sRGB">
          {/* жидкость: размытие + порог сливают буквы, струи и капли; чем сильнее расплавилось, тем мягче углы */}
          <feGaussianBlur in="SourceAlpha" stdDeviation={e * (0.014 + 0.016 * p + 0.022 * D)} result="gb" />
          <feColorMatrix in="gb" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 22 -9" result="goo" />
          {/* «рельеф» поверхности */}
          <feGaussianBlur in="goo" stdDeviation={e * 0.045} result="hb" />
          {/* цвет по толще */}
          <feColorMatrix in="hb" type="matrix" values="0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 0 1" result="th" />
          <feComponentTransfer in="th" result="tc">
            <feFuncR type="table" tableValues={pal.r} />
            <feFuncG type="table" tableValues={pal.g} />
            <feFuncB type="table" tableValues={pal.b} />
          </feComponentTransfer>
          <feComposite in="tc" in2="goo" operator="in" result="col" />
          {/* Объём и блики считаются сдвигами «рельефа» в долях буквы (а не через освещение SVG,
              которое зависит от разрешения экрана) — поэтому в mp4 так же, как в предпросмотре.
              Свет сверху-слева: g = 0,5 + разница рельефа по направлению к свету */}
          <feOffset in="hb" dx={-e * 0.035} dy={-e * 0.035} result="h1" />
          <feOffset in="hb" dx={e * 0.035} dy={e * 0.035} result="h2" />
          <feComposite in="h1" in2="h2" operator="arithmetic" k1={0} k2={1.1} k3={-1.1} k4={0.5} result="gr" />
          <feColorMatrix in="gr" type="matrix" values="0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 0 1" result="g" />
          <feComposite in="col" in2="g" operator="arithmetic" k1={1.0} k2={0.5} k3={0} k4={0} result="shadeRaw" />
          <feComposite in="shadeRaw" in2="goo" operator="in" result="shade" />
          {/* мокрые блики: тот же приём на более резком рельефе, только самые яркие места */}
          <feGaussianBlur in="goo" stdDeviation={e * 0.05} result="hs" />
          <feOffset in="hs" dx={-e * 0.016} dy={-e * 0.022} result="s1" />
          <feOffset in="hs" dx={e * 0.016} dy={e * 0.022} result="s2" />
          <feComposite in="s1" in2="s2" operator="arithmetic" k1={0} k2={2.6} k3={-2.6} k4={0.5} result="sg" />
          <feColorMatrix in="sg" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0" result="sga" />
          <feComponentTransfer in="sga" result="specLine">
            <feFuncA type="gamma" amplitude={2.2} exponent={6} offset={-1} />
          </feComponentTransfer>
          {/* блики рваные, как отражения на мокрой поверхности, а не сплошная обводка */}
          <feTurbulence type="fractalNoise" baseFrequency={1 / (e * 0.55)} numOctaves={2} seed={4} result="nz" />
          <feColorMatrix in="nz" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  3.2 0 0 0 -1.2" result="nzm" />
          <feComposite in="specLine" in2="nzm" operator="arithmetic" k1={0.75} k2={0.25} k3={0} k4={0} result="spec" />
          {/* слабый контровой отблеск снизу-справа */}
          <feComposite in="s2" in2="s1" operator="arithmetic" k1={0} k2={2.2} k3={-2.2} k4={0.5} result="rg" />
          <feColorMatrix in="rg" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0" result="rga" />
          <feComponentTransfer in="rga" result="rimA">
            <feFuncA type="gamma" amplitude={0.45} exponent={6} offset={0} />
          </feComponentTransfer>
          <feFlood floodColor={pal.rim} result="rimC" />
          <feComposite in="rimC" in2="rimA" operator="in" result="rim" />
          <feComposite in="spec" in2="rim" operator="arithmetic" k1={0} k2={1} k3={1} k4={0} result="sp" />
          <feComposite in="sp" in2="goo" operator="in" result="spIn" />
          <feComposite in="shade" in2="spIn" operator="arithmetic" k1={0} k2={1} k3={1} k4={0} result="lit" />
          <feComposite in="lit" in2="goo" operator="in" result="liquid" />
          {/* мягкая тень на фоне */}
          <feGaussianBlur in="goo" stdDeviation={e * 0.09} result="sb" />
          <feOffset in="sb" dx={e * 0.015} dy={e * 0.07} result="so" />
          <feFlood floodColor={pal.shadow} floodOpacity={pal.shadowOp} />
          <feComposite in2="so" operator="in" result="shadow" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="liquid" />
          </feMerge>
        </filter>
      </defs>
    </svg>
  );
};

export const MeltWord: React.FC<{
  text: string;
  px: number;
  font: MeltFont;
  a: number;
  life?: number; // сколько секунд слово стоит на экране — столько оно и плавится
  seed: string;
  kind: MeltKind;
}> = ({ text, px, font, a, life = 1.5, seed, kind }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const ls = (font.track ?? 0) * px;
  const fontCss = `${font.italic ? "italic " : ""}${font.weight} ${px}px ${font.family}`;
  const G = getGlyphs(text, fontCss, px, ls);
  const drips = getPlan(G, seed, px, `${text}|${fontCss}|${ls}|${G.dpr}`);
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (c.width !== G.W || c.height !== G.H) {
      c.width = G.W;
      c.height = G.H;
    }
    const ctx = c.getContext("2d");
    if (ctx) draw(ctx, G, drips, Math.max(0, a), life, px, seed);
  });
  const id = `melt-${kind}-${seed.replace(/[^a-z0-9]/gi, "_")}-${Math.round(px)}`;
  const p = clamp01((a - 0.05) / 1.2);
  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        fontFamily: font.family,
        fontWeight: font.weight,
        fontStyle: font.italic ? "italic" : "normal",
        fontSize: `${px}px`,
        letterSpacing: `${ls}px`,
        textTransform: "none",
      }}
    >
      {/* настоящий текст — только чтобы слово занимало своё место в строке */}
      <span style={{ color: "transparent", WebkitTextFillColor: "transparent" }}>{text}</span>
      <canvas
        ref={ref}
        style={{
          position: "absolute",
          left: -G.padX,
          top: -G.padTop,
          width: G.Wc,
          height: G.Hc,
          filter: `url(#${id})`,
          pointerEvents: "none",
        }}
      />
      <MeltFilter id={id} px={px} p={p} D={meltDepth(Math.max(0, a), life)} kind={kind} />
    </span>
  );
};
