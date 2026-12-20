// Быстрое преобразование Фурье для любой длины вида 2^a·3^b·5^c (модели голоса нужна длина 7680).
// Схема Стокхэма (без перестановки битов): на каждом шаге — маленькое ДПФ по 2/3/4/5 точек и поворот.
// Работает на двух массивах (действительная и мнимая часть), чтобы не создавать объекты в цикле.

const plans = new Map();

const factorize = (n) => {
  const f = [];
  for (const r of [4, 2, 3, 5]) {
    while (n % r === 0 && !(r === 4 && n % 4 !== 0)) {
      f.push(r);
      n /= r;
    }
  }
  if (n !== 1) throw new Error(`fft: длина должна раскладываться на 2, 3 и 5`);
  return f;
};

const makePlan = (n) => {
  const factors = factorize(n);
  const stages = [];
  let len = n; // длина подпоследовательности на этом шаге
  let s = 1; // шаг между элементами
  for (const r of factors) {
    const m = len / r;
    // повороты w^(p·u), p = 0..m-1, u = 1..r-1
    const tw = new Float64Array(2 * m * (r - 1));
    for (let p = 0; p < m; p++)
      for (let u = 1; u < r; u++) {
        const a = (-2 * Math.PI * p * u) / len;
        const i = 2 * (p * (r - 1) + (u - 1));
        tw[i] = Math.cos(a);
        tw[i + 1] = Math.sin(a);
      }
    stages.push({ r, m, s, tw });
    len = m;
    s *= r;
  }
  return { n, stages, br: new Float64Array(n), bi: new Float64Array(n) };
};

const planFor = (n) => {
  let p = plans.get(n);
  if (!p) plans.set(n, (p = makePlan(n)));
  return p;
};

const C3 = -0.5;
const S3 = -Math.sqrt(3) / 2; // sin(-2π/3)
const C51 = Math.cos((2 * Math.PI) / 5);
const C52 = Math.cos((4 * Math.PI) / 5);
const S51 = -Math.sin((2 * Math.PI) / 5);
const S52 = -Math.sin((4 * Math.PI) / 5);

/** Прямое ДПФ на месте: re/im длины n. */
export const fft = (re, im) => {
  const n = re.length;
  const plan = planFor(n);
  let xr = re,
    xi = im,
    yr = plan.br,
    yi = plan.bi;
  for (const { r, m, s, tw } of plan.stages) {
    for (let p = 0; p < m; p++) {
      const t = 2 * p * (r - 1);
      for (let q = 0; q < s; q++) {
        if (r === 2) {
          const i0 = q + s * p,
            i1 = q + s * (p + m);
          const ar = xr[i0],
            ai = xi[i0],
            br = xr[i1],
            bi = xi[i1];
          const o = q + s * 2 * p;
          yr[o] = ar + br;
          yi[o] = ai + bi;
          const dr = ar - br,
            di = ai - bi;
          const wr = tw[t],
            wi = tw[t + 1];
          yr[o + s] = dr * wr - di * wi;
          yi[o + s] = dr * wi + di * wr;
        } else if (r === 4) {
          const i0 = q + s * p;
          const a0r = xr[i0], a0i = xi[i0];
          const a1r = xr[i0 + s * m], a1i = xi[i0 + s * m];
          const a2r = xr[i0 + 2 * s * m], a2i = xi[i0 + 2 * s * m];
          const a3r = xr[i0 + 3 * s * m], a3i = xi[i0 + 3 * s * m];
          const t0r = a0r + a2r, t0i = a0i + a2i;
          const t1r = a0r - a2r, t1i = a0i - a2i;
          const t2r = a1r + a3r, t2i = a1i + a3i;
          const t3r = a1r - a3r, t3i = a1i - a3i;
          // y0 = t0 + t2; y1 = t1 - i·t3; y2 = t0 - t2; y3 = t1 + i·t3
          const o = q + s * 4 * p;
          yr[o] = t0r + t2r;
          yi[o] = t0i + t2i;
          let vr = t1r + t3i, vi = t1i - t3r;
          yr[o + s] = vr * tw[t] - vi * tw[t + 1];
          yi[o + s] = vr * tw[t + 1] + vi * tw[t];
          vr = t0r - t2r; vi = t0i - t2i;
          yr[o + 2 * s] = vr * tw[t + 2] - vi * tw[t + 3];
          yi[o + 2 * s] = vr * tw[t + 3] + vi * tw[t + 2];
          vr = t1r - t3i; vi = t1i + t3r;
          yr[o + 3 * s] = vr * tw[t + 4] - vi * tw[t + 5];
          yi[o + 3 * s] = vr * tw[t + 5] + vi * tw[t + 4];
        } else if (r === 3) {
          const i0 = q + s * p;
          const a0r = xr[i0], a0i = xi[i0];
          const a1r = xr[i0 + s * m], a1i = xi[i0 + s * m];
          const a2r = xr[i0 + 2 * s * m], a2i = xi[i0 + 2 * s * m];
          const sr = a1r + a2r, si = a1i + a2i;
          const dr = a1r - a2r, di = a1i - a2i;
          const o = q + s * 3 * p;
          yr[o] = a0r + sr;
          yi[o] = a0i + si;
          const mr = a0r + C3 * sr, mi = a0i + C3 * si;
          // y1 = m + i·S3·d ; y2 = m - i·S3·d
          let vr = mr - S3 * di, vi = mi + S3 * dr;
          yr[o + s] = vr * tw[t] - vi * tw[t + 1];
          yi[o + s] = vr * tw[t + 1] + vi * tw[t];
          vr = mr + S3 * di; vi = mi - S3 * dr;
          yr[o + 2 * s] = vr * tw[t + 2] - vi * tw[t + 3];
          yi[o + 2 * s] = vr * tw[t + 3] + vi * tw[t + 2];
        } else {
          // r === 5
          const i0 = q + s * p;
          const a0r = xr[i0], a0i = xi[i0];
          const a1r = xr[i0 + s * m], a1i = xi[i0 + s * m];
          const a2r = xr[i0 + 2 * s * m], a2i = xi[i0 + 2 * s * m];
          const a3r = xr[i0 + 3 * s * m], a3i = xi[i0 + 3 * s * m];
          const a4r = xr[i0 + 4 * s * m], a4i = xi[i0 + 4 * s * m];
          const s14r = a1r + a4r, s14i = a1i + a4i, d14r = a1r - a4r, d14i = a1i - a4i;
          const s23r = a2r + a3r, s23i = a2i + a3i, d23r = a2r - a3r, d23i = a2i - a3i;
          const o = q + s * 5 * p;
          yr[o] = a0r + s14r + s23r;
          yi[o] = a0i + s14i + s23i;
          const m1r = a0r + C51 * s14r + C52 * s23r, m1i = a0i + C51 * s14i + C52 * s23i;
          const m2r = a0r + C52 * s14r + C51 * s23r, m2i = a0i + C52 * s14i + C51 * s23i;
          // i·(S51·d14 + S52·d23) и i·(S52·d14 − S51·d23)
          const n1r = -(S51 * d14i + S52 * d23i), n1i = S51 * d14r + S52 * d23r;
          const n2r = -(S52 * d14i - S51 * d23i), n2i = S52 * d14r - S51 * d23r;
          const outs = [
            [m1r + n1r, m1i + n1i],
            [m2r + n2r, m2i + n2i],
            [m2r - n2r, m2i - n2i],
            [m1r - n1r, m1i - n1i],
          ];
          for (let u = 1; u < 5; u++) {
            const [vr, vi] = outs[u - 1];
            const wr = tw[t + 2 * (u - 1)], wi = tw[t + 2 * (u - 1) + 1];
            yr[o + u * s] = vr * wr - vi * wi;
            yi[o + u * s] = vr * wi + vi * wr;
          }
        }
      }
    }
    // поменять местами вход и выход
    let tr = xr;
    xr = yr;
    yr = tr;
    tr = xi;
    xi = yi;
    yi = tr;
  }
  if (xr !== re) {
    re.set(xr);
    im.set(xi);
  }
};

/** Обратное ДПФ на месте (с делением на n). */
export const ifft = (re, im) => {
  const n = re.length;
  for (let i = 0; i < n; i++) im[i] = -im[i];
  fft(re, im);
  const k = 1 / n;
  for (let i = 0; i < n; i++) {
    re[i] *= k;
    im[i] = -im[i] * k;
  }
};
