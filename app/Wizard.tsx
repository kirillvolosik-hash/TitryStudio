import React, { useEffect, useRef, useState } from "react";
import { EDIT_STYLES, EditStyle, Need } from "./editStyles";
import { TITRY_APP } from "./flavor";

// Первый экран студии: какой эдит делаем → что скинуть → сборка → предпросмотр.
// Шаги плавно сменяют друг друга; сама студия ждёт под ним.

type Props = {
  ready: boolean; // заставка уже открылась: можно показывать первый экран
  hasPrev: boolean; // есть прошлый эдит, к которому можно вернуться
  trackName: string | null;
  clipNames: string[];
  uploading: boolean;
  coverUrl: string | null;
  onCover: () => void;
  plateTitle: string;
  plateArtist: string;
  plateDefault: string; // что будет в плеере, если название не заполнено
  onPlate: (title: string, artist: string) => void;
  introTitle: string;
  introSub: string;
  trackReady: boolean; // биты найдены
  lyricsStatus: "idle" | "working" | "ready" | "error"; // распознавание текста (стиль «Титры»)
  picsStatus: "none" | "working" | "ready" | "error"; // картинки для фона, которые студия ищет сама («Психея»)
  lyricsError?: string;
  lyricsHint?: string;
  onRetryLyrics?: () => void; // «Попробовать ещё раз», если распознать не получилось // что сейчас делает распознавание (скачивает модели, отделяет голос…)
  clipsReady: number; // сколько клипов уже разобрано
  smoothPct: number; // достройка кадров, 0..1
  onIntro: (title: string, sub: string) => void;
  lyricsText: string;
  onLyricsText: (t: string) => void;
  onBrowse: () => void;
  dances: { status: "idle" | "working" | "ready" | "error"; text: string }; // танцы, которые студия качает сама
  hasDances: boolean;
  onDances: () => void;
  dancesCount: number; // сколько танцев добавлять
  onDancesCount: (n: number) => void;
  onPick: (st: EditStyle) => void; // выбрали стиль: начинаем новый эдит
  onBuild: (st: EditStyle) => void; // всё скинуто: включаем стиль
  onRestorePrev: () => void;
  onClose: () => void;
};

const STEPS = ["Стиль", "Материалы", "Сборка"];

const Check: React.FC = () => (
  <svg className="wzTick" viewBox="0 0 20 20" aria-hidden>
    <path d="M4.5 10.5l3.6 3.6 7.4-8" />
  </svg>
);

const Row: React.FC<{ state: "todo" | "busy" | "done"; title: string; hint?: string; children?: React.ReactNode }> = ({
  state,
  title,
  hint,
  children,
}) => (
  <div className={`wzRow ${state}`}>
    <span className="wzMark">{state === "done" ? <Check /> : state === "busy" ? <i className="wzSpin" /> : <i className="wzDot" />}</span>
    <div className="wzRowBody">
      <div className="wzRowTitle">{title}</div>
      {hint && <div className="wzRowHint">{hint}</div>}
      {children}
    </div>
  </div>
);

const Bar: React.FC<{ value: number }> = ({ value }) => (
  <div className="wzBar">
    <i style={{ transform: `scaleX(${Math.max(0.02, Math.min(1, value))})` }} />
  </div>
);

export const Wizard: React.FC<Props> = (p) => {
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<"in" | "out">("in");
  const [closing, setClosing] = useState(false);
  const [style, setStyle] = useState<EditStyle | null>(null);
  // стиль с подстилями — показываем их выбор; если стиль один (приложение «Титры») — сразу его подстили
  const only = EDIT_STYLES.length === 1 && EDIT_STYLES[0].subs?.length ? EDIT_STYLES[0] : null;
  const [group, setGroup] = useState<EditStyle | null>(only);
  const [slow, setSlow] = useState(false);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const go = (next: number, fn?: () => void) => {
    if (phase === "out") return;
    setPhase("out");
    later(() => {
      fn?.();
      setStep(next);
      setPhase("in");
    }, 260);
  };
  const leave = (after: () => void) => {
    setClosing(true);
    later(after, 620);
  };

  const pick = (st: EditStyle) => {
    if (st.subs?.length) {
      go(0, () => setGroup(st));
      return;
    }
    p.onPick(st);
    go(1, () => setStyle(st));
  };
  // «Титры · Психея» — название подстиля вместе со стилем
  const styleName = style && group?.subs?.includes(style) ? `${group.name} · ${style.name}` : style?.name;

  const needs: Need[] = style?.needs ?? [];
  const haveTrack = !!p.trackName;
  const haveClips = p.clipNames.length > 0;
  const ownFigure = !!style?.preset.lyricsSub?.startsWith("silhouette"); // «Силуэт»: свои файлы — это фигура, фон студия подбирает сама
  const dancesBusy = p.dances.status === "working";
  const ready = (!needs.includes("track") || haveTrack) && (!needs.includes("videos") || haveClips) && !p.uploading && !dancesBusy;

  const build = () => {
    if (!style) return;
    p.onBuild(style);
    go(2);
  };

  // Сборка: ждём разбор трека и клипов, потом показываем предпросмотр
  const total = p.clipNames.length;
  const wantClips = !!style?.needs.includes("videos");
  const wantLyrics = style?.preset.mode === "lyrics";
  const lyricsDone = p.lyricsStatus === "ready" || p.lyricsStatus === "error";
  const wantPics = !!style?.needs.includes("bgPics");
  const picsDone = p.picsStatus === "ready" || p.picsStatus === "error" || p.picsStatus === "none";
  // в приложении «Титры» без слов ролика нет — при ошибке не закрываемся, а предлагаем повторить
  const lyricsFailed = TITRY_APP && wantLyrics && p.lyricsStatus === "error";
  const analysed = p.trackReady && (!wantClips || p.clipsReady >= total) && (!wantLyrics || lyricsDone) && (!wantPics || picsDone) && !lyricsFailed;
  useEffect(() => {
    if (step !== 2) return;
    setSlow(false);
    const t = window.setTimeout(() => setSlow(true), 90000);
    return () => clearTimeout(t);
  }, [step]);
  useEffect(() => {
    if (step !== 2 || !analysed || phase !== "in") return;
    const t = window.setTimeout(() => leave(p.onClose), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, analysed, phase]);

  return (
    <div className={`wizard ${closing ? "closing" : ""} ${p.ready ? "" : "wait"}`} role="dialog" aria-label="Новый эдит">
      <div className="wzGlow" />
      <div className="wzTop">
        <div className="wzSteps" aria-hidden>
          {STEPS.map((name, i) => (
            <div key={name} className={`wzStep ${i === step ? "on" : i < step ? "past" : ""}`}>
              <i />
              <span>{name}</span>
            </div>
          ))}
        </div>
        <button className="wzSkip" onClick={() => leave(p.onClose)}>
          Пропустить
        </button>
      </div>

      {p.ready && (
      <div className="wzStage" data-phase={phase} key={`${step}${group?.id ?? ""}`}>
        {step === 0 && (
          <>
            <div className="wzKicker" style={{ ["--i" as string]: 0 }}>{group ? group.name : "Новый эдит"}</div>
            <h1 className="wzTitle" style={{ ["--i" as string]: 1 }}>{group ? "Какие титры делаем?" : "Какой стиль эдита делаем?"}</h1>
            <div className="wzCards" style={{ ["--i" as string]: 2 }}>
              {(group?.subs ?? EDIT_STYLES).map((st) => (
                <button key={st.id} className="wzCard" onClick={() => pick(st)}>
                  <span className="wzCardMain">
                    <span className="wzCardName">{st.name}</span>
                    <span className="wzCardDesc">{st.tagline}</span>
                  </span>
                  <svg className="wzArrow" viewBox="0 0 24 24" aria-hidden>
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </button>
              ))}
            </div>
            {group && !only ? (
              <div className="wzFoot" style={{ ["--i" as string]: 3 }}>
                <button className="wzLink" onClick={() => go(0, () => setGroup(null))}>
                  ← Другой стиль
                </button>
              </div>
            ) : p.hasPrev && (
              <div className="wzFoot" style={{ ["--i" as string]: 3 }}>
                <button className="wzLink" onClick={() => leave(p.onRestorePrev)}>
                  Продолжить прошлый эдит →
                </button>
              </div>
            )}
          </>
        )}

        {step === 1 && style && (
          <>
            <div className="wzKicker" style={{ ["--i" as string]: 0 }}>{styleName}</div>
            <h1 className="wzTitle" style={{ ["--i" as string]: 1 }}>Что мне нужно от тебя</h1>
            <button className="wzDrop" style={{ ["--i" as string]: 2 }} onClick={p.onBrowse}>
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M12 16V5M7 10l5-5 5 5M5 19h14" />
              </svg>
              <span>
                <b>
                  {p.uploading
                    ? "Загружаю…"
                    : needs.includes("videos")
                      ? "Перетащи сюда трек и видео"
                      : "Перетащи сюда трек"}
                </b>
                <small>
                  {needs.includes("videos")
                    ? "или нажми, чтобы выбрать. Можно всё сразу: сам разберусь, что есть что."
                    : ownFigure
                      ? "или нажми, чтобы выбрать. Можно добавить своё видео или фото человека — он проступит сквозь буквы."
                    : needs.includes("bgPics")
                      ? "или нажми, чтобы выбрать. Картинки для фона найду сам."
                    : "или нажми, чтобы выбрать. Кусок трека потом можно выбрать на волне."}
                </small>
              </span>
            </button>
            <div className="wzList" style={{ ["--i" as string]: 3 }}>
              {needs.includes("track") && (
                <Row
                  state={haveTrack ? "done" : p.uploading ? "busy" : "todo"}
                  title={haveTrack ? p.trackName! : "Трек"}
                  hint={haveTrack ? "Трек есть" : "Аудиофайл: mp3, wav, m4a"}
                />
              )}
              {needs.includes("videos") && (
                <Row
                  state={dancesBusy || p.uploading ? "busy" : haveClips ? "done" : "todo"}
                  title={dancesBusy ? "Подбираю танцы с TikTok" : haveClips ? `Видео: ${p.clipNames.length}` : "Видео"}
                  hint={
                    dancesBusy
                      ? p.dances.text
                      : p.dances.status === "error"
                        ? p.dances.text
                        : haveClips
                          ? p.clipNames.slice(0, 3).join(" · ") + (p.clipNames.length > 3 ? " …" : "")
                          : "Скинь 4–6 коротких танцевальных или нажми — подберу сам с твоих аккаунтов"
                  }
                >
                  <div className="wzCount" role="group" aria-label="Сколько танцев добавить">
                    <span>Сколько танцев</span>
                    {[2, 3, 4, 5, 6, 8].map((n) => (
                      <button key={n} className={n === p.dancesCount ? "on" : ""} disabled={dancesBusy} onClick={() => p.onDancesCount(n)}>
                        {n}
                      </button>
                    ))}
                  </div>
                  <div className="wzCover">
                    <button className="wzLink" disabled={dancesBusy} onClick={p.onDances}>
                      {dancesBusy ? "Скачиваю и выбираю лучшие…" : p.hasDances ? "Подобрать другие танцы" : "Подобрать танцы сами"}
                    </button>
                  </div>
                </Row>
              )}
              {needs.includes("bgPics") && (
                <Row
                  state="done"
                  title={
                    haveClips ? `${ownFigure ? "Фигура" : "Картинки для фона"}: ${p.clipNames.length}` : ownFigure ? "Фигуры — две готовые тени" : "Картинки для фона — подберу сам"
                  }
                  hint={
                    haveClips
                      ? p.clipNames.slice(0, 3).join(" · ") + (p.clipNames.length > 3 ? " …" : "")
                      : ownFigure
                        ? "Скинь своё видео или фото человека (лучше на светлом фоне) — он тёмным силуэтом проступит сквозь буквы"
                        : "Найду статуи, ангелов, ноты в свободном архиве Wikimedia. Свои можешь скинуть — поставлю их первыми"
                  }
                />
              )}
              {needs.includes("introText") && (
                <Row state={p.introTitle.trim() ? "done" : "todo"} title="Название во вступлении">
                  <div className="wzFields">
                    <input
                      placeholder="Название, например CELESTIAL"
                      maxLength={40}
                      value={p.introTitle}
                      onChange={(e) => p.onIntro(e.target.value, "")}
                    />
                  </div>
                </Row>
              )}
              {needs.includes("lyricsText") && (
                <Row state={p.lyricsText.trim() ? "done" : "todo"} title="Текст песни" hint="Лучше вставь: покажу именно твои слова, без ошибок, и каждое встанет точно в голос. Пусто — распознаю сам">
                  <div className="wzFields">
                    <textarea rows={4} placeholder="Слова песни, каждая строка с новой строки" value={p.lyricsText} onChange={(e) => p.onLyricsText(e.target.value)} />
                  </div>
                </Row>
              )}
              {(needs.includes("plate") || needs.includes("cover")) && (
                <Row
                  state={p.coverUrl ? "done" : "todo"}
                  title={needs.includes("cover") ? "Обложка" : "Плеер"}
                  hint={needs.includes("cover") ? "Обложка, название и автор на карточке — клипы фона подберу сам" : "Обложка, название и автор на плеере сверху"}
                >
                  <div className="wzCover">
                    {p.coverUrl && <img src={p.coverUrl} alt="" />}
                    <button className="wzLink" onClick={p.onCover}>
                      {p.coverUrl ? "Заменить обложку" : "Выбрать обложку"}
                    </button>
                  </div>
                  <div className="wzFields">
                    <input
                      placeholder={p.plateDefault || "Название трека"}
                      maxLength={40}
                      value={p.plateTitle}
                      onChange={(e) => p.onPlate(e.target.value, p.plateArtist)}
                    />
                    <input
                      placeholder="Автор"
                      maxLength={30}
                      value={p.plateArtist}
                      onChange={(e) => p.onPlate(p.plateTitle, e.target.value)}
                    />
                  </div>
                </Row>
              )}
            </div>
            <div className="wzActions" style={{ ["--i" as string]: 4 }}>
              <button className="wzBack" onClick={() => go(0)}>
                Назад
              </button>
              <button className="wzGo" disabled={!ready} onClick={build}>
                Собрать эдит
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="wzKicker" style={{ ["--i" as string]: 0 }}>{styleName}</div>
            <h1 className="wzTitle" style={{ ["--i" as string]: 1 }}>{analysed ? "Готово. Смотри." : "Собираю эдит"}</h1>
            <div className="wzList" style={{ ["--i" as string]: 2 }}>
              <Row state={p.trackReady ? "done" : "busy"} title="Слушаю трек" hint="Ищу удары, темп и дроп" />
              {wantLyrics && (
                <Row
                  state={lyricsDone ? "done" : "busy"}
                  title={p.lyricsStatus === "error" ? "Не получилось распознать слова" : "Распознаю слова"}
                  hint={
                    p.lyricsStatus === "error"
                      ? p.lyricsError || "Попробуй ещё раз"
                      : p.lyricsHint || (TITRY_APP ? "Отделяю голос от бита, распознаю слова и ставлю каждое в голос. Обычно 1–4 минуты" : "Отделяю голос от бита, распознаю слова и ставлю каждое точно в голос. Первый раз — 2–3 минуты")
                  }
                />
              )}
              {wantPics && (
                <Row
                  state={picsDone ? "done" : "busy"}
                  title={p.picsStatus === "error" ? "Картинки не нашлись — фон нарисую сам" : "Подбираю картинки для фона"}
                  hint={`${ownFigure ? "Соборы, руины, луна из музея Метрополитен" : "Статуи, ангелы, ноты из свободного архива Wikimedia"}. Потом можно заменить во вкладке «Стиль»`}
                />
              )}
              {wantClips && (
              <>
              <Row
                state={p.clipsReady >= total ? "done" : "busy"}
                title={`Разбираю видео · ${Math.min(p.clipsReady, total)} из ${total}`}
                hint="Ритм, где танцор и где голова, чтобы кадр её не терял"
              >
                <Bar value={total ? p.clipsReady / total : 1} />
              </Row>
              <Row
                state={p.smoothPct >= 1 ? "done" : "busy"}
                title="Достраиваю кадры для плавности"
                hint="Идёт в фоне. Предпросмотр уже можно смотреть, а перед экспортом студия дождётся"
              >
                <Bar value={p.smoothPct} />
              </Row>
              </>
              )}
            </div>
            <div className="wzActions" style={{ ["--i" as string]: 3 }}>
              {lyricsFailed && p.onRetryLyrics ? (
                <>
                  <button className="wzGo" onClick={p.onRetryLyrics}>
                    Попробовать ещё раз
                  </button>
                  <button className="wzBack" onClick={() => leave(p.onClose)}>
                    Открыть как есть
                  </button>
                </>
              ) : slow && !analysed ? (
                <button className="wzBack" onClick={() => leave(p.onClose)}>
                  Открыть как есть
                </button>
              ) : (
                <span className="wzNote">{analysed ? "Открываю предпросмотр…" : "Это займёт меньше минуты."}</span>
              )}
            </div>
          </>
        )}
      </div>
      )}
    </div>
  );
};
