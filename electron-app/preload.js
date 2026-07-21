// =============================================================================
// OrderTrack Pro - Electron Preload Script
// =============================================================================
// Provides a secure bridge between Electron's main process and the Next.js
// renderer (the React app). Exposes only whitelisted APIs on `window.electronAPI`.
// =============================================================================

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  // App info
  platform: process.platform,
  isElectron: true,

  // Window controls
  minimize: () => ipcRenderer.send("window-minimize"),
  maximize: () => ipcRenderer.send("window-maximize"),
  close: () => ipcRenderer.send("window-close"),

  // Native notifications (optional use by the renderer)
  notify: (title, body) => {
    new Notification(title, { body });
  },

  // Keyboard shortcuts: subscribe to actions triggered from the Electron menu
  // (F2 = new order, F6 = dashboard, etc — see main.js buildMenu()).
  // Returns an unsubscribe function.
  onShortcut: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on("app-shortcut", listener);
    return () => ipcRenderer.removeListener("app-shortcut", listener);
  },
});
