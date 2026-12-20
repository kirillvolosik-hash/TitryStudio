// Средняя яркость картинки или видео (0 — чёрное, 1 — белое).
// Нужна, чтобы стиль «плёнка» не пересвечивал светлые картинки
// и не проваливал в черноту тёмные.

const meanLuma = (el: CanvasImageSource) => {
  const c = document.createElement("canvas");
  c.width = c.height = 48;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(el, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
  }
  return sum / (d.length / 4);
};

export const measureLuma = async (url: string, kind: "video" | "image"): Promise<number> => {
  try {
    if (kind === "image") {
      const img = new Image();
      img.src = url;
      await img.decode();
      return meanLuma(img);
    }
    // У видео берём среднее по трём кадрам
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.src = url;
    await new Promise((r, j) => {
      v.onloadeddata = r;
      v.onerror = j;
    });
    let sum = 0;
    const points = [0.2, 0.5, 0.8];
    for (const p of points) {
      v.currentTime = (v.duration || 1) * p;
      await new Promise((r) => (v.onseeked = r));
      sum += meanLuma(v);
    }
    return sum / points.length;
  } catch {
    return 0.45; // не получилось измерить — считаем «средней»
  }
};
