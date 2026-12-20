// Собирает ролик (remotion/) заранее, чтобы приложению не нужен был сборщик: dist/remotion-bundle
import { bundle } from "@remotion/bundler";
import path from "node:path";
import fs from "node:fs";

const out = path.resolve("dist/remotion-bundle");
fs.rmSync(out, { recursive: true, force: true });
const dir = await bundle({ entryPoint: path.resolve("remotion/index.ts"), outDir: out, onProgress: (p) => p % 25 === 0 && console.log(`ролик: ${p}%`) });
console.log("готово:", dir);
