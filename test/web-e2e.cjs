// Проверка сайта целиком, как с телефона: вход по коду → песня и текст → распознавание → экспорт ролика.
// Запуск: node test/web-e2e.cjs <адрес сайта> <код> [phone]
// Нужен playwright (или playwright-core + chromium). Код выхода 0 — всё работает.
const pw = (() => {
  try {
    return require(process.env.PW_MODULE || "playwright");
  } catch {
    return require("playwright-core");
  }
})();
const fs = require("fs");
const path = require("path");
const FIX = path.join(__dirname, "fixtures");
const SHOTS = process.env.E2E_SHOTS || path.join(__dirname, "..", "e2e-shots");
fs.mkdirSync(SHOTS, { recursive: true });
const [B = "http://127.0.0.1:8080", CODE = "test", MODE = ""] = process.argv.slice(2);
const PHONE = MODE === "phone";
const sec = (t0) => Math.round((Date.now() - t0) / 1000) + "s";

(async () => {
  const br = await pw.chromium.launch();
  const ctx = await br.newContext(
    PHONE ? { ...pw.devices["iPhone 13"], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } },
  );
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(B);
  // экран входа: без кода дальше не пускает
  const login = p.locator(".loginBox input");
  if (await login.count().then((n) => n > 0).catch(() => false)) {
    await login.fill("неверный");
    await p.locator(".loginBox button").click();
    await p.waitForTimeout(800);
    await login.fill(CODE);
    await p.locator(".loginBox button").click();
  } else {
    const r = await ctx.request.post(B + "/api/login", { data: { code: CODE } });
    if (!r.ok()) throw new Error("вход не прошёл: " + r.status());
    await p.reload();
  }
  await p.waitForSelector(".wzCard", { timeout: 60000 });
  await p.screenshot({ path: `${SHOTS}/web-1-start.png` });
  await p.locator(".wzCard", { hasText: "Обычные" }).click();
  await p.waitForTimeout(800);
  await p.locator("textarea").first().fill(fs.readFileSync(`${FIX}/lyrics.txt`, "utf8"));
  await p.locator("input[type=file]").first().setInputFiles(`${FIX}/song.mp3`);
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${SHOTS}/web-2-materials.png` });
  await p.locator(".wzGo").click();
  const t0 = Date.now();
  let last = "";
  while (await p.locator(".wizard").count()) {
    await p.waitForTimeout(2000);
    const h = (await p.locator(".wzRowHint").allTextContents().catch(() => [])).join(" | ");
    if (h !== last) console.log(sec(t0), h), (last = h);
    if (/Не получилось/.test(h) || Date.now() - t0 > 40 * 60000) {
      await p.screenshot({ path: `${SHOTS}/web-fail.png` });
      throw new Error("распознавание не прошло: " + h);
    }
  }
  console.log("распознано за", sec(t0));
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${SHOTS}/web-3-editor.png` });
  await p.locator("button.export").click();
  await p.waitForTimeout(800);
  await p.locator(".modalBox button.primary").click();
  const r0 = Date.now();
  let t = "";
  while (Date.now() - r0 < 20 * 60000) {
    await p.waitForTimeout(3000);
    t = (await p.locator(".jobCard").textContent().catch(() => "")) || "";
    if (/Ролик готов|не получился/i.test(t)) break;
  }
  console.log("экспорт за", sec(r0) + ":", t.slice(0, 120));
  await p.screenshot({ path: `${SHOTS}/web-4-done.png` });
  if (!/Ролик готов/i.test(t)) throw new Error("ролик не отрендерился");
  // ролик скачивается
  const href = await p.locator(".jobCard a[href*='/out/']").first().getAttribute("href").catch(() => null);
  if (href) {
    const r = await ctx.request.get(new URL(href, B).href);
    const n = (await r.body()).length;
    console.log("ролик:", r.status(), Math.round(n / 1024), "КБ");
    if (!r.ok() || n < 50000) throw new Error("ролик не скачивается");
  }
  if (errors.length) console.log("ошибки страницы:", errors.slice(0, 5));
  await br.close();
  console.log("WEB E2E OK");
})().catch((e) => {
  console.error("WEB E2E FAIL:", e.message);
  process.exit(1);
});
