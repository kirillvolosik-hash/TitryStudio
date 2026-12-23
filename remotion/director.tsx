import React from "react";
import { AbsoluteFill, Easing, random, useCurrentFrame, useVideoConfig } from "remotion";

// Режиссура «Титров» руками (просьба друзей Кирилла, 2026-12-22): поверх любого подстиля.
// - строка: своё место на кадре, размер, наклон, анимация, фон и порядок слов (LineDir, у первого слова строки);
// - эффекты на дорожке: вспышка, чёрный кадр, тряска, наезд, размытие, глитч, негатив, мигание (FxBlock);
// - камера: точки на дорожке, между ними кадр плавно приближается, сдвигается и поворачивается (CamKey);
// - выключатели: убрать готовые части подстиля — рамку телефона, зерно, снег… (OFF_PARTS, OffCtx).
// Всё от времени ролика: в mp4 так же, как в предпросмотре.

export type LineDir = {
  x?: number; // сдвиг по ширине кадра (−0,5…0,5)
  y?: number; // сдвиг по высоте кадра (−0,5…0,5)
  size?: number; // множитель размера
  rot?: number; // наклон, градусы
  align?: "left" | "center" | "right";
  anim?: string; // своя анимация слов (ключ LYRIC_ANIMS), пусто — как у всех
  bg?: "white" | "black"; // свой фон строки, пусто — как у всех
  order?: LineOrder; // в каком порядке появляются слова
  seq?: string[]; // «Свой порядок»: ключи слов в порядке появления
};
export type LineOrder = "sung" | "all" | "letters" | "reverse" | "custom";
export const LINE_ORDERS: { key: LineOrder; label: string; hint: string }[] = [
  { key: "sung", label: "Как поют", hint: "каждое слово — когда его спели" },
  { key: "all", label: "Все сразу", hint: "вся строка появляется целиком" },
  { key: "letters", label: "По буквам", hint: "строка печатается по буквам за время пения" },
  { key: "reverse", label: "С конца", hint: "сначала последнее слово, потом к началу" },
  { key: "custom", label: "Свой", hint: "нажимай слова в том порядке, в каком им появляться" },
];

export type FxKind = "flash" | "black" | "shake" | "zoom" | "blur" | "glitch" | "invert" | "strobe";
export type FxBlock = { id: string; kind: FxKind; t: number; d: number; k: number }; // t, d — секунды; k — сила 0,2…2
export const FX_KINDS: { key: FxKind; label: string; hint: string; d: number }[] = [
  { key: "flash", label: "Вспышка", hint: "белая вспышка и затухание", d: 0.4 },
  { key: "black", label: "Чёрный кадр", hint: "кадр уходит в чёрное", d: 0.25 },
  { key: "shake", label: "Тряска", hint: "кадр трясётся", d: 0.5 },
  { key: "zoom", label: "Наезд", hint: "резкий наезд и обратно", d: 0.5 },
  { key: "blur", label: "Размытие", hint: "кадр расплывается и снова резкий", d: 0.6 },
  { key: "glitch", label: "Глитч", hint: "цветные сдвиги и полосы", d: 0.4 },
  { key: "invert", label: "Негатив", hint: "цвета наоборот", d: 0.3 },
  { key: "strobe", label: "Мигание", hint: "кадр мигает чёрным", d: 0.6 },
];
export const fxLabel = (k: FxKind) => FX_KINDS.find((x) => x.key === k)?.label ?? k;

export type CamKey = { id: string; t: number; z: number; x: number; y: number; r: number }; // z 1…3, x/y −0,5…0,5, r градусы
export const CAM_DEFAULT = { z: 1, x: 0, y: 0, r: 0 };

// Что можно выключить в каждом подстиле (ключ — lyricsSub)
export const OFF_PARTS: Record<string, [string, string][]> = {
  "": [],
  psyche: [
    ["frame", "Рамка"],
    ["bars", "Полосы сверху и снизу"],
    ["sparks", "Звёздочки"],
    ["cipher", "Цифры вместо букв"],
    ["pixels", "Рассыпание в пиксели"],
    ["flicker", "Мигание фона"],
    ["giant", "Огромное последнее слово"],
    ["hand", "Камера с рук"],
    ["grain", "Зерно"],
    ["vignette", "Тёмные края"],
  ],
  panel: [
    ["snow", "Снег"],
    ["giant", "Огромное последнее слово"],
    ["hand", "Камера с рук"],
    ["grain", "Зерно"],
    ["vignette", "Тёмные края"],
  ],
  nostalgia: [
    ["leak", "Засветы"],
    ["flash", "Вспышка на смене кадра"],
    ["hand", "Камера с рук"],
    ["grain", "Зерно"],
    ["vignette", "Тёмные края"],
  ],
  objects: [
    ["grain", "Зерно"],
    ["vignette", "Тёмные края"],
  ],
  pechat: [["grain", "Зерно бумаги"]],
  ipod: [
    ["frame", "Рамка телефона"],
    ["tilt", "Наклон телефона"],
    ["neg", "Негатив в такт"],
    ["blink", "Моргание на смене строки"],
    ["dust", "Пылинки"],
  ],
  silhouette: [
    ["figure", "Фигуры"],
    ["double", "Огромная тень сбоку (со своим фото)"],
    ["gloom", "Мрачное видео на фоне"],
    ["cuts", "Склейки по слогам"],
    ["colors", "Смена цвета (всегда чёрный фон)"],
    ["shake", "Тряска"],
    ["holes", "Рваные буквы"],
    ["glitch", "Глитч"],
    ["ghost", "Двоение"],
    ["haze", "Мрачный фильтр: пепел и дым"],
    ["grain", "Зерно"],
    ["vignette", "Тёмные края"],
  ],
  "silhouette-pass": [
    ["strobe", "Мерцание света за тенью"],
    ["figure", "Фигуры"],
    ["double", "Огромная тень сбоку (со своим фото)"],
    ["gloom", "Мрачное видео на фоне"],
    ["cuts", "Склейки по слогам"],
    ["colors", "Смена цвета (всегда чёрный фон)"],
    ["shake", "Тряска"],
    ["holes", "Рваные буквы"],
    ["glitch", "Глитч"],
    ["ghost", "Двоение"],
    ["haze", "Мрачный фильтр: пепел и дым"],
    ["grain", "Зерно"],
    ["vignette", "Тёмные края"],
  ],
};

// Выключенные части (в подстилях: if (useOff().has("grain")) …)
export const OffCtx = React.createContext<string[]>([]);
export const useOff = () => {
  const off = React.useContext(OffCtx);
  return React.useMemo(() => new Set(off), [off]);
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
const io = Easing.inOut(Easing.cubic);

// Камера в момент t: между точками — плавно, до первой и после последней — стоит
export const camAt = (keys: CamKey[] | undefined, t: number) => {
  if (!keys?.length) return CAM_DEFAULT;
  const ks = [...keys].sort((a, b) => a.t - b.t);
  if (t <= ks[0].t) return ks[0];
  const last = ks[ks.length - 1];
  if (t >= last.t) return last;
  const i = ks.findIndex((k, j) => t >= k.t && t < ks[j + 1].t);
  const a = ks[i];
  const b = ks[i + 1];
  const u = io(clamp01((t - a.t) / Math.max(0.001, b.t - a.t)));
  return { z: a.z + (b.z - a.z) * u, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, r: a.r + (b.r - a.r) * u };
};

// Сколько эффекта в момент t (0…1) — у каждого свой рисунок во времени
const envOf = (f: FxBlock, t: number) => {
  const a = t - f.t;
  if (a < 0 || a > f.d) return 0;
  const u = a / Math.max(0.01, f.d);
  switch (f.kind) {
    case "flash":
      return (1 - u) * (1 - u);
    case "zoom":
      return u < 0.2 ? smooth(u / 0.2) : 1 - smooth((u - 0.2) / 0.8);
    case "blur":
      return Math.sin(Math.PI * u);
    case "shake":
    case "glitch":
      return 1 - 0.5 * u;
    default:
      return 1;
  }
};

export const Directed: React.FC<{
  fx?: FxBlock[];
  cam?: CamKey[];
  off?: string[];
  noRotate?: boolean; // «Мокрое стекло» считает слова по рамкам на экране — с поворотом оно съедет
  children: React.ReactNode;
}> = ({ fx = [], cam, off = [], noRotate, children }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const c = camAt(cam, t);
  let flash = 0;
  let black = 0;
  let shake = 0;
  let zoom = 0;
  let blur = 0;
  let glitch = 0;
  let invert = false;
  for (const f of fx) {
    const e = envOf(f, t) * f.k;
    if (e <= 0) continue;
    if (f.kind === "flash") flash = Math.max(flash, e);
    else if (f.kind === "black") black = Math.max(black, Math.min(1, e));
    else if (f.kind === "shake") shake = Math.max(shake, e);
    else if (f.kind === "zoom") zoom = Math.max(zoom, e);
    else if (f.kind === "blur") blur = Math.max(blur, e);
    else if (f.kind === "glitch") glitch = Math.max(glitch, e);
    else if (f.kind === "invert") invert = true;
    else if (f.kind === "strobe" && frame % 4 < 2) black = Math.max(black, Math.min(1, 0.85 * f.k));
  }
  const r = noRotate ? 0 : c.r;
  // чтобы при повороте и тряске не было чёрных краёв — кадр чуть крупнее
  const rad = (Math.abs(r) * Math.PI) / 180;
  const cover = Math.max((W * Math.cos(rad) + H * Math.sin(rad)) / W, (W * Math.sin(rad) + H * Math.cos(rad)) / H);
  const z = Math.max(1, c.z) * cover * (1 + 0.15 * zoom) * (1 + 0.03 * Math.min(1, shake));
  const lim = (1 - 1 / Math.max(1, c.z)) / 2; // сдвиг — только пока край кадра не вылез
  const cx = Math.max(-lim, Math.min(lim, c.x));
  const cy = Math.max(-lim, Math.min(lim, c.y));
  const sx = shake > 0 ? (random(`dsx${frame}`) - 0.5) * W * 0.03 * shake : 0;
  const sy = shake > 0 ? (random(`dsy${frame}`) - 0.5) * W * 0.03 * shake : 0;
  const moved = z !== 1 || cx || cy || r || sx || sy;
  const filters = [blur > 0 ? `blur(${(W * 0.012 * blur).toFixed(2)}px)` : "", invert ? "invert(1)" : "", glitch > 0 ? "url(#dir-glitch)" : ""]
    .filter(Boolean)
    .join(" ");
  const gdx = glitch > 0 ? W * 0.012 * glitch * (0.4 + random(`dgx${frame}`)) : 0;
  return (
    <AbsoluteFill style={{ background: "#000", overflow: "hidden" }}>
      <OffCtx.Provider value={off}>
        <AbsoluteFill
          style={{
            transform: moved
              ? `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${z.toFixed(4)}) rotate(${r.toFixed(2)}deg) translate(${(-cx * W).toFixed(1)}px, ${(-cy * H).toFixed(1)}px)`
              : undefined,
            filter: filters || undefined,
          }}
        >
          {children}
        </AbsoluteFill>
      </OffCtx.Provider>
      {glitch > 0 && (
        <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
          <filter id="dir-glitch" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency={`0 ${(0.01 + 0.03 * random(`dgf${frame}`)).toFixed(3)}`} numOctaves={1} seed={frame % 50} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={(W * 0.06 * glitch).toFixed(1)} xChannelSelector="R" yChannelSelector="A" result="d" />
            <feColorMatrix in="d" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
            <feOffset in="r" dx={gdx.toFixed(1)} result="r2" />
            <feColorMatrix in="d" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="gb" />
            <feOffset in="gb" dx={(-gdx).toFixed(1)} result="gb2" />
            <feBlend in="r2" in2="gb2" mode="screen" />
          </filter>
        </svg>
      )}
      {flash > 0 && <AbsoluteFill style={{ background: "#fff", opacity: Math.min(1, flash) }} />}
      {black > 0 && <AbsoluteFill style={{ background: "#000", opacity: black }} />}
    </AbsoluteFill>
  );
};
