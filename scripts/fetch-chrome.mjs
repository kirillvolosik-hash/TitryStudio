// Скачивает браузер для рендера (Chrome Headless Shell той версии, что нужна Remotion) и кладёт
// его в vendor/chrome — оттуда он попадает в приложение (resources/chrome).
import { ensureBrowser } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";

await ensureBrowser({ chromeMode: "headless-shell" });
const root = path.resolve("node_modules/.remotion/chrome-headless-shell");
// рядом с папкой браузера лежит файл VERSION — берём только папку, где есть сам браузер
const names = new Set(["chrome-headless-shell", "chrome-headless-shell.exe", "headless_shell"]);
const has = (d) =>
  fs.readdirSync(d, { withFileTypes: true }).some((e) => (e.isDirectory() ? has(path.join(d, e.name)) : names.has(e.name)));
const plat = fs
  .readdirSync(root, { withFileTypes: true })
  .find((e) => e.isDirectory() && has(path.join(root, e.name)));
if (!plat) throw new Error("браузер не скачался");
const dst = path.resolve("vendor/chrome");
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(path.join(root, plat.name), dst, { recursive: true });
console.log("браузер для рендера:", dst);
