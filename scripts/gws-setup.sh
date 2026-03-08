#!/usr/bin/env bash
# Google Workspace CLI (gws) setup script
# Run this once to install and authenticate gws for Drive access.

set -e

echo "=== Google Workspace CLI Setup ==="
echo ""

# 1. Install gws if not present
if ! command -v gws &> /dev/null; then
  echo "[1/3] Installing gws..."
  npm install -g @googleworkspace/cli
  echo "      Done."
else
  echo "[1/3] gws already installed: $(gws --version 2>/dev/null || echo 'ok')"
fi

echo ""

# 2. Create config directory
GWS_CONFIG="$HOME/.config/gws"
mkdir -p "$GWS_CONFIG"

# 3. Check for client_secret.json
if [ ! -f "$GWS_CONFIG/client_secret.json" ]; then
  echo "[2/3] OAuth credentials not found at $GWS_CONFIG/client_secret.json"
  echo ""
  echo "      You need to create a Google Cloud OAuth app:"
  echo ""
  echo "      a) Go to: https://console.cloud.google.com/apis/credentials"
  echo "      b) Click 'Create Credentials' → 'OAuth client ID'"
  echo "      c) Application type: Desktop app"
  echo "      d) Enable these APIs in your project:"
  echo "         - Google Drive API"
  echo "         - Gmail API (optional)"
  echo "         - Google Calendar API (optional)"
  echo "      e) Download the JSON file"
  echo "      f) Save it to: $GWS_CONFIG/client_secret.json"
  echo ""
  echo "      Then re-run this script."
  exit 0
else
  echo "[2/3] OAuth credentials found."
fi

echo ""

# 4. Authenticate
echo "[3/3] Authenticating with Google..."
gws auth login

echo ""
echo "=== Setup complete! ==="
echo ""
echo "Quick Drive commands:"
echo "  npm run gws:drive                      # List recent files"
echo "  npm run gws:drive:search 'name = \"foo\"'  # Search by name"
echo "  gws drive files get --fileId <ID>      # Get file metadata"
echo "  gws drive files list --q 'trashed=false and mimeType=\"application/vnd.google-apps.folder\"'"
echo ""
echo "Full docs: https://github.com/googleworkspace/cli"
