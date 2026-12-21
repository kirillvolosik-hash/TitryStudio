// Приложение «Титры» (Electron): поднимает сервер (server/server.mjs) отдельным процессом,
// открывает окно и раз в запуск проверяет обновления на GitHub (electron-updater).
import { app, BrowserWindow, Menu, dialog, shell, utilityProcess } from "electron";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TITLE = "Титры — KIRXSHA";

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let server = null;
let port = 0;
let quitting = false;
const lastErr = []; // последние строки ошибок сервера — показываем в окне, если он упал

const log = (...a) => {
  try {
    fs.appendFileSync(path.join(app.getPath("userData"), "app.log"), `[${new Date().toISOString()}] ${a.join(" ")}\n`);
  } catch {
    /* не страшно */
  }
};

// Windows: библиотеки Visual C++ лежат рядом с TitryStudio.exe — пусть их находят и распознаватель,
// и рендер, даже если на компьютере не установлен «Visual C++ Redistributable».
const serverPath = () => {
  if (process.platform !== "win32" || !app.isPackaged) return {};
  const key = Object.keys(process.env).find((k) => k.toLowerCase() === "path") ?? "Path";
  return { [key]: [path.dirname(process.execPath), process.env[key]].filter(Boolean).join(";") };
};

const startServer = () =>
  new Promise((resolve, reject) => {
    const DATA = app.getPath("userData");
    const OUT = path.join(app.getPath("videos"), "Титры");
    server = utilityProcess.fork(path.join(HERE, "..", "server", "server.mjs"), [], {
      serviceName: "Titry server",
      stdio: "pipe",
      env: {
        ...process.env,
        ...serverPath(),
        TITRY_DATA: DATA,
        TITRY_OUT: OUT,
        // в собранном приложении — его ресурсы; при разработке (npm run app) сервер берёт всё из проекта
        ...(app.isPackaged ? { TITRY_RES: process.resourcesPath } : {}),
        TITRY_VERSION: app.getVersion(),
      },
    });
    server.stdout?.on("data", (d) => log("server:", String(d).trim()));
    server.stderr?.on("data", (d) => {
      log("server!", String(d).trim());
      lastErr.push(...String(d).trim().split(/\r?\n/));
      lastErr.splice(0, Math.max(0, lastErr.length - 8));
    });
    const timer = setTimeout(() => reject(new Error("сервер не запустился за 60 с")), 60000);
    server.on("message", (m) => {
      if (m?.type === "ready") {
        clearTimeout(timer);
        port = m.port;
        resolve(port);
      } else if (m?.type === "open") {
        if (m.file && fs.existsSync(m.file)) shell.showItemInFolder(m.file);
        else shell.openPath(m.path);
      }
    });
    server.on("exit", (code) => {
      log("server exit", code);
      if (!quitting) {
        const why = lastErr.filter(Boolean).slice(-6).join("\n").slice(-900);
        dialog.showErrorBox(
          TITLE,
          `Внутренняя часть приложения остановилась (код ${code}). Перезапусти приложение.\n\n${why ? `Что случилось:\n${why}\n\n` : ""}Журнал: ${path.join(DATA, "app.log")}`,
        );
        // обновление (если уже скачалось) поставится при выходе — так исправление дойдёт и до сломанной версии
        setTimeout(() => app.quit(), updating ? 60000 : 0);
      }
    });
  });

const createWindow = () => {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: TITLE,
    backgroundColor: "#0b0b0c",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false },
  });
  win.on("page-title-updated", (e) => e.preventDefault());
  win.loadURL(`http://127.0.0.1:${port}/`);
  // ссылки наружу — в обычном браузере
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !url.startsWith(`http://127.0.0.1:${port}`)) shell.openExternal(url);
    return { action: "deny" };
  });
  // «Скачать» готовый ролик — спросить, куда сохранить
  win.webContents.session.on("will-download", (_e, item) => {
    item.setSaveDialogOptions({ title: "Сохранить ролик", defaultPath: path.join(app.getPath("downloads"), item.getFilename()) });
  });
};

// Обновления: ищем новую версию на GitHub, качаем в фоне, ставим при выходе.
// На Маке без подписи Apple обновление не ставится само — там только подсказка.
let updating = false; // идёт скачивание обновления — не закрываемся сразу, даже если сервер упал
const checkUpdates = async () => {
  if (!app.isPackaged) return;
  try {
    const { autoUpdater } = require("electron-updater");
    autoUpdater.logger = { info: (m) => log("upd", m), warn: (m) => log("upd!", m), error: (m) => log("upd!!", m), debug: () => {} };
    autoUpdater.autoDownload = process.platform !== "darwin";
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on("update-available", (info) => {
      log("update available", info.version);
      if (process.platform !== "darwin") updating = true;
      if (process.platform === "darwin")
        dialog
          .showMessageBox(win, {
            type: "info",
            message: `Вышла новая версия ${info.version}`,
            detail: "Скачай её со страницы приложения и замени старую.",
            buttons: ["Открыть страницу", "Позже"],
          })
          .then((r) => r.response === 0 && shell.openExternal("https://github.com/kirillvolosik-hash/TitryStudio/releases/latest"));
    });
    autoUpdater.on("update-downloaded", async (info) => {
      log("update downloaded", info.version);
      updating = false;
      if (!win) {
        // окна нет (сервер не запустился) — сразу ставим исправленную версию
        quitting = true;
        autoUpdater.quitAndInstall(true, true);
        return;
      }
      const r = await dialog.showMessageBox(win, {
        type: "info",
        message: `Обновление ${info.version} скачано`,
        detail: "Новые стили и исправления. Перезапустить приложение сейчас? Если нет — обновление встанет, когда ты его закроешь.",
        buttons: ["Перезапустить", "Позже"],
        defaultId: 0,
      });
      if (r.response === 0) {
        quitting = true;
        autoUpdater.quitAndInstall();
      }
    });
    await autoUpdater.checkForUpdates();
  } catch (e) {
    log("update check failed", e?.message ?? e);
  }
};

app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(
    process.platform === "darwin"
      ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }])
      : null,
  );
  // обновления проверяем сразу, а не после запуска сервера: если эта версия сломана на компьютере,
  // исправленная всё равно скачается и встанет
  void checkUpdates();
  try {
    await startServer();
  } catch (e) {
    log("start failed", e.message);
    dialog.showErrorBox(TITLE, `Не получилось запустить приложение: ${e.message}`);
    setTimeout(() => app.quit(), updating ? 60000 : 0);
    return;
  }
  createWindow();
});

app.on("window-all-closed", () => {
  quitting = true;
  app.quit();
});
app.on("before-quit", () => {
  quitting = true;
  server?.kill();
});
