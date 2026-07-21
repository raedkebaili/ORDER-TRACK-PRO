// =============================================================================
// OrderTrack Pro - Settings Window Preload Script
// =============================================================================
// Minimal, isolated bridge for the network configuration (Host/Client) window.
// =============================================================================

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("settingsAPI", {
  getConfig: () => ipcRenderer.invoke("settings:get"),
  saveConfig: (cfg) => ipcRenderer.invoke("settings:save", cfg),
  restart: () => ipcRenderer.invoke("settings:restart"),
});
