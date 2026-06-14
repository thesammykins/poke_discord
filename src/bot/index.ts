/**
 * Discord Bot Bridge startup.
 *
 * Wires the Gateway listener to the Poke Inbound API forwarder.  When the
 * required environment variables are present this module establishes a
 * Discord Gateway connection that routes the owner's DMs to Poke.
 */
import { startGateway } from './gateway.js';
import { forwardToPoke } from './poke-bridge.js';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** Configuration needed to start the Direct Mode bot bridge. */
export interface BotConfig {
  token: string;
  ownerId: string;
  pokeApiKey: string;
  pokeApiUrl?: string;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

/**
 * Start the Discord Bot Bridge if the required configuration is provided.
 *
 * Reads env vars: `DISCORD_BOT_TOKEN`, `DISCORD_OWNER_ID`, `POKE_API_KEY`,
 * and optionally `POKE_API_URL` (defaults to `https://poke.com`).
 *
 * If any required variable is missing the function logs a message and
 * returns a no-op `{ stop }` object — the MCP server still runs fine.
 *
 * @returns An object with a `stop()` method for graceful shutdown.
 */
export async function startBot(config?: BotConfig): Promise<{ stop: () => Promise<void> }> {
  const token = config?.token ?? process.env.DISCORD_BOT_TOKEN;
  const ownerId = config?.ownerId ?? process.env.DISCORD_OWNER_ID;
  const pokeApiKey = config?.pokeApiKey ?? process.env.POKE_API_KEY;
  const pokeApiUrl = config?.pokeApiUrl ?? process.env.POKE_API_URL ?? 'https://poke.com';

  if (!token || !ownerId || !pokeApiKey) {
    console.log(
      'Direct Mode disabled (set DISCORD_BOT_TOKEN, DISCORD_OWNER_ID, and POKE_API_KEY to enable)',
    );
    return { stop: async () => {} };
  }

  console.log('Starting Discord Bot Bridge (Direct Mode)...');

  const gateway = await startGateway(token, ownerId, (msg) => {
    forwardToPoke(msg.content, msg.channelId, pokeApiKey, pokeApiUrl, token);
  });

  return {
    async stop() {
      gateway.stop();
    },
  };
}
