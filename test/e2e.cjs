// Проверка собранного приложения целиком, как это сделал бы человек: мастер → песня и текст →
// распознавание → экспорт ролика. Запуск: node test/e2e.cjs <путь к TitryStudio(.exe)> [доп. флаги]
// Нужен playwright-core (в CI ставится отдельно). Код выхода 0 — всё работает.
const { _electron: electron } = require(process.env.PW_MODULE || "playwright-core");
const fs = require("fs");
const path = require("path");
const FIX = path.join(__dirname, "fixtures");
const SHOTS = process.env.E2E_SHOTS || path.join(__dirname, "..", "e2e-shots");
fs.mkdirSync(SHOTS, { recursive: true });
const sec = (t0) => Math.round((Date.now() - t0) / 1000) + "s";

(async () => {
  const app = await electron.launch({ executablePath: process.argv[2], args: process.argv.slice(3), env: { ...process.env }, timeout: 120000 });
  const p = await app.firstWindow();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  let words = null;
  p.on("response", async (r) => {
    if (!r.url().endsWith("/api/lyrics")) return;
    const j = await r.json().catch(() => null);
    if (j?.status === "ready") words = j.words ?? [];
  });
  await p.waitForSelector(".wzCard", { timeout: 120000 });
  console.log("окно:", await p.title());
  await p.screenshot({ path: `${SHOTS}/1-start.png` });
  await p.locator(".wzCard", { hasText: "Обычные" }).click();
  await p.waitForTimeout(800);
  await p.locator("textarea").first().fill(fs.readFileSync(`${FIX}/lyrics.txt`, "utf8"));
  await p.locator("input[type=file]").first().setInputFiles(`${FIX}/song.mp3`);
  await p.waitForTimeout(2500);
  await p.locator(".wzGo").click();
  const t0 = Date.now();
  let last = "";
  for (let i = 0; ; i++) {
    await p.waitForTimeout(2000);
    if (!(await p.locator(".wizard").count())) break;
    const h = (await p.locator(".wzRowHint").allTextContents().catch(() => [])).join(" | ");
    if (h !== last) console.log(sec(t0), h), (last = h);
    if (/Не получилось/.test(h) || Date.now() - t0 > 40 * 60000) {
      await p.screenshot({ path: `${SHOTS}/fail.png` });
      throw new Error("распознавание не прошло: " + h);
    }
  }
  console.log("распознано за", sec(t0), "· слов:", words?.length);
  if (!words || words.length < 10) throw new Error("слов слишком мало: " + JSON.stringify(words?.slice(0, 5)));
  console.log("слова:", words.slice(0, 12).map((w) => w.w ?? w.word ?? w.text).join(" "));
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${SHOTS}/2-editor.png` });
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
  await p.screenshot({ path: `${SHOTS}/3-done.png` });
  if (!/Ролик готов/i.test(t)) throw new Error("ролик не отрендерился");
  if (errors.length) console.log("ошибки страницы:", errors.slice(0, 5));
  await app.close();
  console.log("E2E OK");
})().catch((e) => {
  console.error("E2E FAIL:", e.message);
  process.exit(1);
});
