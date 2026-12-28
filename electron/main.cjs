const { app, BrowserWindow, dialog, shell, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { startLocalServer } = require("./static-server.cjs");

let localServer;
let baseUrl = "";
let mainWindow;

app.setAppUserModelId("com.mizan.smart");

function isInternalUrl(url) {
  if (!baseUrl) return false;
  try {
    return new URL(url).origin === new URL(baseUrl).origin;
  } catch {
    return false;
  }
}

async function createWindow() {
  const outDir = path.join(app.getAppPath(), "out");
  if (!fs.existsSync(path.join(outDir, "index.html"))) {
    throw new Error("لم يتم العثور على ملفات التطبيق المحلية (out/index.html).");
  }

  const started = await startLocalServer(outDir, 3210);
  localServer = started.server;
  baseUrl = started.url;

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 980,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#f3f5f9",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!isInternalUrl(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isInternalUrl(url)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  await mainWindow.loadURL(baseUrl);
  mainWindow.show();
  mainWindow.on("closed", () => { mainWindow = null; });
}

ipcMain.handle("mizan:print", async () => {
  if (!mainWindow) return false;
  return new Promise((resolve) => {
    mainWindow.webContents.print({}, (success) => resolve(success));
  });
});
ipcMain.handle("mizan:toggle-fullscreen", () => {
  if (!mainWindow) return false;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
  return mainWindow.isFullScreen();
});

const hasLock = app.requestSingleInstanceLock();
if (!hasLock) {
  app.quit();
} else {
  app.whenReady().then(() => createWindow()).catch((error) => {
    dialog.showErrorBox("تعذر تشغيل ميزان الذكي", error.message || String(error));
    app.quit();
  });
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

app.on("before-quit", () => {
  if (localServer?.listening) localServer.close();
});
app.on("window-all-closed", () => app.quit());
