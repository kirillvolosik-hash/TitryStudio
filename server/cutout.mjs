// Вырезка статуи из фона для подстиля «Психея». В студии на Маке это делает встроенный движок
// macOS (tools/cutout.swift); здесь — модель IS-Net (rembg, ONNX) через onnxruntime-node и sharp,
// работает и на Windows. Отдаёт то же, что и студия: { cut, cw, ch } или null.
import fs from "node:fs";
import path from "node:path";

const SIZE = 1024;
const MEAN = [0.485, 0.456, 0.406];

export const createCutout = ({ DATA, MEDIA, models }) => {
  const DIR = path.join(MEDIA, "cut");
  const STORE = path.join(DATA, ".cache", "cutouts.json");
  fs.mkdirSync(DIR, { recursive: true });
  fs.mkdirSync(path.dirname(STORE), { recursive: true });
  let memo = null;
  const load = () => {
    if (memo) return memo;
    try {
      memo = JSON.parse(fs.readFileSync(STORE, "utf8"));
    } catch {
      memo = {};
    }
    return memo;
  };
  let sessionP = null;
  const session = () =>
    (sessionP ??= (async () => {
      const ort = await import("onnxruntime-node");
      const file = await models.ensure("cutout");
      // модель читаем сами: путь с русскими буквами onnxruntime на Windows может не открыть
      const s = await ort.InferenceSession.create(fs.readFileSync(file), {
        graphOptimizationLevel: "all",
        enableCpuMemArena: false, // см. engine/separate.mjs — иначе Electron падает
        enableMemPattern: false,
      });
      return { ort, s };
    })().catch((e) => {
      sessionP = null;
      throw e;
    }));
  // одна вырезка за раз — модель тяжёлая
  let chain = Promise.resolve();

  const cutOne = async (abs, dst) => {
    const sharp = (await import("sharp")).default;
    const { ort, s } = await session();
    const img = sharp(abs, { failOn: "none" }).rotate();
    const meta = await img.metadata();
    const W = meta.autoOrient?.width ?? meta.width;
    const H = meta.autoOrient?.height ?? meta.height;
    const small = await img.clone().removeAlpha().resize(SIZE, SIZE, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer();
    let max = 1;
    for (let i = 0; i < small.length; i++) if (small[i] > max) max = small[i];
    const input = new Float32Array(3 * SIZE * SIZE);
    for (let i = 0; i < SIZE * SIZE; i++)
      for (let c = 0; c < 3; c++) input[c * SIZE * SIZE + i] = small[i * 3 + c] / max - MEAN[c];
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, SIZE, SIZE]) });
    const pred = out[s.outputNames[0]].data;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < SIZE * SIZE; i++) {
      lo = Math.min(lo, pred[i]);
      hi = Math.max(hi, pred[i]);
    }
    const mask8 = Buffer.alloc(SIZE * SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) mask8[i] = Math.round(((pred[i] - lo) / (hi - lo || 1)) * 255);
    const mask = await sharp(mask8, { raw: { width: SIZE, height: SIZE, channels: 1 } })
      .resize(W, H, { fit: "fill", kernel: "lanczos3" })
      .extractChannel(0) // sharp отдаёт маску тремя каналами — нужен один
      .raw()
      .toBuffer();
    // доля кадра под предметом и рамка предмета
    let sum = 0;
    let x0 = W,
      y0 = H,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = mask[y * W + x];
        sum += v;
        if (v > 127) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    const fg = sum / 255 / (W * H);
    if (x1 < 0) return { ok: false };
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const rgb = await img.clone().removeAlpha().toColourspace("srgb").raw().toBuffer();
    if (rgb.length !== W * H * 3 || mask.length !== W * H) throw new Error("неожиданный размер картинки");
    const rgba = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const si = (y + y0) * W + (x + x0);
        const di = (y * w + x) * 4;
        rgba[di] = rgb[si * 3];
        rgba[di + 1] = rgb[si * 3 + 1];
        rgba[di + 2] = rgb[si * 3 + 2];
        rgba[di + 3] = mask[si];
      }
    await sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).png().toFile(dst);
    return { ok: true, fg, w, h };
  };

  // url вида /media/… → { cut, cw, ch } или null, если предмет не отделился
  return (url) => {
    const run = async () => {
      const rel = decodeURIComponent(url.replace(/^\/media\//, ""));
      const abs = path.join(MEDIA, rel);
      if (!abs.startsWith(MEDIA) || !fs.existsSync(abs)) return null;
      const db = load();
      if (rel in db) return db[rel];
      const name = path.basename(rel).replace(/\.[a-z0-9]+$/i, "") + ".png";
      let res = null;
      try {
        const r = await cutOne(abs, path.join(DIR, name));
        if (r.ok && r.fg > 0.06 && r.fg < 0.92 && r.h >= r.w * 1.1) res = { cut: `/media/cut/${encodeURIComponent(name)}`, cw: r.w, ch: r.h };
      } catch (e) {
        console.error("Вырезка статуи:", e.message);
        return null; // не запоминаем: могла не скачаться модель — попробуем в другой раз
      }
      db[rel] = res;
      fs.writeFileSync(STORE, JSON.stringify(db, null, 1));
      return res;
    };
    const p = chain.then(run, run);
    chain = p.catch(() => {});
    return p;
  };
};
