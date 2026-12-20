// Отделяет голос от бита: модель MDX-Net (UVR-MDX-NET-Voc_FT, ONNX) через onnxruntime-node.
// Замена Demucs из студии на Маке: работает на Windows и Маке без Python и без видеокарты.
// Вход — стерео 44,1 кГц (Float32Array каналов), выход — голос моно 44,1 кГц.
// Как в UVR: трек режется на куски по 261120 сэмплов с нахлёстом n_fft/2 с каждой стороны,
// у каждого куска считается спектр (STFT, окно Ханна, n_fft 7680, шаг 1024), модель предсказывает
// спектр голоса, обратное STFT возвращает звук; нахлёсты отрезаются.
import fs from "node:fs";
import { fft } from "./fft.mjs";

const N_FFT = 7680;
const HOP = 1024;
const DIM_F = 3072;
const DIM_T = 256;
const CHUNK = HOP * (DIM_T - 1); // 261120
const TRIM = N_FFT / 2;
const GEN = CHUNK - 2 * TRIM;
const COMPENSATE = 1.021; // поправка громкости этой модели (из настроек UVR)

const WIN = (() => {
  const w = new Float64Array(N_FFT);
  for (let i = 0; i < N_FFT; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT); // periodic
  return w;
})();

let ortP = null;
const loadOrt = () => (ortP ??= import("onnxruntime-node"));
const sessions = new Map();
const sessionFor = async (modelPath) => {
  let s = sessions.get(modelPath);
  if (!s) {
    const ort = await loadOrt();
    // файл читаем сами: путь с русскими буквами onnxruntime на Windows может не открыть
    s = ort.InferenceSession.create(fs.readFileSync(modelPath), {
      graphOptimizationLevel: "all",
      intraOpNumThreads: 0, // все ядра
      executionMode: "sequential",
      // без общего запаса памяти ONNX: внутри Electron он роняет процесс со второго прогона
      enableCpuMemArena: false,
      enableMemPattern: false,
    });
    sessions.set(modelPath, s);
  }
  return s;
};

// Спектр одного куска: L и R сразу одним комплексным БПФ (x = L + iR), потом разделяем.
// Раскладка как у модели: [L.re, L.im, R.re, R.im] × DIM_F × DIM_T.
const stftChunk = (L, R, start, out) => {
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  const plane = DIM_F * DIM_T;
  const len = L.length;
  // center=True: отражение на краях куска — кусок берём из уже дополненного нулями сигнала,
  // а края самого куска отражаем, как torch.stft(center=True, pad_mode="reflect")
  const at = (arr, i) => {
    // i — позиция внутри куска [0, CHUNK)
    if (i < 0) i = -i;
    else if (i >= CHUNK) i = 2 * (CHUNK - 1) - i;
    const j = start + i;
    return j >= 0 && j < len ? arr[j] : 0;
  };
  for (let t = 0; t < DIM_T; t++) {
    const c = t * HOP - N_FFT / 2;
    for (let n = 0; n < N_FFT; n++) {
      const w = WIN[n];
      re[n] = at(L, c + n) * w;
      im[n] = at(R, c + n) * w;
    }
    fft(re, im);
    for (let k = 0; k < DIM_F; k++) {
      const nk = k === 0 ? 0 : N_FFT - k;
      const xr = re[k], xi = im[k], yr = re[nk], yi = -im[nk]; // conj(X[N-k])
      const o = k * DIM_T + t;
      out[o] = (xr + yr) / 2; // L.re
      out[plane + o] = (xi + yi) / 2; // L.im
      out[2 * plane + o] = (xi - yi) / 2; // R.re
      out[3 * plane + o] = -(xr - yr) / 2; // R.im
    }
  }
};

// Обратное STFT куска → моно (L+R)/2, длина CHUNK. Частоты выше DIM_F — нули.
const istftChunk = (spec) => {
  const plane = DIM_F * DIM_T;
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  const total = N_FFT + HOP * (DIM_T - 1);
  const acc = new Float64Array(total);
  const norm = new Float64Array(total);
  for (let t = 0; t < DIM_T; t++) {
    re.fill(0);
    im.fill(0);
    // Z[k] = L[k] + i·R[k] (половина спектра), вторая половина — из эрмитовой симметрии
    for (let k = 0; k < DIM_F; k++) {
      const o = k * DIM_T + t;
      const lr = spec[o], li = spec[plane + o], rr = spec[2 * plane + o], ri = spec[3 * plane + o];
      re[k] = lr - ri;
      im[k] = li + rr;
      if (k > 0) {
        // Z[N-k] = conj(L[k]) + i·conj(R[k])
        re[N_FFT - k] = lr + ri;
        im[N_FFT - k] = -li + rr;
      }
    }
    // обратное БПФ: conj → fft → conj / N
    for (let i = 0; i < N_FFT; i++) im[i] = -im[i];
    fft(re, im);
    const base = t * HOP;
    for (let n = 0; n < N_FFT; n++) {
      const w = WIN[n];
      const l = re[n] / N_FFT, r = -im[n] / N_FFT;
      acc[base + n] += ((l + r) / 2) * w;
      norm[base + n] += w * w;
    }
  }
  const out = new Float32Array(CHUNK);
  for (let i = 0; i < CHUNK; i++) {
    const j = i + N_FFT / 2;
    out[i] = norm[j] > 1e-11 ? acc[j] / norm[j] : 0;
  }
  return out;
};

/**
 * Голос из стерео-трека.
 * @param {Float32Array} L левый канал, 44,1 кГц
 * @param {Float32Array} R правый канал
 * @param {string} modelPath путь к UVR-MDX-NET-Voc_FT.onnx
 * @param {(p:number)=>void} [onProgress] 0..1
 * @returns {Promise<Float32Array>} голос моно 44,1 кГц, той же длины
 */
export const separateVocals = async (L, R, modelPath, onProgress) => {
  const ort = await loadOrt();
  const session = await sessionFor(modelPath);
  const n = L.length;
  const pad = GEN - (n % GEN);
  // сигнал с нулями: TRIM в начале, pad + TRIM в конце — как в UVR (demix_base)
  const total = TRIM + n + pad + TRIM;
  const Lp = new Float32Array(total);
  const Rp = new Float32Array(total);
  Lp.set(L, TRIM);
  Rp.set(R, TRIM);
  const out = new Float32Array(n);
  const chunks = Math.ceil((n + pad) / GEN);
  const spec = new Float32Array(4 * DIM_F * DIM_T);
  for (let c = 0; c < chunks; c++) {
    const start = c * GEN;
    stftChunk(Lp, Rp, start, spec);
    const input = new ort.Tensor("float32", spec, [1, 4, DIM_F, DIM_T]);
    const res = await session.run({ [session.inputNames[0]]: input });
    const pred = res[session.outputNames[0]].data;
    const wave = istftChunk(pred);
    // середина куска (без нахлёстов) — кусок трека [start, start + GEN)
    for (let i = 0; i < GEN; i++) {
      const j = start + i;
      if (j < n) out[j] = wave[TRIM + i] * COMPENSATE;
    }
    onProgress?.((c + 1) / chunks);
  }
  return out;
};
