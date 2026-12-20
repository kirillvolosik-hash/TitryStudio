// Слежение за головой: по позе человека (MediaPipe Pose, модель лежит в
// app/public/models, интернет не нужен) находим голову ~5 раз в секунду и
// получаем гладкий путь. Работает на силуэтах, в темноте и когда лицо
// отвёрнуто — там, где обычный поиск лица молчит.
import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { Box, HeadTrack } from "../remotion/framing";
import { TITRY_APP } from "./flavor";

// Меняем число, когда улучшаем поиск, — старые клипы перепроверятся
export const HEAD_VER = 2;

const STEP = 0.2; // сек между замерами
const MIN_SHARE = 0.2; // меньше такой доли кадров с головой — не верим

let poseP: Promise<PoseLandmarker> | null = null;
const getPose = () =>
  (poseP ??= (async () => {
    const files = await FilesetResolver.forVisionTasks("/mediapipe-wasm");
    return PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: "/models/pose_landmarker_lite.task" },
      runningMode: "IMAGE",
      numPoses: 1,
      minPoseDetectionConfidence: 0.35,
      minPosePresenceConfidence: 0.35,
    });
  })());

type P = { x: number; y: number; visibility?: number };

// Голова — точки 0..10 позы (нос, глаза, уши, рот). Рамка «как у лица»:
// дальше её расширяет fitMedia
const headBox = (lm: P[], cw: number, ch: number): Box | null => {
  const pts = lm
    .slice(0, 11)
    .filter((p) => (p.visibility ?? 1) >= 0.3 && p.x > -0.05 && p.x < 1.05 && p.y > -0.05 && p.y < 1.05);
  if (pts.length < 3) return null;
  const xs = pts.map((p) => p.x * cw);
  const ys = pts.map((p) => p.y * ch);
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const size = Math.max(w, h * 1.1, ch * 0.025);
  const bw = size / cw;
  const bh = (size * 1.15) / ch;
  return { x: mean(xs) / cw - bw / 2, y: mean(ys) / ch - bh / 2, w: bw, h: bh };
};

const toCanvas = (el: CanvasImageSource, w: number, h: number) => {
  const k = 512 / Math.max(w, h);
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.getContext("2d")!.drawImage(el, 0, 0, c.width, c.height);
  return c;
};

const find = async (c: HTMLCanvasElement): Promise<Box | null> => {
  const pose = await getPose();
  const r = pose.detect(c);
  const lm = r.landmarks[0];
  return lm ? headBox(lm, c.width, c.height) : null;
};

// Дыры заполняем соседними замерами, потом сглаживаем (~0,6 с), но не даём
// гладкому пути отойти от настоящего положения головы больше чем на tol —
// иначе при резком движении голова выскочит из кадра
// Случайные ложные находки (другой человек, пятно на стене) выбиваются из
// соседних замеров — выбрасываем их, они станут «дырами»
const dropOutliers = (raw: (Box | null)[]) => {
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  return raw.map((b, i) => {
    if (!b) return null;
    const near = raw.slice(Math.max(0, i - 5), i + 6).filter((q): q is Box => !!q);
    if (near.length < 4) return b;
    const mx = med(near.map((q) => q.x + q.w / 2));
    const my = med(near.map((q) => q.y + q.h / 2));
    return Math.abs(b.x + b.w / 2 - mx) > 0.2 || Math.abs(b.y + b.h / 2 - my) > 0.15 ? null : b;
  });
};

const build = (rawIn: (Box | null)[]): HeadTrack | null => {
  const raw = dropOutliers(rawIn);
  const found = raw.filter(Boolean).length;
  if (!found || found / raw.length < MIN_SHARE) return null;
  const n = raw.length;
  const idx = raw.map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
  const vals = raw.map((b, i) => {
    if (b) return [b.x + b.w / 2, b.y + b.h / 2, b.w, b.h];
    const prev = [...idx].reverse().find((j) => j < i);
    const next = idx.find((j) => j > i);
    const at = (j: number) => {
      const q = raw[j]!;
      return [q.x + q.w / 2, q.y + q.h / 2, q.w, q.h];
    };
    if (prev == null) return at(next!);
    if (next == null) return at(prev);
    const k = (i - prev) / (next - prev);
    const a = at(prev);
    const c = at(next);
    return a.map((v, q) => v * (1 - k) + c[q] * k);
  });
  const R = 3;
  const tol = [0.03, 0.035, 1, 1];
  const out = vals.map((_, i) => {
    const lo = Math.max(0, i - R);
    const hi = Math.min(n - 1, i + R);
    return [0, 1, 2, 3].map((q) => {
      let s = 0;
      for (let j = lo; j <= hi; j++) s += vals[j][q];
      const sm = s / (hi - lo + 1);
      return Math.min(vals[i][q] + tol[q], Math.max(vals[i][q] - tol[q], sm));
    });
  });
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  return { step: STEP, v: out.map(([cx, cy, w, h]) => [r4(cx - w / 2), r4(cy - h / 2), r4(w), r4(h)]) };
};

const videoFrames = async function* (url: string) {
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  v.src = url;
  await new Promise((r, j) => {
    v.onloadeddata = r;
    v.onerror = j;
  });
  const n = Math.max(1, Math.floor((v.duration || 1) / STEP));
  for (let i = 0; i < n; i++) {
    v.currentTime = Math.min(v.duration || 0, i * STEP);
    await new Promise((r) => (v.onseeked = r));
    yield toCanvas(v, v.videoWidth, v.videoHeight);
  }
};

export const trackHead = async (url: string, kind: "video" | "image"): Promise<HeadTrack | null> => {
  if (TITRY_APP) return null; // в «Титрах» слежение за головой не нужно
  try {
    const raw: (Box | null)[] = [];
    if (kind === "image") {
      const img = new Image();
      img.src = url;
      await img.decode();
      raw.push(await find(toCanvas(img, img.naturalWidth, img.naturalHeight)));
      return raw[0] ? { step: STEP, v: [[raw[0].x, raw[0].y, raw[0].w, raw[0].h]] } : null;
    }
    for await (const c of videoFrames(url)) raw.push(await find(c).catch(() => null));
    return build(raw);
  } catch {
    return null;
  }
};
