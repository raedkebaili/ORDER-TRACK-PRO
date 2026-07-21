#!/usr/bin/env bash
# =============================================================================
# OrderTrack Pro - One-Click Setup Script
# =============================================================================
# Usage:  bash setup.sh
# 
# This script will:
#   1. Check prerequisites (Node.js, npm, PostgreSQL)
#   2. Auto-create .env from .env.example if missing
#   3. Auto-create PostgreSQL database if missing
#   4. Install npm dependencies
#   5. Push database schema (create tables)
#   6. Start the development server
# =============================================================================

set -euo pipefail

# ── Colors ───────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
BLUE='\033[0;34m'; CYAN='\033[0;36m'; NC='\033[0m'
BOLD='\033[1m'

# ── Banner ───────────────────────────────────────────
echo ""
echo -e "${BLUE}╔══════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║${NC}     ${BOLD}OrderTrack Pro - Setup Script${NC}                   ${BLUE}║${NC}"
echo -e "${BLUE}║${NC}     Plateforme de Suivi de Commandes                ${BLUE}║${NC}"
echo -e "${BLUE}╚══════════════════════════════════════════════════════╝${NC}"
echo ""

# ── Step 1: Check prerequisites ──────────────────────
echo -e "${YELLOW}[1/6]${NC} Checking prerequisites..."

# Node.js
if ! command -v node &>/dev/null; then
    echo -e "${RED}✗ Node.js is not installed. Please install Node.js 18+ first.${NC}"
    echo "  Download: https://nodejs.org"
    exit 1
fi
NODE_VERSION=$(node -v | sed 's/v//' | cut -d. -f1)
echo -e "  ${GREEN}✓${NC} Node.js $(node -v)"

# npm
if ! command -v npm &>/dev/null; then
    echo -e "${RED}✗ npm is not installed.${NC}"
    exit 1
fi
echo -e "  ${GREEN}✓${NC} npm $(npm -v)"

# PostgreSQL (psql)
if ! command -v psql &>/dev/null; then
    echo -e "${RED}✗ PostgreSQL client (psql) is not found.${NC}"
    echo "  Please install PostgreSQL 14+ first."
    echo "  macOS:  brew install postgresql@16"
    echo "  Ubuntu: sudo apt install postgresql postgresql-client"
    echo "  Windows: https://www.postgresql.org/download/"
    exit 1
fi
echo -e "  ${GREEN}✓${NC} PostgreSQL client $(psql --version | head -1)"

# Check if PostgreSQL server is running
if ! pg_isready -q 2>/dev/null; then
    echo -e "${YELLOW}  ⚠ PostgreSQL server does not appear to be running.${NC}"
    echo "  Attempting common start commands..."
    if command -v pg_ctlcluster &>/dev/null; then
        sudo pg_ctlcluster 16 main start 2>/dev/null || \
        sudo pg_ctlcluster 15 main start 2>/dev/null || \
        sudo pg_ctlcluster 14 main start 2>/dev/null || true
    elif command -v brew &>/dev/null && brew services list 2>/dev/null | grep -q postgresql; then
        brew services start postgresql@16 2>/dev/null || \
        brew services start postgresql@15 2>/dev/null || \
        brew services start postgresql@14 2>/dev/null || true
    elif command -v systemctl &>/dev/null; then
        sudo systemctl start postgresql 2>/dev/null || true
    fi
    sleep 2
    if ! pg_isready -q 2>/dev/null; then
        echo -e "${YELLOW}  ⚠ Could not auto-start PostgreSQL. Please start it manually.${NC}"
        echo "  The script will continue, but database creation may fail."
    else
        echo -e "  ${GREEN}✓${NC} PostgreSQL is now running"
    fi
else
    echo -e "  ${GREEN}✓${NC} PostgreSQL server is running"
fi

echo ""

# ── Step 2: Auto-create .env ─────────────────────────
echo -e "${YELLOW}[2/6]${NC} Setting up environment file..."

if [ -f ".env" ]; then
    echo -e "  ${GREEN}✓${NC} .env already exists, preserving it"
    # Ensure DATABASE_URL is set
    if ! grep -q "^DATABASE_URL=" .env; then
        echo "DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/otp_db" >> .env
        echo -e "  ${CYAN}  → Added DATABASE_URL to existing .env${NC}"
    fi
    if ! grep -q "^JWT_SECRET=" .env; then
        RANDOM_SECRET=$(openssl rand -hex 32 2>/dev/null || node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
        echo "JWT_SECRET=$RANDOM_SECRET" >> .env
        echo -e "  ${CYAN}  → Added JWT_SECRET to existing .env${NC}"
    fi
else
    if [ -f ".env.example" ]; then
        cp .env.example .env
        # Generate a random JWT secret
        RANDOM_SECRET=$(openssl rand -hex 32 2>/dev/null || node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
        if [[ "$OSTYPE" == "darwin"* ]]; then
            sed -i '' "s/change-this-to-a-random-secret-string-at-least-32-chars/$RANDOM_SECRET/" .env
        else
            sed -i "s/change-this-to-a-random-secret-string-at-least-32-chars/$RANDOM_SECRET/" .env
        fi
        echo -e "  ${GREEN}✓${NC} .env created from .env.example with secure JWT secret"
    else
        cat > .env << 'ENVEOF'
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/otp_db
JWT_SECRET=dev-secret-change-in-production-please-use-a-random-string
NEXT_PUBLIC_APP_URL=http://localhost:3000
ENVEOF
        echo -e "  ${GREEN}✓${NC} .env created with default values"
    fi
fi

# Source the .env
set -a; source .env; set +a

echo ""

# ── Step 3: Auto-create database ─────────────────────
echo -e "${YELLOW}[3/6]${NC} Setting up database..."

# Parse DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME from the actual
# DATABASE_URL found in .env, instead of hardcoding them. This ensures the
# database that gets created always matches what the app will connect to.
if [[ "$DATABASE_URL" =~ ^postgres(ql)?://([^:]+):([^@]+)@([^:/]+):([0-9]+)/([A-Za-z0-9_\-]+) ]]; then
    DB_USER="${BASH_REMATCH[2]}"
    DB_PASSWORD="${BASH_REMATCH[3]}"
    DB_HOST="${BASH_REMATCH[4]}"
    DB_PORT="${BASH_REMATCH[5]}"
    DB_NAME="${BASH_REMATCH[6]}"
else
    echo -e "${YELLOW}  ⚠ Could not parse DATABASE_URL, falling back to defaults${NC}"
    DB_NAME="otp_db"
    DB_USER="postgres"
    DB_PASSWORD="postgres"
    DB_HOST="127.0.0.1"
    DB_PORT="5432"
fi

# Export PGPASSWORD so psql doesn't prompt
export PGPASSWORD="$DB_PASSWORD"

# Check if database exists
if psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -lqt 2>/dev/null | cut -d '|' -f 1 | grep -qw "$DB_NAME"; then
    echo -e "  ${GREEN}✓${NC} Database '$DB_NAME' already exists"
else
    echo -e "  ${CYAN}→ Creating database '$DB_NAME'...${NC}"
    if createdb -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$DB_NAME" 2>/dev/null; then
        echo -e "  ${GREEN}✓${NC} Database '$DB_NAME' created successfully"
    else
        echo -e "${YELLOW}  ⚠ Could not auto-create database. Trying via psql...${NC}"
        if psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -c "CREATE DATABASE $DB_NAME;" 2>/dev/null; then
            echo -e "  ${GREEN}✓${NC} Database '$DB_NAME' created via psql"
        else
            echo -e "${RED}  ✗ Failed to create database. Please create it manually:${NC}"
            echo "    createdb -U $DB_USER $DB_NAME"
            echo "    OR: psql -U $DB_USER -c 'CREATE DATABASE $DB_NAME;'"
            exit 1
        fi
    fi
fi

unset PGPASSWORD

echo ""

# ── Step 4: Install dependencies ─────────────────────
echo -e "${YELLOW}[4/6]${NC} Installing npm dependencies..."
npm install
echo -e "  ${GREEN}✓${NC} Dependencies installed"
echo ""

# ── Step 5: Push database schema ─────────────────────
echo -e "${YELLOW}[5/6]${NC} Pushing database schema..."

# The drizzle.config.ts reads DATABASE_URL from .env automatically
npx drizzle-kit push
echo -e "  ${GREEN}✓${NC} Database schema applied"
echo ""

# ── Step 6: Start dev server ─────────────────────────
echo -e "${YELLOW}[6/6]${NC} Starting development server..."
echo ""
echo -e "${GREEN}╔══════════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║${NC}  ${BOLD}OrderTrack Pro is ready!${NC}                          ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}                                                      ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}  🌐  ${CYAN}http://localhost:3000${NC}                            ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}  👤  Login:    ${BOLD}admin${NC}                                  ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}  🔑  Password: ${BOLD}admin123${NC}                               ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}                                                      ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}  Press Ctrl+C to stop the server                     ${GREEN}║${NC}"
echo -e "${GREEN}╚══════════════════════════════════════════════════════╝${NC}"
echo ""

npm run dev
