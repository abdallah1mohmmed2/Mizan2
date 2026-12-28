const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");

const PORT = 3210;
const HOST = "127.0.0.1";
const BASE_URL = `http://${HOST}:${PORT}`;
const serverRoot = path.join(process.resourcesPath, "app");
const serverEntry = path.join(serverRoot, "server.js");
let serverProcess;
let mainWindow;

app.setAppUserModelId("com.mizan.smart.desktop");

function isServerReady() {
  return new Promise((resolve) => {
    const request = http.get(`${BASE_URL}/api/health`, (response) => {
      response.resume();
      resolve(response.statusCode >= 200 && response.statusCode < 500);
    });
    request.setTimeout(1200, () => request.destroy());
    request.on("error", () => resolve(false));
  });
}

async function waitForServer() {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (serverProcess && serverProcess.exitCode !== null) {
      throw new Error(`Local application server exited with code ${serverProcess.exitCode}`);
    }
    if (await isServerReady()) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Timed out while starting the local Mizan server.");
}

function startServer() {
  if (!require("node:fs").existsSync(serverEntry)) {
    throw new Error("The bundled Mizan server was not found.");
  }
  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: serverRoot,
    windowsHide: true,
    stdio: "ignore",
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      HOSTNAME: HOST,
      PORT: String(PORT),
    },
  });
  serverProcess.on("error", (error) => {
    dialog.showErrorBox("Mizan startup error", error.message);
    app.quit();
  });
}

async function createWindow() {
  startServer();
  await waitForServer();
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 980,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#f3f5f9",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(BASE_URL)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(BASE_URL)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });
  await mainWindow.loadURL(BASE_URL);
  mainWindow.show();
  mainWindow.on("closed", () => { mainWindow = null; });
}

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
  if (serverProcess && !serverProcess.killed) serverProcess.kill();
});
app.on("window-all-closed", () => app.quit());
