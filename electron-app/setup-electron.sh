#!/usr/bin/env bash
# =============================================================================
# OrderTrack Pro - Electron Setup & Build Script
# =============================================================================
# Usage:
#   bash setup-electron.sh                  # Install deps & start Electron (PRODUCTION mode)
#   bash setup-electron.sh dev              # Install deps & start Electron (DEVELOPMENT mode, hot reload)
#   bash setup-electron.sh start            # Same as no-arg: production mode
#   bash setup-electron.sh build            # Build distributable for current OS (all targets)
#   bash setup-electron.sh build:all        # Build for all platforms (mac + win + linux)
#
# Windows-specific targets (can be built from Windows, or cross-built from
# Linux/macOS with Wine installed):
#   bash setup-electron.sh build:win-setup      # "Setup.exe" installer (NSIS) — transportable, installs everything on the target PC
#   bash setup-electron.sh build:win-portable   # Single bootable "Portable.exe" — no installation needed, runs directly
#   bash setup-electron.sh build:win-all        # Both the Setup installer AND the Portable exe
# =============================================================================

set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
BLUE='\033[0;34m'; CYAN='\033[0;36m'; NC='\033[0m'
BOLD='\033[1m'

MODE="${1:-start}"

print_ready_banner() {
    local mode_label="$1"
    echo -e "${GREEN}╔══════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║${NC}  🖥️   ${BOLD}OrderTrack Pro Desktop — Mode: $mode_label${NC}"
    echo -e "${GREEN}║${NC}  👤  ${BOLD}admin${NC} / 🔑 ${BOLD}admin123${NC}"
    echo -e "${GREEN}║${NC}  ⌨️   F1 = Aide sur les raccourcis clavier"
    echo -e "${GREEN}║${NC}  🌐  Fichier > Configuration réseau = mode multi-utilisateur"
    echo -e "${GREEN}╚══════════════════════════════════════════════════════╝${NC}"
    echo ""
}

# Windows targets (NSIS Setup / Portable) are built via electron-builder's
# rcedit tool, which requires Wine on non-Windows hosts to inject the icon
# and version info into the .exe. Without Wine, packaging fails silently
# (or with an easy-to-miss "wine is required" error) and NO .exe is produced.
check_wine_for_windows_build() {
    local os_name
    os_name=$(uname -s)
    if [[ "$os_name" != "Linux" && "$os_name" != "Darwin" ]]; then
        return 0 # Native Windows: Wine is not needed.
    fi
    if ! command -v wine &>/dev/null; then
        echo -e "${RED}✗ Wine n'est pas installé.${NC}"
        echo -e "${YELLOW}  Wine est requis pour construire des exécutables Windows (.exe) depuis Linux/macOS.${NC}"
        echo "  Installation :"
        echo "    Ubuntu/Debian : sudo dpkg --add-architecture i386 && sudo apt-get update && sudo apt-get install -y wine wine32 wine64"
        echo "    macOS (brew)  : brew install --cask wine-stable"
        echo ""
        echo "  Alternative : lancez ce build directement depuis une machine Windows (setup-electron.bat), où Wine n'est pas nécessaire."
        exit 1
    fi
    echo -e "  ${GREEN}✓${NC} Wine détecté ($(wine --version 2>/dev/null || echo 'version inconnue')) — requis pour signer/packager les .exe Windows"
}

# Building via `extraResources: ../node_modules` would bundle ALL dependencies,
# including devDependencies (typescript, eslint, tailwindcss, drizzle-kit,
# @types/*...) that are NOT needed to run the app, resulting in a huge,
# slow-to-package installer (700MB+ node_modules). `prepare-build.js` creates
# a separate, trimmed production-only copy of node_modules (kept OUTSIDE the
# project's real node_modules used for dev/build) that electron-builder uses
# instead (see "extraResources" in package.json). It's also wired as an npm
# "pre<script>" hook, so it runs automatically even if `npm run build:win`
# etc. are invoked directly instead of through this script.
prepare_prod_node_modules() {
    node "$SCRIPT_DIR/prepare-build.js"
}

# ── Banner ───────────────────────────────────────────
echo ""
echo -e "${BLUE}╔══════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║${NC}   ${BOLD}OrderTrack Pro - Electron Desktop App${NC}             ${BLUE}║${NC}"
echo -e "${BLUE}╚══════════════════════════════════════════════════════╝${NC}"
echo ""

# ── Determine project root ───────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

echo -e "${CYAN}Project root:${NC} $PROJECT_ROOT"
echo ""

# ── Step 1: Ensure main project is set up ────────────
echo -e "${YELLOW}[1/4]${NC} Checking main project..."

# Check .env
if [ ! -f "$PROJECT_ROOT/.env" ]; then
    echo -e "  ${YELLOW}→ .env not found, creating...${NC}"
    if [ -f "$PROJECT_ROOT/.env.example" ]; then
        cp "$PROJECT_ROOT/.env.example" "$PROJECT_ROOT/.env"
        # Generate JWT secret
        RANDOM_SECRET=$(openssl rand -hex 32 2>/dev/null || node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
        if [[ "$OSTYPE" == "darwin"* ]]; then
            sed -i '' "s/change-this-to-a-random-secret-string-at-least-32-chars/$RANDOM_SECRET/" "$PROJECT_ROOT/.env"
        else
            sed -i "s/change-this-to-a-random-secret-string-at-least-32-chars/$RANDOM_SECRET/" "$PROJECT_ROOT/.env"
        fi
    else
        cat > "$PROJECT_ROOT/.env" << ENVEOF
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/otp_db
JWT_SECRET=electron-desktop-app-secret-key-change-me
NEXT_PUBLIC_APP_URL=http://localhost:3456
ENVEOF
    fi
    echo -e "  ${GREEN}✓${NC} .env created"
else
    echo -e "  ${GREEN}✓${NC} .env exists"
fi

# Check database — parse connection info from the actual DATABASE_URL in
# .env instead of hardcoding "otp_db", so it always matches what the app uses.
echo -e "  ${CYAN}→ Checking database...${NC}"
DB_URL_LINE=$(grep "^DATABASE_URL=" "$PROJECT_ROOT/.env" 2>/dev/null | head -1)
DB_URL_VALUE="${DB_URL_LINE#DATABASE_URL=}"
if [[ "$DB_URL_VALUE" =~ ^postgres(ql)?://([^:]+):([^@]+)@([^:/]+):([0-9]+)/([A-Za-z0-9_\-]+) ]]; then
    DB_USER="${BASH_REMATCH[2]}"; DB_PASSWORD="${BASH_REMATCH[3]}"
    DB_HOST="${BASH_REMATCH[4]}"; DB_PORT="${BASH_REMATCH[5]}"; DB_NAME="${BASH_REMATCH[6]}"
else
    DB_USER="postgres"; DB_PASSWORD="postgres"; DB_HOST="127.0.0.1"; DB_PORT="5432"; DB_NAME="otp_db"
fi
export PGPASSWORD="$DB_PASSWORD"
if psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -lqt 2>/dev/null | cut -d '|' -f 1 | grep -qw "$DB_NAME"; then
    echo -e "  ${GREEN}✓${NC} Database '$DB_NAME' exists"
else
    echo -e "  ${YELLOW}→ Creating database '$DB_NAME'...${NC}"
    createdb -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$DB_NAME" 2>/dev/null || \
    psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -c "CREATE DATABASE $DB_NAME;" 2>/dev/null || \
    echo -e "  ${YELLOW}⚠ Could not auto-create. Make sure PostgreSQL is running.${NC}"
fi
unset PGPASSWORD

# Check node_modules
if [ ! -d "$PROJECT_ROOT/node_modules" ]; then
    echo -e "  ${YELLOW}→ Installing main project dependencies...${NC}"
    (cd "$PROJECT_ROOT" && npm install)
    echo -e "  ${GREEN}✓${NC} Dependencies installed"
else
    echo -e "  ${GREEN}✓${NC} node_modules exists"
fi

# Push schema
echo -e "  ${CYAN}→ Pushing database schema...${NC}"
(cd "$PROJECT_ROOT" && npx drizzle-kit push --force 2>/dev/null) || echo -e "  ${YELLOW}⚠ Schema push had warnings (may be OK)${NC}"
echo -e "  ${GREEN}✓${NC} Schema pushed"

echo ""

# ── Step 2: Build Next.js (production mode only) ─────
if [ "$MODE" != "dev" ]; then
    echo -e "${YELLOW}[2/4]${NC} Building Next.js app (production)..."
    (cd "$PROJECT_ROOT" && npm run build)
    echo -e "  ${GREEN}✓${NC} Next.js build complete"
else
    echo -e "${YELLOW}[2/4]${NC} Skipping build (development mode uses \`next dev\` with hot reload)"
fi
echo ""

# ── Step 3: Install Electron deps ────────────────────
echo -e "${YELLOW}[3/4]${NC} Installing Electron dependencies..."
cd "$SCRIPT_DIR"
npm install
echo -e "  ${GREEN}✓${NC} Electron dependencies installed"
echo ""

# ── Step 4: Run or Build ─────────────────────────────
case "$MODE" in
    start|run)
        echo -e "${YELLOW}[4/4]${NC} Starting Electron app (PRODUCTION mode)..."
        echo ""
        print_ready_banner "Production"
        ELECTRON_START_MODE=production npx electron .
        ;;
    dev)
        echo -e "${YELLOW}[4/4]${NC} Starting Electron app (DEVELOPMENT mode, hot reload)..."
        echo ""
        print_ready_banner "Développement"
        ELECTRON_START_MODE=development npx electron .
        ;;
    build)
        echo -e "${YELLOW}[4/4]${NC} Building Electron distributable..."
        OS_NAME=$(uname -s)
        case "$OS_NAME" in
            Darwin)  TARGET="--mac" ;;
            Linux)   TARGET="--linux" ;;
            MINGW*|MSYS*|CYGWIN*) TARGET="--win"; check_wine_for_windows_build ;;
            *)       TARGET="--linux" ;;
        esac
        prepare_prod_node_modules
        npx electron-builder $TARGET
        echo ""
        echo -e "${GREEN}✓ Build complete! Check dist-electron/ folder${NC}"
        ls -lh dist-electron/*.exe dist-electron/*.dmg dist-electron/*.AppImage dist-electron/*.deb 2>/dev/null || true
        ;;
    build:all)
        echo -e "${YELLOW}[4/4]${NC} Building for all platforms..."
        check_wine_for_windows_build
        prepare_prod_node_modules
        npx electron-builder --mac --win --linux
        echo ""
        echo -e "${GREEN}✓ Multi-platform build complete!${NC}"
        ;;
    build:win-setup)
        echo -e "${YELLOW}[4/4]${NC} Building Windows Setup installer (NSIS)..."
        echo -e "  ${CYAN}→${NC} Produces a single 'OrderTrack Pro-Setup-<version>-x64.exe'"
        echo -e "  ${CYAN}→${NC} Transportable: copy it to any Windows PC and run it to install the app (Start Menu + Desktop shortcuts, uninstaller included)."
        check_wine_for_windows_build
        prepare_prod_node_modules
        npx electron-builder --win nsis
        echo ""
        echo -e "${GREEN}✓ Setup installer built!${NC}"
        ls -lh dist-electron/*.exe 2>/dev/null || echo -e "${RED}⚠ Aucun .exe trouvé dans dist-electron/ — vérifiez les messages d'erreur ci-dessus.${NC}"
        ;;
    build:win-portable)
        echo -e "${YELLOW}[4/4]${NC} Building Windows Portable (bootable) exe..."
        echo -e "  ${CYAN}→${NC} Produces a single 'OrderTrack Pro-Portable-<version>-x64.exe'"
        echo -e "  ${CYAN}→${NC} No installation required: copy it anywhere (USB key, shared folder...) and double-click to run."
        check_wine_for_windows_build
        prepare_prod_node_modules
        npx electron-builder --win portable
        echo ""
        echo -e "${GREEN}✓ Portable exe built!${NC}"
        ls -lh dist-electron/*.exe 2>/dev/null || echo -e "${RED}⚠ Aucun .exe trouvé dans dist-electron/ — vérifiez les messages d'erreur ci-dessus.${NC}"
        ;;
    build:win-all)
        echo -e "${YELLOW}[4/4]${NC} Building both Windows Setup installer AND Portable exe..."
        check_wine_for_windows_build
        prepare_prod_node_modules
        npx electron-builder --win nsis portable
        echo ""
        echo -e "${GREEN}✓ Windows builds complete!${NC}"
        ls -lh dist-electron/*.exe 2>/dev/null || echo -e "${RED}⚠ Aucun .exe trouvé dans dist-electron/ — vérifiez les messages d'erreur ci-dessus.${NC}"
        ;;
    *)
        echo -e "${RED}Unknown mode: $MODE${NC}"
        echo "Usage: bash setup-electron.sh [start|dev|build|build:all|build:win-setup|build:win-portable|build:win-all]"
        exit 1
        ;;
esac
