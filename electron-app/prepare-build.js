#!/usr/bin/env node
// =============================================================================
// OrderTrack Pro - Prepare trimmed production dependencies for Electron packaging
// =============================================================================
// electron-builder's `extraResources` (see package.json) bundles a copy of
// the main project's node_modules into the packaged app. Bundling the FULL
// node_modules (including devDependencies like typescript, eslint,
// tailwindcss, postcss, @types/*, eslint-config-next...) is wasteful: those
// packages are only needed to BUILD the app, never to RUN it, yet they can
// account for hundreds of MB and make packaging very slow.
//
// This script creates a separate, trimmed copy of node_modules — containing
// only production dependencies — in `../.electron-build-deps/node_modules`,
// which `electron-builder` then bundles instead of the full dev node_modules.
// It leaves the real project node_modules (used for `npm run dev` / `build`)
// completely untouched.
//
// drizzle-kit is a devDependency but is re-installed on top: `main.js` needs
// it at runtime (`npx drizzle-kit push --force`) to auto-create the database
// schema the first time the packaged app is launched against an empty
// PostgreSQL database.
//
// Runs automatically before any `npm run build:*` / `build` script in this
// folder via npm's "pre<script>" hook convention (see package.json).
// Works cross-platform (Windows/macOS/Linux) since it's plain Node.js.
// =============================================================================

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const PROJECT_ROOT = path.join(__dirname, "..");
const BUILD_DEPS_DIR = path.join(PROJECT_ROOT, ".electron-build-deps");

function log(msg) {
  console.log(`[prepare-build] ${msg}`);
}

function dirSizeLabel(dir) {
  try {
    const out = execFileSync(process.platform === "win32" ? "powershell" : "du", process.platform === "win32"
      ? ["-Command", `"{0:N0} MB" -f ((Get-ChildItem '${dir}' -Recurse | Measure-Object -Property Length -Sum).Sum / 1MB)`]
      : ["-sh", dir]);
    return out.toString().trim();
  } catch {
    return "taille inconnue";
  }
}

function main() {
  log("Préparation des dépendances de production allégées pour le packaging Electron...");

  fs.rmSync(BUILD_DEPS_DIR, { recursive: true, force: true });
  fs.mkdirSync(BUILD_DEPS_DIR, { recursive: true });

  const pkgJsonPath = path.join(PROJECT_ROOT, "package.json");
  const pkgLockPath = path.join(PROJECT_ROOT, "package-lock.json");
  fs.copyFileSync(pkgJsonPath, path.join(BUILD_DEPS_DIR, "package.json"));
  if (fs.existsSync(pkgLockPath)) {
    fs.copyFileSync(pkgLockPath, path.join(BUILD_DEPS_DIR, "package-lock.json"));
  }

  // --omit=optional drops platform-specific native optional dependencies
  // (e.g. @next/swc-* compiler binaries, @img/sharp-* image codecs) that are
  // only used at BUILD time (`next build`) or by `next/image` on-the-fly
  // optimization (unused by this app). Verified: `next start` runs fine
  // without them — they account for ~250MB+ of dead weight otherwise.
  log("Installation des dépendances de production (npm ci --omit=dev --omit=optional)...");
  execFileSync("npm", ["ci", "--omit=dev", "--omit=optional", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: BUILD_DEPS_DIR,
    stdio: "inherit",
    shell: process.platform === "win32",
  });

  const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
  const drizzleKitVersion = (pkg.devDependencies && pkg.devDependencies["drizzle-kit"]) || "latest";
  log(`Installation de drizzle-kit@${drizzleKitVersion} (requis au runtime pour l'auto-migration du schéma)...`);
  execFileSync("npm", ["install", "--no-save", "--ignore-scripts", "--no-audit", "--no-fund", `drizzle-kit@${drizzleKitVersion}`], {
    cwd: BUILD_DEPS_DIR,
    stdio: "inherit",
    shell: process.platform === "win32",
  });

  // Explicitly remove native binaries that are verified to be unused at
  // RUNTIME by this app (only needed at `next build` time, or by features
  // this app doesn't use), regardless of how npm classifies them in the
  // lockfile. This is the single biggest size win (~250-300MB):
  //   - @next/swc-* : Next.js's Rust compiler binaries — only used by
  //     `next build`; `next start` serves the already-built output and
  //     runs fine without them (verified empirically).
  //   - @img/*      : sharp's native image codecs, used only by next/image
  //     on-the-fly optimization — this app doesn't use next/image.
  const nodeModulesDir = path.join(BUILD_DEPS_DIR, "node_modules");
  for (const entry of fs.existsSync(path.join(nodeModulesDir, "@next")) ? fs.readdirSync(path.join(nodeModulesDir, "@next")) : []) {
    if (entry.startsWith("swc-")) {
      fs.rmSync(path.join(nodeModulesDir, "@next", entry), { recursive: true, force: true });
    }
  }
  fs.rmSync(path.join(nodeModulesDir, "@img"), { recursive: true, force: true });
  // lightningcss-* : Tailwind/PostCSS's native CSS compiler binaries — only
  // used at `next build` time to generate globals.css; the compiled CSS is
  // already baked into the .next output, so it's not needed at runtime.
  for (const entry of fs.existsSync(nodeModulesDir) ? fs.readdirSync(nodeModulesDir) : []) {
    if (entry.startsWith("lightningcss")) {
      fs.rmSync(path.join(nodeModulesDir, entry), { recursive: true, force: true });
    }
  }

  const trimmedSize = dirSizeLabel(nodeModulesDir);
  const fullNodeModulesDir = path.join(PROJECT_ROOT, "node_modules");
  const fullSize = fs.existsSync(fullNodeModulesDir) ? dirSizeLabel(fullNodeModulesDir) : "n/a";
  log(`✓ Dépendances allégées prêtes: ${trimmedSize} (contre ${fullSize} pour le node_modules complet de développement).`);
}

main();
