#!/usr/bin/env bash
# Setup the Poke Recipe from CLI
# Usage: ./scripts/setup-recipe.sh <DEPLOYED_SERVER_URL>

set -euo pipefail

SERVER_URL="${1:-}"

if [ -z "$SERVER_URL" ]; then
  echo "Usage: ./scripts/setup-recipe.sh https://your-server.fly.dev"
  exit 1
fi

echo "Logging into Poke..."
npx poke@latest login

echo "Adding Discord MCP integration..."
npx poke@latest mcp add "${SERVER_URL}/sse" -n "Discord"

echo "Done! Go to https://poke.com/kitchen to publish your recipe."
