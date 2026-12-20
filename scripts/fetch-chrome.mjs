// Скачивает браузер для рендера (Chrome Headless Shell той версии, что нужна Remotion) и кладёт
// его в vendor/chrome — оттуда он попадает в приложение (resources/chrome).
import { ensureBrowser } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";

await ensureBrowser({ chromeMode: "headless-shell" });
const root = path.resolve("node_modules/.remotion/chrome-headless-shell");
const plats = fs.readdirSync(root);
if (!plats.length) throw new Error("браузер не скачался");
const dst = path.resolve("vendor/chrome");
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(path.join(root, plats[0]), dst, { recursive: true });
console.log("браузер для рендера:", dst);
