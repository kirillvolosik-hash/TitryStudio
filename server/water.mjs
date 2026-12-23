import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// Концовка «Силуэта»: звук уходит под воду. Плавно закрываем фильтр верхних частот (18 кГц → 300 Гц, 24 дБ/окт)
// и подмешиваем глухое эхо; в самом конце звук тает. x — [левый, правый] Float32Array, времена — в секундах от начала куска.
export const underwater = (x, sr, { from, deep, end, fade = 1.4 }) => {
  const N = x[0].length;
  const out = x.map(() => new Float32Array(N));
  x.forEach((inp, ch) => {
    const st = [0, 0, 0, 0]; // два звена второго порядка (state variable filter)
    const lens = [0.031, 0.043, 0.057].map((s) => Math.round((s + ch * 0.0023) * sr));
    const lines = lens.map((l) => new Float32Array(l));
    let g = 0;
    let k = 0;
    for (let i = 0; i < N; i++) {
      const t = i / sr;
      if (i % 32 === 0) {
        k = Math.min(1, Math.max(0, (t - from) / (deep - from)));
        const e = k * k * (3 - 2 * k);
        // под водой фильтр чуть «дышит»
        const fc = 18000 * Math.pow(300 / 18000, e) * (1 + 0.16 * e * Math.sin(2 * Math.PI * 0.55 * t));
        g = Math.tan(Math.PI * Math.min(0.45, fc / sr));
      }
      let v = inp[i];
      if (k > 0) {
        for (let q = 0; q < 2; q++) {
          const R = q ? 0.38 : 0.92; // Баттерворт 4-го порядка
          const hp = (v - (2 * R + g) * st[q * 2] - st[q * 2 + 1]) / (1 + 2 * R * g + g * g);
          const bp = g * hp + st[q * 2];
          st[q * 2] = g * hp + bp;
          const lp = g * bp + st[q * 2 + 1];
          st[q * 2 + 1] = g * bp + lp;
          v = lp;
        }
        let wet = 0;
        lines.forEach((d, j) => {
          const p = i % lens[j];
          wet += d[p];
          d[p] = v + d[p] * 0.72;
        });
        v = (v * (1 + 0.25 * k) + wet * 0.16 * k) * (1 - 0.28 * k); // и чуть тише
      }
      const f = Math.min(1, Math.max(0, (end - t) / fade));
      out[ch][i] = Math.max(-1, Math.min(1, v * f * f * (3 - 2 * f)));
    }
  });
  return out;
};

// Кусок трека с погружением → media/water/<ключ>.wav. Считается один раз на кусок; старые (кроме 12 последних) убираем —
// это только наш временный звук, при надобности он посчитается заново.
const SR = 44100;
export const createWater = ({ media, ffmpeg, env }) => {
  const dir = path.join(media, "water");
  fs.mkdirSync(dir, { recursive: true });
  const busy = new Map();
  const make = async (src, out, start, main, len) => {
    const tmp = out.replace(/\.wav$/, `.${process.pid}.tmp.wav`);
    try {
      await new Promise((ok, no) =>
        execFile(ffmpeg, ["-v", "error", "-ss", String(start), "-i", src, "-t", String(main + len), "-vn", "-ac", "2", "-ar", String(SR), "-c:a", "pcm_s16le", "-y", tmp], { env, windowsHide: true }, (e, _o, er) => (e ? no(new Error(String(er || e.message).slice(0, 300))) : ok())),
      );
      const b = fs.readFileSync(tmp);
      const at = b.indexOf("data", 12, "latin1") + 8;
      const n = Math.floor((b.length - at) / 4);
      const L = new Float32Array(n);
      const R = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        L[i] = b.readInt16LE(at + i * 4) / 32768;
        R[i] = b.readInt16LE(at + i * 4 + 2) / 32768;
      }
      const [l, r] = underwater([L, R], SR, { from: main - 1.1, deep: main + 0.45, end: main + len });
      for (let i = 0; i < n; i++) {
        b.writeInt16LE(Math.round(l[i] * 32767), at + i * 4);
        b.writeInt16LE(Math.round(r[i] * 32767), at + i * 4 + 2);
      }
      fs.writeFileSync(tmp, b);
      fs.renameSync(tmp, out);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    const old = fs
      .readdirSync(dir)
      .filter((f) => /^[0-9a-f]{24}\.wav$/.test(f))
      .map((f) => [fs.statSync(path.join(dir, f)).mtimeMs, f])
      .sort((a, b) => b[0] - a[0])
      .slice(12);
    for (const [, f] of old) fs.rmSync(path.join(dir, f), { force: true });
  };
  // url — трек (/media/…), start — откуда кусок, main — длина эдита, len — длина концовки
  return async ({ url, start, main, len }) => {
    const src = path.resolve(media, decodeURIComponent(String(url).replace(/^\/media\//, "")));
    if (!src.startsWith(path.resolve(media) + path.sep) || !fs.existsSync(src)) throw new Error("трек не найден");
    const [a, m, l] = [start, main, len].map((x) => Math.round(Number(x) * 1000) / 1000);
    if (!(a >= 0 && m > 0 && m <= 1200 && l > 0 && l <= 20)) throw new Error("неверный кусок трека");
    const name = `${createHash("sha256").update(`v1|${src}|${fs.statSync(src).size}|${a}|${m}|${l}`).digest("hex").slice(0, 24)}.wav`;
    const out = path.join(dir, name);
    if (fs.existsSync(out)) fs.utimesSync(out, new Date(), new Date());
    else {
      if (!busy.has(name)) busy.set(name, make(src, out, a, m, l).finally(() => busy.delete(name)));
      await busy.get(name);
    }
    return `/media/water/${name}`;
  };
};
