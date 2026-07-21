// =============================================================================
// OrderTrack Pro - Electron Main Process
// =============================================================================
// This wraps the Next.js web app in an Electron shell for desktop distribution.
//
// Two run modes (ELECTRON_START_MODE env var):
//   - "production" (default): builds the Next.js app if needed, then runs
//     `next start` (optimized, production server). Used for the packaged
//     desktop app and for `npm start` in electron-app/.
//   - "development": runs `next dev` (hot reload, React/Next dev tooling)
//     against the live source in ../src. Used for `npm run dev`.
//
// Two connection modes (persisted in userData/connection-config.json):
//   - "host": this machine spawns its own local Next.js server (+ talks to
//     the PostgreSQL configured in .env) — this is the "server" computer.
//   - "client": this machine does NOT spawn a server; it simply opens the
//     window pointed at a remote OrderTrack Pro server URL (e.g. the "host"
//     machine's LAN address). This is how multiple users on different
//     computers share ONE server + ONE database at the same time
//     (true multi-user production support).
// =============================================================================

const { app, BrowserWindow, Menu, dialog, shell, ipcMain } = require("electron");
const { spawn } = require("child_process");
const path = require("path");
const http = require("http");
const fs = require("fs");

// ── Configuration ────────────────────────────────────
const NEXT_PORT = Number(process.env.ELECTRON_NEXT_PORT) || 3456;
const LOCAL_NEXT_URL = `http://localhost:${NEXT_PORT}`;
const START_MODE = (process.env.ELECTRON_START_MODE || "production").toLowerCase(); // "development" | "production"
const IS_DEV_MODE = START_MODE === "development";
const isPackagedApp = app.isPackaged;

let mainWindow = null;
let settingsWindow = null;
let nextServerProcess = null;

// ── Connection config (host vs client) ──────────────
// Stored per-user so each installation can independently decide whether it
// hosts the server or connects to a remote one, without touching .env.
function getConfigPath() {
  return path.join(app.getPath("userData"), "connection-config.json");
}

function loadConnectionConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && (parsed.mode === "host" || parsed.mode === "client")) return parsed;
  } catch {
    /* no config yet, use defaults */
  }
  return { mode: "host", serverUrl: LOCAL_NEXT_URL };
}

function saveConnectionConfig(cfg) {
  fs.writeFileSync(getConfigPath(), JSON.stringify(cfg, null, 2), "utf8");
}

let connectionConfig = loadConnectionConfig();

// ── Utility: Wait for server to be ready ─────────────
function waitForServer(url, maxRetries = 90, interval = 1000) {
  return new Promise((resolve, reject) => {
    let retries = 0;
    const check = () => {
      http
        .get(url + "/api/health", (res) => {
          if (res.statusCode === 200) resolve();
          else retry();
        })
        .on("error", retry);
    };
    const retry = () => {
      retries++;
      if (retries >= maxRetries) reject(new Error(`Server did not start after ${maxRetries} attempts`));
      else setTimeout(check, interval);
    };
    check();
  });
}

// ── Find project root ───────────────────────────────
function getProjectRoot() {
  if (!isPackagedApp) {
    // In development (packaged or not): electron-app/ is a subfolder of the project root
    return path.join(__dirname, "..");
  }
  // In a packaged production build: resources/app/ contains the built Next.js app
  return path.join(process.resourcesPath, "app");
}

// ── Start Next.js server (host mode only) ───────────
async function startNextServer() {
  const projectRoot = getProjectRoot();
  console.log(`[Electron] Mode: ${START_MODE} | Project root: ${projectRoot}`);

  // Check for .env
  const envPath = path.join(projectRoot, ".env");
  if (!fs.existsSync(envPath)) {
    console.log("[Electron] .env not found, creating default...");
    const defaultEnv = `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/otp_db
JWT_SECRET=electron-desktop-secret-change-in-production
NEXT_PUBLIC_APP_URL=http://localhost:${NEXT_PORT}`;
    fs.writeFileSync(envPath, defaultEnv);
  }

  // Check for node_modules
  const nodeModulesPath = path.join(projectRoot, "node_modules");
  if (!fs.existsSync(nodeModulesPath)) {
    console.log("[Electron] node_modules not found. Please run setup first.");
    dialog.showErrorBox(
      "Configuration requise",
      "Dépendances introuvables. Merci d'exécuter :\n\n  bash setup.sh\n\ndepuis la racine du projet, ou :\n\n  bash electron-app/setup-electron.sh\n\navant de relancer l'application."
    );
    app.quit();
    return;
  }

  // Auto-apply the database schema (idempotent), mirroring what setup.sh does,
  // so a freshly packaged app pointed at an empty PostgreSQL database works
  // out of the box without a manual `drizzle-kit push` step.
  try {
    console.log("[Electron] Applying database schema (drizzle-kit push)...");
    await new Promise((resolve) => {
      const pushProcess = spawn("npx", ["drizzle-kit", "push", "--force"], {
        cwd: projectRoot,
        env: { ...process.env },
        stdio: "pipe",
        shell: process.platform === "win32",
      });
      pushProcess.stdout.on("data", (d) => console.log(`[drizzle-kit] ${d.toString().trim()}`));
      pushProcess.stderr.on("data", (d) => console.error(`[drizzle-kit] ${d.toString().trim()}`));
      pushProcess.on("close", () => resolve()); // Never block startup on schema push issues.
      pushProcess.on("error", () => resolve());
    });
  } catch (err) {
    console.warn("[Electron] Schema push skipped:", err);
  }

  if (IS_DEV_MODE) {
    // ── Development mode: run `next dev` with hot reload ──
    console.log("[Electron] Starting Next.js DEV server on port", NEXT_PORT);
    nextServerProcess = spawn("npx", ["next", "dev", "--port", String(NEXT_PORT), "-H", "0.0.0.0"], {
      cwd: projectRoot,
      env: { ...process.env, PORT: String(NEXT_PORT) },
      stdio: ["pipe", "pipe", "pipe"],
      shell: process.platform === "win32",
    });
  } else {
    // ── Production mode: build (if needed) then `next start` ──
    const nextBuildPath = path.join(projectRoot, ".next");
    if (!fs.existsSync(nextBuildPath)) {
      console.log("[Electron] .next build not found, building...");
      try {
        const buildProcess = spawn("npx", ["next", "build"], {
          cwd: projectRoot,
          env: { ...process.env, PORT: String(NEXT_PORT) },
          stdio: "inherit",
          shell: process.platform === "win32",
        });
        await new Promise((resolve, reject) => {
          buildProcess.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`Build failed with code ${code}`))));
        });
      } catch (err) {
        console.error("[Electron] Build failed:", err);
        dialog.showErrorBox("Échec du build", String(err));
        app.quit();
        return;
      }
    }

    console.log("[Electron] Starting Next.js PRODUCTION server on port", NEXT_PORT);
    // Bind explicitly to 0.0.0.0 so other machines on the LAN can reach this
    // server when this computer is used in "host" mode for multi-user setups.
    nextServerProcess = spawn("npx", ["next", "start", "--port", String(NEXT_PORT), "-H", "0.0.0.0"], {
      cwd: projectRoot,
      env: { ...process.env, PORT: String(NEXT_PORT), NODE_ENV: "production" },
      stdio: ["pipe", "pipe", "pipe"],
      shell: process.platform === "win32",
    });
  }

  nextServerProcess.stdout.on("data", (data) => console.log(`[Next.js] ${data.toString().trim()}`));
  nextServerProcess.stderr.on("data", (data) => console.error(`[Next.js ERR] ${data.toString().trim()}`));
  nextServerProcess.on("error", (err) => {
    console.error("[Electron] Failed to start Next.js:", err);
    dialog.showErrorBox("Erreur serveur", `Impossible de démarrer le serveur :\n${err.message}`);
    app.quit();
  });

  try {
    await waitForServer(LOCAL_NEXT_URL);
    console.log("[Electron] Next.js server is ready!");
  } catch (err) {
    console.error("[Electron] Server timeout:", err);
    dialog.showErrorBox(
      "Délai dépassé",
      "Le serveur n'a pas pu démarrer à temps. Vérifiez que PostgreSQL est démarré et que DATABASE_URL (.env) est correct."
    );
    app.quit();
  }
}

// ── Keyboard shortcuts sent to the renderer ─────────
// The React app (src/app/page.tsx and OrdersView.tsx) listens for these via
// window.electronAPI.onShortcut(...) and reacts (switch tab, open modal, etc).
function sendShortcut(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("app-shortcut", action);
  }
}

// ── Build the application menu (also defines keyboard shortcuts) ───
function buildMenu() {
  const template = [
    {
      label: "Fichier",
      submenu: [
        { label: "Actualiser (recharger)", accelerator: "CmdOrCtrl+R", click: () => mainWindow?.reload() },
        { type: "separator" },
        { label: "Configuration réseau...", accelerator: "CmdOrCtrl+,", click: () => openSettingsWindow() },
        { type: "separator" },
        { label: "Déconnexion", accelerator: "CmdOrCtrl+L", click: () => sendShortcut("logout") },
        { type: "separator" },
        { label: "Quitter", accelerator: "CmdOrCtrl+Q", click: () => app.quit() },
      ],
    },
    {
      label: "Actions",
      submenu: [
        { label: "Nouvelle Commande", accelerator: "F2", click: () => sendShortcut("new-order") },
        { label: "Rechercher", accelerator: "F3", click: () => sendShortcut("search") },
        { label: "Actualiser les données", accelerator: "F5", click: () => sendShortcut("refresh") },
        { type: "separator" },
        { label: "Basculer le mode sombre", accelerator: "CmdOrCtrl+D", click: () => sendShortcut("toggle-dark") },
        { label: "Notifications", accelerator: "F4", click: () => sendShortcut("notifications") },
      ],
    },
    {
      label: "Navigation",
      submenu: [
        { label: "Tableau de bord", accelerator: "F6", click: () => sendShortcut("dashboard") },
        { label: "Commandes", accelerator: "F7", click: () => sendShortcut("orders") },
        { label: "Production", accelerator: "F8", click: () => sendShortcut("production") },
        { label: "Expédition", accelerator: "F9", click: () => sendShortcut("expedition") },
        { type: "separator" },
        { label: "Matières", accelerator: "CmdOrCtrl+Shift+M", click: () => sendShortcut("matieres") },
        { label: "Agences", accelerator: "CmdOrCtrl+Shift+A", click: () => sendShortcut("agencies") },
        { label: "Clients", accelerator: "CmdOrCtrl+Shift+C", click: () => sendShortcut("clients") },
        { type: "separator" },
        { label: "Utilisateurs (Admin)", accelerator: "CmdOrCtrl+Shift+U", click: () => sendShortcut("users") },
        { label: "Watchdog (Admin)", accelerator: "CmdOrCtrl+Shift+W", click: () => sendShortcut("watchdog") },
        { label: "Sauvegarde (Admin)", accelerator: "CmdOrCtrl+Shift+S", click: () => sendShortcut("backup") },
      ],
    },
    {
      label: "Affichage",
      submenu: [
        { label: "Plein écran", accelerator: "F11", click: () => mainWindow?.setFullScreen(!mainWindow.isFullScreen()) },
        { type: "separator" },
        { label: "Zoom avant", accelerator: "CmdOrCtrl+=", click: () => mainWindow?.webContents.setZoomLevel(mainWindow.webContents.getZoomLevel() + 0.1) },
        { label: "Zoom arrière", accelerator: "CmdOrCtrl+-", click: () => mainWindow?.webContents.setZoomLevel(mainWindow.webContents.getZoomLevel() - 0.1) },
        { label: "Réinitialiser le zoom", accelerator: "CmdOrCtrl+0", click: () => mainWindow?.webContents.setZoomLevel(0) },
        ...(IS_DEV_MODE ? [{ type: "separator" }, { label: "Outils de développement", accelerator: "F12", click: () => mainWindow?.webContents.toggleDevTools() }] : []),
      ],
    },
    {
      label: "Aide",
      submenu: [
        { label: "Raccourcis clavier", accelerator: "F1", click: () => showShortcutsHelp() },
        { type: "separator" },
        {
          label: "À propos",
          click: () =>
            dialog.showMessageBox(mainWindow, {
              type: "info",
              title: "OrderTrack Pro",
              message: `OrderTrack Pro v1.0.0 (${IS_DEV_MODE ? "Développement" : "Production"})`,
              detail: `Plateforme de suivi de commandes\nMode de connexion: ${connectionConfig.mode === "host" ? "Hébergement local (Host)" : "Client distant → " + connectionConfig.serverUrl}\n\n© 2024 OrderTrack Pro`,
            }),
        },
        { label: "Documentation", click: () => shell.openExternal("https://github.com/ordertrack-pro") },
      ],
    },
  ];

  return Menu.buildFromTemplate(template);
}

function showShortcutsHelp() {
  dialog.showMessageBox(mainWindow, {
    type: "info",
    title: "Raccourcis clavier",
    message: "Raccourcis clavier OrderTrack Pro",
    detail: [
      "F1        Afficher cette aide",
      "F2        Nouvelle commande",
      "F3        Rechercher",
      "F4        Notifications",
      "F5        Actualiser les données",
      "F6        Tableau de bord",
      "F7        Commandes",
      "F8        Production",
      "F9        Expédition",
      "F11       Plein écran",
      "",
      "Ctrl+D            Basculer mode sombre",
      "Ctrl+L            Déconnexion",
      "Ctrl+R            Recharger l'application",
      "Ctrl+ ,           Configuration réseau (mode multi-utilisateur)",
      "Ctrl+Shift+M      Matières",
      "Ctrl+Shift+A      Agences",
      "Ctrl+Shift+C      Clients",
      "Ctrl+Shift+U      Utilisateurs (Admin)",
      "Ctrl+Shift+W      Watchdog (Admin)",
      "Ctrl+Shift+S      Sauvegarde (Admin)",
      "Ctrl+Q            Quitter",
      "(⌘ à la place de Ctrl sur macOS)",
    ].join("\n"),
  });
}

// ── Settings window: choose Host vs Client mode ─────
function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 520,
    height: 440,
    resizable: false,
    minimizable: false,
    maximizable: false,
    title: "Configuration réseau — OrderTrack Pro",
    parent: mainWindow || undefined,
    modal: !!mainWindow,
    backgroundColor: "#0f172a",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, "settings-preload.js"),
    },
  });
  settingsWindow.setMenu(null);
  settingsWindow.loadFile(path.join(__dirname, "settings.html"));
  settingsWindow.on("closed", () => (settingsWindow = null));
}

ipcMain.handle("settings:get", () => ({
  ...connectionConfig,
  localUrl: LOCAL_NEXT_URL,
  mode_hint_host: "Cette machine héberge le serveur (Next.js + PostgreSQL). Les autres utilisateurs se connectent à son adresse réseau.",
  mode_hint_client: "Cette machine se connecte au serveur d'une autre machine (mode multi-utilisateur). Renseignez son adresse, par ex. http://192.168.1.10:3456",
}));

ipcMain.handle("settings:save", async (_event, cfg) => {
  const mode = cfg?.mode === "client" ? "client" : "host";
  let serverUrl = LOCAL_NEXT_URL;
  if (mode === "client") {
    serverUrl = String(cfg?.serverUrl || "").trim().replace(/\/+$/, "");
    if (!/^https?:\/\/.+/i.test(serverUrl)) {
      return { ok: false, error: "URL invalide. Exemple : http://192.168.1.10:3456" };
    }
  }
  connectionConfig = { mode, serverUrl };
  saveConnectionConfig(connectionConfig);
  return { ok: true };
});

ipcMain.handle("settings:restart", () => {
  app.relaunch();
  app.exit(0);
});

// ── Create the main window ──────────────────────────
function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: `OrderTrack Pro${IS_DEV_MODE ? " — Développement" : ""}${connectionConfig.mode === "client" ? " — Client" : ""}`,
    icon: path.join(__dirname, "assets", "icon.png"),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, "preload.js"),
    },
    show: false,
    backgroundColor: "#0f172a",
  });

  Menu.setApplicationMenu(buildMenu());

  mainWindow.loadURL(url);

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    if (IS_DEV_MODE) mainWindow.webContents.openDevTools({ mode: "detach" });
  });

  mainWindow.on("closed", () => (mainWindow = null));

  // Open external links in the system browser instead of inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (!targetUrl.startsWith(url.split("/").slice(0, 3).join("/"))) {
      shell.openExternal(targetUrl);
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  mainWindow.webContents.on("did-fail-load", (_e, errorCode, errorDescription) => {
    if (connectionConfig.mode === "client") {
      dialog.showErrorBox(
        "Connexion impossible",
        `Impossible de joindre le serveur distant (${connectionConfig.serverUrl}).\n\n${errorDescription} (${errorCode})\n\nVérifiez que le serveur "hôte" est démarré et accessible sur le réseau, ou changez la configuration via Fichier > Configuration réseau.`
      );
    }
  });
}

// ── App lifecycle ────────────────────────────────────
app.whenReady().then(async () => {
  if (connectionConfig.mode === "host") {
    await startNextServer();
    if (mainWindow === null) createWindow(LOCAL_NEXT_URL);
  } else {
    // Client mode: no local server is spawned; connect straight to the
    // configured remote OrderTrack Pro server (true multi-user setup).
    createWindow(connectionConfig.serverUrl);
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(connectionConfig.mode === "host" ? LOCAL_NEXT_URL : connectionConfig.serverUrl);
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  if (nextServerProcess) {
    console.log("[Electron] Shutting down Next.js server...");
    nextServerProcess.kill("SIGTERM");
    nextServerProcess = null;
  }
});

process.on("uncaughtException", (err) => {
  console.error("[Electron] Uncaught exception:", err);
});
