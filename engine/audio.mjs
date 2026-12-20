// Чтение и запись звука через ffmpeg (в приложении — тот, что лежит в пакете Remotion).
// Этот ffmpeg урезанный: на выход умеет только WAV (pcm_s16le/s24le), поэтому из него всегда
// берём WAV через трубу и разбираем сами; на вход «сырой» f32le он принимает.
import { spawn } from "node:child_process";
import fs from "node:fs";

// WAV из трубы: размеры в заголовке там не проставлены — данные идут от чанка «data» до конца
const wavData = (buf) => {
  let o = 12;
  while (o + 8 <= buf.length) {
    const id = buf.toString("ascii", o, o + 4);
    const size = buf.readUInt32LE(o + 4);
    if (id === "data") {
      const end = size && size !== 0xffffffff && o + 8 + size <= buf.length ? o + 8 + size : buf.length;
      return buf.subarray(o + 8, end - ((end - o - 8) % 2));
    }
    o += 8 + size + (size & 1);
  }
  throw new Error("ffmpeg: не нашёл звук в ответе");
};

/** Декодирует любой аудиофайл в float32: массив каналов нужной частоты. */
export const decodeAudio = (ffmpeg, file, { rate = 44100, channels = 2 } = {}) =>
  new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ["-v", "error", "-i", file, "-vn", "-ac", String(channels), "-ar", String(rate), "-c:a", "pcm_s16le", "-f", "wav", "-"], {
      windowsHide: true,
    });
    const parts = [];
    let err = "";
    p.stdout.on("data", (d) => parts.push(d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg: ${err.slice(-400)}`));
      const pcm = wavData(Buffer.concat(parts));
      const n = Math.floor(pcm.length / 2 / channels);
      const out = Array.from({ length: channels }, () => new Float32Array(n));
      for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) out[c][i] = pcm.readInt16LE((i * channels + c) * 2) / 32768;
      resolve(out);
    });
  });

/** Пересчёт частоты моно-сигнала через ffmpeg (качественный ресемплер). */
export const resample = (ffmpeg, mono, from, to) =>
  new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ["-v", "error", "-f", "f32le", "-ar", String(from), "-ac", "1", "-i", "-", "-ar", String(to), "-c:a", "pcm_s16le", "-f", "wav", "-"], {
      windowsHide: true,
    });
    const parts = [];
    let err = "";
    p.stdout.on("data", (d) => parts.push(d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg: ${err.slice(-400)}`));
      const pcm = wavData(Buffer.concat(parts));
      const out = new Float32Array(Math.floor(pcm.length / 2));
      for (let i = 0; i < out.length; i++) out[i] = pcm.readInt16LE(i * 2) / 32768;
      resolve(out);
    });
    p.stdin.on("error", () => {});
    p.stdin.end(Buffer.from(mono.buffer, mono.byteOffset, mono.byteLength));
  });

/** WAV 16 бит моно (так его читает whisper.cpp). */
export const writeWav16 = (file, mono, rate) => {
  const n = mono.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(mono[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, buf);
};

/** Читает наш же WAV 16 бит моно обратно. */
export const readWav16 = (file) => {
  const buf = fs.readFileSync(file);
  let o = 12;
  let rate = 16000;
  while (o < buf.length - 8) {
    const id = buf.toString("ascii", o, o + 4);
    const size = buf.readUInt32LE(o + 4);
    if (id === "fmt ") rate = buf.readUInt32LE(o + 12);
    if (id === "data") {
      const n = Math.floor(size / 2);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(o + 8 + i * 2) / 32768;
      return { rate, data: out };
    }
    o += 8 + size + (size & 1);
  }
  throw new Error("WAV без данных");
};
