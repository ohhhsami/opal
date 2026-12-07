// The setup window's bridge: progress and failures in, "try again" out. CommonJS, as a sandboxed preload must be.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("opal", {
  onProgress: (fn) => ipcRenderer.on("setup:progress", (_e, f) => fn(f)),
  onFail: (fn) => ipcRenderer.on("setup:fail", (_e, why) => fn(why)),
  retry: () => ipcRenderer.send("setup:retry"),
});
