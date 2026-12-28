const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("mizanDesktop", {
  isDesktop: true,
  platform: process.platform,
  print: () => ipcRenderer.invoke("mizan:print"),
  toggleFullscreen: () => ipcRenderer.invoke("mizan:toggle-fullscreen"),
});
