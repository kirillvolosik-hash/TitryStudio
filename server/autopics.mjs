// Картинки для фона подстилей «Титров», которые студия находит сама (Кирилл ничего не ищет).
// Источник — Wikimedia Commons (архив музейного искусства и фото). Берём только картинки
// без авторских прав (public domain / CC0) — в TikTok с ними нет проблем. Обнажёнку отсеиваем
// по названию и категориям. Скачанное лежит в media/auto/ и запоминается в .cache/autopics.json —
// при следующих эдитах сначала берём из запаса, в интернет идём, только если его не хватает.
import { httpFetch } from "./net.mjs";
import path from "node:path";
import { createGothic } from "./gothic.mjs";
import fs from "node:fs";

const API = "https://commons.wikimedia.org/w/api.php";
// Wikimedia просит представляться
const UA = "TitryStudio/1.0 (desktop lyric video editor; https://github.com/kirillvolosik-hash/TitryStudio)";

// Темы поиска для каждого подстиля
// hero — главная картинка справа (статуи, святые); texture — то, что просвечивает фоном
const THEMES = {
  // «Психея»: статуи Мадонны и ангелов, гравюры святых; фоном — ноты, кристаллы, лес в тумане, свечи
  psyche: [
    { q: "madonna statue marble", role: "hero" },
    { q: "virgin mary sculpture marble", role: "hero" },
    { q: "angel statue marble cemetery", role: "hero" },
    { q: "baroque angel sculpture", role: "hero" },
    { q: "saint statue marble church", role: "hero" },
    { q: "madonna engraving", role: "hero" },
    { q: "pieta sculpture", role: "hero" },
    { q: "weeping angel statue", role: "hero" },
    { q: "sheet music manuscript", role: "texture" },
    { q: "quartz crystal cluster", role: "texture" },
    { q: "foggy forest", role: "texture" },
    { q: "church interior candles", role: "texture" },
  ],
  // «Панельки» (@pras18.09): спальные районы — панельные дома, хрущёвки, дворы, остановки (фото с людьми — реже)
  panel: [
    { q: "khrushchyovka", role: "photo" },
    { q: "brezhnevka", role: "photo" },
    { q: "soviet apartment blocks", role: "photo" },
    { q: "panel apartment building Moscow", role: "photo" },
    { q: "Plattenbau", role: "photo" },
    { q: "Plattenbau Abend", role: "photo" },
    { q: "residential buildings Russia winter", role: "photo" },
    { q: "bus stop Russia", role: "photo" },
  ],
  // «Ностальгия» (@skymuslove): тёплые «домашние» кадры — закат, огни города, поезд, кот, река, окно
  nostalgia: [
    { q: "golden hour field", role: "photo" },
    { q: "sunset over the sea", role: "photo" },
    { q: "cat on windowsill", role: "photo" },
    { q: "kitten in grass", role: "photo" },
    { q: "view from train window", role: "photo" },
    { q: "street lights at night rain", role: "photo" },
    { q: "night city from balcony", role: "photo" },
    { q: "fairy lights bokeh", role: "photo" },
    { q: "dandelions sunset", role: "photo" },
    { q: "lake at dusk", role: "photo" },
    { q: "summer meadow wildflowers", role: "photo" },
    { q: "fireworks night sky", role: "photo" },
  ],
  // «Перевод» (@does.not.exist.x): вещи крупно в полутьме — наушники, плеер, кеды, кровать, цветы, окно в дождь
  objects: [
    { q: "earphones", role: "photo" },
    { q: "ipod", role: "photo" },
    { q: "sneakers", role: "photo" },
    { q: "unmade bed", role: "photo" },
    { q: "dried flowers", role: "photo" },
    { q: "raindrops on window", role: "photo" },
    { q: "cassette tape", role: "photo" },
    { q: "rotary telephone", role: "photo" },
    { q: "leather jacket", role: "photo" },
  ],
};

// Отобранные вручную фото (2026-11-29). Для «Перевода» поиск по словам выдаёт товарные снимки на белом
// фоне и музейные вещи — Кирилл: «подборка вообще не по теме». Поэтому фото отобраны глазами под
// настроение примера (@does.not.exist.x): личные вещи в полутьме — наушники в руке, кеды, смятая
// кровать, дождь на окне, свечи, пепельница, тёмный лак, телефон в руках, фонари в тумане.
// Подстиль с таким списком берёт фото только из него (лицензии — CC BY/BY-SA или свободные).
const PICKED = {
  objects: [
    "File:Hand holding tangled white earbuds in a bright indoor space during the day.jpg",
    "File:EVA Air Royal Laurel Class Experience (15886357157).jpg",
    "File:Work at home (Covid19).jpg",
    "File:IPod nano 4th generation.JPG",
    "File:Pair of Converse All Stars shoes, one shoe worn beyond use, the other new.jpg",
    "File:Untidy and unkempt bed.jpg",
    "File:Bed in Seattle hotel.jpg",
    "File:Messy bed and closed blinds (Unsplash).jpg",
    "File:Hotel Pillow and Bedding (39935420303).jpg",
    "File:2016-02-15 22 35 12 Freezing rain on a car window at night viewed from inside in Sterling, Virginia.jpg",
    "File:2016-02-15 22 38 54 Freezing rain on a car window at night viewed from inside in Sterling, Virginia.jpg",
    "File:2016-02-15 22 39 03 Freezing rain on a car window at night viewed from inside in Sterling, Virginia.jpg",
    "File:Child reaches for window during rainy day touching glass with hands.jpg",
    "File:Hot Coffee on a rainy day - Flickr - DeaPeaJay.jpg",
    "File:Papierosa 1 ubt 0069.jpeg",
    "File:Cigarette in white ashtray.jpg",
    "File:Cigarette in ashtray (option 1 of 2).JPG",
    "File:Walkman-1.jpg",
    "File:Flames in the dark.jpg",
    "File:Enlighten (78860939).jpeg",
    "File:Co Exist (78860941).jpeg",
    "File:Days End - Flickr - frielp.jpg",
    "File:Better late than never (83430142).jpg",
    "File:Like a candle flame (233107630).jpg",
    "File:Teddy Bear - 1.jpg",
    "File:Teddy Bear - 7.jpg",
    "File:Teddy Bear - 13.jpg",
    "File:Denim jeans wrinkled.jpg",
    "File:Jeans mexicanos.jpg",
    "File:Fashion-wristwatch-time-watch-1 (24325510005).jpg",
    "File:Fashion-wristwatch-time-watch (24217032812).jpg",
    "File:Deborah Lippmann nail polish.jpg",
    "File:Glitter nail polish (blue).jpg",
    "File:Deborah Lippmann nail polish Bad Romance.jpg",
    "File:Hand and power stone bracelets.jpg",
    "File:Dried rose flower IMGP5661.jpg",
    "File:Old key on table.jpg",
    "File:Light bulb and keys on table.jpg",
    "File:Black smartphone in hand (Unsplash).jpg",
    "File:Smartphone Use.jpg",
    "File:Woman sits on a chair holding a smartphone and a notebook closeup.jpg",
    "File:DFC 5420 Nighttime rush along Nong Pla Lai - Pattaya City lights and motion blur streaks down the main street as high-rises glow in the distance.jpg",
    "File:DSC 8507 A quiet city street at night lined with lit signs including the Hard Rock Hotel cars parked along the curb and a few people and motorbikes moving through the dimly lit scene.jpg",
    "File:Foggy Walk Through The Park (Unsplash).jpg",
    "File:Night Fog (139118409).jpeg",
    "File:Streetlight with fog.jpeg",
    "File:Foggy Autumn Evening on Pawia Street, Warsaw.jpg",
    "File:(Lieto 10 , 20250831-A6500883.JPG) - Flickr - Tero Karppinen.jpg",
    "File:Streetlights illuminating fog on a residential lawn at night.jpg",
    "File:Streetlights illuminating fog on a residential street at night.jpg",
    "File:(Lieto 36 , 20260518-A6503923) - Flickr - Tero Karppinen.jpg",
  ],
};

// Лицензии. Для «Психеи» — только без авторских прав (статуй в свободном доступе много).
// Для остальных свободных фото на эти темы почти нет, поэтому берём и CC BY / CC BY-SA:
// их можно использовать, указав автора — студия запоминает автора и даёт кнопку «Авторы фото»
// (текст для описания ролика). Для фона берём только горизонтальные JPG (не схемы, не карты).
const FREE = /public domain|^pd|cc0|cc-zero/i;
// Для фото-подстилей мимо темы: чертежи, схемы, карты, военные и старые групповые портреты
const OFF_TOPIC = /plan\b|grundriss|blatt|drawing|blueprint|diagram|scheme|schema|map\b|karte|chart|lösung|section|soldier|army|military|troops|\bwar\b|veteran|portrait|uniform|parade/i;
const FREE_BY = /public domain|^pd|cc0|cc-zero|^cc by(-sa)? [0-9.]+$/i;
const OPTS = {
  psyche: { lic: FREE, land: false },
  panel: { lic: FREE_BY, land: true, bad: OFF_TOPIC },
  nostalgia: { lic: FREE_BY, land: true, bad: OFF_TOPIC },
  objects: { lic: FREE_BY, land: true, bad: OFF_TOPIC },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BAD = /\bISS\b|astronaut|from space|nasa|nud|naked|nackt|desnud|\bnu\b|erotic|venus|bath|leda|susanna|nymph|\beve\b|bacchus|cupid|breast|lactans/i;
const strip = (s = "") => String(s).replace(/<[^>]*>/g, "");

// Ответ Wikimedia о файле → кандидат для скачивания
const toCand = (p, q) => {
  const ii = p.imageinfo?.[0];
  if (!ii) return null;
  const m = ii.extmetadata ?? {};
  return {
    id: p.title,
    title: p.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, ""),
    thumb: ii.thumburl,
    w: ii.thumbwidth,
    h: ii.thumbheight,
    mime: ii.mime,
    license: strip(m.LicenseShortName?.value),
    cats: strip(m.Categories?.value),
    author: strip(m.Artist?.value).replace(/\s+/g, " ").trim().slice(0, 80),
    page: ii.descriptionurl,
    query: q.q,
    role: q.role,
  };
};

const search = async (q, opt) => {
  const u = new URL(API);
  u.search = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrnamespace: "6",
    gsrsearch: `${q.q} filetype:bitmap`,
    gsrlimit: "30",
    gsroffset: String(Math.floor(Math.random() * 3) * 30), // каждый раз немного другая выдача
    prop: "imageinfo",
    iiprop: "url|size|extmetadata|mime",
    iiurlwidth: "1280",
  }).toString();
  const r = await wikiGet(u);
  const d = await r.json();
  return Object.values(d.query?.pages ?? {})
    .map((p) => toCand(p, q))
    .filter(
      (x) =>
        x &&
        x.thumb &&
        (opt.land ? /jpeg/.test(x.mime) && x.w >= x.h * 1.15 : /jpeg|png/.test(x.mime)) &&
        Math.min(x.w, x.h) >= 600 &&
        opt.lic.test(x.license) &&
        !BAD.test(`${x.title} ${x.cats}`) &&
        !(opt.bad && opt.bad.test(`${x.title} ${x.cats}`)),
    );
};

// Запрос к Wikimedia; «слишком часто» (429/503) — ждём и пробуем ещё раз
const wikiGet = async (u) => {
  for (let i = 0; ; i++) {
    const r = await httpFetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
    if (r.ok) return r;
    if ((r.status !== 429 && r.status !== 503) || i >= 2) throw new Error(`Wikimedia ответила ${r.status}`);
    const wait = Math.min(15, Number(r.headers.get("retry-after")) || 3 * (i + 1));
    await new Promise((ok) => setTimeout(ok, wait * 1000));
  }
};

// Сведения об отобранных файлах по названиям (одним запросом)
const infoByTitles = async (titles) => {
  const u = new URL(API);
  u.search = new URLSearchParams({
    action: "query",
    format: "json",
    titles: titles.join("|"),
    prop: "imageinfo",
    iiprop: "url|size|extmetadata|mime",
    iiurlwidth: "1280",
  }).toString();
  const r = await wikiGet(u);
  const d = await r.json();
  return Object.values(d.query?.pages ?? {})
    .map((p) => toCand(p, { q: "отобрано вручную", role: "photo" }))
    .filter((x) => x && x.thumb);
};

// ---- Статуя отдельно от фона ----
// tools/cutout (Swift, встроенный в macOS движок «отделить объект», как в «Фото») режет предмет
// по его рамке с прозрачным фоном → media/cut/<имя>.png. Результаты помнит .cache/cutouts.json.
// Широкие вырезки (группа фигур, капитель) не берём — главная картинка должна быть «фигурой».
// Вырезка статуи — в cutout.mjs (в студии на Маке она была здесь, через движок macOS)

export const createAutoPics = (ROOT, MEDIA, cutout) => {
  const DIR = path.join(MEDIA, "auto");
  const STORE = path.join(ROOT, ".cache", "autopics.json");
  fs.mkdirSync(DIR, { recursive: true });
  fs.mkdirSync(path.dirname(STORE), { recursive: true });
  const load = () => {
    try {
      return JSON.parse(fs.readFileSync(STORE, "utf8"));
    } catch {
      return {};
    }
  };
  const shrink = async (file) => {
    const sharp = (await import("sharp")).default;
    const b = await sharp(fs.readFileSync(file)).resize(1920, 1920, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
    fs.writeFileSync(file, b);
  };
  const gothic = createGothic({ dir: DIR, get: httpFetch, shrink });
  const save = (v) => fs.writeFileSync(STORE, JSON.stringify(v, null, 1));

  const download = async (c) => {
    const ext = c.mime.includes("png") ? ".png" : ".jpg";
    const base = c.title.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 50) || "pic";
    const file = `${Date.now()}-${base}${ext}`;
    const r = await httpFetch(c.thumb, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`картинка не скачалась (${r.status})`);
    fs.writeFileSync(path.join(DIR, file), Buffer.from(await r.arrayBuffer()));
    return { id: c.id, name: c.title, url: `/media/auto/${encodeURIComponent(file)}`, w: c.w, h: c.h, license: c.license, author: c.author, page: c.page, query: c.query, role: c.role };
  };

  // count картинок для подстиля sub, кроме тех, что уже в ролике (exclude — их id)
  return async (sub, count, exclude = []) => {
    // «Силуэт» — своя подборка с archive.org (gothic.mjs)
    if (sub === "silhouette") {
      const seen = load().gothicSeen ?? [];
      const r = await gothic(count, exclude, seen);
      save({ ...load(), gothicSeen: r.seen });
      return r.pics;
    }
    const themes = THEMES[sub];
    if (!themes) throw new Error("для этого подстиля картинки не ищу");
    const store = load();
    const have = (store[sub] ?? [])
      .filter((x) => fs.existsSync(path.join(DIR, decodeURIComponent(x.url.split("/").pop()))))
      .map((x) => ({ ...x, role: x.role ?? (/sheet|crystal|forest|interior/.test(x.query) ? "texture" : "hero") }))
      // у подстиля с отобранным списком в запасе годятся только отобранные фото
      .filter((x) => !PICKED[sub] || PICKED[sub].includes(x.id));
    const skip = new Set(exclude);
    const out = [];
    // из запаса — не больше половины (каждый эдит выглядит по-новому), остальное ищем свежее
    const fromStock = (n) => {
      for (const x of [...have].sort(() => Math.random() - 0.5)) {
        if (out.length >= n) break;
        if (!skip.has(x.id) && !OPTS[sub]?.bad?.test(x.name)) {
          out.push(x);
          skip.add(x.id);
        }
      }
    };
    fromStock(Math.floor(count / 2));
    // подстиль с отобранным списком: докачиваем случайные фото из него, поиска по словам нет
    if (PICKED[sub] && out.length < count) {
      const titles = PICKED[sub].filter((x) => !skip.has(x)).sort(() => Math.random() - 0.5).slice(0, count - out.length + 2);
      let found = [];
      try {
        found = titles.length ? await infoByTitles(titles) : [];
      } catch (e) {
        console.error("Отобранные фото:", e.message);
      }
      for (const c of found) {
        if (out.length >= count) break;
        try {
          const x = await download(c);
          out.push(x);
          have.push(x);
          skip.add(c.id);
          await sleep(400);
        } catch (e) {
          console.error("Скачивание картинки:", e.message);
        }
      }
    }
    // не хватило — ищем новые: несколько случайных тем, из каждой не больше двух картинок;
    // главных картинок (статуи) — примерно две трети
    const heroes = themes.filter((x) => x.role === "hero").sort(() => Math.random() - 0.5);
    const tex = themes.filter((x) => x.role !== "hero").sort(() => Math.random() - 0.5);
    const qs = [];
    while (heroes.length || tex.length) qs.push(...heroes.splice(0, 2), ...tex.splice(0, 1));
    let searched = 0;
    for (const q of PICKED[sub] ? [] : qs) {
      if (out.length >= count) break;
      let found = [];
      try {
        if (searched++) await sleep(1100); // Wikimedia не любит частые запросы подряд
        found = (await search(q, OPTS[sub])).filter((c) => !skip.has(c.id)).sort(() => Math.random() - 0.5);
      } catch (e) {
        console.error("Поиск картинок:", q.q, e.message);
        continue;
      }
      let took = 0;
      for (const c of found) {
        if (out.length >= count || took >= 2) break;
        try {
          const x = await download(c);
          out.push(x);
          have.push(x);
          skip.add(c.id);
          took++;
        } catch (e) {
          console.error("Скачивание картинки:", e.message);
        }
      }
    }
    // интернет подвёл — добираем из запаса
    if (out.length < count) fromStock(count);
    // главные картинки — вырезаем статую из фона (один раз на картинку, дальше из памяти)
    for (const x of out) if (x.role === "hero") Object.assign(x, (await cutout(x.url)) ?? {});
    store[sub] = have;
    save(store);
    return out;
  };
};
