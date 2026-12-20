// Модели, которые приложение скачивает при первой надобности (в установщик не кладём — он
// стал бы весить гигабайт). Сначала пробуем копию на GitHub (выпуск «models» этого репозитория),
// потом — исходный адрес. Докачка после обрыва, проверка контрольной суммы.
import { httpFetch } from "./net.mjs";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const REPO = "kirillvolosik-hash/TitryStudio";
const MIRROR = `https://github.com/${REPO}/releases/download/models-v1`;

export const MODELS = {
  // Whisper large-v3-turbo, сжатый (q5_0) — распознаёт слова (whisper.cpp)
  whisper: {
    file: "ggml-large-v3-turbo-q5_0.bin",
    size: 574041195,
    sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
    urls: [
      `${MIRROR}/ggml-large-v3-turbo-q5_0.bin`,
      "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
    ],
  },
  // UVR MDX-Net Voc FT — отделяет голос от бита
  vocal: {
    file: "UVR-MDX-NET-Voc_FT.onnx",
    size: 66762490,
    sha256: "534b2070fcc7df514b13ef660dc8cbb328679c2374d04354a5c42bb14ecce111",
    urls: [
      `${MIRROR}/UVR-MDX-NET-Voc_FT.onnx`,
      "https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR-MDX-NET-Voc_FT.onnx",
    ],
  },
  // IS-Net (rembg) — вырезает статую из фона для «Психеи»
  cutout: {
    file: "isnet-general-use.onnx",
    size: 178648008,
    sha256: "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a",
    urls: [`${MIRROR}/isnet-general-use.onnx`, "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx"],
  },
};

const sha256File = (file) =>
  new Promise((resolve, reject) => {
    const h = createHash("sha256");
    fs.createReadStream(file)
      .on("data", (d) => h.update(d))
      .on("error", reject)
      .on("end", () => resolve(h.digest("hex")));
  });

export const createModels = (dir) => {
  fs.mkdirSync(dir, { recursive: true });
  const busy = new Map(); // имя → Promise
  const progress = new Map(); // имя → { got, total }

  const fileOf = (name) => path.join(dir, MODELS[name].file);
  const have = (name) => fs.existsSync(fileOf(name));

  const download = async (name) => {
    const m = MODELS[name];
    const dst = fileOf(name);
    const part = dst + ".part";
    let lastErr = null;
    for (const url of m.urls) {
      try {
        let start = fs.existsSync(part) ? fs.statSync(part).size : 0;
        const res = await httpFetch(url, {
          headers: { "User-Agent": "TitryStudio/1.0", ...(start ? { Range: `bytes=${start}-` } : {}) },
          redirect: "follow",
        });
        if (res.status === 416) start = 0; // докачивать нечего — начнём заново
        if (!res.ok && res.status !== 206) throw new Error(`HTTP ${res.status}`);
        if (res.status === 200) start = 0; // сервер не умеет докачку — с начала
        const len = Number(res.headers.get("content-length")) || 0;
        const total = m.size ?? start + len;
        progress.set(name, { got: start, total });
        const out = fs.createWriteStream(part, { flags: start ? "a" : "w" });
        let got = start;
        for await (const chunk of res.body) {
          if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
          got += chunk.length;
          progress.set(name, { got, total });
        }
        await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
        if (m.size && fs.statSync(part).size !== m.size) throw new Error("файл скачался не целиком");
        if (m.sha256 && (await sha256File(part)) !== m.sha256) {
          fs.rmSync(part, { force: true });
          throw new Error("файл повреждён");
        }
        fs.renameSync(part, dst);
        return dst;
      } catch (e) {
        lastErr = e;
        console.error(`Модель ${name}: ${url} — ${e.message}`);
      }
    }
    throw new Error(`Не получилось скачать модель (${lastErr?.message ?? "нет сети"}). Проверь интернет и попробуй ещё раз.`);
  };

  /** Путь к модели; если её нет — скачивает (одна загрузка на модель, даже если просят сразу несколько). */
  const ensure = (name) => {
    if (have(name)) return Promise.resolve(fileOf(name));
    let p = busy.get(name);
    if (!p) {
      p = download(name).finally(() => {
        busy.delete(name);
        progress.delete(name);
      });
      busy.set(name, p);
    }
    return p;
  };

  /** Сколько скачано из нужных моделей: 0..1 (или null, если всё уже есть). */
  const share = (names) => {
    let got = 0;
    let total = 0;
    let missing = false;
    for (const n of names) {
      if (have(n)) continue;
      missing = true;
      const p = progress.get(n);
      const size = MODELS[n].size ?? p?.total ?? 0;
      total += size;
      got += p?.got ?? 0;
    }
    return missing ? (total ? got / total : 0) : null;
  };
  const sizeMb = (names) => Math.round(names.filter((n) => !have(n)).reduce((s, n) => s + (MODELS[n].size ?? 0), 0) / 1e6);

  return { ensure, have, share, sizeMb, fileOf };
};
