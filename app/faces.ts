// Автопоиск лица на картинке или видео — всё считается здесь же,
// в браузере, без интернета. Два детектора:
//  - MediaPipe (Google) — лица людей на фото и видео;
//  - OpenCV + lbpcascade_animeface — аниме-лица на артах.
import { FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision";
import type { Box } from "../remotion/framing";
import { TITRY_APP } from "./flavor";

// Меняем число, когда улучшаем поиск, — старые клипы перепроверятся
export const FACE_VER = 3;

type Found = { box: Box; score: number };

// ---------- MediaPipe ----------
let mpPromise: Promise<FaceDetector> | null = null;
const getMediaPipe = () =>
  (mpPromise ??= (async () => {
    const files = await FilesetResolver.forVisionTasks("/mediapipe-wasm");
    return FaceDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: "/models/blaze_face_short_range.tflite" },
      runningMode: "IMAGE",
      minDetectionConfidence: 0.6,
    });
  })());

const detectReal = async (c: HTMLCanvasElement): Promise<Found[]> => {
  const det = await getMediaPipe();
  return det.detect(c).detections.flatMap((d) => {
    const b = d.boundingBox;
    if (!b) return [];
    return [
      {
        box: {
          x: b.originX / c.width,
          y: b.originY / c.height,
          w: b.width / c.width,
          h: b.height / c.height,
        },
        score: d.categories[0]?.score ?? 0,
      },
    ];
  });
};

// ---------- OpenCV (аниме) ----------
// Работает в отдельном фоновом потоке: на одной странице с MediaPipe
// эти два движка конфликтуют и вешают окно
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, (faces: Box[]) => void>();

const getWorker = () => {
  if (worker) return worker;
  worker = new Worker("/models/anime-worker.js");
  worker.onmessage = ({ data }) => {
    pending.get(data.id)?.(data.faces ?? []);
    pending.delete(data.id);
  };
  return worker;
};

const detectAnime = (c: HTMLCanvasElement) =>
  new Promise<Found[]>((resolve) => {
    const id = ++seq;
    const img = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
    // Если поток задумался больше 15 с — бросаем его и идём без лица
    const timer = setTimeout(() => {
      pending.delete(id);
      worker?.terminate();
      worker = null;
      resolve([]);
    }, 15000);
    pending.set(id, (faces) => {
      clearTimeout(timer);
      resolve(faces.map((box) => ({ box, score: 0.5 })));
    });
    getWorker().postMessage(
      { id, width: img.width, height: img.height, pixels: img.data.buffer },
      [img.data.buffer],
    );
  });

// ---------- Кадры ----------
// Приводим к удобному размеру: мелкие картинки увеличиваем,
// большие уменьшаем — так детекторы работают лучше и быстрее
const toCanvas = (el: CanvasImageSource, w: number, h: number) => {
  const k = 640 / Math.max(w, h);
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.getContext("2d")!.drawImage(el, 0, 0, c.width, c.height);
  return c;
};

const imageFrames = (url: string) =>
  new Promise<HTMLCanvasElement[]>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve([toCanvas(img, img.naturalWidth, img.naturalHeight)]);
    img.onerror = reject;
    img.src = url;
  });

// Из видео берём несколько кадров по всей длине
const videoFrames = async (url: string) => {
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  v.src = url;
  await new Promise((r, j) => {
    v.onloadeddata = r;
    v.onerror = j;
  });
  const out: HTMLCanvasElement[] = [];
  for (const t of [0.15, 0.4, 0.65, 0.9]) {
    v.currentTime = (v.duration || 1) * t;
    await new Promise((r) => (v.onseeked = r));
    out.push(toCanvas(v, v.videoWidth, v.videoHeight));
  }
  return out;
};

const area = (b: Box) => b.w * b.h;

export const detectFace = async (
  url: string,
  kind: "video" | "image",
): Promise<Box | null> => {
  if (TITRY_APP) return null; // в «Титрах» лица не нужны (и моделей поиска лиц в приложении нет)
  try {
    const frames = kind === "image" ? await imageFrames(url) : await videoFrames(url);
    // По каждому кадру — все лица в нём
    const perFrame: Found[][] = [];
    for (const c of frames) {
      let f = await detectReal(c).catch(() => []);
      if (!f.length) f = await detectAnime(c).catch(() => []);
      if (f.length) perFrame.push(f);
    }
    if (!perFrame.length) return null;
    // Лучший кадр — где больше всего лиц (при равенстве — где они крупнее).
    // Берём рамку, охватывающую все лица в нём: чтобы в кадре остались все люди
    const total = (f: Found[]) => f.reduce((s, x) => s + area(x.box), 0);
    const best = perFrame.reduce((a, b) =>
      b.length > a.length || (b.length === a.length && total(b) > total(a)) ? b : a,
    );
    const x0 = Math.min(...best.map((f) => f.box.x));
    const y0 = Math.min(...best.map((f) => f.box.y));
    const x1 = Math.max(...best.map((f) => f.box.x + f.box.w));
    const y1 = Math.max(...best.map((f) => f.box.y + f.box.h));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  } catch {
    return null;
  }
};
