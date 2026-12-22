import React from "react";
import {
  AbsoluteFill,
  Img,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { LookFilter, LookOverlay, SvgLook, isSvgLook } from "./looks";
import { Audio, Video } from "@remotion/media";
import { Box, HeadTrack, fitMedia, headAt } from "./framing";
import { NowPlaying, PlateProps } from "./NowPlaying";
import { Track, trackAt } from "./follow";
import { IntroGlitch, IntroStyle, IntroTitle, introFlashAt, introFlashes } from "./Intro";
import { DEFAULT_INTRO_STYLE, fontByKey } from "./fonts";
import { LyricsProps, LyricsVideo, orderWords } from "./Lyrics";
import { Directed } from "./director";
import { PsycheVideo } from "./Psyche";
import { PanelVideo } from "./Panel";
import { NostalgiaVideo } from "./Nostalgia";
import { ObjectsVideo } from "./Objects";
import { PechatVideo } from "./Pechat";
import { SilhouettePassVideo, SilhouetteVideo } from "./Silhouette";
import { IpodVideo } from "./Ipod";
import { RatingProps, RatingVideo } from "./Rating";
import { AngelVideo } from "./Angel";
import {
  FilmOverlay,
  GlitchLines,
  GlossFlash,
  FloatingDust,
  EdgeBlur,
  Halo,
  SmallGlitches,
  TearFilter,
  DistortFilter,
  burnAt,
  easeIn,
  easeOut,
  filmBrightness,
  punchAt,
  swayAt,
  distortAt,
} from "./effects";

export const FPS = 30;
const FADE_IN = 1; // сек: плавное начало (картинка и звук)
const smoothStep = (p: number) => {
  const x = Math.min(1, Math.max(0, p));
  return x * x * (3 - 2 * x);
};

export type Segment = {
  src: string;
  kind: "video" | "image";
  start: number; // секунды от начала ролика
  end: number;
  trim: number; // с какой секунды клипа начинать
  loop?: boolean; // клип короче своего куска — крутим по кругу
  iw?: number; // исходный размер картинки/видео
  ih?: number;
  face?: Box | null; // где лицо (доли 0..1)
  luma?: number; // средняя яркость 0..1
  rate?: number; // скорость видео (подгонка под темп трека)
  head?: HeadTrack | null; // путь головы по клипу: кадр следует за ней, голова не теряется
  track?: Track | null; // где танцор в кадре клипа — для слежки камеры
  rawFace?: Box | null; // лицо, как отмечено на клипе (без сдвига к танцору) — для начала клипа в интро
  sub?: boolean; // продолжение предыдущего куска (рывок в бит), а не новая склейка
};

export type Look = "normal" | "contrast" | "bw" | "film" | SvgLook;

export type BeatVideoProps = {
  width: number;
  height: number;
  duration: number; // длина ролика, сек
  audioSrc: string | null;
  audioStart: number; // с какой секунды трека начинать
  segments: Segment[];
  beats: number[]; // доли относительно начала ролика, сек
  flash: boolean;
  zoom: boolean;
  shake: boolean;
  look: Look;
  title: string;
  titleSize?: number;
  lyrics?: LyricsProps | null; // стиль «Титры»: вместо клипов — текст вокала
  rating?: RatingProps | null; // стиль «Оценка трека»: карточка с обложкой и оценкой поверх нарезки
  // Эффекты фонк-эдита
  strobe?: boolean;
  punch?: boolean;
  punchStrength?: number;
  glitch?: boolean;
  sway?: boolean;
  swayStrength?: number;
  swaySpeed?: number;
  swaySmooth?: number;
  outroStart?: number | null; // когда обрыв в чёрное, сек
  halo?: boolean; // нимб над лицом
  distortMode?: "wave" | "steps"; // вид искажения: волны или ступени
  water?: boolean; // искажение на склейке (настройка называется water — для старых пресетов)
  dust?: boolean; // плавающие частицы
  follow?: boolean; // камера следит за танцором
  followStrength?: number;
  edgeBlur?: boolean; // лёгкое размытие по периметру
  introLen?: number; // длина интро перед дропом, сек (клипы начинаются после него)
  introBeat?: number; // длина бита, сек
  introTitle?: string; // название в интро
  introSub?: string; // подпись под названием в интро
  introStyle?: IntroStyle; // шрифт и вид названия (меню «Текст и шрифты»)
  titleFont?: string; // шрифт надписи поверх ролика
  plate?: PlateProps | null; // плеер с названием трека сверху (после интро)
  fps?: number; // частота кадров готового ролика (из окна «Рендер»); в предпросмотре 30
};

export const defaultProps: BeatVideoProps = {
  width: 1080,
  height: 1920,
  duration: 10,
  audioSrc: null,
  audioStart: 0,
  segments: [],
  beats: [],
  flash: true,
  zoom: true,
  shake: false,
  look: "contrast",
  title: "",
};

// Сколько секунд прошло с последней отметки (бита или склейки)
const sinceLast = (marks: number[], t: number) => {
  let last = -Infinity;
  for (const m of marks) {
    if (m > t) break;
    last = m;
  }
  return t - last;
};

// Свечение, контур, ксерокс, холодный — SVG-фильтры (remotion/looks.tsx)
const lookFilter: Record<Look, string> = {
  glow: "svg",
  outline: "svg",
  xerox: "svg",
  ice: "svg",
  cosmos: "svg",
  washed: "svg",
  redglow: "svg",
  cinema: "svg",
  normal: "none",
  contrast: "contrast(1.25) saturate(1.15) brightness(0.95)",
  bw: "grayscale(1) contrast(1.35)",
  // Как в примере: ч/б с серыми полутонами и мягкостью. Яркость
  // подбирается под каждую картинку отдельно (filmBrightness)
  film: "grayscale(1) contrast(1.3)",
};

const Media: React.FC<{ s: Segment; fit: "cover" | "fill" }> = ({ s, fit }) => {
  const { fps } = useVideoConfig();
  const style = { width: "100%", height: "100%" };
  return s.kind === "video" ? (
    <Video
      src={s.src}
      trimBefore={Math.round(s.trim * fps)}
      playbackRate={s.rate ?? 1}
      muted
      loop={s.loop}
      objectFit={fit}
      style={style}
    />
  ) : (
    <Img src={s.src} style={{ ...style, objectFit: fit }} />
  );
};

// Картинка закрывает весь кадр, обрезка идёт вокруг лица
const Framed: React.FC<{ segment: Segment; follow?: number }> = ({ segment: s, follow = 0 }) => {
  const { width: W, height: H, fps } = useVideoConfig();
  const frame = useCurrentFrame(); // внутри куска — с нуля
  if (!s.iw || !s.ih) return <Media s={s} fit="cover" />;
  // Есть путь головы — кадрируем по ней в каждый момент, иначе по одной отметке лица
  const tClipHead = s.trim + (frame / fps) * (s.rate ?? 1);
  const f = fitMedia(s.iw, s.ih, W, H, s.head ? headAt(s.head, tClipHead) : s.face);
  // Слежка: камера плывёт за танцором. Берём отклонение центра движения от
  // среднего, чуть увеличиваем кадр (запас на сдвиг) и слегка кренимся по ходу
  let cam = "";
  if (follow > 0 && s.kind === "video" && s.track) {
    const tClip = s.trim + (frame / fps) * (s.rate ?? 1);
    const tr = trackAt(s.track, tClip);
    const lim = 0.06 * follow;
    const clampTo = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    const dx = clampTo(-tr.dx * s.iw * f.scale * 0.55 * follow, W * lim);
    // Когда голова отслеживается, вертикальный дрейф камеры не нужен: он мог бы её вытолкнуть
    const dy = clampTo(-tr.dy * s.ih * f.scale * 0.45 * follow * (s.head ? 0.25 : 1), H * lim);
    const roll = clampTo(-tr.vx * 5 * follow, 2.5);
    const zoom = 1 + 0.12 * Math.min(1, follow);
    cam = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${roll.toFixed(2)}deg) scale(${zoom})`;
  }
  return (
    <AbsoluteFill style={{ overflow: "hidden", transform: cam || undefined }}>
      <div
        style={{
          position: "absolute",
          left: f.left,
          top: f.top,
          width: s.iw * f.scale,
          height: s.ih * f.scale,
        }}
      >
        <Media s={s} fit="fill" />
      </div>
    </AbsoluteFill>
  );
};

// Подстили «Титров» — у каждого свой ролик (lyricsSub → компонент), обычные титры — LyricsVideo
type SubVideo = React.FC<{ lyrics: LyricsProps; duration: number; audioSrc: string | null; audioStart: number; beats?: number[] }>;
const SUB_VIDEOS: Record<string, SubVideo> = {
  psyche: PsycheVideo,
  panel: PanelVideo,
  nostalgia: NostalgiaVideo,
  objects: ObjectsVideo,
  pechat: PechatVideo,
  ipod: IpodVideo,
  silhouette: SilhouetteVideo,
  "silhouette-pass": SilhouettePassVideo,
};

// Стиль «Титры» — отдельный ролик (текст вокала на фоне), остальные стили — эдит из клипов
export const BeatVideo: React.FC<BeatVideoProps> = (p) => {
  if (p.rating) {
    const V = p.rating.variant === "card" ? RatingVideo : AngelVideo;
    return <V r={p.rating} duration={p.duration} audioSrc={p.audioSrc} audioStart={p.audioStart} />;
  }
  if (!p.lyrics) return <EditVideo {...p} />;
  return <LyricsDirected {...p} lyrics={p.lyrics} />;
};

// «Титры» + режиссура руками: порядок слов, эффекты, камера, выключатели (director.tsx)
const LyricsDirected: React.FC<BeatVideoProps & { lyrics: LyricsProps }> = (p) => {
  const L = p.lyrics;
  const words = React.useMemo(() => orderWords(L.words, L.dirs), [L.words, L.dirs]);
  const lyrics = React.useMemo(() => ({ ...L, words }), [L, words]);
  const Sub = SUB_VIDEOS[L.sub ?? ""] ?? LyricsVideo;
  const el = <Sub lyrics={lyrics} duration={p.duration} audioSrc={p.audioSrc} audioStart={p.audioStart} beats={p.beats} />;
  if (!L.fx?.length && !L.cam?.length && !L.off?.length) return el;
  return (
    <Directed fx={L.fx} cam={L.cam} off={L.off} noRotate={(L.glass ?? 0) > 0 && !L.sub}>
      {el}
    </Directed>
  );
};

const EditVideo: React.FC<BeatVideoProps> = ({
  duration,
  audioSrc,
  audioStart,
  segments,
  beats,
  flash,
  zoom,
  shake,
  look,
  title,
  titleSize = 1,
  strobe = false,
  punch = false,
  punchStrength = 1,
  glitch = false,
  sway = false,
  swayStrength = 1,
  swaySpeed = 1,
  swaySmooth = 0.7,
  outroStart = null,
  halo = false,
  water = false,
  distortMode = "wave",
  dust = false,
  follow = false,
  followStrength = 1,
  edgeBlur = false,
  introLen = 0,
  introBeat = 0.6,
  introTitle = "",
  introSub = "",
  introStyle = DEFAULT_INTRO_STYLE,
  titleFont = "impact",
  plate = null,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  // Своё имя фильтра у каждого ролика: несколько роликов на одной странице не путают фильтры
  const lookId = "pes-look" + React.useId().replace(/[^a-zA-Z0-9]/g, "");

  const cutTimes = segments.filter((s) => !s.sub).map((s) => s.start);
  const sinceBeat = sinceLast(beats, t);
  const sinceCut = sinceLast(cutTimes, t);

  // Склейки для засвета: все начала кусков, кроме самого начала ролика,
  // плюс обрыв в чёрное
  const burnCuts = [
    ...cutTimes.filter((c) => c > 0.05),
    ...(outroStart != null ? [outroStart] : []),
  ];
  const burn = strobe ? burnAt(t, burnCuts) : { white: 0, bright: 1, tear: 0, d: 99, n: 0 };
  const introActive = introLen > 0 && t < introLen;
  const introFlash = introLen > 0 ? introFlashAt(t, introLen, introBeat) : 0;
  // Искажение срабатывает и на вспышках интро, как на склейках
  const waterCuts = introLen > 0 ? [...burnCuts, ...introFlashes(introLen, introBeat).map((f) => f.t)] : burnCuts;
  const waterEnv = water ? distortAt(t, waterCuts) : 0;
  // С искажением рваные полосы слабее, иначе на стыке получается каша
  const tear = (glitch || strobe ? burn.tear : 0) * (water ? 0.45 : 1);

  // Зум в бит: мягкий толчок с плавным возвратом
  const beatScale = zoom ? 1 + 0.05 * (1 - easeOut(sinceBeat / 0.32, 3)) : 1;
  const p = punch ? punchAt(sinceCut, width, punchStrength) : { scale: 1, blur: 0 };
  // Искажение тянет края внутрь — чуть увеличиваем, чтобы не мелькал чёрный край
  const scale = beatScale * p.scale * (1 + 0.045 * waterEnv);

  // Тряска: плавное раскачивание, затухающее после бита (без дёрганья по кадрам).
  // Во вступлении не трясёт — начинается с дропа
  const shakeAmount = shake && !introActive ? width * 0.01 * (1 - easeOut(sinceBeat / 0.3, 2)) : 0;
  const sw = sway
    ? swayAt(t, width, { strength: swayStrength, speed: swaySpeed, smooth: swaySmooth })
    : { dx: 0, dy: 0, rot: 0, scale: 1 };
  const dx = Math.sin(t * 38) * shakeAmount + sw.dx;
  const dy = Math.cos(t * 31) * shakeAmount * 0.6 + sw.dy;

  // Вспышка: мягко гаснет за четверть секунды
  const flashOpacity = flash && t > 0.05 ? 0.6 * (1 - easeOut(sinceCut / 0.25, 3)) : 0;

  const titleOpacity = interpolate(
    t,
    [0, 0.3, Math.max(0.6, duration - 0.4), duration],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const inOutro = outroStart != null && t >= outroStart;
  const curIdx = Math.max(0, segments.filter((s) => s.start <= t + 1e-6).length - 1);
  // Движение и искажение — на всё (картинка, плеер, надписи)
  const filters = [
    waterEnv > 0.02 ? "url(#pes-water)" : "",
    tear > 0.12 ? "url(#pes-tear)" : "",
    burn.bright > 1.01 ? `brightness(${burn.bright.toFixed(2)})` : "",
    p.blur > 0.1 ? `blur(${p.blur.toFixed(1)}px)` : "",
  ]
    .filter(Boolean)
    .join(" ");
  // Цвет картинки — только на клипы: плеер и надписи остаются чистыми
  const lookCss = [
    lookFilter[look] === "svg" ? `url(#${lookId})` : lookFilter[look] === "none" ? "" : lookFilter[look],
    look === "film" ? `blur(${(width * 0.0012).toFixed(1)}px)` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const layers = segments.map((s, i) => {
    const from = Math.round(s.start * fps);
    const len = Math.max(1, Math.round(s.end * fps) - from);
    const filmStyle = look === "film" ? { filter: `brightness(${filmBrightness(s.luma).toFixed(2)})` } : undefined;
    return (
      <Sequence key={i} name={`Клип ${i + 1}`} from={from} durationInFrames={len} premountFor={fps}>
        <AbsoluteFill style={filmStyle}>
          <Framed segment={s} follow={follow ? followStrength : 0} />
        </AbsoluteFill>
      </Sequence>
    );
  });

  // Нимб: по найденному лицу текущего куска
  // Куда смотрят частицы: центр найденного лица текущего куска, иначе центр кадра
  let focus = { x: width / 2, y: height * 0.45 };
  const fcur = segments[curIdx];
  if (fcur && fcur.iw && fcur.ih && fcur.face && fcur.face.w < 0.95) {
    const ff = fitMedia(fcur.iw, fcur.ih, width, height, fcur.face);
    focus = {
      x: ff.left + (fcur.face.x + fcur.face.w / 2) * fcur.iw * ff.scale,
      y: ff.top + (fcur.face.y + fcur.face.h) * fcur.ih * ff.scale, // у шеи/груди, а не по лбу
    };
  }
  let haloEl: React.ReactNode = null;
  const cur = segments[curIdx];
  if (halo && cur && cur.iw && cur.ih && cur.face && cur.face.w < 0.95) {
    const f = fitMedia(cur.iw, cur.ih, width, height, cur.face);
    const hx = f.left + (cur.face.x + cur.face.w / 2) * cur.iw * f.scale;
    const hy = f.top + (cur.face.y + cur.face.h * 0.35) * cur.ih * f.scale;
    const hr = Math.max(cur.face.w * cur.iw * f.scale * 1.6, width * 0.14);
    haloEl = <Halo cx={hx} cy={hy} r={hr} pulse={1 - easeOut(sinceBeat / 0.3, 2)} />;
  }

  // Центр частиц: в интро — центр кадра, после дропа плавно переезжает к танцору
  const dustBlend = introLen > 0 ? 1 - easeOut((t - introLen) / 0.5, 2) : 0;
  const dustCx = (width / 2) * dustBlend + ((focus.x + width / 2) / 2) * (1 - dustBlend);
  const dustCy = (height / 2) * dustBlend + ((focus.y + height / 2) / 2) * (1 - dustBlend);

  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <TearFilter id="pes-tear" amount={tear} />
      <DistortFilter id="pes-water" env={waterEnv} t={t} mode={distortMode} />
      {isSvgLook(look) && <LookFilter id={lookId} look={look} pulse={introActive ? 0 : 1 - easeOut(sinceBeat / 0.3, 2)} t={t} />}
      <AbsoluteFill
        style={{
          transform: `translate(${dx}px, ${dy}px) rotate(${sw.rot}deg) scale(${scale * sw.scale})`,
          filter: filters || undefined,
        }}
      >
        <AbsoluteFill style={{ filter: lookCss || undefined }}>
          {layers}
          {haloEl}
          <LookOverlay look={look} t={t} />
        </AbsoluteFill>
        {/* Плеер живёт внутри картинки: на него действуют все эффекты ролика (плёнка, искажение, засвет, зум, качка, глитч) */}
        {plate && <NowPlaying plate={plate} pulse={1 - easeOut(sinceBeat / 0.25, 3)} cam={scale * sw.scale} />}
        {/* Перед дропом проступает НАЧАЛО первого клипа: медленно, из темноты и размытия, с наездом.
            На бите — резкий переход к самому танцу (дроп со вспышкой) */}
        {introLen > 0 && segments[0] && (
          <AbsoluteFill
            style={{
              ...(() => {
                const span = 3 * introBeat;
                const p = Math.min(1, Math.max(0, (t - (introLen - span)) / span));
                const e = p * p * (3 - 2 * p);
                return {
                  opacity: t >= introLen - span && t < introLen ? 0.92 * e : 0,
                  filter: `${lookCss} blur(${(width * 0.02 * (1 - e) + width * 0.002).toFixed(1)}px) brightness(${(0.45 + 0.55 * e).toFixed(2)})`,
                  transform: `scale(${(1 + 0.08 * p).toFixed(4)})`,
                };
              })(),
            }}
          >
            <Sequence
              from={Math.round((introLen - 3 * introBeat) * fps)}
              durationInFrames={Math.max(1, Math.round(3 * introBeat * fps))}
              premountFor={fps}
            >
              <Framed
                segment={{
                  ...segments[0],
                  trim: 0.3,
                  rate: 0.8,
                  loop: false,
                  face: segments[0].rawFace ?? segments[0].face,
                }}
                follow={0}
              />
            </Sequence>
          </AbsoluteFill>
        )}
        {introLen > 0 && <IntroTitle t={t} len={introLen} beat={introBeat} title={introTitle} sub={introSub} width={width} height={height} style={introStyle} />}
        {(dust || introActive) && !inOutro && (
          <FloatingDust
            t={t}
            cx={dustCx}
            cy={dustCy}
            count={introLen > 0 && t < introLen + 1 ? 46 : 24}
            drop={introLen > 0 ? { at: introLen, beat: introBeat } : undefined}
          />
        )}
        {/* вспышка внутри картинки: вода искажает её и уносит */}
        <GlossFlash
        intensity={Math.max(burn.white, flashOpacity)}
        d={burn.white >= flashOpacity ? burn.d : sinceCut}
        n={burn.n}
      />
        {glitch && !inOutro && <SmallGlitches cuts={burnCuts} />}
        {introFlash > 0.01 && (
          <AbsoluteFill style={{ background: "white", opacity: introFlash, mixBlendMode: "difference" }} />
        )}
        {introLen > 0 && <IntroGlitch t={t} len={introLen} beat={introBeat} width={width} height={height} title={introTitle} sub={introSub} style={introStyle} />}
        {title ? (
          <AbsoluteFill
            style={{
              justifyContent: "center",
              alignItems: "center",
              opacity: titleOpacity,
              padding: width * 0.06,
            }}
          >
            <div
              style={{
                fontFamily: fontByKey(titleFont).family,
                fontSize: width * 0.11 * titleSize,
                lineHeight: 1,
                textAlign: "center",
                textTransform: "uppercase",
                color: "white",
                letterSpacing: width * 0.004,
                textShadow: `0 0 ${width * 0.03}px rgba(0,0,0,0.9)`,
              }}
            >
              {title}
            </div>
          </AbsoluteFill>
        ) : null}
      </AbsoluteFill>

      {inOutro && <AbsoluteFill style={{ background: "black" }} />}

      {look === "film" && <FilmOverlay />}

      {glitch && !inOutro && <GlitchLines boost={tear > 0.5} />}

      {/* Размытие краёв — поверх всего (и поверх растра плёнки), чтобы было видно */}
      {edgeBlur && <EdgeBlur width={width} height={height} />}



      {/* Плавное начало и конец: из чёрного и в чёрное */}
      {(() => {
        const fo = Math.min(1.2, duration * 0.3);
        const op = Math.max(1 - smoothStep(t / FADE_IN), smoothStep((t - (duration - fo)) / fo));
        return op > 0.003 ? <AbsoluteFill style={{ background: "black", opacity: op }} /> : null;
      })()}

      {audioSrc ? (
        <Audio
          src={audioSrc}
          trimBefore={Math.round(audioStart * fps)}
          volume={(f) => {
            const fo = Math.min(1.2, duration * 0.3);
            return smoothStep(f / (FADE_IN * fps)) * (1 - smoothStep((f - (duration - fo) * fps) / (fo * fps)));
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};
