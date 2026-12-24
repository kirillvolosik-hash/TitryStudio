import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GOTHIC_TONE } from "./gothicTone";
import { DropTuner, heard, sticky } from "./DropTuner";
import { Player, PlayerRef } from "@remotion/player";
import {
  BeatVideo,
  BeatVideoProps,
  FPS,
  Look,
} from "../remotion/BeatVideo";
import { DEFAULT_KW, Keyword, LYRIC_ANIMS, LYRIC_FONTS, LYRIC_MOVES, SIL_GAMMAS, DROP_GAMMAS, SIL_SWAPS, SIL_OUTROS, OUTRO_LEN, toLines } from "../remotion/Lyrics";
import { Analysis, Drop, SPEC_BANDS, analyzeTrack, findDrops, suggestStart } from "./beats";
import { Clip, alternativeMoment, beatSnap, buildSegments, goodMoments, snapMoment } from "./plan";
import { AiStatus, Assistant, ChatMsg } from "./Assistant";
import { FACE_VER, detectFace } from "./faces";
import { HEAD_VER, trackHead } from "./headTrack";
import { measureLuma } from "./luma";
import { RHYTHM_VER, analyzeVideoRhythm, rateFor } from "./videoRhythm";
import type { Box } from "../remotion/framing";
import { IntroStyle, IntroTitle, PixelText, titleFromTrack } from "../remotion/Intro";
import { Splash } from "./Splash";
import { EDIT_STYLES, TITRY_SUBS } from "./editStyles";
import { CamPanel, FxPanel, LinePanel } from "./DirectorPanels";
import { CamKey, FX_KINDS, FxBlock, FxKind, LineDir, OFF_PARTS, camAt, fxLabel } from "../remotion/director";
import { PSY_TINTS } from "../remotion/Psyche";
import { lineText } from "../remotion/Objects";
import { Wizard } from "./Wizard";
import { PiecePicker } from "./PiecePicker";
import { burstIn } from "./hits";
import { KeywordPanel } from "./KeywordPanel";
import { CutPlan, LyricEdits, LyricLayout, LyricsEditor, applyEdits, applyLayout, planCut, wordKey } from "./LyricsEditor";
import { TEXT_FONTS, fontByKey } from "../remotion/fonts";
import { PLATE_WAVES, PlateWave } from "../remotion/NowPlaying";
import { RATE_DEFAULTS, RATE_FIELDS, RATE_FONTS, RATE_VARIANTS, RateSet, buildRating, ratingPiece, useRatingLibrary } from "./rating";
import { PALETTES } from "../remotion/Rating";
import { ALT_KEY, TITRY_APP, TOUCH, env, eatNextClick } from "./flavor";
import { ShareVideo } from "./Share";

type Track = { name: string; url: string };
const TAP_GAP = 650; // мс между нажатиями, чтобы они считались одним двойным/тройным кликом (тап по тачпаду медленнее)
type Format = "9:16" | "4:5" | "1:1" | "4:3" | "16:9";
export type Settings = {
  format: Format;
  formatOwn: boolean; // формат выбран руками — подстиль его больше не меняет
  length: number;
  start: number;
  cutEvery: number;
  tempo: 0.5 | 1 | 2;
  flash: boolean;
  zoom: boolean;
  shake: boolean;
  look: Look;
  title: string;
  titleSize: number;
  shuffle: number;
  strobe: boolean;
  punch: boolean;
  punchStrength: number;
  glitch: boolean;
  sway: boolean;
  tempoSync: boolean;
  bestMoment: boolean;
  swayStrength: number;
  swaySpeed: number;
  swaySmooth: number;
  outro: boolean;
  halo: boolean;
  water: boolean; // искажение на склейке (ключ остался water — для сохранённых пресетов)
  distortMode: "wave" | "steps";
  dust: boolean;
  follow: boolean;
  matchCuts: boolean;
  once: boolean;
  followStrength: number;
  snap: number;
  edgeBlur: boolean;
  introBeats: number; // длина интро перед дропом в битах (0 — без интро)
  introTitle: string; // название в интро (пусто — из имени трека)
  introFont: string; // ключ шрифта из TEXT_FONTS
  introSub: string; // подпись под названием
  introSize: number;
  introSpacing: number;
  introGlow: number;
  introDepth: number;
  introShake: number; // сила тряски букв в интро, 0 — нет
  introShakeSpeed: number; // скорость тряски
  introY: number;
  introCaps: boolean;
  introBold: boolean;
  titleFont: string; // шрифт надписи поверх ролика
  plate: boolean; // плеер с обложкой и названием трека сверху
  plateTitle: string; // название в плеере (пусто — как в интро или из имени трека)
  plateArtist: string; // автор в плеере
  plateWave: PlateWave; // вид волны в плеере
  mode: "edit" | "lyrics" | "rating"; // эдит из клипов, «Титры» (текст вокала на фоне) или «Оценка трека»
  rate: RateSet; // «Оценка трека»: тексты, оценки, выбор клипов (app/rating.ts)
  lyricsText: string; // «Титры»: свой текст песни (пусто — студия распознаёт сама)
  lyricsSize: number; // «Титры»: размер текста
  lyricsFont: string; // «Титры»: шрифт (ключ из LYRIC_FONTS)
  lyricsAnim: string; // «Титры»: анимация слов (ключ из LYRIC_ANIMS)
  lyricsFadeIn: number; // «Титры»: сек проявления из чёрного в начале
  lyricsFadeOut: number; // «Титры»: сек ухода в чёрный в конце
  lyricsMove: string; // «Титры»: как движется весь текст (ключ из LYRIC_MOVES)
  lyricsSmear: number; // «Титры»: сила размытия, когда слово выезжает «Из слова» (1 — как в примере)
  lyricsEcho: number; // «Титры»: эхо — большая размытая копия текста позади (0 — нет)
  lyricsStrobe: number; // «Титры»: еле заметный чёрный стробоскоп в такт (0 — нет)
  lyricsGlass: number; // «Титры»: мокрое стекло (0 — нет, 1 — как в примере @hatlyrics, 2 — красивее)
  lyricsBg: string; // «Титры»: фон — "white" | "black" | "flip" (меняется на каждой строке)
  lyricsPlace: string; // «Титры»: "grow" — строка растёт из центра; "fixed" — слова на своих местах
  lyricsTint: string; // «Титры» → «Психея»: цвет (blue | blood | emerald | sepia)
  lyricsSwap: string; // «Титры» → «Силуэт»: как меняются слова (SIL_SWAPS)
  lyricsGamma: string; // «Силуэт»: цветовая гамма (SIL_GAMMAS)
  lyricsOutro: string; // «Силуэт»: концовка с надписью (SIL_OUTROS), off — нет
  lyricsOutroTitle: string;
  lyricsOutroSub: string;
  lyricsArt: boolean; // «Силуэт»: мрачные картинки на фоне (archive.org)
  lyricsNod: boolean; // «Силуэт»: тени качаются в бит
  lyricsSub: string; // «Титры»: подстиль ("" — обычные, "psyche" — Психея; список — TITRY_SUBS в editStyles.ts)
  lyricsOff: string[]; // «Титры»: выключенные части подстиля (рамка телефона, зерно, снег… — OFF_PARTS в director.tsx)
};
// Настройки готового файла (окно «Рендер»)
type RenderOpts = {
  resolution: 720 | 1080 | 1440 | 2160;
  bitrateMode: "auto" | "custom";
  bitrateKbps: number;
  codec: "h265" | "h264";
  fps: 23.976 | 24 | 25 | 29.97 | 30 | 50 | 59.94 | 60;
};
// в приложении «Титры» — H.264: его открывает любой плеер на Windows (H.265 там без кодека не играет)
const RENDER_DEFAULTS: RenderOpts = { resolution: 1080, bitrateMode: "custom", bitrateKbps: 10000, codec: TITRY_APP ? "h264" : "h265", fps: 60 };

// Темы (цвета и «атмосфера» фона — в style.css на [data-theme]): ключ, название
const THEMES: [string, string][] = [
  ["light", "Светлая"],
  ["dark", "Тёмная"],
  ["glitch", "Сбой"],
  ["crystal", "Кристалл"],
  ["aurora", "Аврора"],
  ["biolum", "Свечение"],
];
// Убранные схемы из старых сохранений — на ближайшие оставшиеся
const OLD_THEMES: Record<string, string> = { acid: "aurora", violet: "dark", blood: "dark", ice: "crystal", nebula: "dark", prism: "dark" };

type Tab = "track" | "clips" | "style" | "fx" | "plate" | "ai";

// Текст вокала: строки из Whisper, у каждого слова время в секундах трека
export type LyricsState = {
  rough?: boolean; // голос не разобрали: свой текст расставлен примерно
  status: "idle" | "working" | "ready" | "error";
  words: { w: string; s: number; e: number; br?: boolean }[];
  language?: string;
  error?: string;
  hint?: string; // что сейчас делает распознавание (в приложении «Титры»: скачивает модели, отделяет голос…)
};

type SmoothInfo = { status: "queued" | "working" | "ready" | "error"; progress: number; smooth: string | null };

type Job = { status: string; progress: number; url: string | null; error: string | null };

const SIZES: Record<Format, [number, number]> = {
  "9:16": [1080, 1920],
  "4:5": [1080, 1350], // пост в Instagram
  "1:1": [1080, 1080],
  "16:9": [1920, 1080],
  "4:3": [1440, 1080], // как старая камера / VHS — у подстилей «Титров» по референсам
};

// Кнопки формата под роликом
const FORMATS: [Format, string][] = [
  ["9:16", "TikTok, Reels, Shorts"],
  ["4:5", "пост в Instagram"],
  ["1:1", "квадрат"],
  ["4:3", "как старая плёнка"],
  ["16:9", "YouTube, широкий"],
];

const DEFAULTS: Settings = {
  formatOwn: false,
  format: "1:1",
  length: 0,
  start: 0,
  cutEvery: 2,
  tempo: 1,
  flash: true,
  zoom: true,
  shake: false,
  look: "contrast",
  title: "",
  titleSize: 1,
  shuffle: 0,
  strobe: false,
  punch: false,
  punchStrength: 1,
  glitch: false,
  sway: false,
  tempoSync: true,
  bestMoment: true,
  swayStrength: 1,
  swaySpeed: 1,
  swaySmooth: 0.7,
  outro: false,
  halo: false,
  water: false,
  distortMode: "steps",
  dust: false,
  follow: false,
  matchCuts: false,
  once: true,
  followStrength: 1,
  snap: 0.6,
  edgeBlur: true,
  introBeats: TITRY_APP ? 0 : 16,
  introTitle: "",
  introFont: "pixel",
  introSub: "",
  introSize: 1.2,
  introSpacing: 1,
  introGlow: 1,
  introDepth: 1,
  introShake: 1,
  introShakeSpeed: 1,
  introY: 0.5,
  introCaps: true,
  introBold: false,
  titleFont: "impact",
  plate: false,
  plateTitle: "",
  plateArtist: "KIRXSHA",
  plateWave: "eq",
  mode: TITRY_APP ? "lyrics" : "edit", // приложение «Титры» сразу в своём стиле
  lyricsText: "",
  lyricsSize: 1,
  lyricsFont: "helvetica",
  lyricsAnim: "emerge",
  lyricsFadeIn: 0.5,
  lyricsFadeOut: 1,
  lyricsMove: "voice",
  lyricsEcho: 1,
  lyricsStrobe: 0.07,
  lyricsSmear: 1,
  lyricsGlass: 0,
  lyricsBg: "white",
  lyricsPlace: "grow",
  lyricsSub: "",
  lyricsOff: [],
  lyricsTint: "bw",
  lyricsSwap: "cut",
  lyricsGamma: "blood",
  lyricsOutro: "off",
  lyricsOutroTitle: "AKEDIA",
  lyricsOutroSub: "25.01",
  lyricsArt: true,
  lyricsNod: true,
  rate: RATE_DEFAULTS,
};

// «Титры» → «Мокрое стекло» (референс TikTok @hatlyrics): текст за стеклом с каплями.
// Карточка ставит всё, из чего складывается вид примера: фон меняется на каждой строке,
// слова сразу на своих местах, без анимации, узкий жирный шрифт заглавными, крупно.
const GLASS_REF: Partial<Settings> = {
  lyricsSub: "",
  lyricsBg: "flip",
  lyricsPlace: "fixed",
  lyricsAnim: "none",
  lyricsFont: "din",
  lyricsSize: 2.2,
  lyricsMove: "none",
  lyricsEcho: 0,
  lyricsStrobe: 0,
};
const GLASS_LOOKS: { v: number; label: string; hint: string; preset: Partial<Settings> }[] = [
  { v: 0, label: "Нет", hint: "обычный текст", preset: { lyricsGlass: 0, lyricsBg: "white", lyricsPlace: "grow" } },
  { v: 1, label: "Как в примере", hint: "капли и струйки, фон меняется на каждой строке", preset: { ...GLASS_REF, lyricsGlass: 1 } },
  { v: 2, label: "Красивее", hint: "блестящие капли бьют по словам, струйки в такт", preset: { ...GLASS_REF, lyricsGlass: 2 } },
];

// Что помощник может менять в настройках (остальное ему недоступно)
type AiRule = { label: string; help: string; opts?: (string | number)[]; min?: number; max?: number; bool?: true; text?: true };
const B = (label: string, help: string): AiRule => ({ label, help, bool: true });
// Все цвета картинки (порядок как в меню «Цвет картинки»)
const LOOKS = ["normal", "contrast", "bw", "film", "glow", "outline", "xerox", "ice", "cosmos", "washed", "redglow", "cinema"] as const;

const AI_SETTINGS: Record<string, AiRule> = {
  format: { label: "Форма кадра", help: "формат ролика", opts: ["9:16", "4:5", "1:1", "4:3", "16:9"] },
  length: { label: "Длина ролика", help: "длина ролика в секундах, 0 — по дропу", opts: [0, 7, 10, 15, 30, 60] },
  cutEvery: { label: "Как часто меняются клипы (раз в N битов)", help: "менять клип раз в N битов", opts: [1, 2, 4, 8] },
  look: {
    label: "Цвет картинки",
    help: "цвет: normal как есть, contrast ярче, bw чёрно-белый, film старая плёнка, glow свечение (ч/б, свет мягко растекается), outline светящийся контур (неоновая обводка на тёмной картинке), xerox ксерокс (тонер на бумаге, ч/б пятнами), ice холодный (почти ч/б, синие тени, ледяной свет), cosmos космос (небо становится космосом с туманностью и звёздами, фиолетовый), washed засвет (выцветшие цвета, тёплый засвет, двоение), redglow красный ореол (красное свечение вокруг силуэтов, тёмная картинка), cinema кино (бирюзовые тени, тёплый свет, ореол плёнки)",
    opts: [...LOOKS],
  },
  introBeats: { label: "Вступление (битов)", help: "длина интро в битах, 0 — без интро", opts: [0, 8, 16] },
  tempo: { label: "Темп трека", help: "0.5 вдвое медленнее, 1 как есть, 2 вдвое быстрее", opts: [0.5, 1, 2] },
  plate: B("Плеер", "плеер с обложкой и названием трека сверху, после интро"),
  introShake: { label: "Тряска букв во вступлении", help: "сила тряски букв в интро, 0 — нет, 1 — обычная", min: 0, max: 3 },
  introShakeSpeed: { label: "Скорость тряски букв", help: "скорость тряски букв в интро, 1 — обычная", min: 0.2, max: 3 },
  plateTitle: { label: "Название в плеере", help: "название трека в плеере, пусто — как в интро", text: true },
  plateArtist: { label: "Автор в плеере", help: "имя автора в плеере", text: true },
  plateWave: { label: "Волна в плеере", help: "вид волны в плеере: eq эквалайзер, bars столбики, line линия, dots точки, track дорожка", opts: ["eq", "bars", "line", "dots", "track"] },
  strobe: B("Вспышка света", "вспышка света на склейке"),
  punch: B("Резкий наезд", "резкое приближение на склейке"),
  glitch: B("Помехи", "рваные полосы и помехи"),
  sway: B("Покачивание", "кадр мягко плавает"),
  water: B("Плывущий кадр", "резкое искажение кадра на склейках"),
  distortMode: { label: "Как плывёт кадр", help: "steps — резкие ступени как цифровой сбой, wave — мягкие волны", opts: ["steps", "wave"] },
  dust: B("Пылинки", "плавающие светлые точки"),
  follow: B("Камера за танцором", "камера едет за танцором"),
  edgeBlur: B("Мягкие края", "края кадра размыты"),
  flash: B("Белый кадр", "простая белая вспышка на склейке"),
  zoom: B("Толчок в бит", "толчок на каждый бит"),
  shake: B("Дрожь в бит", "кадр дрожит после бита"),
  halo: B("Свет над головой", "свечение над лицом"),
  tempoSync: B("Видео под темп трека", "скорость клипа подгоняется под темп трека"),
  bestMoment: B("Лучший момент", "автоматически берётся самый танцевальный кусок клипа"),
  matchCuts: B("Стыки по движению", "движение плавно переходит из клипа в клип"),
  once: B("Каждый клип один раз", "ролик кончается, когда клипы кончились"),
  outro: B("Конец в чёрное", "последний такт обрывается в чёрное"),
  punchStrength: { label: "Сила резкого наезда", help: "сила зум-удара", min: 0.3, max: 2 },
  swayStrength: { label: "Сила покачивания", help: "сила покачивания", min: 0.2, max: 2.5 },
  swaySpeed: { label: "Скорость покачивания", help: "скорость покачивания", min: 0.25, max: 3 },
  swaySmooth: { label: "Плавность покачивания", help: "0 дрожание, 1 мягкий дрейф", min: 0, max: 1 },
  followStrength: { label: "Сила камеры за танцором", help: "сила слежки камеры", min: 0.3, max: 1.6 },
  snap: { label: "Рывок в бит", help: "рывок в бит: 0 выкл, 1 сильно", min: 0, max: 1 },
  title: { label: "Надпись поверх ролика", help: "надпись поверх всего ролика, пусто — нет", text: true },
  introTitle: { label: "Название во вступлении", help: "название в интро, пусто — из имени трека", text: true },
};
const aiCoerce = (r: AiRule, v: unknown): string | number | boolean | undefined => {
  if (r.bool) return v === true || v === "true" ? true : v === false || v === "false" ? false : undefined;
  if (r.opts) return r.opts.find((o) => String(o) === String(v));
  if (r.text) return String(v ?? "").slice(0, 40);
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(r.max!, Math.max(r.min!, n)) : undefined;
};
type AiAction = {
  type: "clip" | "setting" | "moveClip" | "removeClip";
  clip?: number;
  speedMul?: number;
  resetSpeed?: boolean;
  momentShift?: number;
  momentAt?: number;
  newMoment?: boolean;
  resetMoment?: boolean;
  key?: string;
  value?: string | number | boolean;
  to?: number;
};

const AUDIO_EXT = /\.(mp3|wav|m4a|aac|flac|ogg|aif|aiff)$/i;
const VIDEO_EXT = /\.(mp4|mov|m4v|webm)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;

const load = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v ? { ...fallback, ...JSON.parse(v) } : fallback;
  } catch {
    return fallback;
  }
};
const loadList = <T,>(key: string): T[] => {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
};
const save = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* не страшно */
  }
};

const uploadFile = (file: File, onProgress: (p: number) => void) =>
  new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const fd = new FormData();
    fd.append("file", file);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status < 300 ? resolve(JSON.parse(xhr.responseText).url) : reject(new Error(xhr.statusText));
    xhr.onerror = () => reject(new Error("Не удалось загрузить"));
    xhr.open("POST", "/api/upload");
    xhr.send(fd);
  });

type MediaInfo = { duration: number; width?: number; height?: number };

const mediaInfo = (url: string, kind: Clip["kind"]) =>
  new Promise<MediaInfo>((resolve) => {
    if (kind === "image") {
      const img = new Image();
      img.onload = () =>
        resolve({ duration: Infinity, width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => resolve({ duration: Infinity });
      img.src = url;
      return;
    }
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () =>
      resolve({
        duration: isFinite(v.duration) ? v.duration : 5,
        width: v.videoWidth || undefined,
        height: v.videoHeight || undefined,
      });
    v.onerror = () => resolve({ duration: 5 });
    v.src = url;
  });

const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
};

export const App: React.FC = () => {
  const [track, setTrack] = useState<Track | null>(() => {
    try {
      return JSON.parse(localStorage.getItem("track") || "null");
    } catch {
      return null;
    }
  });
  // Обложка трека для плеера (картинка, которую Кирилл выбрал в мастере)
  const [cover, setCover] = useState<string | null>(() => {
    try {
      return JSON.parse(localStorage.getItem("cover") || "null");
    } catch {
      return null;
    }
  });
  const coverInput = useRef<HTMLInputElement>(null);
  const [clips, setClips] = useState<Clip[]>(() => loadList<Clip>("clips"));
  const [s, setS] = useState<Settings>(() => {
    const v = load("settings", DEFAULTS);
    // Старые значения по умолчанию для названия в интро (выше центра и мельче) заменяем на новые
    if (v.introY === 0.45) v.introY = 0.5;
    if (v.introSize === 1) v.introSize = 1.2;
    // Убранные виды движения текста («Кинокамера», «В такт») заменяем на «За голосом»
    if (!LYRIC_MOVES.some((m) => m.key === v.lyricsMove)) v.lyricsMove = "voice";
    // «Психея» стала ч/б (синий Кириллу не зашёл) — один раз переводим старые сохранения с синего
    if (!localStorage.getItem("psyBw")) {
      localStorage.setItem("psyBw", "1");
      if (!v.lyricsTint || v.lyricsTint === "blue") v.lyricsTint = "bw";
    }
    // Убранные режимы цвета из старых сохранений заменяем на «плёнку»
    return (LOOKS as readonly string[]).includes(v.look) ? v : { ...v, look: "film" };
  });
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  // «Темп из FL»: вписанный вручную темп, для каждого трека свой (по имени файла)
  const [bpmByTrack, setBpmByTrack] = useState<Record<string, number>>(() => load("bpmByTrack", {}));
  useEffect(() => save("bpmByTrack", bpmByTrack), [bpmByTrack]);
  const fixedBpm = track ? bpmByTrack[track.name] : undefined;
  // Выбранный вручную дроп, для каждого трека свой (по имени файла)
  const [dropByTrack, setDropByTrack] = useState<Record<string, { start: number; end: number }>>(() =>
    load("dropByTrack", {}),
  );
  useEffect(() => save("dropByTrack", dropByTrack), [dropByTrack]);
  const [bpmDraft, setBpmDraft] = useState("");
  useEffect(() => setBpmDraft(fixedBpm ? String(fixedBpm) : ""), [fixedBpm, track?.name]);
  const applyBpm = (text: string) => {
    if (!track) return;
    const v = parseFloat(text.replace(",", "."));
    setBpmByTrack((m) => {
      const next = { ...m };
      if (v >= 30 && v <= 300) next[track.name] = Math.round(v * 100) / 100;
      else delete next[track.name];
      return next;
    });
    if (!(v >= 30 && v <= 300)) setBpmDraft("");
  };
  const [analyzing, setAnalyzing] = useState(false);
  const [uploads, setUploads] = useState<Record<string, number>>({});
  const [dragging, setDragging] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [ropts, setRopts] = useState<RenderOpts>(() => load("renderOpts", RENDER_DEFAULTS));
  const [renderDialog, setRenderDialog] = useState(false);
  const [textMenu, setTextMenu] = useState(false);
  const [videoOpen, setVideoOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rhythmBusy, setRhythmBusy] = useState<string | null>(null);
  // На телефоне «Стиль» делится на две вкладки: настройки и «Слова» (правка текста по словам)
  const [view, setView] = useState<"style" | "words">("style");
  const [sheet, setSheet] = useState(false); // панель развёрнута на весь экран (телефон)
  const [tab, setTab] = useState<Tab>(() =>
    loadList<Clip>("clips").length && localStorage.getItem("track") && localStorage.getItem("track") !== "null"
      ? "style"
      : localStorage.getItem("track") && localStorage.getItem("track") !== "null"
        ? TITRY_APP
          ? "style"
          : "clips"
        : "track",
  );
  const [jobHidden, setJobHidden] = useState(false);
  // Заставка при запуске: один раз за открытие окна (или по клику на название, или с ?splash)
  const [splash, setSplash] = useState<"on" | "out" | "off">(() => {
    try {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "off";
      if (!location.search.includes("splash") && sessionStorage.getItem("splashSeen")) return "off";
      sessionStorage.setItem("splashSeen", "1");
    } catch {
      /* не страшно */
    }
    return "on";
  });
  // Экран «какой эдит делаем»: при каждом открытии студии (не при перезагрузке страницы, или с ?wizard)
  const [wizard, setWizard] = useState<boolean>(() => {
    try {
      if (!location.search.includes("wizard") && sessionStorage.getItem("wizardSeen")) return false;
      sessionStorage.setItem("wizardSeen", "1");
    } catch {
      /* не страшно */
    }
    return true;
  });
  const [prevSaved, setPrevSaved] = useState(() => !!localStorage.getItem("prevEdit"));
  const playerRef = useRef<PlayerRef>(null);
  // Плавные версии клипов (достроенные кадры): делаются сами сразу после добавления видео
  const [smooth, setSmooth] = useState<Record<string, SmoothInfo>>({});
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus>(null);
  const [loginWait, setLoginWait] = useState(false);
  const [undoStack, setUndoStack] = useState<{ id: number; s: Settings; clips: Clip[] }[]>([]);
  const [theme, setTheme] = useState<string>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("theme") || "\"dark\"");
      const v = OLD_THEMES[raw] ?? raw;
      return THEMES.some((x) => x[0] === v) ? v : "dark";
    } catch {
      return "dark";
    }
  });
  const [themeMenu, setThemeMenu] = useState(false);
  // До первой отрисовки, чтобы заставка и окно не мигнули другой темой
  React.useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    save("theme", theme);
  }, [theme]);

  useEffect(() => save("track", track), [track]);
  useEffect(() => save("cover", cover), [cover]);
  useEffect(() => save("clips", clips), [clips]);
  useEffect(() => save("settings", s), [s]);
  useEffect(() => save("renderOpts", ropts), [ropts]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) =>
    setS((p) => ({ ...p, [k]: v }));

  // Анализ трека
  useEffect(() => {
    if (!track) {
      setAnalysis(null);
      return;
    }
    let cancelled = false;
    setAnalyzing(true);
    analyzeTrack(track.url, fixedBpm)
      .then((a) => {
        if (cancelled) return;
        setAnalysis(a);
        setS((p) =>
          p.start + p.length > a.duration || p.start === 0
            ? { ...p, start: suggestStart(a, Math.min(p.length, a.duration)) }
            : p,
        );
      })
      .catch(() => !cancelled && setError("Не получилось прочитать трек. Попробуй mp3 или wav."))
      .finally(() => !cancelled && setAnalyzing(false));
    return () => {
      cancelled = true;
    };
  }, [track, fixedBpm]);

  const handleFiles = useCallback(async (files: FileList | File[]) => {
    setError(null);
    for (const file of Array.from(files)) {
      const isAudio = AUDIO_EXT.test(file.name) || file.type.startsWith("audio/");
      const isVideo = VIDEO_EXT.test(file.name) || file.type.startsWith("video/");
      const isImage = IMAGE_EXT.test(file.name) || file.type.startsWith("image/");
      if (!isAudio && !isVideo && !isImage) {
        setError(`«${file.name}» — непонятный формат, пропускаю`);
        continue;
      }
      const key = `${file.name}-${Date.now()}`;
      setUploads((u) => ({ ...u, [key]: 0 }));
      try {
        const url = await uploadFile(file, (p) => setUploads((u) => ({ ...u, [key]: p })));
        if (isAudio) {
          setTrack({ name: file.name, url });
          setS((p) => ({ ...p, start: 0 }));
        } else {
          const kind = isVideo ? "video" : "image";
          const info = await mediaInfo(url, kind);
          setClips((c) => [...c, { name: file.name, url, kind, ...info }]);
        }
      } catch (e) {
        setError(`Не загрузился «${file.name}»`);
      } finally {
        setUploads(({ [key]: _, ...rest }) => rest);
      }
    }
  }, []);

  // Клипы, загруженные раньше: узнаём размер, яркость и ищем лицо
  useEffect(() => {
    const missing = clips.filter(
      (c) =>
        !c.width ||
        c.luma == null ||
        (!c.faceManual && c.faceVer !== FACE_VER) ||
        c.headVer !== HEAD_VER ||
        (c.kind === "video" && c.rhythm?.ver !== RHYTHM_VER && c.rhythm !== null),
    );
    if (!missing.length) return;
    let cancelled = false;
    (async () => {
      for (const c of missing) {
        const info: Partial<Clip> = c.width ? {} : await mediaInfo(c.url, c.kind);
        if (c.luma == null) info.luma = await measureLuma(c.url, c.kind);
        if (c.kind === "video" && c.rhythm?.ver !== RHYTHM_VER && c.rhythm !== null) {
          setRhythmBusy(c.url);
          info.rhythm = await analyzeVideoRhythm(c.url);
          setRhythmBusy(null);
        }
        const face =
          c.faceManual || c.faceVer === FACE_VER ? c.face : await detectFace(c.url, c.kind);
        if (c.headVer !== HEAD_VER) {
          info.head = await trackHead(c.url, c.kind);
          info.headVer = HEAD_VER;
        }
        if (cancelled) return;
        setClips((cs) =>
          cs.map((x) =>
            x.url === c.url
              ? x.faceManual
                ? { ...x, ...info }
                : { ...x, ...info, face, faceVer: FACE_VER }
              : x,
          ),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clips]);

  const setFace = (url: string, face: Box | null, manual: boolean) =>
    setClips((cs) =>
      cs.map((c) => (c.url === url ? { ...c, face, faceManual: manual } : c)),
    );

  // Перетаскивание файлов в любое место окна
  useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => {
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth--;
      if (depth <= 0) setDragging(false);
    };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (e.dataTransfer?.files.length) void handleFiles(e.dataTransfer.files);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [handleFiles]);

  const beats = useMemo(() => {
    if (!analysis) return [];
    const b = analysis.beats;
    if (s.tempo === 2) return b.flatMap((t, i) => (i + 1 < b.length ? [t, (t + b[i + 1]) / 2] : [t]));
    if (s.tempo === 0.5) return b.filter((_, i) => i % 2 === 0);
    return b;
  }, [analysis, s.tempo]);

  // ---- Текст вокала (стиль «Титры») ----
  // Сервер распознаёт весь трек один раз (Whisper), окно спрашивает, пока не готово
  const lyricsMode = s.mode === "lyrics";
  const ratingMode = s.mode === "rating";
  // ангельские варианты Кирилл забраковал («по-детски») — пока всегда карточка
  const rate: RateSet = { ...RATE_DEFAULTS, ...s.rate, variant: "card" };
  const setRate = (p: Partial<RateSet>) => setS((o) => ({ ...o, rate: { ...RATE_DEFAULTS, ...o.rate, ...p } }));
  const ratingLib = useRatingLibrary(ratingMode);

  // ---- Танцы с TikTok: студия сама качает видео с любимых аккаунтов (server: dances.mjs) ----
  // Найденные ставятся вместо прошлых найденных; свои видео Кирилла остаются и идут первыми.
  const [dances, setDances] = useState<{ status: "idle" | "working" | "ready" | "error"; text: string }>({ status: "idle", text: "" });
  const dancesGo = useRef(0);
  // Сколько танцев добавлять — выбирает Кирилл (по умолчанию 4), запоминается
  const [dancesCount, setDancesCount] = useState<number>(() => Number(localStorage.getItem("dancesCount")) || 4);
  // more — сколько докачать к уже найденным (без замены); без него — заменить все найденные на новые
  const pickDances = async (count = dancesCount, more = false) => {
    if (dances.status === "working") return;
    const run = ++dancesGo.current;
    setDances({ status: "working", text: "Смотрю аккаунты…" });
    try {
      const own = clips.filter((c) => c.tiktok).map((c) => c.tiktok!);
      const { id } = await fetch("/api/dances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count, exclude: own, keep: more ? own : [] }),
      }).then((r) => r.json());
      type DanceJob = { status: string; text: string; error: string | null; clips: { url: string; tiktok: string; author: string }[] };
      let job: DanceJob;
      for (;;) {
        await new Promise((r) => setTimeout(r, 800));
        job = await fetch(`/api/dances/${id}`).then((r) => r.json());
        if (run !== dancesGo.current) return;
        if (job.status !== "working") break;
        setDances({ status: "working", text: job.text });
      }
      if (job.status !== "ready") throw new Error(job.error || "Не получилось");
      const fresh: Clip[] = [];
      for (const d of job.clips) {
        const info = await mediaInfo(d.url, "video");
        fresh.push({ name: `@${d.author}`, url: d.url, kind: "video", tiktok: d.tiktok, author: d.author, ...info });
      }
      if (run !== dancesGo.current) return;
      setClips((cs) => (more ? [...cs, ...fresh] : [...cs.filter((c) => !c.tiktok), ...fresh]));
      setDances({ status: "ready", text: `${more ? "Добавил" : "Подобрал"} ${fresh.length}: ${[...new Set(fresh.map((c) => c.name))].join(", ")}` });
    } catch (e) {
      if (run === dancesGo.current) setDances({ status: "error", text: e instanceof Error ? e.message : String(e) });
    }
  };

  // Поменяли число: меньше — лишние найденные убираем сразу (с конца), больше — докачиваем недостающие
  const changeDancesCount = (n: number) => {
    setDancesCount(n);
    localStorage.setItem("dancesCount", String(n));
    const found = clips.filter((c) => c.tiktok);
    if (!found.length || dances.status === "working") return;
    if (found.length > n) {
      const drop = new Set(found.slice(n).map((c) => c.url));
      setClips((cs) => cs.filter((c) => !drop.has(c.url)));
      setDances({ status: "ready", text: `Оставил ${n}` });
    } else if (found.length < n) void pickDances(n - found.length, true);
  };

  // ---- Картинки для фона подстилей «Титров» — студия находит их сама (server: autopics.mjs) ----
  // В «Психее» нет картинок → сразу ищем 6 штук (статуи, ангелы, ноты…) и кладём в «Клипы».
  // Свои картинки Кирилла остаются и идут первыми; найденные можно заменить по одной или все.
  // «Силуэт» — мрачные картинки музея Метрополитен с archive.org (gothic.mjs): на каждый трек новые
  const sil = s.lyricsSub.startsWith("silhouette");
  const AUTO_COUNT = sil ? 8 : 6;
  const autoKey = sil ? "silhouette" : s.lyricsSub; // у «Силуэта» и «Прохода» картинки общие
  // подстили, которым студия сама ищет фон (темы поиска — в autopics.mjs)
  const autoSub = ["psyche", "panel", "nostalgia", "objects"].includes(s.lyricsSub) || (sil && s.lyricsArt);
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoErr, setAutoErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const autoTried = useRef("");
  const [building, setBuilding] = useState(false); // в мастере нажали «Собрать эдит» — стиль выбран окончательно
  const fetchAuto = async (count: number, exclude: string[]) => {
    const r = await fetch("/api/autopics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sub: autoKey, count, exclude }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "не получилось");
    return (
      d.pics as { id: string; name: string; url: string; w: number; h: number; role?: string; cut?: string; cw?: number; ch?: number; crop?: number[]; author?: string; license?: string }[]
    ).map(
      (p): Clip => ({
        name: p.name,
        url: p.url,
        kind: "image",
        duration: Infinity,
        width: p.w,
        height: p.h,
        auto: p.id,
        autoSub: autoKey,
        autoTrack: track?.url,
        crop: p.crop,
        // фон «Силуэта» не монтируется под бит — лица, головы и яркость в нём не ищем
        ...(sil ? { luma: 0.3, face: null, faceVer: FACE_VER, headVer: HEAD_VER } : {}),
        // лицензии CC BY просят указать автора — запоминаем, кнопка «Авторы фото» соберёт текст
        credit: /by/i.test(p.license ?? "") ? `${p.author || "автор неизвестен"} (${p.license}, Wikimedia Commons)` : undefined,
        role: p.role,
        cut: p.cut ?? "",
        cutW: p.cw,
        cutH: p.ch,
      }),
    );
  };
  const autoRun = async (fn: () => Promise<void>) => {
    setAutoBusy(true);
    setAutoErr(null);
    try {
      await fn();
    } catch (e) {
      setAutoErr(e instanceof Error ? e.message : String(e));
    } finally {
      setAutoBusy(false);
    }
  };
  // все найденные — на новые (свои картинки не трогаем)
  const rerollAuto = () =>
    autoRun(async () => {
      const keep = clips.filter((c) => !c.auto);
      const fresh = await fetchAuto(Math.max(1, AUTO_COUNT - keep.length), clips.flatMap((c) => (c.auto ? [c.auto] : [])));
      setClips([...keep, ...fresh]);
    });
  // одну картинку — на другую (на её же место)
  const swapAuto = (url: string) =>
    autoRun(async () => {
      const [x] = await fetchAuto(1, clips.flatMap((c) => (c.auto ? [c.auto] : [])));
      if (x) setClips((cs) => cs.map((c) => (c.url === url ? x : c)));
    });
  // Свои картинки Кирилла в «Психее» и «Силуэте» — вырезаем фигуру из фона (один раз на картинку)
  useEffect(() => {
    if (!lyricsMode || (s.lyricsSub !== "psyche" && !s.lyricsSub.startsWith("silhouette"))) return;
    const todo = clips.filter((c) => c.kind === "image" && c.cut === undefined);
    if (!todo.length) return;
    let gone = false;
    (async () => {
      for (const c of todo) {
        let r: { cut?: string; cw?: number; ch?: number } = {};
        try {
          r = await fetch("/api/cutout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: c.url }) }).then((x) => x.json());
        } catch {
          /* не страшно — покажем картинку как есть */
        }
        if (gone) return;
        setClips((cs) => cs.map((x) => (x.url === c.url ? { ...x, cut: r.cut ?? "", cutW: r.cw, cutH: r.ch } : x)));
      }
    })();
    return () => {
      gone = true;
    };
  }, [lyricsMode, s.lyricsSub, clips]);
  useEffect(() => {
    // пока в мастере не нажали «Собрать эдит» — ждём (стиль ещё могут поменять)
    if ((wizard && !building) || !lyricsMode || !autoSub || autoBusy || (sil && !track)) return;
    // свои картинки Кирилла остаются; найденные для другого подстиля — меняем на свои
    const own = clips.filter((c) => !c.auto);
    const mine = clips.filter((c) => c.auto && (c.autoSub ?? "psyche") === autoKey && (!sil || c.autoTrack === track?.url));
    // всё на месте: картинки есть и все — свои или найденные для этого подстиля
    // («Силуэту» своё фото — это фигура, фон к ней ищем всё равно)
    if ((sil ? mine.length : clips.length) && own.length + mine.length === clips.length) return;
    const key = `${track?.url ?? ""}|${autoKey}`;
    if (autoTried.current === key) return; // уже пробовали для этого эдита — не долбим сервер
    autoTried.current = key;
    autoRun(async () => {
      const fresh = await fetchAuto(Math.max(1, AUTO_COUNT - own.length - mine.length), clips.flatMap((c) => (c.auto ? [c.auto] : [])));
      setClips([...own, ...mine, ...fresh]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wizard, building, lyricsMode, s.lyricsSub, autoSub, clips.length, track?.url]);
  // Свой текст песни отправляем, когда перестали печатать (1,2 с)
  const [lyricsText, setLyricsText] = useState(s.lyricsText.trim());
  useEffect(() => {
    const t = window.setTimeout(() => setLyricsText(s.lyricsText.trim()), 1200);
    return () => clearTimeout(t);
  }, [s.lyricsText]);
  const [lyrics, setLyrics] = useState<LyricsState>({ status: "idle", words: [] });
  const [lyricsTry, setLyricsTry] = useState(0); // «Попробовать ещё раз» в мастере
  const lyricsTyping = s.lyricsText.trim() !== lyricsText; // ещё печатают — не запускаем лишнее распознавание
  useEffect(() => {
    if (!lyricsMode || !track) {
      setLyrics({ status: "idle", words: [] });
      return;
    }
    if (lyricsTyping) return;
    let stop = false;
    let timer = 0;
    setLyrics({ status: "working", words: [] });
    const poll = async () => {
      try {
        const r = await (
          await fetch("/api/lyrics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: track.url, text: lyricsText }) })
        ).json();
        if (stop) return;
        if (r.status === "ready") setLyrics({ status: "ready", words: r.words ?? [], language: r.language, rough: !!r.rough });
        else if (r.status === "error") setLyrics({ status: "error", words: [], error: r.error });
        else {
          if (r.text) setLyrics((l) => (l.hint === r.text ? l : { ...l, status: "working", hint: r.text }));
          timer = window.setTimeout(poll, 2000);
        }
      } catch {
        if (!stop) timer = window.setTimeout(poll, 4000);
      }
    };
    void poll();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [lyricsMode, track?.url, lyricsText, lyricsTry, lyricsTyping]);

  // Исправленные руками слова: для каждого трека (и своего текста песни) отдельно
  const [lyricEdits, setLyricEdits] = useState<Record<string, LyricEdits>>(() => load("lyricEdits", {}));
  useEffect(() => save("lyricEdits", lyricEdits), [lyricEdits]);
  const editKey = track ? `${track.name}|${lyricsText}` : "";
  const edits = useMemo(() => lyricEdits[editKey] ?? {}, [lyricEdits, editKey]);
  const editWord = (key: string, value: string | null) =>
    setLyricEdits((p) => {
      const cur = { ...(p[editKey] ?? {}) };
      if (value === null) delete cur[key];
      else cur[key] = value;
      return { ...p, [editKey]: cur };
    });
  // Строки, разделённые/склеенные руками, и когда строка гаснет — так же для каждого трека
  const [lyricLayouts, setLyricLayouts] = useState<Record<string, LyricLayout>>(() => load("lyricLayout", {}));
  useEffect(() => save("lyricLayout", lyricLayouts), [lyricLayouts]);
  const layout = useMemo(() => lyricLayouts[editKey] ?? {}, [lyricLayouts, editKey]);
  const setLayout = (f: (l: LyricLayout) => LyricLayout) => setLyricLayouts((p) => ({ ...p, [editKey]: f(p[editKey] ?? {}) }));
  const laidWords = useMemo(() => applyLayout(lyrics.words, layout), [lyrics.words, layout]);
  const [lyricFocus, setLyricFocus] = useState<{ t: number; n: number } | null>(null);

  // Длина 0 = «по дропу»: начало и конец находим сами
  const drops = useMemo<Drop[]>(() => (analysis ? findDrops(analysis) : []), [analysis]);
  const chosenDrop = track ? dropByTrack[track.name] : undefined;
  // «Титры»: если кусок не выбран вручную — берём первый кусок, где поют
  // (от бита перед первым словом до конца пения без долгих пауз, 6–30 с)
  const vocalPart = useMemo(() => {
    const ws = lyrics.words;
    if (!lyricsMode || !analysis || !ws.length) return null;
    let end = ws[0].e;
    for (const w of ws) {
      if (w.s - end > 4 || w.e - ws[0].s > 30) break;
      end = w.e;
    }
    const before = analysis.beats.filter((b) => b <= ws[0].s - 0.2);
    const st = before.length ? before[before.length - 1] : Math.max(0, ws[0].s - 0.5);
    return { start: st, end: Math.min(analysis.duration, Math.max(st + 6, end + 1.2)) };
  }, [lyricsMode, analysis, lyrics]);
  // «Оценка трека»: ~7 с до дропа и ~7 с после, как в примере; дроп — выбранный или лучший
  const ratePiece = useMemo(
    () => (ratingMode && analysis ? ratingPiece(analysis, chosenDrop?.start ?? drops.find((x) => x.best)?.start ?? null) : null),
    [ratingMode, analysis, chosenDrop, drops],
  );
  const drop = useMemo(() => {
    if (ratePiece) return { start: ratePiece.start, end: ratePiece.end };
    if (!analysis || s.length !== 0) return null;
    if (chosenDrop && chosenDrop.start < analysis.duration) return chosenDrop;
    if (vocalPart) return vocalPart;
    const d = drops.find((x) => x.best);
    return d ? { start: d.start, end: d.end } : null;
  }, [analysis, s.length, chosenDrop, drops, vocalPart, ratePiece]);
  const length = drop
    ? Math.max(3, drop.end - drop.start)
    : analysis
      ? Math.min(s.length || 15, analysis.duration)
      : s.length || 15;
  const start = drop
    ? drop.start
    : analysis
      ? Math.min(s.start, Math.max(0, analysis.duration - length))
      : 0;

  // ---- Выбор дропа вручную ----
  const nearestBeat = (t: number) => beats.reduce((m, b) => (Math.abs(b - t) < Math.abs(m - t) ? b : m), beats[0] ?? t);
  const pickDrop = (d: { start: number; end: number }) => {
    if (!track || !analysis) return;
    setDropByTrack((m) => ({ ...m, [track.name]: { start: d.start, end: d.end } }));
    set("start", Math.max(0, Math.min(d.start, analysis.duration - (s.length || 15))));
  };
  const resetDrop = () => {
    if (!track) return;
    setDropByTrack((m) => {
      const next = { ...m };
      delete next[track.name];
      return next;
    });
    const d = drops.find((x) => x.best);
    if (d && analysis) set("start", Math.max(0, Math.min(d.start, analysis.duration - (s.length || 15))));
  };
  // Подвинуть начало на один бит раньше или позже
  const nudgeDrop = (dir: -1 | 1) => {
    if (!analysis || !beats.length) return;
    const i = beats.indexOf(nearestBeat(start));
    const nb = beats[Math.max(0, Math.min(beats.length - 1, i + dir))];
    if (s.length === 0) pickDrop({ start: nb, end: drop?.end ?? nb + 16 * (60 / analysis.bpm) });
    else set("start", Math.max(0, Math.min(nb, analysis.duration - length)));
  };
  // Клик по волне: по зоне дропа — выбрать его; в другом месте — начать с этого бита
  const pickOnWave = (t: number) => {
    if (!analysis) return;
    const inDrop = drops.find((d) => t >= d.start && t < d.end);
    if (inDrop) return pickDrop(inDrop);
    if (s.length === 0) {
      const b = nearestBeat(t);
      const next = drops.find((d) => d.start > b + 1);
      const end = Math.min(next ? next.start : analysis.duration, b + 32 * (60 / analysis.bpm), analysis.duration);
      pickDrop({ start: b, end });
    } else set("start", Math.max(0, Math.min(nearestBeat(t - length / 2), analysis.duration - length)));
  };
  // Послушать дроп: трек с 3 с до начала, 10 с; повторное нажатие — стоп
  const listenRef = useRef<HTMLAudioElement | null>(null);
  const [listening, setListening] = useState<number | null>(null);
  const listenTimer = useRef<number | null>(null);
  const stopListen = () => {
    listenRef.current?.pause();
    if (listenTimer.current) window.clearTimeout(listenTimer.current);
    setListening(null);
  };
  const listen = (at: number) => {
    if (!track) return;
    if (listening === at) return stopListen();
    stopListen();
    const el = listenRef.current ?? (listenRef.current = new Audio());
    if (el.src !== new URL(track.url, location.href).href) el.src = track.url;
    el.currentTime = Math.max(0, at - 3);
    void el.play();
    setListening(at);
    listenTimer.current = window.setTimeout(stopListen, 10000);
  };
  useEffect(() => stopListen, [track?.url]);
  // Послушать выбранный отрывок целиком: от начала до конца; повторное нажатие — стоп
  const PIECE = -1; // метка «играет отрывок» в listening
  const listenPiece = () => {
    if (!track) return;
    if (listening === PIECE) return stopListen();
    stopListen();
    const el = listenRef.current ?? (listenRef.current = new Audio());
    if (el.src !== new URL(track.url, location.href).href) el.src = track.url;
    el.currentTime = start;
    void el.play();
    setListening(PIECE);
    listenTimer.current = window.setTimeout(stopListen, length * 1000);
  };
  // Отрывок выбран руками (рамка на волне, кнопки длины)
  const choosePiece = (p: { start: number; end: number }) => {
    if (listening === PIECE) stopListen();
    if (s.length !== 0) set("length", 0);
    // «Оценка трека»: рамка — весь ролик, а запоминаем дроп (он на ~7 с позже начала рамки)
    if (ratePiece) return pickDrop({ start: p.start + (ratePiece.drop - ratePiece.start), end: p.end });
    pickDrop(p);
  };

  // «Силуэт: проход»: тень проходит один раз и уходит из кадра на дропе. Дроп — внутри куска:
  // лучший (или самый сильный), точно в удар; нет дропа — где трек врывается сильнее всего.
  // Поправленный руками момент помним для каждого трека (секунды трека)
  const passMode = lyricsMode && (s.lyricsSub === "silhouette-pass" || (s.lyricsSub === "silhouette" && DROP_GAMMAS.includes(s.lyricsGamma)));
  const [passByTrack, setPassByTrack] = useState<Record<string, number>>(() => load("passByTrack", {}));
  useEffect(() => save("passByTrack", passByTrack), [passByTrack]);
  const passOwn = track ? passByTrack[track.name] : undefined;
  // Концовка «Силуэта»: ролик длиннее на OUTRO_LEN, звук к концу уходит под воду (сервер: water.mjs)
  const outroOn = lyricsMode && sil && s.lyricsOutro !== "off" && !!s.lyricsOutroTitle.trim();
  const waterKey = outroOn && track ? `${track.url}|${start.toFixed(3)}|${length.toFixed(3)}` : "";
  const [waterAudio, setWaterAudio] = useState({ key: "", url: "" });
  useEffect(() => {
    if (!waterKey || !track) return;
    let gone = false;
    // кусок двигают мышкой — считаем, когда остановились
    const id = window.setTimeout(async () => {
      try {
        const q = await fetch("/api/water", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: track.url, start, main: length, len: OUTRO_LEN }) });
        const d = await q.json();
        if (!gone && d.url) setWaterAudio({ key: waterKey, url: d.url });
      } catch {
        /* в предпросмотре останется обычный звук, при экспорте сервер попробует ещё раз */
      }
    }, 500);
    return () => {
      gone = true;
      window.clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waterKey]);
  const waterUrl = waterKey && waterAudio.key === waterKey ? waterAudio.url : undefined;
  const passManual = passOwn !== undefined && passOwn > start + 0.5 && passOwn <= start + length;
  const passDrop = useMemo(() => {
    if (!passMode || !analysis) return undefined;
    if (passManual) return passOwn;
    const inside = drops.filter((d) => d.start > start + 1 && d.start < start + length - 0.3);
    const d = inside.find((x) => x.best) ?? [...inside].sort((x, y) => y.strength - x.strength)[0];
    const near = 0.75 * (60 / analysis.bpm);
    if (d) return burstIn(analysis, Math.max(start + 0.5, d.start - near), d.start + near) ?? d.start;
    return burstIn(analysis, start + length * 0.3, start + length * 0.9) ?? start + length * 0.6;
  }, [passMode, analysis, passManual, passOwn, drops, start, length]);
  // сохранён цвет, которого больше нет, — обычная «Кровь»
  useEffect(() => {
    if (!SIL_GAMMAS.some((x) => x.key === s.lyricsGamma)) set("lyricsGamma", "blood");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.lyricsGamma]);
  const [showDrop, setShowDrop] = useState(0);
  useEffect(() => {
    if (!showDrop || passDrop === undefined) return;
    playerRef.current?.seekTo(Math.max(0, Math.round((passDrop - start - 1.5) * FPS)));
    playerRef.current?.play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDrop]);
  const setPass = (at: number | null) => {
    if (!track) return;
    setPassByTrack((m) => {
      const next = { ...m };
      if (at === null) delete next[track.name];
      else next[track.name] = at;
      return next;
    });
  };
  const DROP = -2; // метка «играет дроп» в listening
  const playDrop = (at: number) => {
    if (!track) return;
    stopListen();
    playerRef.current?.pause();
    const el = listenRef.current ?? (listenRef.current = new Audio());
    if (el.src !== new URL(track.url, location.href).href) el.src = track.url;
    el.currentTime = Math.max(0, at - 3);
    void el.play();
    setListening(DROP);
    listenTimer.current = window.setTimeout(stopListen, 30000);
  };
  const passRange: [number, number] = [start + 0.6, start + length];
  const passTo = (t: number) => setPass(Math.min(passRange[1], Math.max(passRange[0], t)));
  // Кнопка под роликом «Дроп здесь»: дроп встаёт туда, где сейчас ползунок (at — секунды трека)
  const markDrop = (at: number, playing: boolean) => {
    if (!analysis) return;
    const v = Math.min(passRange[1], Math.max(passRange[0], playing ? heard(analysis, at) : at));
    setPass(v);
    // играет — отматываем чуть раньше дропа, чтобы сразу услышать, что вышло
    if (playing) playerRef.current?.seekTo(Math.max(0, Math.round((v - start - 2.6) * FPS)));
  };
  const passTuner = passMode && passDrop !== undefined && analysis && (
    <>
      <DropTuner
        analysis={analysis}
        beats={beats}
        drop={passDrop}
        range={passRange}
        fromDrop={null}
        onFromDrop={() => {}}
        playing={listening === DROP}
        audio={listenRef}
        onChange={passTo}
        onPlay={playDrop}
        onStop={stopListen}
      />
      <div className="row dropTools">
        <button className={`toggle ${passManual ? "" : "on"}`} onClick={() => setPass(null)}>
          Пусть найдёт сама
        </button>
      </div>
      <span className="muted small">Тень проходит один раз и уходит на дропе. Дроп должен быть внутри отрывка из «Трека».</span>
    </>
  );

  // Слово трека → слово ролика: всё время — от начала куска
  const toPiece = (w: (typeof laidWords)[number]) => ({
    ...w,
    s: w.s - start,
    e: w.e - start,
    end: w.end === undefined ? undefined : w.end - start,
  });
  // Исходные (до правок) слова выбранного куска — для списка «Слова в ролике»
  const pieceWords = useMemo(
    () =>
      laidWords.filter((w) => w.e > start && w.s < start + length).map((w) => ({ ...toPiece(w), k: w.k ?? wordKey(w) })),
    [laidWords, start, length],
  );
  // «Перевод»: переводы строк ролика (Claude в студии, /api/translate; сервер их запоминает)
  const [trans, setTrans] = useState<Record<string, string>>({});
  const [transState, setTransState] = useState<"idle" | "working" | "error" | "login">("idle");
  const transKey = lyricsMode && s.lyricsSub === "objects" ? toLines(pieceWords).map(lineText).join("\n") : "";
  useEffect(() => {
    if (!transKey) return;
    const lines = transKey.split("\n").filter((l) => !(l in trans));
    if (!lines.length) return;
    let gone = false;
    const timer = window.setTimeout(async () => {
      setTransState("working");
      try {
        const r = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines }) }).then((x) => x.json());
        if (gone) return;
        setTrans((p) => ({ ...p, ...(r.map ?? {}) }));
        setTransState(r.ok ? "idle" : r.error === "not-logged-in" ? "login" : "error");
      } catch {
        if (!gone) setTransState("error");
      }
    }, 800);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transKey]);

  // Любая ручная правка строк или времени сначала «замораживает» нынешнюю раскладку:
  // первое слово строки — «новая строка», остальные — «не рвать», чтобы студия
  // не перекроила строки по-своему (например, из-за паузы после сдвига слова)
  const freezeLines = (l: LyricLayout) => {
    const br: Record<string, boolean> = { ...(l.br ?? {}) };
    for (const line of toLines(pieceWords))
      (line.words as typeof pieceWords).forEach((w, j) => {
        if (br[w.k] === undefined) br[w.k] = j === 0;
      });
    return br;
  };
  // Выбрал анимацию — сразу показываем её на строке, которая сейчас (или следующая)
  const previewLine = () => {
    const pl = playerRef.current;
    if (!pl) return;
    const now = pl.getCurrentFrame() / FPS;
    const ls = toLines(pieceWords);
    const l = ls.find((x) => x.to > now) ?? ls[0];
    if (!l) return;
    pl.seekTo(Math.max(0, Math.round((l.from - 0.15) * FPS)));
    pl.play();
  };
  // ---- Ключевые слова: тройной клик по слову в ролике — акцент и панель настроек ----
  const [kwOpen, setKwOpen] = useState<string | null>(null);
  const kwWord = kwOpen ? pieceWords.find((w) => w.k === kwOpen) : undefined;
  useEffect(() => {
    if (kwOpen && !kwWord) setKwOpen(null); // слово ушло из отрывка
  }, [kwOpen, kwWord]);
  const kwTimer = useRef(0);
  // Поставить ролик на кадр, где слово уже видно; replay — проиграть его появление и встать
  const showWord = (k: string, replay = false) => {
    const pl = playerRef.current;
    const w = pieceWords.find((x) => x.k === k);
    if (!pl || !w) return;
    const l = toLines(pieceWords).find((x) => x.words.some((y) => (y as typeof w).k === k));
    const end = l ? l.to - 0.05 : w.s + 1;
    const still = Math.max(w.s + 0.05, Math.min(w.s + 0.7, end));
    window.clearTimeout(kwTimer.current);
    if (replay) {
      pl.seekTo(Math.max(0, Math.round(Math.max(l?.from ?? 0, w.s - 0.5) * FPS)));
      pl.play();
      kwTimer.current = window.setTimeout(() => {
        pl.pause();
        pl.seekTo(Math.round(still * FPS));
      }, (still - Math.max(l?.from ?? 0, w.s - 0.5)) * 1000 + 80);
    } else {
      pl.pause();
      pl.seekTo(Math.round(still * FPS));
    }
  };
  const setKw = (k: string, kw: Keyword | null) =>
    setLayout((l) => {
      const m = { ...(l.kw ?? {}) };
      if (kw) m[k] = kw;
      else delete m[k];
      return { ...l, kw: m };
    });
  const lastKw = useRef<Keyword>(DEFAULT_KW); // новое ключевое слово — с настройками прошлого
  // Плеер включает/выключает ролик уже на нажатии — поэтому ловим нажатия на словах раньше него
  // и сами считаем быстрые нажатия подряд (тройное — акцент)
  const taps = useRef<{ k: string; n: number; at: number }>({ k: "", n: 0, at: 0 });
  const onPreviewDown = (e: React.PointerEvent) => {
    if (!lyricsMode) return;
    const k = (e.target as HTMLElement).closest<HTMLElement>("[data-k]")?.dataset.k;
    if (!k) return;
    e.stopPropagation(); // нажатие на слово не запускает/не останавливает ролик
    e.preventDefault(); // и не выделяет текст
    const now = performance.now();
    const t = taps.current;
    taps.current = t.k === k && now - t.at < TAP_GAP ? { k, n: t.n + 1, at: now } : { k, n: 1, at: now };
    const n = taps.current.n;
    if (n === 3) makeKeyword(k);
    else if (n === 1 && layout.kw?.[k]) {
      setKwOpen(k);
      showWord(k);
    }
  };
  // Тройной клик по слову (в ролике, в списке слов или на строке таймлайна): обычное слово —
  // сделать ключевым и открыть панель; уже ключевое — убрать акцент (если нажал случайно)
  const makeKeyword = (k: string) => {
    if (layout.kw?.[k]) {
      setKw(k, null);
      setKwOpen(null);
      return;
    }
    setKw(k, { ...lastKw.current });
    setKwOpen(k);
    setDirOpen(null);
    setFxOpen(null);
    setCamOpen(null);
    showWord(k, true);
  };
  useEffect(() => {
    if (!kwOpen) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setKwOpen(null);
      // Delete / Backspace при открытой панели — убрать акцент (не когда печатаешь в поле)
      const typing = (e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable]");
      if ((e.key === "Delete" || e.key === "Backspace") && !typing) {
        e.preventDefault();
        setKw(kwOpen, null);
        setKwOpen(null);
      }
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [kwOpen]);
  // ---- Режиссура руками: строка, эффекты, камера (director.tsx) ----
  // Время в layout — секунды трека; на дорожке и в ролике — от начала ролика (+ start)
  const [dirOpen, setDirOpen] = useState<string | null>(null); // ключ первого слова строки
  const [fxOpen, setFxOpen] = useState<string | null>(null);
  const [camOpen, setCamOpen] = useState<string | null>(null);
  const openOnly = (which: "dir" | "fx" | "cam" | null, id: string | null = null) => {
    setDirOpen(which === "dir" ? id : null);
    setFxOpen(which === "fx" ? id : null);
    setCamOpen(which === "cam" ? id : null);
    if (which) setKwOpen(null);
  };
  const newId = () => Math.random().toString(36).slice(2, 9);
  // показать кусок ролика: перемотать, проиграть и встать на последнем кадре
  const peekTimer = useRef(0);
  const peek = (from: number, still: number) => {
    const pl = playerRef.current;
    if (!pl) return;
    window.clearTimeout(peekTimer.current);
    const last = Math.max(0, Math.round(props.duration * FPS) - 1);
    pl.seekTo(Math.min(last, Math.max(0, Math.round(from * FPS))));
    pl.play();
    peekTimer.current = window.setTimeout(() => {
      pl.pause();
      pl.seekTo(Math.min(last, Math.max(0, Math.round(still * FPS))));
    }, Math.max(150, (still - from) * 1000));
  };
  const stillOf = (l: (typeof pieceLines)[number]) => Math.max(l.from + 0.05, Math.min(l.to - 0.08, Math.max(...l.words.map((w) => w.e)) + 0.05));
  const setDir = (k: string, d: LineDir | null) =>
    setLayout((l) => {
      const m = { ...(l.dir ?? {}) };
      if (d) m[k] = d;
      else delete m[k];
      return { ...l, dir: m, br: freezeLines(l) };
    });
  const openLine = (k: string) => {
    openOnly("dir", k);
    const l = pieceLines.find((x) => x.words[0].k === k);
    if (l) {
      playerRef.current?.pause();
      playerRef.current?.seekTo(Math.max(0, Math.round(stillOf(l) * FPS)));
    }
  };
  const setFx = (id: string, f: FxBlock | null) =>
    setLayout((l) => ({ ...l, fx: f ? (l.fx ?? []).map((x) => (x.id === id ? f : x)) : (l.fx ?? []).filter((x) => x.id !== id) }));
  const addFx = (kind: FxKind, at: number) => {
    const id = newId();
    const d = FX_KINDS.find((x) => x.key === kind)?.d ?? 0.4;
    setLayout((l) => ({ ...l, fx: [...(l.fx ?? []), { id, kind, t: at + start, d, k: 1 }] }));
    openOnly("fx", id);
    peek(at - 0.4, at + d + 0.2);
  };
  const setCam = (id: string, c: CamKey | null) =>
    setLayout((l) => ({ ...l, cam: c ? (l.cam ?? []).map((x) => (x.id === id ? c : x)) : (l.cam ?? []).filter((x) => x.id !== id) }));
  const addCam = (at: number) => {
    const id = newId();
    const now = camAt(props.lyrics?.cam, at); // новая точка — с тем, что камера сейчас и так показывает
    setLayout((l) => ({ ...l, cam: [...(l.cam ?? []), { id, t: at + start, z: now.z, x: now.x, y: now.y, r: now.r }] }));
    openOnly("cam", id);
    playerRef.current?.pause();
  };
  const fxItem = fxOpen ? layout.fx?.find((f) => f.id === fxOpen) : undefined;
  const camItem = camOpen ? layout.cam?.find((c) => c.id === camOpen) : undefined;
  useEffect(() => {
    if (!dirOpen && !fxOpen && !camOpen) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") openOnly(null);
      const typing = (e.target as HTMLElement)?.closest?.("input:not([type=range]), textarea, [contenteditable]");
      if ((e.key === "Delete" || e.key === "Backspace") && !typing && (fxOpen || camOpen)) {
        e.preventDefault();
        if (fxOpen) setFx(fxOpen, null);
        if (camOpen) setCam(camOpen, null);
        openOnly(null);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirOpen, fxOpen, camOpen]);
  // строку тянут прямо на ролике
  const dragLine = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dirOpen) return;
    e.preventDefault();
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const d0 = layout.dir?.[dirOpen] ?? {};
    const [x0, y0] = [e.clientX, e.clientY];
    const k = dirOpen;
    const lim = (v: number) => Math.max(-0.45, Math.min(0.45, Math.round(v * 100) / 100));
    const move = (ev: PointerEvent) =>
      setDir(k, { ...d0, x: lim((d0.x ?? 0) + (ev.clientX - x0) / r.width), y: lim((d0.y ?? 0) + (ev.clientY - y0) / r.height) });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  // Пробел — пуск/пауза предпросмотра в любом месте окна (кроме полей, где печатаешь текст)
  useEffect(() => {
    const typing = (e: KeyboardEvent) =>
      !!(e.target as HTMLElement)?.closest?.("input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable]");
    const space = (e: KeyboardEvent) => e.code === "Space" && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e) && !!playerRef.current;
    const down = (e: KeyboardEvent) => {
      if (!space(e)) return;
      e.preventDefault(); // иначе пробел ещё и нажмёт кнопку, на которой фокус, или прокрутит панель
      if (!e.repeat) playerRef.current?.toggle();
    };
    // кнопка срабатывает от пробела на отпускании — гасим и его
    const up = (e: KeyboardEvent) => space(e) && e.preventDefault();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);
  // Ножницы на таймлайне: разрезать строку перед словом или склеить строки
  const cutLyrics = (plan: CutPlan) => {
    const w =
      pieceWords.find((x) => Math.abs(x.s - plan.at) < 0.005) ?? pieceWords.find((x) => x.s <= plan.at && plan.at < x.e);
    if (!w) return;
    setLayout((l) => {
      const br = freezeLines(l);
      br[w.k] = plan.kind === "cut";
      return { ...l, br };
    });
  };
  const props: BeatVideoProps = useMemo(() => {
    // Обрыв в чёрное — последний такт (4 доли)
    const rb = beats.map((b) => b - start).filter((b) => b >= -0.001 && b < length);
    const lastBar = rb.length >= 8 ? rb[rb.length - 4] : null;
    const outroStart = s.outro && lastBar != null && lastBar > 1 ? lastBar : null;
    const { segments, relBeats } = buildSegments({
      clips,
      beats,
      start,
      length,
      cutEvery: s.cutEvery,
      shuffle: s.shuffle,
      to: outroStart ?? length,
      trackBpm: analysis ? analysis.bpm * s.tempo : undefined,
      tempoSync: s.tempoSync,
      bestMoment: s.bestMoment,
      matchCuts: s.matchCuts,
      frame: SIZES[s.format],
    });
    // «Каждый клип один раз»: оставляем только первый проход по клипам,
    // ролик заканчивается на склейке после последнего из них
    let segs = segments;
    let dur = length;
    if (s.once && clips.length > 0 && segs.length > clips.length) {
      segs = segs.slice(0, clips.length);
      dur = segs[segs.length - 1].end;
    }
    segs = beatSnap(segs, relBeats, s.tempoSync ? s.snap : 0);
    const [width, height] = SIZES[s.format];
    // Интро перед дропом: берём столько битов трека до дропа, сколько есть
    const beat = 60 / (analysis ? analysis.bpm * s.tempo : 100);
    const room = Math.floor((start - 0.05) / beat);
    const introN = analysis && s.introBeats > 0 && !lyricsMode ? Math.min(s.introBeats, room) : 0;
    const introLen = introN >= 4 ? introN * beat : 0;
    const introTitle = (s.introTitle.trim() || (track ? titleFromTrack(track.name) : "")).slice(0, 40);
    const plateTitle = (s.plateTitle.trim() || introTitle).slice(0, 40);
    const introStyle: IntroStyle = {
      font: s.introFont,
      size: s.introSize,
      spacing: s.introSpacing,
      glow: s.introGlow,
      depth: s.introDepth,
      shake: s.introShake,
      shakeSpeed: s.introShakeSpeed,
      y: s.introY,
      caps: s.introCaps,
      bold: s.introBold,
    };
    if (introLen > 0) {
      segs = segs.map((g) => ({ ...g, start: g.start + introLen, end: g.end + introLen }));
      dur += introLen;
    }
    const introBeats = introLen > 0 ? beats.filter((b) => b >= start - introLen - 0.001 && b < start - 0.001).map((b) => b - (start - introLen)) : [];
    return {
      halo: s.halo,
      water: s.water,
      distortMode: s.distortMode,
      dust: s.dust,
      follow: s.follow,
      followStrength: s.followStrength,
      edgeBlur: s.edgeBlur,
      strobe: s.strobe,
      punch: s.punch,
      punchStrength: s.punchStrength,
      glitch: s.glitch,
      sway: s.sway,
      swayStrength: s.swayStrength,
      swaySpeed: s.swaySpeed,
      swaySmooth: s.swaySmooth,
      outroStart: outroStart != null ? outroStart + introLen : null,
      introLen,
      introBeat: beat,
      introTitle,
      introSub: s.introSub,
      introStyle,
      titleFont: s.titleFont,
      plate:
        s.plate && analysis && track
          ? (() => {
              const rate = 40;
              const from = Math.max(0, Math.floor((start - introLen) * rate));
              const fo = Math.min(1.2, dur * 0.3);
              return {
                title: plateTitle,
                artist: s.plateArtist,
                cover,
                wave: analysis.wave.slice(from, from + Math.ceil((dur + 3) * rate)),
                waveRate: rate,
                spec: analysis.spec.slice(from * SPEC_BANDS, (from + Math.ceil((dur + 3) * rate)) * SPEC_BANDS),
                bands: SPEC_BANDS,
                appearAt: introLen, // врывается ровно на дропе, вместе с первым клипом
                hideAt: Math.max(introLen + 1.5, dur - fo - 0.1), // когда ролик начинает гаснуть
                waveStyle: s.plateWave,
              };
            })()
          : null,
      width,
      height,
      duration: dur,
      audioSrc: track?.url ?? null,
      audioStart: start - introLen,
      segments: segs,
      beats: [...introBeats, ...relBeats.map((b) => b + introLen)].filter((b) => b <= dur),
      flash: s.flash,
      zoom: s.zoom,
      shake: s.shake,
      look: s.look,
      title: s.title,
      titleSize: s.titleSize,
      // «Титры»: только слова выбранного куска, время — от начала ролика
      lyrics: lyricsMode
        ? {
            words: applyEdits(laidWords, edits)
              .filter((w) => w.e > start && w.s < start + length)
              .map(toPiece),
            size: s.lyricsSize,
            font: s.lyricsFont,
            anim: s.lyricsAnim,
            fadeIn: s.lyricsFadeIn,
            fadeOut: s.lyricsFadeOut,
            move: s.lyricsMove,
            echo: s.lyricsEcho,
            smear: s.lyricsSmear,
            strobe: s.lyricsStrobe,
            glass: s.lyricsGlass,
            bgMode: s.lyricsBg,
            place: s.lyricsPlace,
            sub: s.lyricsSub,
            dropAt: passDrop === undefined ? undefined : passDrop - start,
            // подстилям с фоном (Психея) — картинки и видео из «Клипов»
            pics: clips.map((c) => ({ src: c.url, kind: c.kind, w: c.width, h: c.height, role: c.role, crop: c.crop, tone: c.auto ? GOTHIC_TONE[c.auto] : undefined, cut: c.cut || undefined, cw: c.cutW, ch: c.cutH })),
            tint: s.lyricsTint,
            swap: s.lyricsSwap,
            gamma: s.lyricsGamma,
            nod: s.lyricsNod,
            outro: outroOn ? { title: s.lyricsOutroTitle.trim(), sub: s.lyricsOutroSub.trim(), look: s.lyricsOutro, len: OUTRO_LEN, audio: waterUrl } : null,
            trans: s.lyricsSub === "objects" ? trans : undefined,
            // режиссура руками: строки, эффекты и камера (время — от начала ролика)
            dirs: layout.dir,
            fx: (layout.fx ?? []).map((f) => ({ ...f, t: f.t - start })).filter((f) => f.t + f.d > 0 && f.t < length),
            cam: (layout.cam ?? []).map((c) => ({ ...c, t: c.t - start })),
            off: (s.lyricsOff ?? []).filter((k) => (OFF_PARTS[s.lyricsSub] ?? []).some(([x]) => x === k)),
          }
        : null,
      ...(lyricsMode ? { duration: length + (outroOn ? OUTRO_LEN : 0), audioStart: start, segments: [], plate: null, introLen: 0 } : {}),
      // «Оценка трека»: свой ролик — карточка с обложкой поверх тёмного фона и нарезки в бит
      ...(ratingMode && ratePiece && track
        ? {
            duration: length,
            audioStart: start,
            segments: [],
            plate: null,
            introLen: 0,
            lyrics: null,
            width: SIZES["9:16"][0],
            height: SIZES["9:16"][1],
            beats: beats.map((b) => b - start).filter((b) => b >= 0 && b <= length),
            rating: buildRating({
              rate,
              piece: ratePiece,
              beats,
              lib: ratingLib,
              own: clips.filter((c) => c.kind === "video").map((c) => c.url),
              cover,
              title: (s.plateTitle.trim() || titleFromTrack(track.name)).slice(0, 40),
              artist: s.plateArtist,
              trackName: track.name,
              wave: analysis ? analysis.wave.slice(Math.floor(start * 40), Math.ceil((start + length) * 40)) : [],
            }),
          }
        : {}),
    };
  }, [outroOn, waterUrl, passDrop, clips, beats, start, length, s, track, analysis, cover, lyricsMode, laidWords, layout, edits, trans, ratingMode, ratePiece, ratingLib]);

  // Предпросмотр в половинном размере: фильтры (искажение, рваные кадры) в 4 раза легче,
  // не тормозит. Готовый mp4 рендерится в полном размере
  const withSmooth = (p: BeatVideoProps): BeatVideoProps => ({
    ...p,
    segments: p.segments.map((g) => (g.kind === "video" && smooth[g.src]?.smooth ? { ...g, src: smooth[g.src].smooth! } : g)),
  });
  // строки отрывка (для режиссуры строки)
  const pieceLines = useMemo(() => (props.lyrics ? toLines(props.lyrics.words) : []), [props.lyrics]);
  const dirLine = dirOpen ? pieceLines.find((l) => l.words[0].k === dirOpen) : undefined;
  const previewProps = useMemo(
    () => withSmooth({ ...props, width: Math.round(props.width / 2), height: Math.round(props.height / 2) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props, smooth],
  );

  // Каждое видео один раз достраивается до 120 кадров/с (оптический поток); пока идёт — экспорт ждёт
  const videoKey = clips.filter((c) => c.kind === "video").map((c) => c.url).join("|");
  useEffect(() => {
    const urls = videoKey ? videoKey.split("|") : [];
    if (!urls.length) return;
    let stop = false;
    let timer = 0;
    const poll = async () => {
      try {
        const r: Record<string, SmoothInfo> = await (
          await fetch("/api/smooth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls }) })
        ).json();
        if (stop) return;
        setSmooth((prev) => ({ ...prev, ...r }));
        if (Object.values(r).some((x) => x.status === "queued" || x.status === "working")) timer = window.setTimeout(poll, 1500);
      } catch {
        if (!stop) timer = window.setTimeout(poll, 4000);
      }
    };
    void poll();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [videoKey]);
  const smoothList = clips.filter((c) => c.kind === "video").map((c) => smooth[c.url]);
  const smoothBusy = smoothList.some((x) => !x || x.status === "queued" || x.status === "working");
  const smoothPct = smoothList.length ? smoothList.reduce((s2, x) => s2 + (x ? (x.status === "ready" || x.status === "error" ? 1 : x.progress) : 0), 0) / smoothList.length : 1;

  const canRender = !!track && (clips.length > 0 || lyricsMode || ratingMode) && !!analysis;
  const rendering = job && job.status !== "Готово" && job.status !== "Ошибка";

  const render = async () => {
    setRenderDialog(false);
    setJob({ status: "Отправляю…", progress: 0, url: null, error: null });
    const { id } = await (
      await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ props: withSmooth(props), options: ropts }),
      })
    ).json();
    const poll = async () => {
      const j: Job = await (await fetch(`/api/render/${id}`)).json();
      setJob(j);
      if (j.status !== "Готово" && j.status !== "Ошибка") setTimeout(poll, 700);
    };
    void poll();
  };

  const moveClip = (i: number, d: number) =>
    setClips((c) => {
      const j = i + d;
      if (j < 0 || j >= c.length) return c;
      const n = [...c];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  // ---------- Помощник ----------
  const latest = useRef({ s, clips, props });
  latest.current = { s, clips, props };

  // Раскладка по клипам: откуда взят кусок и сколько секунд клипа он занимает
  const blocksOf = (pr: BeatVideoProps) => {
    const out: { url: string; from: number; to: number; trim: number; need: number }[] = [];
    for (const g of pr.segments) {
      const need = (g.end - g.start) * (g.rate ?? 1);
      if (g.sub && out.length) {
        const b = out[out.length - 1];
        b.to = g.end;
        b.need += need;
      } else out.push({ url: g.src, from: g.start, to: g.end, trim: g.trim, need });
    }
    return out;
  };

  const aiContext = () => {
    const L = latest.current;
    const blocks = blocksOf(L.props);
    const now = (playerRef.current?.getCurrentFrame() ?? 0) / FPS;
    const idxOf = (url: string) => L.clips.findIndex((c) => c.url === url) + 1;
    const cur = blocks.find((b) => now >= b.from - 0.001 && now < b.to);
    const r1 = (x: number) => Math.round(x * 10) / 10;
    return {
      now: r1(now),
      nowClip: cur ? idxOf(cur.url) : (L.props.introLen ?? 0) > now ? "интро" : null,
      videoLengthSec: r1(L.props.duration),
      trackBpm: analysis ? Math.round(analysis.bpm * L.s.tempo) : null,
      clips: L.clips.map((c, i) => ({
        n: i + 1,
        name: c.name,
        kind: c.kind,
        lengthSec: isFinite(c.duration) ? r1(c.duration) : null,
        speedMul: c.speed ?? 1,
        momentAtManual: c.momentAt ?? null,
        ...(() => {
          // Для выбора отрывка: длина куска, что взято сейчас, хорошие места и что забраковано
          if (c.kind !== "video") return {};
          const b = blocks.find((x) => x.url === c.url);
          if (!b) return { url: c.url, inVideo: false };
          return {
            url: c.url,
            pieceLenSec: r1(b.need),
            pieceNow: [r1(b.trim), r1(b.trim + b.need)],
            goodMoments: goodMoments(c, b.need),
            rejected: c.rejected ?? [],
          };
        })(),
      })),
      timeline: blocks.map((b) => ({ clip: idxOf(b.url), fromSec: r1(b.from), toSec: r1(b.to), takenFromClipSec: r1(b.trim) })),
      settings: Object.fromEntries(Object.keys(AI_SETTINGS).map((k) => [k, (L.s as Record<string, unknown>)[k]])),
      settingsHelp: Object.fromEntries(
        Object.entries(AI_SETTINGS).map(([k, r]) => [
          k,
          `${r.help} (${r.opts ? "допустимо: " + r.opts.join(", ") : r.bool ? "true/false" : r.text ? "текст" : `число ${r.min}–${r.max}`})`,
        ]),
      ),
    };
  };

  // Применяем правки помощника; всё, что он прислал, проверяется — лишнее отбрасывается
  const applyActions = (acts: AiAction[]): { applied: string[]; undoId?: number } => {
    const L = latest.current;
    const ns: Settings = { ...L.s };
    const nc: Clip[] = L.clips.map((c) => ({ ...c }));
    const blocks = blocksOf(L.props);
    const done: string[] = [];
    const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
    for (const a of acts.slice(0, 8)) {
      if (a.type === "setting") {
        const rule = a.key ? AI_SETTINGS[a.key] : undefined;
        const v = rule ? aiCoerce(rule, a.value) : undefined;
        if (!rule || v === undefined) continue;
        (ns as Record<string, unknown>)[a.key!] = v;
        const shown = typeof v === "boolean" ? (v ? "включено" : "выключено") : v === "" ? "убрано" : String(v);
        done.push(`${rule.label}: ${shown}`);
        continue;
      }
      const i = (a.clip ?? 0) - 1;
      const c = nc[i];
      if (!c) continue;
      if (a.type === "removeClip") {
        nc.splice(i, 1);
        done.push(`Клип ${i + 1} убран из ролика`);
      } else if (a.type === "moveClip") {
        const to = clamp((a.to ?? 1) - 1, 0, nc.length - 1);
        const [x] = nc.splice(i, 1);
        nc.splice(to, 0, x);
        done.push(`Клип ${i + 1} теперь на месте ${to + 1}`);
      } else if (a.type === "clip") {
        if (a.resetSpeed && c.speed != null) {
          delete c.speed;
          done.push(`Клип ${i + 1}: скорость как была`);
        }
        if (typeof a.speedMul === "number" && a.speedMul > 0 && c.kind === "video") {
          const v = Math.round(clamp((c.speed ?? 1) * a.speedMul, 0.4, 2.5) * 100) / 100;
          done.push(`Клип ${i + 1}: скорость ${v > (c.speed ?? 1) ? "выше" : "ниже"} (ещё ×${(v / (c.speed ?? 1)).toFixed(2)})`);
          c.speed = v;
        }
        if (c.kind === "video") {
          const b = blocks.find((x) => x.url === c.url);
          const need = b?.need ?? 2;
          const cur = c.momentAt ?? b?.trim ?? 0;
          const max = Math.max(0, c.duration - need);
          // Старый отрывок запоминаем как забракованный — к нему больше не возвращаемся
          const reject = () => {
            const r = Math.round(cur * 10) / 10;
            c.rejected = [...(c.rejected ?? []).filter((x) => Math.abs(x - r) > 0.3), r].slice(-10);
          };
          const set = (t: number) => {
            c.momentAt = Math.round(clamp(t, 0, max) * 10) / 10;
            return Math.abs(c.momentAt - cur) > 0.05;
          };
          if (a.resetMoment && c.momentAt != null) {
            delete c.momentAt;
            delete c.rejected;
            done.push(`Клип ${i + 1}: момент снова выбирается сам`);
          } else if (typeof a.momentAt === "number") {
            if (set(snapMoment(c, a.momentAt))) reject();
            done.push(`Клип ${i + 1}: беру с ${c.momentAt!.toFixed(1)} с клипа`);
          } else if (typeof a.momentShift === "number") {
            if (set(snapMoment(c, cur + a.momentShift))) reject();
            done.push(`Клип ${i + 1}: момент сдвинут, беру с ${c.momentAt!.toFixed(1)} с клипа`);
          } else if (a.newMoment) {
            const alt = alternativeMoment(c, need, cur, c.rejected ?? []);
            if (alt != null && set(alt)) {
              reject();
              done.push(`Клип ${i + 1}: другой момент, с ${c.momentAt!.toFixed(1)} с клипа`);
            }
          }
        }
      }
    }
    if (!done.length) return { applied: [] };
    const id = Date.now();
    setUndoStack((st) => [...st.slice(-9), { id, s: L.s, clips: L.clips }]);
    setS(ns);
    setClips(nc);
    return { applied: done, undoId: id };
  };

  const undoAi = (id: number) => {
    const e = undoStack.find((x) => x.id === id);
    if (!e) return;
    setS(e.s);
    setClips(e.clips);
    setUndoStack((st) => st.filter((x) => x.id < id));
  };

  const sendChat = async (text: string) => {
    const history = chat.map((m) => ({ role: m.role, text: m.text }));
    setChat((m) => [...m, { role: "user", text }]);
    setChatBusy(true);
    const say = (msg: ChatMsg) => setChat((m) => [...m, msg]);
    try {
      const r = await (
        await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text, context: aiContext(), history }),
        })
      ).json();
      if (!r.ok) {
        if (r.error === "not-logged-in" || r.error === "no-claude") {
          setAiStatus({ available: r.error !== "no-claude", loggedIn: false });
          say({ role: "ai", text: "Сначала нужно войти в Claude — кнопка выше.", error: true });
        } else {
          const why: Record<string, string> = {
            limit: "Упёрся в лимит подписки Claude. Подожди, пока он обновится, и напиши снова.",
            timeout: "Слишком долго думал и не успел ответить. Напиши ещё раз, лучше короче.",
            network: "Нет связи с Claude (интернет или серверы Claude). Попробуй через минуту.",
          };
          say({
            role: "ai",
            text: why[r.error] ?? `Не получилось сделать. Попробуй ещё раз или скажи иначе.${r.detail ? ` (${String(r.detail).slice(0, 120)})` : ""}`,
            error: true,
          });
        }
      } else {
        const { applied, undoId } = applyActions(r.actions as AiAction[]);
        say({ role: "ai", text: r.reply || (applied.length ? "Готово." : "Не понял, что поправить."), applied, undoId });
      }
    } catch {
      say({ role: "ai", text: "Нет связи с программой. Перезапусти студию.", error: true });
    } finally {
      setChatBusy(false);
    }
  };

  const loginAi = async () => {
    await fetch("/api/assistant/login", { method: "POST" });
    setLoginWait(true);
  };

  // Проверяем, вошёл ли помощник, когда открыта его вкладка; после «Войти» ждём подтверждения
  useEffect(() => {
    if (tab !== "ai" && !loginWait) return;
    let stop = false;
    const check = async () => {
      try {
        const st: AiStatus = await (await fetch("/api/assistant/status")).json();
        if (stop) return;
        setAiStatus(st);
        if (st?.loggedIn) setLoginWait(false);
      } catch {
        /* не страшно */
      }
    };
    void check();
    if (!loginWait) return () => void (stop = true);
    const id = window.setInterval(check, 2000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [tab, loginWait]);

  const fileInput = useRef<HTMLInputElement>(null);
  const [w, h] = SIZES[s.format];
  const pickFormat = (format: Format) => setS((p) => ({ ...p, format, formatOwn: true }));
  const styleOn = (p: Partial<Settings>) => (Object.keys(p) as (keyof Settings)[]).every((k) => s[k] === p[k]);
  const effectsOn = FX_GROUPS.flatMap((g) => g.items).filter((it) => s[it.key]).length;
  const pickOn = [s.tempoSync, s.bestMoment, s.matchCuts, s.once, s.outro].filter(Boolean).length;

  // Ползунки включённого эффекта (показываются под его группой); нет настроек — null
  const fxTune = (k: BoolKey): React.ReactNode => {
    switch (k) {
      case "punch":
        return (
          <Slider label="Сила" value={s.punchStrength} min={0.3} max={2} step={0.05} hint={(v) => `${Math.round(v * 50)}%`} onChange={(v) => set("punchStrength", v)} />
        );
      case "water":
        return (
          <Seg
            value={s.distortMode}
            options={[
              ["steps", "рывками"],
              ["wave", "волной"],
            ]}
            onChange={(v) => set("distortMode", v)}
          />
        );
      case "sway":
        return (
          <>
            <Slider label="Сила" value={s.swayStrength} min={0.2} max={2.5} step={0.05} hint={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set("swayStrength", v)} />
            <Slider
              label="Скорость"
              value={s.swaySpeed}
              min={0.25}
              max={3}
              step={0.05}
              hint={(v) => (v < 0.7 ? "медленно" : v > 1.6 ? "быстро" : "средне")}
              onChange={(v) => set("swaySpeed", v)}
            />
            <Slider
              label="Плавность"
              value={s.swaySmooth}
              min={0}
              max={1}
              step={0.05}
              hint={(v) => (v > 0.8 ? "мягкий дрейф" : v < 0.35 ? "дрожание" : "смешанно")}
              onChange={(v) => set("swaySmooth", v)}
            />
          </>
        );
      case "follow":
        return (
          <Slider
            label="Сила"
            value={s.followStrength}
            min={0.3}
            max={1.6}
            step={0.05}
            hint={(v) => (v < 0.7 ? "едва" : v > 1.25 ? "сильно" : "средне")}
            onChange={(v) => set("followStrength", v)}
          />
        );
      default:
        return null;
    }
  };

  // Выбрал волну — показываем ролик там, где плеер уже виден (сразу после дропа)
  const showPlate = () => {
    const pl = playerRef.current;
    const at = props.plate?.appearAt;
    if (!pl || at == null) return;
    if (pl.getCurrentFrame() < at * FPS) pl.seekTo(Math.round((at + 0.6) * FPS));
  };

  const trackDone = !!track && !!analysis;
  const exportHint = !track ? "Сначала добавь трек" : !clips.length && !lyricsMode && !ratingMode ? "Добавь хотя бы один клип" : !analysis ? "Ищу биты…" : "";
  // Клип разобран, когда известны размер, яркость, ритм, лицо и голова
  const clipReady = (c: Clip) =>
    !!c.width &&
    c.luma != null &&
    (c.kind !== "video" || c.rhythm === null || c.rhythm?.ver === RHYTHM_VER) &&
    (!!c.faceManual || c.faceVer === FACE_VER) &&
    c.headVer === HEAD_VER;
  // Новый эдит: прошлый (трек, клипы, настройки) откладываем в сторону, файлы на диске не трогаем
  const startNewEdit = () => {
    if (track || clips.length) {
      save("prevEdit", { track, clips, s, cover });
      setPrevSaved(true);
    }
    setTrack(null);
    setClips([]);
    setCover(null);
    setS((p) => ({ ...p, introTitle: "", introSub: "", plateTitle: "", lyricsText: "" }));
  };
  const restorePrev = () => {
    if (!track && !clips.length) {
      try {
        const v = JSON.parse(localStorage.getItem("prevEdit") || "null");
        if (v) {
          setTrack(v.track ?? null);
          setClips(v.clips ?? []);
          setCover(v.cover ?? null);
          setS((p) => ({ ...p, ...v.s }));
        }
      } catch {
        /* не страшно */
      }
    }
    setWizard(false);
  };
  const resLabel = ropts.resolution === 1440 ? "2K" : ropts.resolution === 2160 ? "4K" : `${ropts.resolution}P`;

  return (
    <>
    {splash !== "off" && <Splash onReveal={() => setSplash("out")} onDone={() => setSplash("off")} />}
    <div className="app" data-splash={splash} data-sheet={sheet ? "1" : undefined}>
      <header>
        <div className="logo" title="Показать заставку" onClick={() => setSplash("on")}>
          {TITRY_APP ? (
            <>
              KIRXSHA <span>Титры</span>
            </>
          ) : (
            <>
              Personal Edit <span>Studio</span>
            </>
          )}
        </div>
        <div className="headRight">
          <div className="themePick">
            <button className="themeBtn" aria-expanded={themeMenu} onClick={() => setThemeMenu((v) => !v)}>
              <i />
              {THEMES.find((x) => x[0] === theme)?.[1]}
            </button>
            {themeMenu && (
              <>
                <button className="themeShade" aria-label="Закрыть" onClick={() => setThemeMenu(false)} />
                <div className="themeMenu" role="group" aria-label="Тема">
                  {THEMES.map(([k, name]) => (
                    <button
                      key={k}
                      data-theme={k}
                      className={`themeCard ${theme === k ? "on" : ""}`}
                      aria-pressed={theme === k}
                      onClick={() => setTheme(k)}
                    >
                      <i />
                      <b>{name}</b>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <button className="ghost newEdit" onClick={() => setWizard(true)}>
            Новый<span className="deskOnly"> эдит</span>
          </button>
          <button className="ghost" onClick={() => fileInput.current?.click()}>
            + Добавить файлы
          </button>
          <button
            className={`export ${rendering || (canRender && smoothBusy) ? "busy" : ""}`}
            disabled={!canRender || !!rendering || smoothBusy}
            title={canRender && smoothBusy ? "Достраиваю кадры, чтобы замедление было плавным. Один раз для каждого клипа." : exportHint}
            onClick={() => {
              setJobHidden(false);
              setRenderDialog(true);
            }}
          >
            {rendering && <span className="exFill" style={{ width: `${job!.progress * 100}%` }} />}
            {!rendering && canRender && smoothBusy && <span className="exFill" style={{ width: `${smoothPct * 100}%` }} />}
            <span className="exText">
              <Icon d={ICONS.export} />
              {rendering ? `${Math.round(job!.progress * 100)}%` : canRender && smoothBusy ? `Плавность ${Math.round(smoothPct * 100)}%` : "Экспорт"}
            </span>
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept="audio/*,video/*,image/*,.mov"
          onChange={(e) => {
            if (e.target.files) void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={coverInput}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) setCover(await uploadFile(f, () => {}));
          }}
        />
        {job && !jobHidden && (rendering || job.url || job.error) && (
          <div className="jobCard">
            <button className="jobClose" aria-label="Закрыть" onClick={() => setJobHidden(true)}>
              ✕
            </button>
            {rendering ? (
              <>
                <div className="jobTitle">
                  {job.status} · {Math.round(job.progress * 100)}%
                </div>
                <div className="bar big">
                  <div style={{ width: `${job.progress * 100}%` }} />
                </div>
                <div className="muted small">Можно продолжать монтаж — ролик рендерится в фоне.</div>
              </>
            ) : job.url ? (
              <>
                <div className="jobTitle">Ролик готов 🎉</div>
                <div className="row">
                  {env.web && <ShareVideo url={job.url} />}
                  <a className={env.web ? "ghost jobLink" : "jobBtn"} href={job.url} download>
                    Скачать
                  </a>
                  {!env.web && (
                    <button className="ghost" onClick={() => fetch("/api/open-out", { method: "POST" })}>
                      Открыть папку
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="error">Рендер не получился: {job.error}</div>
            )}
          </div>
        )}
      </header>

      <div className="workspace">
        <nav className="rail" aria-label="Разделы">
          {(
            [
              ["track", "Трек", ICONS.track, trackDone],
              ["clips", "Клипы", ICONS.clips, clips.length > 0],
              ["style", "Стиль", ICONS.style, false],
              ["fx", "Эффекты", ICONS.fx, false],
              ["plate", "Плеер", ICONS.plate, s.plate],
              ["ai", "Помощник", ICONS.chat, false],
            ] as [Tab, string, string, boolean][]
          )
            // в приложении «Титры» — только трек и стиль (клипы, эффекты, плеер и помощник — для эдитов)
            .filter(([k]) => !TITRY_APP || k === "track" || k === "style")
            .map(([k, label, d, done]) => (
            <button
              key={k}
              className={`railBtn ${tab === k && !(k === "style" && view === "words") ? "on" : ""}`}
              onClick={() => {
                if (tab === k && view === "style") setSheet((v) => !v);
                setTab(k);
                setView("style");
              }}
            >
              <Icon d={d} />
              <span>{label}</span>
              {done && <i className="railDot" />}
            </button>
          ))}
          {lyricsMode && (
            <button
              className={`railBtn phoneOnly ${tab === "style" && view === "words" ? "on" : ""}`}
              onClick={() => {
                if (tab === "style" && view === "words") setSheet((v) => !v);
                setTab("style");
                setView("words");
              }}
            >
              <Icon d={ICONS.words} />
              <span>Слова</span>
              {lyrics.status === "ready" && <i className="railDot" />}
            </button>
          )}
        </nav>

        <aside className={`tool ${tab === "ai" ? "chatTool" : ""}`} data-view={view}>
          <button className="sheetGrip phoneOnly" aria-label={sheet ? "Свернуть панель" : "Развернуть панель"} onClick={() => setSheet((v) => !v)}>
            <i />
            <span>{sheet ? "Свернуть — показать ролик" : "Развернуть"}</span>
          </button>
          {tab === "ai" && (
            <Assistant
              messages={chat}
              busy={chatBusy}
              status={aiStatus}
              undoIds={undoStack.map((x) => x.id)}
              onSend={sendChat}
              onLogin={loginAi}
              onUndo={undoAi}
            />
          )}
          {tab === "track" && (
            <div className="block">
              <h2>Трек</h2>
              {track ? (
                <>
                  <div className="row between">
                    <div className="name">{track.name}</div>
                    <button className="link" onClick={() => setTrack(null)}>
                      убрать
                    </button>
                  </div>
                  {analyzing && <div className="muted small">Ищу биты…</div>}
                  {analysis && (
                    <>
                      {passTuner}
                      <PiecePicker
                        analysis={analysis}
                        beats={beats}
                        drops={drops}
                        start={start}
                        length={length}
                        auto={s.length === 0 && !chosenDrop}
                        autoLabel={lyricsMode ? "первый кусок, где поют" : "лучший дроп"}
                        onChange={choosePiece}
                        onAuto={() => {
                          if (s.length !== 0) set("length", 0);
                          resetDrop();
                        }}
                        onListen={listenPiece}
                        listening={listening === PIECE}
                      />
                      {drops.length > 0 && <span className="label">Или выбери дроп</span>}
                      {drops.length > 0 && (
                        <div className="drops">
                          {drops.map((d, i) => {
                            const on = Math.abs(start - d.start) < 0.05;
                            return (
                              <div
                                key={d.start}
                                className={"dropCard" + (on ? " on" : "")}
                                onClick={() => choosePiece(d)}
                                role="button"
                              >
                                <button
                                  className={"dropPlay" + (listening === d.start ? " playing" : "")}
                                  title="Послушать"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    listen(d.start);
                                  }}
                                >
                                  {listening === d.start ? "■" : "▶"}
                                </button>
                                <div className="dropInfo">
                                  <div className="dropTitle">
                                    Дроп {i + 1}
                                    {d.best && <span className="dropBest">рекомендую</span>}
                                  </div>
                                  <div className="muted small">
                                    {fmtTime(d.start)} – {fmtTime(d.end)} · {Math.round(d.end - d.start)} с ·{" "}
                                    {d.strength >= 0.8 ? "мощный" : d.strength >= 0.5 ? "средний" : "лёгкий"}
                                  </div>
                                </div>
                                <div className="dropPower" title="Насколько резко врывается">
                                  {[0.25, 0.5, 0.8].map((lv) => (
                                    <i key={lv} className={d.strength >= lv ? "lit" : ""} />
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      <div className="row dropTools">
                        <button className="toggle" onClick={() => nudgeDrop(-1)}>
                          ← на бит раньше
                        </button>
                        <button className="toggle" onClick={() => nudgeDrop(1)}>
                          на бит позже →
                        </button>
                      </div>
                      <div className="setting">
                        <span className="label">Темп — {Math.round(analysis.bpm * s.tempo)} BPM</span>
                        <div className="ctl">
                          <Seg
                            value={s.tempo}
                            options={[
                              [0.5, "÷2"],
                              [1, "×1"],
                              [2, "×2"],
                            ]}
                            onChange={(v) => set("tempo", v)}
                          />
                        </div>
                        <span className="muted small">Если темп вышел вдвое больше или меньше, нажми ÷2 или ×2.</span>
                      </div>
                      <div className="setting">
                        <span className="label">Темп из FL</span>
                        <div className="kbps">
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="например 76"
                            value={bpmDraft}
                            onChange={(e) => setBpmDraft(e.target.value)}
                            onBlur={(e) => applyBpm(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                          />
                          <span className="muted">BPM</span>
                          {fixedBpm != null && (
                            <button className="toggle" onClick={() => applyBpm("")}>
                              Сам
                            </button>
                          )}
                        </div>
                        <span className="muted small">
                          {fixedBpm != null
                            ? "Темп взят из поля, биты подогнаны под удары. «Сам» — снова угадывать."
                            : "Впиши темп из проекта FL (для slowed — уже замедленный), если биты легли мимо."}
                        </span>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <Drop text="Перетащи сюда трек (mp3, wav)" onClick={() => fileInput.current?.click()} />
              )}
            </div>
          )}

          {tab === "clips" && (
            <div className="block">
              <h2>
                Клипы <span className="count">{clips.length ? `${clips.length} шт.` : ""}</span>
              </h2>
              {clips.length === 0 ? (
                <>
                  <Drop text="Перетащи сюда видео или картинки" onClick={() => fileInput.current?.click()} />
                  <DancesButton state={dances} has={false} onClick={() => pickDances()} count={dancesCount} onCount={changeDancesCount} />
                </>
              ) : (
                <>
                  <div className="clips">
                    {clips.map((c, i) => (
                      <div className="clip" key={c.url}>
                        <span className="clipNum">{i + 1}</span>
                        <FaceThumb clip={c} onPick={(f) => setFace(c.url, f, true)} />
                        <div className="clipInfo">
                          <div className="name">{c.name}</div>
                          <div className="muted small">
                            {c.kind === "video" ? `${c.duration.toFixed(1)} с` : "картинка"}
                            {c.kind === "video" && (
                              <>
                                {", "}
                                {rhythmBusy === c.url
                                  ? "слушаю ритм…"
                                  : c.rhythm
                                    ? `${Math.round(c.rhythm.bpm)} BPM${
                                        analysis && s.tempoSync
                                          ? `, скорость ×${rateFor(c.rhythm.bpm, analysis.bpm * s.tempo).toFixed(2)}`
                                          : ""
                                      }${c.rhythm.source === "motion" ? " (по движению)" : ""}`
                                    : c.rhythm === null
                                      ? "ритм не найден"
                                      : "ждёт анализа"}
                              </>
                            )}
                          </div>
                          <div className="small">
                            {c.faceManual ? (
                              <>
                                <span className="muted">Лицо отмечено. </span>
                                <button
                                  className="link"
                                  onClick={() =>
                                    setClips((cs) =>
                                      cs.map((x) =>
                                        x.url === c.url ? { ...x, face: undefined, faceManual: false, faceVer: undefined } : x,
                                      ),
                                    )
                                  }
                                >
                                  сбросить
                                </button>
                              </>
                            ) : c.face ? (
                              <span className="muted">Лицо найдено.</span>
                            ) : (
                              <span className="muted">Нажми на лицо на миниатюре, чтобы отметить.</span>
                            )}
                          </div>
                          {c.kind === "video" && (
                            <div className="small muted">
                              {!smooth[c.url] || smooth[c.url].status === "queued"
                                ? "Плавность: жду очереди…"
                                : smooth[c.url].status === "working"
                                  ? `Плавность: достраиваю кадры ${Math.round(smooth[c.url].progress * 100)}%`
                                  : smooth[c.url].status === "ready"
                                    ? "Плавность: готово"
                                    : "Плавность: не получилось, играю как есть"}
                            </div>
                          )}
                          {(c.speed != null || c.momentAt != null) && (
                            <div className="small">
                              <span className="muted">
                                Вручную:{c.speed != null ? ` скорость ×${c.speed}` : ""}
                                {c.momentAt != null ? ` момент с ${c.momentAt.toFixed(1)} с` : ""}.{" "}
                              </span>
                              <button
                                className="link"
                                onClick={() =>
                                  setClips((cs) => cs.map((x) => (x.url === c.url ? { ...x, speed: undefined, momentAt: undefined, rejected: undefined } : x)))
                                }
                              >
                                сбросить
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="clipBtns">
                          <button onClick={() => moveClip(i, -1)} title="Поднять выше" aria-label="Поднять выше">
                            ↑
                          </button>
                          <button onClick={() => moveClip(i, 1)} title="Опустить ниже" aria-label="Опустить ниже">
                            ↓
                          </button>
                          <button
                            onClick={() => setClips((cs) => cs.filter((_, j) => j !== i))}
                            title="Убрать из ролика"
                            aria-label="Убрать из ролика"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="muted small">Клипы идут в ролике по порядку сверху вниз.</div>
                  <Drop text="+ Ещё клипы" onClick={() => fileInput.current?.click()} compact />
                  <DancesButton state={dances} has={clips.some((c) => c.tiktok)} onClick={() => pickDances()} count={dancesCount} onCount={changeDancesCount} />
                </>
              )}
              {Object.entries(uploads).map(([k, p]) => (
                <div className="upload" key={k}>
                  <div className="small muted">Загружаю {k.replace(/-\d+$/, "")}</div>
                  <div className="bar">
                    <div style={{ width: `${p * 100}%` }} />
                  </div>
                </div>
              ))}
              <h2 className="sub">
                Подбор клипов <span className="count">включено {pickOn} из 5</span>
              </h2>
              <div className="switches">
                <Switch
                  on={s.tempoSync}
                  onChange={(v) => set("tempoSync", v)}
                  label="Видео под темп трека"
                  hint="Скорость клипа подгоняется под темп трека"
                >
                  <div className="sliders">
                    <Slider
                      label="Рывок в бит"
                      value={s.snap}
                      min={0}
                      max={1}
                      step={0.05}
                      hint={(v) => (v < 0.05 ? "выкл" : v < 0.4 ? "слегка" : v > 0.75 ? "сильно" : "средне")}
                      onChange={(v) => set("snap", v)}
                    />
                  </div>
                </Switch>
                <Switch on={s.bestMoment} onChange={(v) => set("bestMoment", v)} label="Лучший момент" hint="Берётся самый танцевальный кусок клипа" />
                <Switch on={s.matchCuts} onChange={(v) => set("matchCuts", v)} label="Стыки по движению" hint="Движение плавно переходит из клипа в клип" />
                <Switch on={s.once} onChange={(v) => set("once", v)} label="Каждый клип один раз" hint="Ролик заканчивается, когда клипы кончились" />
                <Switch on={s.outro} onChange={(v) => set("outro", v)} label="Конец в чёрное" hint="Последний такт обрывается в чёрное" />
              </div>
              <div className="setting">
                <span className="label">Порядок клипов</span>
                <div className="ctl">
                  <Seg
                    value={s.shuffle ? 1 : 0}
                    options={[
                      [0, "по списку"],
                      [1, "вперемешку"],
                    ]}
                    onChange={(v) => set("shuffle", v ? Math.floor(Math.random() * 1e9) + 1 : 0)}
                  />
                  {s.shuffle ? (
                    <button className="link" onClick={() => set("shuffle", Math.floor(Math.random() * 1e9) + 1)}>
                      перемешать ещё раз
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {tab === "style" && (
            <div className="block">
              <h2>Стиль</h2>
              {EDIT_STYLES.map((st) => {
                // у «Титров» подстили меняют формат и прочее — стиль включён, раз включён режим титров
                const on = st.subs ? s.mode === st.preset.mode : styleOn(st.preset);
                return (
                  <button key={st.id} className={`presetCard ${on ? "on" : ""}`} onClick={() => setS((p) => ({ ...p, ...st.preset }))}>
                    <span>
                      <div className="pTitle">{st.name}</div>
                      <div className="pDesc">{st.tagline}</div>
                    </span>
                    <span className="pBadge">{on ? "Включён" : "Применить"}</span>
                  </button>
                );
              })}

              {ratingMode && (
                <div className="lyricsBox">
                  {RATE_VARIANTS.length > 1 && <span className="label">Вариант</span>}
                  <div className="lyrAnims" style={RATE_VARIANTS.length > 1 ? undefined : { display: "none" }}>
                    {RATE_VARIANTS.map((v) => (
                      <button key={v.key} className={`lyrAnim ${rate.variant === v.key ? "on" : ""}`} title={v.hint} onClick={() => setRate({ variant: v.key })}>
                        <b>{v.label}</b>
                        <span>{v.hint}</span>
                      </button>
                    ))}
                  </div>
                  <span className="label">Оценка трека</span>
                  <div className="hint">
                    Обложку, название и автора меняй во вкладке «Плеер». Где дроп — кликни по волне во вкладке «Трек». В текстах можно писать
                    {" {title} {artist} {version} {drop}"} — подставится само; *так* — подчеркнуть маркером.
                  </div>
                  <span className="label">Цвет после дропа</span>
                  <div className="lyrAnims">
                    {Object.entries(PALETTES).map(([key, p]) => (
                      <button key={key} className={`lyrAnim ${rate.palette === key ? "on" : ""}`} onClick={() => setRate({ palette: key })}>
                        <b>{p.label}</b>
                        <span style={{ display: "flex", gap: 4, marginTop: 4 }}>
                          {[0, 1, 2, 3].map((i) => (
                            <i key={i} style={{ width: 18, height: 18, borderRadius: 4, background: `rgb(${[p.r, p.g, p.b].map((c) => Math.round(Number(c.split(" ")[i]) * 255)).join(",")})` }} />
                          ))}
                        </span>
                      </button>
                    ))}
                  </div>
                  <span className="label">Шрифт фразы и призыва</span>
                  <div className="lyrAnims">
                    {RATE_FONTS.map((f) => (
                      <button key={f.key} className={`lyrAnim ${rate.font === f.key ? "on" : ""}`} onClick={() => setRate({ font: f.key })}>
                        <b style={{ fontFamily: f.family, fontSize: 17, fontWeight: 400 }}>{f.label}</b>
                        <span style={{ fontFamily: f.family, fontStyle: "italic" }}>the drop changed my score</span>
                      </button>
                    ))}
                  </div>
                  {RATE_FIELDS.filter((f) => !f.only || f.only.includes(rate.variant)).map((f) => (
                    <label key={f.key} className="rateRow">
                      <span>{f.label}</span>
                      {f.num ? (
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          max={10}
                          value={rate[f.key] as number}
                          onChange={(e) => setRate({ [f.key]: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })}
                        />
                      ) : f.long ? (
                        <textarea rows={3} value={rate[f.key] as string} onChange={(e) => setRate({ [f.key]: e.target.value })} />
                      ) : (
                        <input value={rate[f.key] as string} onChange={(e) => setRate({ [f.key]: e.target.value })} />
                      )}
                    </label>
                  ))}
                  <div className="rateBtns">
                    <button className="link" onClick={() => setRate({ seed: Math.floor(Math.random() * 1e9) })}>
                      ↻ Другие клипы фона
                    </button>
                    <button className="link" onClick={() => setRate({ ...RATE_DEFAULTS, seed: rate.seed })}>
                      Тексты по умолчанию
                    </button>
                  </div>
                  <div className="hint">
                    Клипы фона студия берёт сама из своей нарезки (кусков: {ratingLib.after.length}). Если положишь свои видео во вкладку «Клипы» — после дропа пойдут они.
                  </div>
                </div>
              )}

              {lyricsMode && (
                <div className="lyricsBox">
                  <span className="label">Подстиль</span>
                  <div className="lyrAnims">
                    {TITRY_SUBS.map((st) => (
                      <button
                        key={st.id}
                        className={`lyrAnim ${s.lyricsSub === (st.preset.lyricsSub ?? "") ? "on" : ""}`}
                        title={st.tagline}
                        onClick={() => {
                          setS((p) => ({ ...p, ...st.preset, ...(p.formatOwn ? { format: p.format } : {}) }));
                          previewLine();
                        }}
                      >
                        <b>{st.name}</b>
                        <span>{st.tagline}</span>
                      </button>
                    ))}
                  </div>
                  {s.lyricsSub.startsWith("silhouette") && (
                    <>
                      <div className="switches">
                        <Switch
                          on={s.lyricsNod}
                          onChange={(v) => {
                            set("lyricsNod", v);
                            if (!playerRef.current?.isPlaying()) previewLine();
                          }}
                          label="Тени качаются в бит"
                          hint="Выключи — будут стоять неподвижно"
                        />
                        <Switch
                          on={s.lyricsArt}
                          onChange={(v) => {
                            set("lyricsArt", v);
                            autoTried.current = ""; // включили снова — картинки подбираем заново
                            if (!v) setClips((cs) => cs.filter((c) => c.autoSub !== "silhouette"));
                          }}
                          label="Мрачные картинки на фоне"
                          hint="Соборы, руины, луна — на каждый трек новые"
                        />
                      </div>
                      <span className="label">Цвета</span>
                      <div className="lyrAnims">
                        {SIL_GAMMAS.map((x) => (
                          <button
                            key={x.key}
                            className={`lyrAnim ${s.lyricsGamma === x.key ? "on" : ""}`}
                            aria-pressed={s.lyricsGamma === x.key}
                            onClick={() => {
                              set("lyricsGamma", x.key);
                              // меняется на дропе — показываем дроп (кадром позже: ролик уже с новым цветом)
                              if (DROP_GAMMAS.includes(x.key)) setShowDrop((n) => n + 1);
                              else if (!playerRef.current?.isPlaying()) previewLine();
                            }}
                          >
                            <b>{x.label}</b>
                            <span>{x.hint}</span>
                            <i className="gamDots" aria-hidden="true">
                              {x.dots.map((c) => (
                                <i key={c} style={{ background: c }} />
                              ))}
                            </i>
                          </button>
                        ))}
                      </div>
                      <span className="label">Смена слов</span>
                      <div className="lyrAnims">
                        {SIL_SWAPS.map((x) => (
                          <button
                            key={x.key}
                            className={`lyrAnim ${s.lyricsSwap === x.key ? "on" : ""}`}
                            aria-pressed={s.lyricsSwap === x.key}
                            onClick={() => {
                              set("lyricsSwap", x.key);
                              if (!playerRef.current?.isPlaying()) previewLine();
                            }}
                          >
                            <b>{x.label}</b>
                            <span>{x.hint}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {sil && (
                    <>
                      <span className="label">Концовка</span>
                      <div className="lyrAnims">
                        {SIL_OUTROS.map((x) => (
                          <button
                            key={x.key}
                            className={`lyrAnim ${s.lyricsOutro === x.key ? "on" : ""}`}
                            aria-pressed={s.lyricsOutro === x.key}
                            onClick={() => {
                              set("lyricsOutro", x.key);
                              // сразу показываем: погружение и надпись
                              playerRef.current?.seekTo(Math.max(0, Math.round((length - 2) * FPS)));
                              playerRef.current?.play();
                            }}
                          >
                            <b>{x.label}</b>
                            <span>{x.hint}</span>
                          </button>
                        ))}
                      </div>
                      {s.lyricsOutro !== "off" && (
                        <div className="outroText">
                          <input value={s.lyricsOutroTitle} aria-label="Название в концовке" placeholder="Название" maxLength={24} onChange={(e) => set("lyricsOutroTitle", e.target.value)} />
                          <input value={s.lyricsOutroSub} aria-label="Дата в концовке" placeholder="Дата или пусто" maxLength={16} onChange={(e) => set("lyricsOutroSub", e.target.value)} />
                        </div>
                      )}
                    </>
                  )}
                  {autoSub && (
                    <>
                      <span className="label">Картинки фона</span>
                      <div className="autoPics">
                        {clips.map((c) => (
                          <div key={c.url} className={`autoPic ${c.auto ? "" : "own"}`} title={c.auto ? `${c.name} — нажми, чтобы заменить` : `${c.name} (твоя)`}>
                            {c.kind === "image" ? <img src={c.url} alt="" /> : <video src={c.url} muted />}
                            {c.auto && <button className="autoSwap" disabled={autoBusy} onClick={() => swapAuto(c.url)} aria-label="Заменить" />}
                            <button className="autoX" onClick={() => setClips((cs) => cs.filter((x) => x.url !== c.url))} aria-label="Убрать">
                              ×
                            </button>
                          </div>
                        ))}
                        {autoBusy && <div className="autoPic wait"><i className="wzSpin" /></div>}
                      </div>
                      <div className="autoBar">
                        <button className="link" disabled={autoBusy} onClick={rerollAuto}>
                          ↻ Другие картинки
                        </button>
                        {clips.some((c) => c.credit) && (
                          <button
                            className="link"
                            title="Часть фото можно брать только с указанием автора — вставь этот текст в описание ролика"
                            onClick={() => {
                              const text = "Фото: " + [...new Set(clips.flatMap((c) => (c.credit ? [c.credit] : [])))].join("; ");
                              navigator.clipboard?.writeText(text).catch(() => undefined);
                              setAutoErr(null);
                              setCopied(true);
                              window.setTimeout(() => setCopied(false), 1800);
                            }}
                          >
                            {copied ? "Скопировано ✓" : "Скопировать авторов фото"}
                          </button>
                        )}
                        <span className="muted small">
                          {autoBusy
                            ? "Ищу картинки…"
                            : autoErr
                              ? `Не нашёл: ${autoErr}`
                              : (sil ? "Музей Метрополитен, archive.org. " : "Нашёл сам в свободном архиве Wikimedia. ") + "Нажми на картинку — заменю, свои (фото и видео) — перетащи в окно"}
                        </span>
                      </div>
                      {s.lyricsSub === "psyche" && <span className="label">Цвет</span>}
                      <div className="lyrAnims" style={s.lyricsSub === "psyche" ? undefined : { display: "none" }}>
                        {PSY_TINTS.map((c) => (
                          <button
                            key={c.key}
                            className={`lyrAnim ${s.lyricsTint === c.key ? "on" : ""}`}
                            onClick={() => {
                              set("lyricsTint", c.key);
                              if (!playerRef.current?.isPlaying()) previewLine();
                            }}
                          >
                            <b>{c.label}</b>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {passTuner}
                  {s.lyricsSub === "objects" && transState !== "idle" && (
                    <div className="muted small">
                      {transState === "working"
                        ? "Перевожу строки…"
                        : transState === "login"
                          ? "Чтобы переводить строки, Claude в студии должен войти в твой аккаунт. "
                          : "Перевод не получился — попробую ещё раз при следующей правке. "}
                      {transState === "login" && (
                        <button className="link" onClick={() => fetch("/api/assistant/login", { method: "POST" })}>
                          Войти в Claude
                        </button>
                      )}
                    </div>
                  )}
                  {(OFF_PARTS[s.lyricsSub] ?? []).length > 0 && (
                    <>
                      <span className="label">Что оставить в кадре</span>
                      <div className="row wrap">
                        {OFF_PARTS[s.lyricsSub].map(([k, label]) => {
                          const off = s.lyricsOff ?? [];
                          return (
                            <Toggle
                              key={k}
                              on={!off.includes(k)}
                              onChange={(v) => set("lyricsOff", v ? off.filter((x) => x !== k) : [...off, k])}
                              text={label}
                            />
                          );
                        })}
                      </div>
                      <div className="hint">Подсвечено — есть в ролике. Нажми, чтобы убрать или вернуть.</div>
                    </>
                  )}
                  {/* у подстилей свой вид — общие настройки «Титров» им не нужны */}
                  {!s.lyricsSub && (
                  <>
                  <span className="label">Мокрое стекло</span>
                  <div className="lyrAnims">
                    {GLASS_LOOKS.map((g) => (
                      <button
                        key={g.v}
                        className={`lyrAnim ${s.lyricsGlass === g.v ? "on" : ""}`}
                        title={g.hint}
                        onClick={() => {
                          setS((p) => ({ ...p, ...g.preset }));
                          previewLine();
                        }}
                      >
                        <b>{g.label}</b>
                        <span>{g.hint}</span>
                      </button>
                    ))}
                  </div>
                  <div className="setting">
                    <span className="label">Фон</span>
                    <div className="ctl">
                      <Seg
                        value={s.lyricsBg}
                        options={[
                          ["white", "белый"],
                          ["black", "чёрный"],
                          ["flip", "меняется"],
                        ]}
                        onChange={(v) => {
                          set("lyricsBg", v);
                          previewLine();
                        }}
                      />
                    </div>
                  </div>
                  <div className="setting">
                    <span className="label">Слова</span>
                    <div className="ctl">
                      <Seg
                        value={s.lyricsPlace}
                        options={[
                          ["grow", "растут из центра"],
                          ["fixed", "на своих местах"],
                        ]}
                        onChange={(v) => {
                          set("lyricsPlace", v);
                          previewLine();
                        }}
                      />
                    </div>
                  </div>
                  <span className="label">Анимация слов</span>
                  <div className="lyrAnims">
                    {LYRIC_ANIMS.map((a) => (
                      <button
                        key={a.key}
                        className={`lyrAnim ${a.key === s.lyricsAnim ? "on" : ""}`}
                        title={a.hint}
                        onClick={() => {
                          set("lyricsAnim", a.key);
                          previewLine();
                        }}
                      >
                        <b>{a.label}</b>
                        <span>{a.hint}</span>
                      </button>
                    ))}
                  </div>
                  {s.lyricsAnim === "emerge" && (
                    <Slider
                      label="Размытие при выезде"
                      value={s.lyricsSmear}
                      min={0}
                      max={3}
                      step={0.1}
                      hint={(v) => (v === 0 ? "нет" : `${Math.round(v * 100)}%`)}
                      onChange={(v) => {
                        set("lyricsSmear", v);
                        if (!playerRef.current?.isPlaying()) previewLine();
                      }}
                    />
                  )}
                  <span className="label">Движение текста</span>
                  <div className="lyrAnims">
                    {LYRIC_MOVES.map((m) => (
                      <button
                        key={m.key}
                        className={`lyrAnim ${m.key === s.lyricsMove ? "on" : ""}`}
                        title={m.hint}
                        onClick={() => {
                          set("lyricsMove", m.key);
                          previewLine();
                        }}
                      >
                        <b>{m.label}</b>
                        <span>{m.hint}</span>
                      </button>
                    ))}
                  </div>
                  <div className="setting">
                    <span className="label">Эхо</span>
                    <div className="ctl">
                      <Seg
                        value={s.lyricsEcho}
                        options={[
                          [0, "нет"],
                          [0.6, "мягкое"],
                          [1, "как в примере"],
                        ]}
                        onChange={(v) => {
                          set("lyricsEcho", v);
                          previewLine();
                        }}
                      />
                    </div>
                  </div>
                  <div className="setting">
                    <span className="label">Стробоскоп</span>
                    <div className="ctl">
                      <Seg
                        value={s.lyricsStrobe}
                        options={[
                          [0, "нет"],
                          [0.07, "еле заметно"],
                          [0.14, "сильнее"],
                        ]}
                        onChange={(v) => {
                          set("lyricsStrobe", v);
                          playerRef.current?.play();
                        }}
                      />
                    </div>
                  </div>
                  </>
                  )}
                  <div className="setting">
                    <span className="label">Начало — из чёрного</span>
                    <div className="ctl">
                      <Seg
                        value={s.lyricsFadeIn}
                        options={[
                          [0, "нет"],
                          [0.5, "0,5 с"],
                          [1, "1 с"],
                          [2, "2 с"],
                        ]}
                        onChange={(v) => {
                          set("lyricsFadeIn", v);
                          playerRef.current?.seekTo(0);
                          playerRef.current?.play();
                        }}
                      />
                    </div>
                  </div>
                  <div className="setting">
                    <span className="label">Конец — в чёрный</span>
                    <div className="ctl">
                      <Seg
                        value={s.lyricsFadeOut}
                        options={[
                          [0, "нет"],
                          [0.5, "0,5 с"],
                          [1, "1 с"],
                          [2, "2 с"],
                        ]}
                        onChange={(v) => {
                          set("lyricsFadeOut", v);
                          playerRef.current?.seekTo(Math.max(0, Math.round((length - Math.max(v, 1) - 1) * FPS)));
                          playerRef.current?.play();
                        }}
                      />
                    </div>
                  </div>
                  {!s.lyricsSub && (
                  <>
                  <span className="label">Шрифт</span>
                  <div className="lyrFonts">
                    {LYRIC_FONTS.map((f) => (
                      <button key={f.key} className={`fontCard ${f.key === s.lyricsFont ? "on" : ""}`} onClick={() => set("lyricsFont", f.key)}>
                        <div
                          className="sample"
                          style={{
                            fontFamily: f.family,
                            fontWeight: f.weight,
                            fontStyle: f.italic ? "italic" : "normal",
                            textTransform: f.caps ? "uppercase" : "none",
                            letterSpacing: f.track ? `${f.track}em` : undefined,
                          }}
                        >
                          что мне делать
                        </div>
                        <div className="name">{f.label}</div>
                      </button>
                    ))}
                  </div>
                  </>
                  )}
                  <Slider label="Размер текста" value={s.lyricsSize} min={0.5} max={3} step={0.05} hint={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set("lyricsSize", v)} />
                  <div className="wordsPart">
                  <LyricsEditor
                    words={pieceWords}
                    edits={edits}
                    changed={pieceWords.some((w) => edits[w.k] !== undefined || layout.br?.[w.k] !== undefined || layout.end?.[w.k] !== undefined || layout.t?.[w.k] !== undefined || layout.slide?.[w.k] !== undefined || layout.kw?.[w.k] !== undefined)}
                    onEdit={editWord}
                    onReset={() => {
                      setLyricEdits((p) => ({ ...p, [editKey]: {} }));
                      setLayout((l) => ({ dir: l.dir, fx: l.fx, cam: l.cam })); // режиссура остаётся
                    }}
                    playerRef={playerRef}
                    focus={lyricFocus}
                    onKeyword={makeKeyword}
                  />
                  <span className="label">Текст песни</span>
                  <textarea
                    className="lyricsText"
                    rows={6}
                    placeholder="Вставь сюда слова песни (каждая строка с новой строки) — покажу именно их, без ошибок, и каждое слово встанет точно в голос. Пусто — распознаю сам."
                    value={s.lyricsText}
                    onChange={(e) => set("lyricsText", e.target.value)}
                  />
                  <div className="muted small">
                    {lyrics.status === "working"
                      ? lyrics.hint || "Слушаю вокал, исправляю ошибки и ставлю каждое слово точно в голос…"
                      : lyrics.status === "error"
                        ? `Не получилось: ${lyrics.error ?? ""}`
                        : lyrics.status === "ready"
                          ? !lyrics.words.length
                            ? s.lyricsText.trim()
                              ? "Голоса в треке не слышу, поэтому слова ставить некуда."
                              : "Слова не разобрал. Вставь текст песни в поле выше — поставлю его на голос."
                            : lyrics.rough
                              ? `Голос разобрать не получилось, поэтому расставил твой текст примерно, с первой строки (слов: ${lyrics.words.length}). Если отрывок не с начала песни — оставь в поле только его слова.`
                              : `Слов в треке: ${lyrics.words.length}`
                          : ""}
                  </div>
                  {!s.lyricsText.trim() && !TITRY_APP && (
                    <div className="muted small">
                      Без своего текста слова распознаю сам и прошу Claude исправить ошибки по смыслу — для этого он должен быть
                      подключён.{" "}
                      <button className="link" onClick={() => fetch("/api/assistant/login", { method: "POST" })}>
                        Войти в Claude
                      </button>
                    </div>
                  )}
                  </div>
                </div>
              )}

              <div className="setting">
                <span className="label">Форма кадра</span>
                <div className="ctl">
                  <Seg
                    value={s.format}
                    options={[
                      ["9:16", "Высокий"],
                      ["4:5", "4:5"],
                      ["1:1", "Квадрат"],
                      ["4:3", "4:3"],
                      ["16:9", "Широкий"],
                    ]}
                    onChange={pickFormat}
                  />
                </div>
              </div>
              <div className="setting">
                <span className="label">Отрывок трека</span>
                <button className="pieceLink" onClick={() => setTab("track")} title="Выбрать момент и длину на волне трека">
                  <span>
                    {fmtTime(start)} – {fmtTime(start + length)} · {length.toFixed(1)} с
                  </span>
                  <span className="muted">изменить →</span>
                </button>
              </div>
              <div className="setting">
                <span className="label">Как часто меняются клипы</span>
                <div className="ctl">
                  <Seg
                    value={s.cutEvery}
                    options={[
                      [1, "очень часто"],
                      [2, "часто"],
                      [4, "средне"],
                      [8, "редко"],
                    ]}
                    onChange={(v) => set("cutEvery", v)}
                  />
                </div>
              </div>
              <div className="setting">
                <span className="label">Цвет картинки</span>
                <div className="ctl">
                  <Seg
                    value={s.look}
                    options={[
                      ["normal", "как снято"],
                      ["contrast", "ярче"],
                      ["bw", "чёрно-белый"],
                      ["film", "старая плёнка"],
                      ["glow", "свечение"],
                      ["outline", "обводка"],
                      ["xerox", "ксерокс"],
                      ["ice", "холодный"],
                      ["cosmos", "космос"],
                      ["washed", "засвет"],
                      ["redglow", "красный ореол"],
                      ["cinema", "кино"],
                    ]}
                    onChange={(v) => set("look", v)}
                  />
                </div>
              </div>
              <div className="setting">
                <span className="label">Вступление с названием до дропа</span>
                <div className="ctl">
                  <Seg
                    value={s.introBeats}
                    options={[
                      [0, "без него"],
                      [8, "короткое"],
                      [16, "длинное"],
                    ]}
                    onChange={(v) => set("introBeats", v)}
                  />
                  {s.introBeats > 0 && (
                    <button className="toggle" onClick={() => setTextMenu(true)}>
                      Название и шрифт
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "fx" && (
            <div className="block">
              <h2>
                Эффекты <span className="count">включено {effectsOn} из {FX_TOTAL}</span>
              </h2>
              {FX_GROUPS.map((g) => {
                const tuned = g.items.filter((it) => s[it.key] && fxTune(it.key));
                return (
                  <section className="fxGroup" key={g.title}>
                    <div className="fxHead">
                      <span className="fxTitle">{g.title}</span>
                      <span className="fxHint">{g.hint}</span>
                    </div>
                    <div className="fxGrid">
                      {g.items.map((it) => (
                        <button
                          key={it.key}
                          className={`fxTile ${s[it.key] ? "on" : ""}`}
                          aria-pressed={s[it.key]}
                          onClick={() => set(it.key, !s[it.key])}
                        >
                          <span className="fxName">{it.label}</span>
                          <span className="fxSub">{it.hint}</span>
                        </button>
                      ))}
                    </div>
                    {tuned.map((it) => (
                      <div className="fxTune" key={it.key}>
                        <div className="fxTuneName">{it.label}</div>
                        {fxTune(it.key)}
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          )}

          {tab === "plate" && (
            <div className="block">
              <h2>Плеер</h2>
              <div className="switches">
                <Switch on={s.plate} onChange={(v) => set("plate", v)} label="Показывать плеер" hint="Обложка, название и волна сверху ролика, с дропа" />
              </div>
              {s.plate && (
                <>
                  <div className="plateInfo">
                    <button className="plateCover" onClick={() => coverInput.current?.click()} title={cover ? "Сменить обложку" : "Выбрать обложку"}>
                      {cover ? <img src={cover} alt="" /> : <span>+</span>}
                    </button>
                    <div className="plateFields">
                      <input
                        value={s.plateTitle}
                        aria-label="Название"
                        placeholder={s.introTitle || (track ? titleFromTrack(track.name) : "Название")}
                        maxLength={40}
                        onChange={(e) => set("plateTitle", e.target.value)}
                      />
                      <input value={s.plateArtist} aria-label="Автор" placeholder="Автор" maxLength={30} onChange={(e) => set("plateArtist", e.target.value)} />
                    </div>
                  </div>
                  <div className="setting">
                    <span className="label">Волна</span>
                    <div className="waveGrid">
                      {PLATE_WAVES.map((wv) => (
                        <button
                          key={wv.id}
                          className={`waveCard ${s.plateWave === wv.id ? "on" : ""}`}
                          aria-pressed={s.plateWave === wv.id}
                          onClick={() => {
                            set("plateWave", wv.id);
                            showPlate();
                          }}
                        >
                          <WavePreview id={wv.id} />
                          <span>{wv.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </aside>

        <section className="stage">
          <div className="stageBox">
            <div
              className="preview"
              onPointerDownCapture={onPreviewDown}
              style={{
                aspectRatio: `${w} / ${h}`,
                width: `min(100cqw, calc(100cqh * ${w / h}))`,
              }}
            >
              {canRender && dirOpen && dirLine && (
                <div className="dirDrag" onPointerDown={dragLine} title="Тяни — строка встанет, куда отпустишь">
                  <span>Тяни строку</span>
                </div>
              )}
              {canRender ? (
                <Player
                  ref={playerRef}
                  component={BeatVideo}
                  inputProps={previewProps}
                  durationInFrames={Math.max(1, Math.round(props.duration * FPS))}
                  compositionWidth={Math.round(w / 2)}
                  compositionHeight={Math.round(h / 2)}
                  fps={FPS}
                  controls
                  loop
                  spaceKeyToPlayOrPause={false} // пробел ловим сами на всё окно (см. выше), иначе сработает дважды
                  acknowledgeRemotionLicense
                  style={{ width: "100%", height: "100%" }}
                />
              ) : (
                <div className="placeholder">
                  <b>
                    {!track && !clips.length
                      ? "Начнём с трека"
                      : !track
                        ? "Добавь трек"
                        : !clips.length
                          ? "Добавь клипы"
                          : "Ищу биты…"}
                  </b>
                  <span>Здесь появится ролик. Файлы можно перетащить прямо в окно.</span>
                  {(!track || !clips.length) && (
                    <button className="primary" onClick={() => setTab(!track ? "track" : "clips")}>
                      {!track ? "Выбрать трек" : "Выбрать клипы"}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
          {kwOpen && kwWord && layout.kw?.[kwOpen] && (
            <KeywordPanel
              word={pieceWords.filter((w) => w.k === kwOpen).map((w) => edits[w.k] || w.w)[0]}
              kw={layout.kw[kwOpen]}
              onChange={(kw, replay) => {
                lastKw.current = kw;
                setKw(kwOpen, kw);
                showWord(kwOpen, replay);
              }}
              onRemove={() => {
                setKw(kwOpen, null);
                setKwOpen(null);
              }}
              onClose={() => setKwOpen(null)}
            />
          )}
          {dirOpen && dirLine && (
            <LinePanel
              words={dirLine.words.filter((w): w is typeof w & { k: string } => !!w.k).map((w) => ({ k: w.k, w: w.w }))}
              dir={layout.dir?.[dirOpen] ?? {}}
              onChange={(d, replay) => {
                setDir(dirOpen, d);
                if (replay) peek(dirLine.from - 0.25, stillOf(dirLine));
              }}
              onReset={() => {
                setDir(dirOpen, null);
                peek(dirLine.from - 0.25, stillOf(dirLine));
              }}
              onClose={() => openOnly(null)}
            />
          )}
          {fxItem && (
            <FxPanel
              fx={{ ...fxItem, t: fxItem.t }}
              onChange={(f, replay) => {
                setFx(fxItem.id, f);
                if (replay) peek(f.t - start - 0.4, f.t - start + f.d + 0.2);
              }}
              onRemove={() => {
                setFx(fxItem.id, null);
                openOnly(null);
              }}
              onClose={() => openOnly(null)}
            />
          )}
          {camItem && (
            <CamPanel
              cam={{ ...camItem, t: camItem.t - start }}
              onChange={(c) => {
                setCam(camItem.id, { ...c, t: camItem.t });
                playerRef.current?.pause();
                playerRef.current?.seekTo(Math.max(0, Math.round((camItem.t - start) * FPS)));
              }}
              onRemove={() => {
                setCam(camItem.id, null);
                openOnly(null);
              }}
              onClose={() => openOnly(null)}
            />
          )}
          {canRender && (
            <div className="chips">
              <span>{props.duration.toFixed(1)} с</span>
              {ratingMode ? (
                <span>9:16</span>
              ) : (
                <div className="fmts" role="group" aria-label="Формат видео">
                  {FORMATS.map(([f, hint]) => (
                    <button key={f} className={s.format === f ? "on" : ""} aria-pressed={s.format === f} title={hint} onClick={() => pickFormat(f)}>
                      <i style={{ aspectRatio: f.replace(":", " / "), [SIZES[f][0] > SIZES[f][1] ? "width" : "height"]: 13 }} />
                      {f}
                    </button>
                  ))}
                </div>
              )}
              <span>{resLabel}</span>
              <span>{ropts.fps} fps</span>
              {analysis && <span>{Math.round(analysis.bpm * s.tempo)} BPM</span>}
            </div>
          )}
          {error && <div className="error">{error}</div>}
        </section>

        <section className="timeline">
          {canRender && analysis ? (
            <Timeline
              p={props}
              analysis={analysis}
              clips={clips}
              playerRef={playerRef}
              onTab={setTab}
              onDrop={passMode ? markDrop : undefined}
              onDragDrop={passMode ? passTo : undefined}
              onCut={cutLyrics}
              onRetime={(ch) =>
                setLayout((l) => {
                  const t = { ...(l.t ?? {}) };
                  for (const c of ch) t[c.k] = { s: c.s + start, e: c.e + start };
                  return { ...l, t, br: freezeLines(l) };
                })
              }
              onKeyword={makeKeyword}
              onLineDir={openLine}
              onFxAdd={addFx}
              onFxOpen={(id) => {
                openOnly("fx", id);
                const f = layout.fx?.find((x) => x.id === id);
                if (f) peek(f.t - start - 0.4, f.t - start + f.d + 0.2);
              }}
              onFxMove={(id, t, d) => {
                const f = layout.fx?.find((x) => x.id === id);
                if (f) setFx(id, { ...f, t: t + start, d });
              }}
              onCamAdd={addCam}
              onCamOpen={(id) => {
                openOnly("cam", id);
                const c = layout.cam?.find((x) => x.id === id);
                playerRef.current?.pause();
                if (c) playerRef.current?.seekTo(Math.max(0, Math.round((c.t - start) * FPS)));
              }}
              onCamMove={(id, t) => {
                const c = layout.cam?.find((x) => x.id === id);
                if (c) setCam(id, { ...c, t: t + start });
              }}
              dirKeys={Object.keys(layout.dir ?? {})}
              openFx={fxOpen}
              openCam={camOpen}
              onSlide={(k) =>
                setLayout((l) => {
                  const slide = { ...(l.slide ?? {}) };
                  if (slide[k]) delete slide[k];
                  else slide[k] = true;
                  return { ...l, slide, br: freezeLines(l) };
                })
              }
              onLineEnd={(k, at) =>
                setLayout((l) => {
                  const end = { ...(l.end ?? {}) };
                  if (at === null) delete end[k];
                  else end[k] = at + start;
                  return { ...l, end };
                })
              }
              onLyric={(t) => {
                setTab("style");
                setView("words");
                setLyricFocus((f) => ({ t, n: (f?.n ?? 0) + 1 }));
              }}
            />
          ) : (
            <div className="tlEmpty">Тут появится раскладка ролика: клипы по битам и дорожка трека.</div>
          )}
        </section>
      </div>

      {textMenu && (
        <TextMenu
          s={s}
          set={set}
          trackTitle={track ? titleFromTrack(track.name) : ""}
          onClose={() => setTextMenu(false)}
        />
      )}

      {renderDialog && (
        <div className="modal" onClick={() => setRenderDialog(false)}>
          <div className="modalBox" onClick={(e) => e.stopPropagation()}>
            <h2>Экспорт</h2>
            <div className="sec">
              <div className="secHead" onClick={() => setVideoOpen((o) => !o)}>
                <span className="check">✓</span>
                <span>Видео</span>
                <span className="arrow">{videoOpen ? "▴" : "▾"}</span>
              </div>
              {videoOpen && (
                <>
                  <label className="field">
                    <span>Разрешение</span>
                    <select value={ropts.resolution} onChange={(e) => setRopts((o) => ({ ...o, resolution: +e.target.value as RenderOpts["resolution"] }))}>
                      <option value={720}>720P</option>
                      <option value={1080}>1080P</option>
                      <option value={1440}>2K</option>
                      <option value={2160}>4K</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Битрейт</span>
                    <select value={ropts.bitrateMode} onChange={(e) => setRopts((o) => ({ ...o, bitrateMode: e.target.value as RenderOpts["bitrateMode"] }))}>
                      <option value="auto">Рекомендуемый</option>
                      <option value="custom">Пользовательский</option>
                    </select>
                  </label>
                  {ropts.bitrateMode === "custom" && (
                    <div className="field">
                      <span />
                      <div className="kbps">
                        <input
                          type="number"
                          min={500}
                          max={200000}
                          step={500}
                          value={ropts.bitrateKbps}
                          onChange={(e) => setRopts((o) => ({ ...o, bitrateKbps: Math.max(0, +e.target.value || 0) }))}
                        />
                        <span className="muted">Kbps</span>
                      </div>
                    </div>
                  )}
                  <label className="field">
                    <span>Кодек</span>
                    <select value={ropts.codec} onChange={(e) => setRopts((o) => ({ ...o, codec: e.target.value as RenderOpts["codec"] }))}>
                      <option value="h265">HEVC</option>
                      <option value="h264">H.264</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Формат</span>
                    <select value="mp4" onChange={() => {}}>
                      <option value="mp4">mp4</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Частота кадров</span>
                    <select value={ropts.fps} onChange={(e) => setRopts((o) => ({ ...o, fps: +e.target.value as RenderOpts["fps"] }))}>
                      {[23.976, 24, 25, 29.97, 30, 50, 59.94, 60].map((f) => (
                        <option key={f} value={f}>
                          {f}fps
                        </option>
                      ))}
                    </select>
                  </label>
                  {ropts.bitrateMode === "custom" && ropts.bitrateKbps >= 500 && (
                    <div className="muted small">
                      Примерно {Math.max(1, Math.round((props.duration * ropts.bitrateKbps) / 8000))} МБ без звука
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="row">
              <button className="primary" disabled={ropts.bitrateMode === "custom" && ropts.bitrateKbps < 500} onClick={render}>
                Экспортировать
              </button>
              <button className="link" onClick={() => setRenderDialog(false)}>
                отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {wizard && (
        <Wizard
          ready={splash !== "on"}
          hasPrev={prevSaved || clips.length > 0 || !!track}
          trackName={track?.name ?? null}
          clipNames={clips.filter((c) => c.role !== "back").map((c) => c.name)}
          uploading={Object.keys(uploads).length > 0}
          coverUrl={cover}
          onCover={() => coverInput.current?.click()}
          plateTitle={s.plateTitle}
          plateArtist={s.plateArtist}
          plateDefault={s.introTitle.trim() || (track ? titleFromTrack(track.name) : "")}
          onPlate={(t, a) => setS((p) => ({ ...p, plateTitle: t, plateArtist: a }))}
          introTitle={s.introTitle}
          introSub={s.introSub}
          trackReady={!!track && !!analysis}
          lyricsStatus={lyrics.status}
          lyricsText={s.lyricsText}
          onLyricsText={(t) => setS((p) => ({ ...p, lyricsText: t }))}
          lyricsError={lyrics.error}
          lyricsHint={lyrics.hint}
          onRetryLyrics={() => setLyricsTry((n) => n + 1)}
          clipsReady={clips.filter(clipReady).length}
          smoothPct={smoothPct}
          onIntro={(t, sub) => setS((p) => ({ ...p, introTitle: t, introSub: sub }))}
          onBrowse={() => fileInput.current?.click()}
          dances={dances}
          hasDances={clips.some((c) => c.tiktok)}
          onDances={() => pickDances()}
          dancesCount={dancesCount}
          onDancesCount={changeDancesCount}
          onPick={startNewEdit}
          picsStatus={!autoSub ? "none" : autoBusy ? "working" : clips.length ? "ready" : autoErr ? "error" : "working"}
          onBuild={(st) => {
            setBuilding(true);
            setS((p) => ({ ...p, ...st.preset }));
            setTab("style");
          }}
          onRestorePrev={restorePrev}
          onClose={() => {
            setWizard(false);
            setBuilding(false);
          }}
        />
      )}

      {dragging && <div className="dropOverlay">Отпускай — загружу</div>}
    </div>
    </>
  );
};

// Меню «Текст и шрифты»: что написано в интро, каким шрифтом и как выглядит
const TextMenu: React.FC<{
  s: Settings;
  set: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  trackTitle: string;
  onClose: () => void;
}> = ({ s, set, trackTitle, onClose }) => {
  const title = s.introTitle.trim() || trackTitle || "CELESTIAL";
  const style: IntroStyle = {
    font: s.introFont,
    size: s.introSize,
    spacing: s.introSpacing,
    glow: s.introGlow,
    depth: s.introDepth,
    shake: s.introShake,
    shakeSpeed: s.introShakeSpeed,
    y: s.introY,
    caps: s.introCaps,
    bold: s.introBold,
  };
  const spec = fontByKey(s.introFont);
  return (
    <div className="modal" onClick={onClose}>
      <div className="modalBox wide" onClick={(e) => e.stopPropagation()}>
        <h2>Название и шрифт</h2>

        <div className="textPreview">
          <div className="stage">
            <IntroTitle t={5} len={9.4} beat={0.59} title={title} sub={s.introSub} width={320} height={320} style={style} />
          </div>
          <div className="muted small">Так выглядит название во вступлении (без плёнки и эффектов дропа).</div>
        </div>

        <div className="sec">
          <label className="field">
            <span>Название</span>
            <input
              className="text"
              placeholder={trackTitle ? `пусто — «${trackTitle}» из имени трека` : "что написать во вступлении"}
              maxLength={40}
              value={s.introTitle}
              onChange={(e) => set("introTitle", e.target.value)}
            />
          </label>
          <label className="field">
            <span>Подпись под ним</span>
            <input
              className="text"
              placeholder="например: song: celestial - kirxsha"
              maxLength={50}
              value={s.introSub}
              onChange={(e) => set("introSub", e.target.value)}
            />
          </label>
        </div>

        <div className="sec">
          <div className="secHead static">Шрифт</div>
          <div className="fontGrid">
            {TEXT_FONTS.map((f) => (
              <button key={f.key} className={`fontCard ${f.key === s.introFont ? "on" : ""}`} onClick={() => set("introFont", f.key)}>
                <div className="sample" style={f.pixel ? undefined : { fontFamily: f.family, fontWeight: f.weight, letterSpacing: `${f.track * 0.6}em` }}>
                  {f.pixel ? <PixelText title="CELESTIAL" cell={2} /> : "CELESTIAL"}
                </div>
                <div className="name">{f.label}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="sec">
          <div className="secHead static">Вид</div>
          <div className="sliders">
            <Slider label="Размер" value={s.introSize} min={0.5} max={1.6} step={0.05} hint={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set("introSize", v)} />
            <Slider label="Между буквами" value={s.introSpacing} min={0} max={2} step={0.05} hint={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set("introSpacing", v)} />
            <Slider label="Свечение" value={s.introGlow} min={0} max={2} step={0.05} hint={(v) => (v < 0.05 ? "нет" : `${Math.round(v * 100)}%`)} onChange={(v) => set("introGlow", v)} />
            <Slider label="Объём (3D)" value={s.introDepth} min={0} max={2} step={0.05} hint={(v) => (v < 0.05 ? "плоский" : `${Math.round(v * 100)}%`)} onChange={(v) => set("introDepth", v)} />
            <Slider label="Тряска букв" value={s.introShake} min={0} max={3} step={0.05} hint={(v) => (v < 0.05 ? "нет" : `${Math.round(v * 100)}%`)} onChange={(v) => set("introShake", v)} />
            <Slider label="Скорость тряски" value={s.introShakeSpeed} min={0.2} max={3} step={0.05} hint={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set("introShakeSpeed", v)} />
            <Slider label="Высота" value={s.introY} min={0.25} max={0.75} step={0.01} hint={(v) => (v < 0.4 ? "выше" : v > 0.5 ? "ниже" : "по центру")} onChange={(v) => set("introY", v)} />
          </div>
          {!spec.pixel && (
            <div className="row">
              <Toggle on={s.introCaps} onChange={(v) => set("introCaps", v)} text="ЗАГЛАВНЫЕ" />
              <Toggle on={s.introBold} onChange={(v) => set("introBold", v)} text="Жирнее" />
            </div>
          )}
          {spec.pixel && <div className="muted small">Пиксельный шрифт рисуется только заглавными буквами.</div>}
          <button
            className="link"
            onClick={() => {
              set("introSize", 1.2);
              set("introSpacing", 1);
              set("introGlow", 1);
              set("introDepth", 1);
              set("introShake", 1);
              set("introShakeSpeed", 1);
              set("introY", 0.5);
              set("introCaps", true);
              set("introBold", false);
            }}
          >
            сбросить вид
          </button>
        </div>

        <div className="sec">
          <div className="secHead static">Надпись поверх всего ролика</div>
          <label className="field">
            <span>Текст</span>
            <input className="text" placeholder="например: KIRXSHA — НОВЫЙ ТРЕК" value={s.title} onChange={(e) => set("title", e.target.value)} />
          </label>
          {s.title.trim() && (
            <>
              <label className="field">
                <span>Шрифт</span>
                <select value={s.titleFont} onChange={(e) => set("titleFont", e.target.value)}>
                  {TEXT_FONTS.filter((f) => !f.pixel).map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="sliders">
                <Slider label="Размер" value={s.titleSize} min={0.3} max={3} step={0.05} hint={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set("titleSize", v)} />
              </div>
            </>
          )}
        </div>

        <div className="row">
          <button className="primary" onClick={onClose}>
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};

// Миниатюра без обрезки: клик по ней отмечает, где лицо
const FaceThumb: React.FC<{ clip: Clip; onPick: (f: Box) => void }> = ({ clip, onPick }) => {
  const iw = clip.width || 9;
  const ih = clip.height || 16;
  const box = 72;
  const k = box / Math.max(iw, ih);
  const w = Math.round(iw * k);
  const h = Math.round(ih * k);
  const f = clip.face;
  return (
    <div className="thumbBox">
    <div
      className="thumb"
      style={{ width: w, height: h }}
      title="Кликни по лицу"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width;
        const py = (e.clientY - r.top) / r.height;
        // Примерный размер лица — четверть короткой стороны
        const side = 0.25 * Math.min(iw, ih);
        const fw = side / iw;
        const fh = side / ih;
        onPick({
          x: Math.max(0, Math.min(1 - fw, px - fw / 2)),
          y: Math.max(0, Math.min(1 - fh, py - fh / 2)),
          w: fw,
          h: fh,
        });
      }}
    >
      {clip.kind === "video" ? (
        <video src={`${clip.url}#t=0.5`} muted playsInline preload="auto" />
      ) : (
        <img src={clip.url} />
      )}
      {f && (
        <div
          className="faceMark"
          style={{
            left: `${f.x * 100}%`,
            top: `${f.y * 100}%`,
            width: `${f.w * 100}%`,
            height: `${f.h * 100}%`,
          }}
        />
      )}
    </div>
    </div>
  );
};

// «Подобрать танцы сами» — студия качает лучшие танцы с аккаунтов из dances.json
const DANCE_COUNTS = [2, 3, 4, 5, 6, 8];
const DancesButton: React.FC<{
  state: { status: string; text: string };
  has: boolean;
  onClick: () => void;
  count: number;
  onCount: (n: number) => void;
}> = ({ state, has, onClick, count, onCount }) => (
  <div className="dancesBtn">
    <span className="label">Сколько танцев добавить</span>
    <Seg value={count} options={DANCE_COUNTS.map((n) => [n, String(n)] as [number, string])} onChange={onCount} />
    <button className="ghost" disabled={state.status === "working"} onClick={onClick}>
      {state.status === "working" ? "Подбираю танцы…" : has ? "Другие танцы с TikTok" : "Подобрать танцы с TikTok сами"}
    </button>
    {state.text && <div className={`small ${state.status === "error" ? "error" : "muted"}`}>{state.text}</div>}
  </div>
);

const Drop: React.FC<{ text: string; onClick: () => void; compact?: boolean }> = ({ text, onClick, compact }) => (
  <div className={`drop ${compact ? "compact" : ""}`} onClick={onClick}>
    {text}
    {!compact && <div className="muted small">или нажми, чтобы выбрать</div>}
  </div>
);

// Эффекты по смыслу: когда срабатывают. Плитка — включить/выключить, ползунки появляются под группой
type BoolKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
const FX_GROUPS: { title: string; hint: string; items: { key: BoolKey; label: string; hint: string }[] }[] = [
  {
    title: "Когда меняется клип",
    hint: "срабатывают в момент смены",
    items: [
      { key: "strobe", label: "Вспышка света", hint: "кадр засвечивается" },
      { key: "flash", label: "Белый кадр", hint: "экран мигает белым" },
      { key: "punch", label: "Резкий наезд", hint: "камера рывком ближе" },
      { key: "glitch", label: "Помехи", hint: "рваные полосы, как сбой" },
      { key: "water", label: "Плывущий кадр", hint: "картинку «ведёт»" },
    ],
  },
  {
    title: "На каждый удар бита",
    hint: "в такт музыке",
    items: [
      { key: "zoom", label: "Толчок", hint: "кадр чуть приближается" },
      { key: "shake", label: "Дрожь", hint: "кадр трясётся" },
    ],
  },
  {
    title: "Весь ролик",
    hint: "работают постоянно",
    items: [
      { key: "sway", label: "Покачивание", hint: "камера будто в руках" },
      { key: "follow", label: "Камера за танцором", hint: "кадр едет за движением" },
      { key: "dust", label: "Пылинки", hint: "летают светлые точки" },
      { key: "edgeBlur", label: "Мягкие края", hint: "края кадра размыты" },
      { key: "halo", label: "Свет над головой", hint: "светлое кольцо над лицом" },
    ],
  },
];
const FX_TOTAL = FX_GROUPS.reduce((n, g) => n + g.items.length, 0);

// Маленький образец волны для выбора во вкладке «Плеер»
const WavePreview: React.FC<{ id: PlateWave }> = ({ id }) => {
  const H = [0.35, 0.6, 0.85, 0.7, 1, 0.8, 0.55, 0.75, 0.45, 0.3];
  const W = 72;
  const T = 30;
  const step = W / H.length;
  return (
    <svg viewBox={`0 0 ${W} ${T}`} width={W} height={T} aria-hidden>
      {id === "eq" &&
        H.map((v, i) => <rect key={i} x={i * step + 1.5} y={T / 2 - (v * T) / 2} width={step - 3} height={v * T} rx={(step - 3) / 2} fill="currentColor" />)}
      {id === "bars" && H.map((v, i) => <rect key={i} x={i * step + 1} y={T - v * T} width={step - 2} height={v * T} rx={1} fill="currentColor" />)}
      {id === "line" &&
        (() => {
          const pts = H.map((v, i) => `${(i / (H.length - 1)) * W},${T / 2 - (v * T) / 2.3}`);
          const bot = H.map((v, i) => `${(i / (H.length - 1)) * W},${T / 2 + (v * T) / 2.3}`).reverse();
          return (
            <>
              <polygon points={[...pts, ...bot].join(" ")} fill="currentColor" opacity={0.3} />
              <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
            </>
          );
        })()}
      {id === "dots" &&
        H.map((v, i) =>
          Array.from({ length: 5 }, (_, j) => (
            <circle
              key={`${i}-${j}`}
              cx={i * step + step / 2}
              cy={T - 3 - j * ((T - 6) / 4)}
              r={2}
              fill="currentColor"
              opacity={(j + 0.5) / 5 <= v || j === 0 ? 1 : 0.2}
            />
          )),
        )}
      {id === "track" &&
        [...H, ...H.slice(0, 6).reverse()].map((v, i, a) => (
          <rect key={i} x={i * (W / a.length) + 0.75} y={T / 2 - (v * T * 0.8) / 2} width={W / a.length - 1.5} height={v * T * 0.8} rx={1} fill="currentColor" opacity={i < a.length / 2 ? 1 : 0.35} />
        ))}
    </svg>
  );
};

const ICONS = {
  track: "M9 18V5l11-2v13M6 21a3 3 0 100-6 3 3 0 000 6zM17 19a3 3 0 100-6 3 3 0 000 6z",
  clips: "M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zM7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4",
  style: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  words: "M4 6h16M4 12h10M4 18h13",
  fx: "M13 2L4 14h7l-1 8 9-12h-7z",
  plate: "M4 6h16a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V7a1 1 0 011-1zM7 10v4M10 9v6M13 11v2M16 9.5v5",
  export: "M12 16V4M7 9l5-5 5 5M4 20h16",
  chat: "M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12zM9 11h.01M12.5 11h.01M16 11h.01",
};

const Icon: React.FC<{ d: string }> = ({ d }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

// Раскладка ролика внизу: клипы по битам и дорожка трека, ползунок едет вместе с видео,
// на дорожку можно нажать — ролик перемотается
const Timeline: React.FC<{
  p: BeatVideoProps;
  analysis: Analysis;
  clips: Clip[];
  playerRef: React.RefObject<PlayerRef | null>;
  onTab: (t: Tab) => void;
  onDrop?: (at: number, playing: boolean) => void; // «Дроп здесь», секунды трека
  onDragDrop?: (at: number) => void; // линию дропа можно тянуть
  onLyric: (t: number) => void;
  onCut: (plan: CutPlan) => void;
  onRetime: (ch: { k: string; s: number; e: number }[]) => void; // время — от начала ролика
  onLineEnd: (k: string, at: number | null) => void;
  onSlide: (k: string) => void; // Shift+клик по строке — вкл/выкл наезд снизу
  onKeyword: (k: string) => void; // тройной клик по строке — акцент на слове под курсором
  // режиссура (время — от начала ролика)
  onLineDir?: (k: string) => void; // двойной клик по строке — панель строки
  onFxAdd?: (kind: FxKind, t: number) => void;
  onFxOpen?: (id: string) => void;
  onFxMove?: (id: string, t: number, d: number) => void;
  onCamAdd?: (t: number) => void;
  onCamOpen?: (id: string) => void;
  onCamMove?: (id: string, t: number) => void;
  dirKeys?: string[]; // строки с режиссурой (ключ первого слова)
  openFx?: string | null;
  openCam?: string | null;
}> = ({ p, analysis, clips, playerRef, onTab, onDrop, onDragDrop, onLyric, onCut, onRetime, onLineEnd, onSlide, onKeyword, ...dir }) => {
  const taps = useRef<{ i: number; n: number; at: number }>({ i: -1, n: 0, at: 0 });
  const [frame, setFrame] = useState(0);
  // Ножницы: пока зажат ⌥ Option или ⌘ — нажатие на дорожку режет/склеивает строки текста
  const [mod, setMod] = useState(false);
  const [hoverX, setHoverX] = useState<number | null>(null);
  // Пальцем (айфон): вместо Alt/Shift/тройного клика — выбранный инструмент. «Листать» — дорожка
  // листается пальцем, касание перематывает; остальные — что делает касание строки.
  const [tool, setTool] = useState<"view" | "move" | "cut" | "slide" | "key" | "dir">(TOUCH ? "view" : "move");
  const [fxMenu, setFxMenu] = useState(false);
  // Масштаб дорожки: 0 — вся песня в ширину, иначе точек на секунду (на телефоне длинную песню не разглядеть)
  const [pps, setPps] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => setMod(e.altKey || e.metaKey);
    const off = () => setMod(false);
    window.addEventListener("keydown", on);
    window.addEventListener("keyup", on);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", on);
      window.removeEventListener("keyup", on);
      window.removeEventListener("blur", off);
    };
  }, []);
  const body = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const dur = Math.max(0.1, p.duration);
  const introLen = p.introLen ?? 0;
  const [dropDrag, setDropDrag] = useState<number | null>(null);
  const dropAt = dropDrag ?? (onDragDrop ? p.lyrics?.dropAt : undefined);
  const [marked, setMarked] = useState(0);
  useEffect(() => {
    if (!marked) return;
    const id = window.setTimeout(() => setMarked(0), 1200);
    return () => window.clearTimeout(id);
  }, [marked]);

  useEffect(() => {
    const pl = playerRef.current;
    if (!pl) return;
    const on = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    pl.addEventListener("frameupdate", on);
    return () => pl.removeEventListener("frameupdate", on);
  }, [playerRef]);

  const seek = (clientX: number) => {
    const r = body.current?.getBoundingClientRect();
    if (!r) return;
    const x = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    const last = Math.max(0, Math.round(dur * FPS) - 1);
    playerRef.current?.seekTo(Math.min(last, Math.round(x * dur * FPS)));
  };

  // Склейки: куски «рывка в бит» (sub) показываем одним блоком
  const blocks = useMemo(() => {
    const out: { start: number; end: number; src: string; kind: "video" | "image"; trim: number }[] = [];
    for (const g of p.segments) {
      if (g.sub && out.length) out[out.length - 1].end = g.end;
      else out.push({ start: g.start, end: g.end, src: g.src, kind: g.kind, trim: g.trim });
    }
    return out;
  }, [p.segments]);

  useEffect(() => {
    const draw = () => {
      const c = cv.current;
      if (!c) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 16000 / Math.max(1, c.clientWidth));
      const W = Math.max(1, Math.round(c.clientWidth * dpr));
      const H = Math.max(1, Math.round(c.clientHeight * dpr));
      c.width = W;
      c.height = H;
      const g = c.getContext("2d")!;
      const css = getComputedStyle(document.documentElement);
      const accent = css.getPropertyValue("--accent-hi").trim() || "#e8487a";
      const dim = css.getPropertyValue("--accent-lo").trim() || "#8c1239";
      const n = analysis.peaks.length;
      const bar = Math.max(2, Math.round(3 * dpr));
      for (let x = 0; x < W; x += bar) {
        const t0 = p.audioStart + (x / W) * dur;
        const t1 = p.audioStart + ((x + bar) / W) * dur;
        const i0 = Math.max(0, Math.floor((t0 / analysis.duration) * n));
        const i1 = Math.min(n, Math.max(i0 + 1, Math.ceil((t1 / analysis.duration) * n)));
        let m = 0;
        for (let i = i0; i < i1; i++) m = Math.max(m, analysis.peaks[i] ?? 0);
        const ph = Math.max(2, m * H * 0.92);
        g.fillStyle = x / W * dur < introLen ? dim : accent;
        g.fillRect(x, (H - ph) / 2, bar - dpr, ph);
      }
      g.fillStyle = `rgba(${css.getPropertyValue("--ink-rgb").trim() || "255, 255, 255"}, 0.6)`;
      for (const b of p.beats) g.fillRect(Math.round((b / dur) * W), 0, dpr, H * 0.18);
    };
    draw();
    window.addEventListener("resize", draw);
    // Цвет волны берётся из темы — перерисовываем при смене схемы
    const mo = new MutationObserver(draw);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      window.removeEventListener("resize", draw);
      mo.disconnect();
    };
  }, [analysis, p.audioStart, p.beats, introLen, dur, pps]);

  const bodyW = body.current?.clientWidth ?? 600;
  const step = [1, 2, 5, 10, 30, 60].find((x) => (x / dur) * bodyW >= 36) ?? 60;
  const ticks: number[] = [];
  for (let t = 0; t <= dur + 0.001; t += step) ticks.push(t);
  const t = Math.min(dur, frame / FPS);
  const pct = (x: number) => `${(x / dur) * 100}%`;
  const width = body.current?.clientWidth ?? 600;
  const xToT = (clientX: number) => {
    const r = body.current?.getBoundingClientRect();
    return r ? Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * dur : 0;
  };
  const scissors = !!p.lyrics && (mod || tool === "cut");
  const plan =
    scissors && hoverX !== null && p.lyrics ? planCut(p.lyrics.words, xToT(hoverX), (10 / width) * dur) : null;

  // ---- Перетаскивание строк и слов текста ----
  const lines = useMemo(() => (p.lyrics ? toLines(p.lyrics.words) : []), [p.lyrics]);
  type LyrDrag = { i: number; mode: "move" | "l" | "r" | "word"; k?: string; dt: number; moved: boolean; tip: string; tipAt: number };
  const [ld, setLd] = useState<LyrDrag | null>(null);
  const lyrDragging = useRef(false); // пока тянут строку — дорожка не перематывает
  // Строка с учётом того, что сейчас тянут
  const shown = (l: (typeof lines)[number], i: number) => {
    if (!ld || ld.i !== i || !ld.moved) return l;
    const dt = ld.dt;
    if (ld.mode === "move")
      return { ...l, from: l.from + dt, to: l.to + dt, words: l.words.map((w) => ({ ...w, s: w.s + dt, e: w.e + dt })) };
    if (ld.mode === "l") return { ...l, from: l.from + dt, words: l.words.map((w, j) => (j ? w : { ...w, s: w.s + dt })) };
    if (ld.mode === "r") return { ...l, to: l.to + dt };
    const words = l.words.map((w) => (w.k === ld.k ? { ...w, s: w.s + dt, e: w.e + dt } : w));
    return { ...l, words, from: Math.min(l.from, words[0].s - 0.03) };
  };
  const sec = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(2)} с`;
  const lyrDown = (e: React.PointerEvent, i: number, mode: LyrDrag["mode"], k?: string) => {
    if (e.altKey || e.metaKey || tool === "cut") return; // с ⌥/⌘ — ножницы, их ловит дорожка
    const l = lines[i];
    if (tool === "view") {
      // листаем: касание без сдвига пальца — перемотать и открыть слова этой строки
      e.stopPropagation();
      const x0 = e.clientX;
      const off = () => {
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", off);
      };
      const up = (ev: PointerEvent) => {
        off();
        if (Math.abs(ev.clientX - x0) > 8) return;
        seek(ev.clientX);
        onLyric(l.from + 0.05);
      };
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", off);
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    if (tool === "dir") {
      if (TOUCH) eatNextClick();
      if (l.words[0].k) dir.onLineDir?.(l.words[0].k);
      return;
    }
    // тройной клик по строке — акцент на слове, ближайшем к курсору
    const now = performance.now();
    const tp = taps.current;
    taps.current = tp.i === i && now - tp.at < TAP_GAP ? { i, n: tp.n + 1, at: now } : { i, n: 1, at: now };
    // двойной (а не тройной) клик — панель строки: ждём, не будет ли третьего
    if (taps.current.n === 2 && !e.shiftKey && mode === "move") {
      const at0 = taps.current.at;
      window.setTimeout(() => {
        if (taps.current.i === i && taps.current.n === 2 && taps.current.at === at0 && l.words[0].k) dir.onLineDir?.(l.words[0].k);
      }, TAP_GAP + 20);
    }
    if ((taps.current.n === 3 && !e.shiftKey) || tool === "key") {
      const at = xToT(e.clientX);
      const w = l.words.filter((x) => x.k).reduce((m, x) => (Math.abs(x.s - at) < Math.abs(m.s - at) ? x : m), l.words[0]);
      if (w.k) {
        if (TOUCH) eatNextClick();
        onKeyword(w.k);
      }
      return;
    }
    if (e.shiftKey || tool === "slide") {
      // Shift+клик — включить/выключить наезд снизу у этой строки и сразу показать стык
      if (l.words[0].k) onSlide(l.words[0].k);
      playerRef.current?.seekTo(Math.max(0, Math.round((l.from - 0.8) * FPS)));
      playerRef.current?.play();
      return;
    }
    const prev = lines[i - 1];
    const next = lines[i + 1];
    const first = l.words[0];
    const last = l.words[l.words.length - 1];
    const lo = prev ? prev.words[prev.words.length - 1].s + 0.05 : 0;
    const hi = next ? next.words[0].s - 0.05 : dur;
    const j = l.words.findIndex((w) => w.k === k);
    // Пределы сдвига: слова не перепрыгивают соседей, строка — соседние строки
    const [mn, mx] =
      mode === "move"
        ? [lo - first.s, hi - last.s]
        : mode === "l"
          ? [lo - first.s, (l.words[1]?.s ?? l.to) - 0.05 - first.s]
          : mode === "r"
            ? [last.s + 0.1 - l.to, (next ? next.from : dur) - l.to]
            : [
                (j > 0 ? l.words[j - 1].s + 0.03 : lo) - l.words[j].s,
                (j < l.words.length - 1 ? l.words[j + 1].s - 0.03 : hi) - l.words[j].s,
              ];
    const x0 = e.clientX;
    const tipAt0 = mode === "r" ? l.to : mode === "word" ? l.words[j].s : first.s;
    let cur: LyrDrag = { i, mode, k, dt: 0, moved: false, tip: "", tipAt: tipAt0 };
    lyrDragging.current = true;
    setLd(cur);
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      const moved = cur.moved || Math.abs(dx) > 3;
      const dt = Math.min(mx, Math.max(mn, (dx / width) * dur));
      const what = mode === "move" ? "строка" : mode === "l" ? "появится" : mode === "r" ? "погаснет" : `«${l.words[j].w}»`;
      cur = { ...cur, dt, moved, tip: `${what} ${sec(dt)}`, tipAt: tipAt0 + dt };
      setLd(cur);
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      lyrDragging.current = false;
      setLd(null);
      if (!cur.moved) {
        // просто нажал — перемотка, как раньше
        seek(ev.clientX);
        onLyric(l.from + 0.05);
        return;
      }
      const dt = cur.dt;
      const ok = (w: (typeof l.words)[number]): w is typeof w & { k: string } => !!w.k;
      if (mode === "move") {
        onRetime(l.words.filter(ok).map((w) => ({ k: w.k, s: w.s + dt, e: w.e + dt })));
        if (first.end !== undefined && first.k) onLineEnd(first.k, l.to + dt);
      } else if (mode === "l" && first.k) onRetime([{ k: first.k, s: first.s + dt, e: Math.max(first.e, first.s + dt + 0.05) }]);
      else if (mode === "r" && first.k) onLineEnd(first.k, l.to + dt);
      else if (mode === "word" && k) onRetime([{ k, s: l.words[j].s + dt, e: l.words[j].e + dt }]);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Во время проигрывания приближенная дорожка едет за бегунком
  useEffect(() => {
    const sc = scroller.current;
    if (!sc || !pps || lyrDragging.current) return;
    const x = (t / dur) * bodyW;
    if (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth - 24) sc.scrollLeft = x - sc.clientWidth * 0.25;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, pps]);

  const TOOLS: [typeof tool, string, string][] = [
    ["view", "Листать", "листай пальцем · нажми строку — её слова"],
    ["move", "Двигать", "тяни строку, её края или черточки слов"],
    ["cut", "Резать", "нажми между словами — разрезать, на разрез — склеить"],
    ["slide", "Наезд", "нажми строку — наедет снизу, ещё раз — убрать"],
    ["key", "Акцент", "нажми слово в строке — станет ключевым"],
    ["dir", "Строка", "нажми строку — её место, размер, наклон, порядок слов"],
  ];
  // ---- Эффекты и камера на дорожке ----
  const fxList = p.lyrics?.fx ?? [];
  const camList = [...(p.lyrics?.cam ?? [])].sort((a, b) => a.t - b.t);
  const [drag, setDrag] = useState<{ id: string; t: number; d: number } | null>(null);
  // тянуть блок эффекта (mode: move/l/r) или точку камеры; просто нажал — открыть панель
  const itemDown = (e: React.PointerEvent, kind: "fx" | "cam", id: string, t0: number, d0: number, mode: "move" | "l" | "r") => {
    e.stopPropagation();
    if (tool === "cut") return;
    if (TOUCH && tool === "view") {
      // листаем: касание без сдвига — открыть
      const x0 = e.clientX;
      const up = (ev: PointerEvent) => {
        window.removeEventListener("pointerup", up);
        if (Math.abs(ev.clientX - x0) > 8) return;
        eatNextClick();
        if (kind === "fx") dir.onFxOpen?.(id);
        else dir.onCamOpen?.(id);
      };
      window.addEventListener("pointerup", up);
      return;
    }
    e.preventDefault();
    const x0 = e.clientX;
    let cur = { id, t: t0, d: d0 };
    let moved = false;
    lyrDragging.current = true;
    const onMove = (ev: PointerEvent) => {
      const dt = ((ev.clientX - x0) / width) * dur;
      if (Math.abs(ev.clientX - x0) > 3) moved = true;
      if (!moved) return;
      if (mode === "move") cur = { id, t: Math.max(0, Math.min(dur - 0.05, t0 + dt)), d: d0 };
      else if (mode === "l") {
        const nt = Math.max(0, Math.min(t0 + d0 - 0.05, t0 + dt));
        cur = { id, t: nt, d: t0 + d0 - nt };
      } else cur = { id, t: t0, d: Math.max(0.05, Math.min(dur - t0, d0 + dt)) };
      setDrag(cur);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      lyrDragging.current = false;
      setDrag(null);
      if (TOUCH) eatNextClick();
      if (!moved) {
        if (kind === "fx") dir.onFxOpen?.(id);
        else dir.onCamOpen?.(id);
        return;
      }
      if (kind === "fx") dir.onFxMove?.(id, Math.round(cur.t * 100) / 100, Math.round(cur.d * 100) / 100);
      else dir.onCamMove?.(id, Math.round(cur.t * 100) / 100);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };
  const hint = TOUCH
    ? TOOLS.find((x) => x[0] === tool)![2]
    : p.lyrics
      ? `Тяни — сдвинуть · двойной клик — строка · ${ALT_KEY} + клик — разрезать · Shift + клик — наезд`
      : "Нажми на дорожку — ролик перемотается";

  return (
    <div className="tl">
      <div className="tlBar">
        <b>{fmtTime(t)}</b>
        <span className="muted"> / {fmtTime(dur)}</span>
        {onDrop && (
          <button
            className="toggle markDrop"
            title="Дроп встанет туда, где сейчас ползунок. Можно жать прямо во время игры"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              const pl = playerRef.current;
              onDrop(p.audioStart + (pl?.getCurrentFrame() ?? 0) / FPS, !!pl?.isPlaying());
              setMarked((n) => n + 1);
            }}
            onClick={(e) => {
              if (e.detail !== 0) return; // мышь уже сработала на нажатие
              const pl = playerRef.current;
              onDrop(p.audioStart + (pl?.getCurrentFrame() ?? 0) / FPS, !!pl?.isPlaying());
              setMarked((n) => n + 1);
            }}
          >
            {marked ? "✓ Поставил" : "Дроп здесь"}
          </button>
        )}
        <span className="tlHint">{hint}</span>
        {p.lyrics && dir.onFxAdd && (
          <span className="tlDir">
            <button className="ghost" onClick={() => setFxMenu((v) => !v)} title="Эффект там, где сейчас бегунок">
              + Эффект
            </button>
            <button className="ghost" onClick={() => dir.onCamAdd?.(t)} title="Точка камеры там, где сейчас бегунок: между точками кадр плавно едет">
              + Камера
            </button>
            {fxMenu && (
              <span className="tlFxMenu" onPointerDown={(e) => e.stopPropagation()}>
                {FX_KINDS.map((k) => (
                  <button
                    key={k.key}
                    title={k.hint}
                    onClick={() => {
                      setFxMenu(false);
                      dir.onFxAdd?.(k.key, t);
                    }}
                  >
                    {k.label}
                  </button>
                ))}
              </span>
            )}
          </span>
        )}
        <span className="tlZoom" role="group" aria-label="Масштаб дорожки">
          <button className="ghost" aria-label="Отдалить" disabled={!pps} onClick={() => setPps((v) => (v <= 12 ? 0 : Math.round(v / 2)))}>
            −
          </button>
          <button
            className="ghost"
            aria-label="Приблизить"
            disabled={pps >= 160}
            onClick={() => setPps((v) => (v ? v * 2 : Math.max(12, Math.round(((body.current?.clientWidth ?? 600) / dur) * 2))))}
          >
            +
          </button>
        </span>
      </div>
      {p.lyrics && TOUCH && (
        <div className="tlTools" role="group" aria-label="Что делает касание дорожки">
          {TOOLS.map(([k, label]) => (
            <button key={k} className={tool === k ? "on" : ""} aria-pressed={tool === k} onClick={() => setTool(k)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="tlScroll" ref={scroller}>
      <div
        className={`tlBody ${scissors ? "scissors" : ""} ${TOUCH && tool !== "view" ? "lock" : ""}`}
        ref={body}
        style={pps ? { width: `${Math.round(dur * pps)}px` } : undefined}
        onPointerDown={(e) => {
          if (p.lyrics && (e.altKey || e.metaKey || tool === "cut")) {
            const pl = planCut(p.lyrics.words, xToT(e.clientX), ((TOUCH ? 24 : 10) / width) * dur);
            if (pl) onCut(pl);
            return;
          }
          if (TOUCH) {
            // пальцем: перемотка по касанию, а не по каждому движению — иначе не полистать
            const x0 = e.clientX;
            const el = e.currentTarget;
            const off = () => {
              el.removeEventListener("pointerup", up);
              el.removeEventListener("pointercancel", off);
            };
            const up = (ev: PointerEvent) => {
              off();
              if (Math.abs(ev.clientX - x0) < 8) seek(ev.clientX);
            };
            el.addEventListener("pointerup", up);
            el.addEventListener("pointercancel", off);
            return;
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          seek(e.clientX);
        }}
        onPointerMove={(e) => {
          if (TOUCH) return;
          setHoverX(e.clientX);
          if (e.altKey !== mod && !e.metaKey) setMod(e.altKey);
          if (e.buttons === 1 && !scissors && !lyrDragging.current) seek(e.clientX);
        }}
        onPointerLeave={() => setHoverX(null)}
      >
        <div className="ruler">
          {ticks.map((x) => (
            <span key={x} style={{ left: pct(x) }}>
              {Math.floor(x / 60)}:{String(Math.round(x % 60)).padStart(2, "0")}
            </span>
          ))}
        </div>
        <div className="lane clipsLane">
          {introLen > 0 && (
            <div className="blk intro" style={{ left: 0, width: pct(introLen) }} onClick={() => onTab("style")}>
              <span>Вступление · {p.introTitle}</span>
            </div>
          )}
          {/* «Титры»: вместо клипов — строки текста там, где их поют. Строку можно тянуть
              (раньше/позже), края — когда появляется и гаснет, точки снизу — отдельные слова */}
          {lines.map((l0, i) => {
            const l = shown(l0, i);
            return (
              <div
                className={`blk intro lyrBlk ${ld?.i === i ? "drag" : ""} ${l0.words[0].slide ? "slideOn" : ""} ${l0.words[0].k && dir.dirKeys?.includes(l0.words[0].k) ? "dirOn" : ""}`}
                key={`l${i}`}
                title="Тяни — сдвинуть строку. Края — когда появляется и гаснет. Двойной клик — место, размер, порядок слов. Shift + клик — наезд снизу"
                style={{ left: pct(Math.max(0, l.from)), width: pct(Math.min(dur, l.to) - Math.max(0, l.from)) }}
                onPointerDown={(e) => lyrDown(e, i, "move")}
              >
                <span>
                  {l0.words[0].slide && <em className="slideMark" title="Наезжает снизу (Shift + клик — убрать)">↑</em>}
                  {l.words.map((w) => w.w).join(" ")}
                </span>
                <i className="lyrEdge l" onPointerDown={(e) => lyrDown(e, i, "l")} title="Тяни — когда строка появляется" />
                <i className="lyrEdge r" onPointerDown={(e) => lyrDown(e, i, "r")} title="Тяни — когда строка гаснет" />
                {l.words.map((w) =>
                  w.k ? (
                    <b
                      key={w.k}
                      className={`lyrTick ${ld?.k === w.k ? "on" : ""}`}
                      style={{ left: `${((w.s - l.from) / Math.max(0.01, l.to - l.from)) * 100}%` }}
                      title={`«${w.w}» — тяни, чтобы сдвинуть слово`}
                      onPointerDown={(e) => lyrDown(e, i, "word", w.k)}
                    />
                  ) : null,
                )}
              </div>
            );
          })}
          {blocks.map((b, i) => {
            const idx = clips.findIndex((c) => c.url === b.src);
            return (
              <div
                className="blk"
                key={i}
                style={{ left: pct(b.start), width: pct(Math.min(dur, b.end) - b.start) }}
                onClick={() => onTab("clips")}
              >
                {blocks.length <= 12 &&
                  (b.kind === "video" ? (
                    <video src={`${b.src}#t=${(b.trim + 0.4).toFixed(2)}`} muted playsInline preload="metadata" />
                  ) : (
                    <img src={b.src} />
                  ))}
                <span>{idx >= 0 ? idx + 1 : ""}</span>
              </div>
            );
          })}
        </div>
        {p.lyrics && dir.onFxAdd && (
          <>
            <div className="lane fxLane" title="Эффекты: «+ Эффект» сверху. Тяни блок, края — длина">
              {!fxList.length && <span className="laneHint">Эффекты — кнопка «+ Эффект»</span>}
              {fxList.map((f) => {
                const g = drag?.id === f.id ? drag : f;
                return (
                  <div
                    key={f.id}
                    className={`fxBlk fx-${f.kind} ${dir.openFx === f.id ? "on" : ""}`}
                    style={{ left: pct(Math.max(0, g.t)), width: pct(Math.max(0.05, Math.min(dur, g.t + g.d) - Math.max(0, g.t))) }}
                    onPointerDown={(e) => itemDown(e, "fx", f.id, f.t, f.d, "move")}
                    title={`${fxLabel(f.kind)} — нажми, чтобы настроить; тяни, чтобы сдвинуть`}
                  >
                    <span>{fxLabel(f.kind)}</span>
                    <i className="lyrEdge l" onPointerDown={(e) => itemDown(e, "fx", f.id, f.t, f.d, "l")} />
                    <i className="lyrEdge r" onPointerDown={(e) => itemDown(e, "fx", f.id, f.t, f.d, "r")} />
                  </div>
                );
              })}
            </div>
            <div className="lane camLane" title="Камера: «+ Камера» сверху. Между точками кадр плавно едет">
              {!camList.length && <span className="laneHint">Камера — кнопка «+ Камера»</span>}
              {camList.length > 1 && (
                <div
                  className="camPath"
                  style={{ left: pct(Math.max(0, camList[0].t)), width: pct(Math.min(dur, camList[camList.length - 1].t) - Math.max(0, camList[0].t)) }}
                />
              )}
              {camList.map((c) => {
                const ct = drag?.id === c.id ? drag.t : c.t;
                return (
                  <b
                    key={c.id}
                    className={`camKey ${dir.openCam === c.id ? "on" : ""}`}
                    style={{ left: pct(Math.max(0, Math.min(dur, ct))) }}
                    onPointerDown={(e) => itemDown(e, "cam", c.id, c.t, 0, "move")}
                    title={`Камера: ${Math.round(c.z * 100)}%${c.r ? `, поворот ${c.r}°` : ""} — нажми, чтобы настроить`}
                  />
                );
              })}
            </div>
          </>
        )}
        <div className="lane audioLane">
          <canvas ref={cv} />
        </div>
        {introLen > 0 && (
          <div className="dropMark" style={{ left: pct(introLen) }}>
            <span>дроп</span>
          </div>
        )}
        {onDragDrop && dropAt !== undefined && (
          <div className="dropMark" style={{ left: pct(dropAt) }}>
            <button
              className="grab"
              title="Потяни, чтобы сдвинуть дроп"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setDropDrag(dropAt);
              }}
              onPointerMove={(e) => {
                if (dropDrag === null) return;
                e.stopPropagation();
                const at = p.audioStart + xToT(e.clientX);
                setDropDrag(Math.min(dur, Math.max(0.6, sticky(analysis, at, dur * 0.006) - p.audioStart)));
              }}
              onPointerUp={() => {
                if (dropDrag !== null && Math.abs(dropDrag - (p.lyrics?.dropAt ?? 0)) > 0.001) onDragDrop(p.audioStart + dropDrag);
                setDropDrag(null);
              }}
              onPointerCancel={() => setDropDrag(null)}
            >
              ↔ дроп
            </button>
          </div>
        )}
        <div className="playhead" style={{ left: pct(t) }} />
        {ld && ld.moved && (
          <div className="lyrDragTip" style={{ left: pct(Math.max(0, Math.min(dur, ld.tipAt))) }}>
            <span>{ld.tip}</span>
          </div>
        )}
        {/* Ножницы: линия прилипает к промежутку между словами, где будет разрез */}
        {plan && (
          <div className={`cutMark ${plan.kind}`} style={{ left: pct(plan.at) }}>
            <span>
              {plan.kind === "cut" ? "✂" : "⇆ склеить"} {plan.left} | {plan.right}
            </span>
          </div>
        )}
      </div>
      </div>
    </div>
  );
};

function Seg<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  // Влезают все надписи в ряд боковой панели — один ряд; нет — столько рядов
  // (2, 3, …), сколько нужно, чтобы надписи не обрезались
  const longest = Math.max(...options.map(([, l]) => l.length));
  let cols = options.length;
  for (let rows = 2; (longest * 7 + 18) * cols > 320 && cols > 1; rows++) cols = Math.ceil(options.length / rows);
  return (
    <div className="seg" style={{ ["--segCols" as string]: cols }}>
      {options.map(([v, label]) => (
        <button key={String(v)} className={v === value ? "on" : ""} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

// Выключатель с пояснением; когда включён, под ним показываются свои ползунки
const Switch: React.FC<{
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  children?: React.ReactNode;
}> = ({ on, onChange, label, hint, children }) => (
  <div className={`switch ${on ? "on" : ""}`}>
    <button className="swHead" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span className="swText">
        <span className="swLabel">{label}</span>
        {hint && <span className="swHint">{hint}</span>}
      </span>
      <span className="swTrack">
        <span className="swKnob" />
      </span>
    </button>
    {on && children && <div className="swBody">{children}</div>}
  </div>
);

const Slider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  hint: (v: number) => string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, hint, onChange }) => (
  <label className="slider">
    <span className="sliderLabel">{label}</span>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ ["--fill" as string]: `${((value - min) / (max - min)) * 100}%` }}
      onChange={(e) => onChange(Number(e.target.value))}
    />
    <span className="sliderHint">{hint(value)}</span>
  </label>
);

const Toggle: React.FC<{ on: boolean; onChange: (v: boolean) => void; text: string }> = ({
  on,
  onChange,
  text,
}) => (
  <button className={`toggle ${on ? "on" : ""}`} onClick={() => onChange(!on)}>
    {text}
  </button>
);

