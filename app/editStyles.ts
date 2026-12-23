// Стили эдитов: что студия предлагает сделать на первом экране.
// Новый стиль = новая запись в EDIT_STYLES (+ строка в CLAUDE.md, раздел «! Стили эдитов»).
import type { Settings } from "./App";
import { APP_HIDDEN_SUBS, TITRY_APP } from "./flavor";

// UDIESTYLE — фонк-эдит как в примере (udie.music), точно в том виде, как мы его
// довели вместе: плёночное ч/б, склейка раз в такт, засвет с глянцем, зум-удар,
// рваные кадры, покачивание, искажение на склейках, частицы, слежка камеры,
// стыки по движению, рывок в бит, мягкое размытие краёв. Каждый клип один раз,
// ролик кончается на склейке. Здесь выписаны ВСЕ значения (и ползунки), чтобы
// нажатие всегда давало один и тот же результат, а не зависело от прошлых настроек.
// Не входят только то, что своё у каждого ролика: начало куска трека, ÷2/×2 темпа.
// Правила подбора кусков (не брать заход в кадр, плавный стык, кадр под танцора)
// работают всегда и от пресета не зависят.
export const UDIESTYLE: Omit<Settings, "formatOwn" | "start" | "tempo" | "title" | "introTitle" | "introSub" | "plateTitle" | "lyricsText" | "lyricsSize" | "lyricsFont" | "lyricsAnim" | "lyricsFadeIn" | "lyricsFadeOut" | "lyricsMove" | "lyricsEcho" | "lyricsStrobe" | "lyricsSmear" | "lyricsGlass" | "lyricsBg" | "lyricsPlace" | "lyricsSub" | "lyricsOff" | "lyricsTint" | "lyricsSwap" | "lyricsNod" | "lyricsOutro" | "lyricsOutroTitle" | "lyricsOutroSub" | "lyricsArt" | "lyricsGamma" | "rate"> = {
  format: "1:1",
  length: 0,
  cutEvery: 4,
  shuffle: 0,
  look: "film",
  titleSize: 0.55,
  flash: false,
  zoom: false,
  shake: false,
  strobe: true,
  punch: true,
  punchStrength: 1.3,
  glitch: true,
  sway: true,
  swayStrength: 1.65,
  swaySpeed: 1.3,
  swaySmooth: 0.7,
  tempoSync: true,
  bestMoment: true,
  outro: false,
  halo: false,
  water: true,
  distortMode: "steps",
  dust: true,
  follow: true,
  followStrength: 1,
  matchCuts: true,
  once: true,
  snap: 0.9,
  edgeBlur: true,
  introBeats: 16,
  introFont: "pixel",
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
  plate: true,
  plateArtist: "KIRXSHA",
  plateWave: "eq",
  mode: "edit",
};

// Титры — текст вокала появляется ровно тогда, когда его поют (как караоке).
// Студия сама распознаёт слова в треке; клипы не нужны. Пока белый фон, чёрный шрифт.
// Кусок трека выбирается как обычно (по дропу или кликом по волне).
export const TITRY: Partial<Settings> = {
  mode: "lyrics",
  format: "1:1",
  length: 0,
  introBeats: 0,
  plate: false,
};

// Подстили «Титров» — каждый по своему TikTok-референсу (media/substyles/N). Механика общая
// (трек → слова по времени), вид — свой: ролик подстиля рисует свой файл в remotion/.
// Новый подстиль = запись здесь (+ строка в CLAUDE.md) и ветка в BeatVideo по lyricsSub.
// «Психея» (@h1vjesus): ч/б коллаж из статуй (в примере синий — Кириллу не зашёл, синий остался цветом на выбор), буквы печатаются и плывут, цифры вместо букв,
// стопка повторов, последнее слово на весь экран (remotion/Psyche.tsx).
const PSYCHE: Partial<Settings> = {
  lyricsSub: "psyche",
  format: "16:9", // как в примере — всегда широкий кадр
  lyricsSize: 1, // размер подбирается сам под каждую строку; 220% от «Мокрого стекла» раздувал текст за край
  lyricsGlass: 0,
  lyricsEcho: 0,
  lyricsStrobe: 0,
  lyricsMove: "none",
  lyricsFadeIn: 0.5,
  lyricsFadeOut: 1,
  lyricsTint: "bw",
};

// Остальные подстили — у каждого формат как в его референсе и свои настройки затемнения.
// Общие настройки обычных «Титров» (эхо, стробоскоп, стекло, движение) им не нужны — выключаем.
const SUB_BASE: Partial<Settings> = { lyricsGlass: 0, lyricsEcho: 0, lyricsStrobe: 0, lyricsMove: "none", lyricsSize: 1 };
// «Панельки» (@pras18.09): спальные районы вечером, снег, тонкий белый текст лесенкой,
// последнее слово на весь экран (remotion/Panel.tsx)
const PANEL: Partial<Settings> = { ...SUB_BASE, lyricsSub: "panel", format: "4:3", lyricsFadeIn: 0.5, lyricsFadeOut: 1 };
// «Ностальгия» (@skymuslove): на каждую строку свой тёплый «домашний» кадр, буквы дышат (Nostalgia.tsx)
const NOSTALGIA: Partial<Settings> = { ...SUB_BASE, lyricsSub: "nostalgia", format: "4:3", lyricsFadeIn: 0.5, lyricsFadeOut: 1 };
// «Перевод» (@does.not.exist.x): тёмные ч/б фото вещей в такт, строка + перевод в [скобках] (Objects.tsx)
const OBJECTS: Partial<Settings> = { ...SUB_BASE, lyricsSub: "objects", format: "4:3", lyricsFadeIn: 1, lyricsFadeOut: 1 };
// «Печать» (@d1nz1k): белый фон, буквы печатаются в голос, рывки со смазом (Pechat.tsx)
const PECHAT: Partial<Settings> = { ...SUB_BASE, lyricsSub: "pechat", format: "1:1", lyricsFadeIn: 0, lyricsFadeOut: 0.5 };
// «Экран» (@s.o_.l): экран плеера в тёмной комнате, жирный блок слов (Ipod.tsx)
const IPOD: Partial<Settings> = { ...SUB_BASE, lyricsSub: "ipod", format: "9:16", lyricsFadeIn: 0.5, lyricsFadeOut: 1 };
// «Силуэт» (@belery_official): одно огромное рваное слово на весь кадр, чёрный/бумага/красный,
// сквозь буквы — тёмная фигура (своё видео/фото или две тени — Кирилл с другом) (Silhouette.tsx)
const SILHOUETTE: Partial<Settings> = { ...SUB_BASE, lyricsSub: "silhouette", format: "16:9", lyricsFadeIn: 0.3, lyricsFadeOut: 0.8 };

// Что студия просит скинуть для стиля (по порядку на экране)
export type Need = "track" | "videos" | "introText" | "plate" | "lyricsText" | "bgPics" | "cover";
// UDIESTYLE включает ещё и mode: "edit" — выбор любого стиля переключает вид ролика

export type EditStyle = {
  id: string;
  name: string;
  tagline: string; // коротко, что за стиль
  needs: Need[];
  preset: Partial<Settings>; // настройки, которые стиль включает
  subs?: EditStyle[]; // подстили: после выбора стиля мастер предлагает выбрать один из них
};

const ALL_TITRY_SUBS: EditStyle[] = [
  {
    id: "titry",
    name: "Обычные",
    tagline: "Белый фон, слова выезжают из центра",
    needs: ["track", "lyricsText"],
    preset: { ...TITRY, lyricsSub: "" },
  },
  {
    id: "psyche",
    name: "Психея",
    tagline: "Ч/б коллаж из статуй, буквы печатаются и плывут, цифры вместо букв",
    needs: ["track", "lyricsText", "bgPics"],
    preset: { ...TITRY, ...PSYCHE },
  },
  {
    id: "panel",
    name: "Панельки",
    tagline: "Панельки вечером, снег, тонкий текст лесенкой",
    needs: ["track", "lyricsText", "bgPics"],
    preset: { ...TITRY, ...PANEL },
  },
  {
    id: "nostalgia",
    name: "Ностальгия",
    tagline: "Свой тёплый домашний кадр на каждую строку, буквы дышат",
    needs: ["track", "lyricsText", "bgPics"],
    preset: { ...TITRY, ...NOSTALGIA },
  },
  {
    id: "objects",
    name: "Перевод",
    tagline: "Ч/б личные вещи в полутьме, строка и перевод в [скобках]",
    needs: ["track", "lyricsText", "bgPics"],
    preset: { ...TITRY, ...OBJECTS },
  },
  {
    id: "pechat",
    name: "Печать",
    tagline: "Белый фон, узкий шрифт, буквы печатаются в голос",
    needs: ["track", "lyricsText"],
    preset: { ...TITRY, ...PECHAT },
  },
  {
    id: "ipod",
    name: "Экран",
    tagline: "Экран плеера в темноте, жирные слова плотным блоком",
    needs: ["track", "lyricsText"],
    preset: { ...TITRY, ...IPOD },
  },
  {
    id: "silhouette",
    name: "Силуэт",
    tagline: "Одно огромное рваное слово на весь кадр, сквозь буквы — тёмная фигура",
    needs: ["track", "lyricsText", "bgPics"],
    preset: { ...TITRY, ...SILHOUETTE },
  },
  {
    id: "silhouette-pass",
    name: "Силуэт: проход",
    tagline: "То же, а перед дропом через кадр проходит огромная тень",
    needs: ["track", "lyricsText", "bgPics"],
    preset: { ...TITRY, ...SILHOUETTE, lyricsSub: "silhouette-pass" },
  },
];

// в приложении «Титры» — без подстилей, которым нужен Claude
export const TITRY_SUBS: EditStyle[] = TITRY_APP ? ALL_TITRY_SUBS.filter((s) => !APP_HIDDEN_SUBS.includes(s.id)) : ALL_TITRY_SUBS;

// «Оценка трека» (TikTok @spikerates): комментарий «оцени трек» → стеклянная карточка с обложкой,
// оценка скачет под музыку → на дропе фон-нарезка в бит и оценка вверх → короткий отзыв.
// Всегда 9:16, кусок трека ~7 с до дропа и ~7 с после. Клипы фона студия берёт сама (app/rating.ts).
export const RATING: Partial<Settings> = { mode: "rating", format: "9:16", length: 0, introBeats: 0, plate: false };

const ALL_STYLES: EditStyle[] = [
  {
    id: "udiestyle",
    name: "UDIESTYLE",
    tagline: "Фонк edit как у UdieNnx",
    needs: ["track", "videos", "introText", "plate"],
    preset: UDIESTYLE,
  },
  {
    id: "titry",
    name: "Титры",
    tagline: "Текст вокала появляется, когда его поют",
    needs: ["track", "lyricsText"],
    preset: TITRY,
    subs: TITRY_SUBS,
  },
  {
    id: "rating",
    name: "Оценка трека",
    tagline: "Карточка с оценкой: холодное ч/б, на дропе взрыв цвета",
    needs: ["track", "cover"],
    preset: RATING,
  },
];

// В приложении «Титры» — один стиль (мастер сразу спрашивает, какие титры делаем)
export const EDIT_STYLES: EditStyle[] = TITRY_APP ? ALL_STYLES.filter((s) => s.id === "titry") : ALL_STYLES;
