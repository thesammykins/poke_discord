/**
 * Poke Inbound API bridge.
 *
 * Forwards Discord DM messages to Poke's Inbound API so Poke can process
 * them and reply through the MCP `discord_send_message` tool.  On failure
 * the function sends an apology DM back to the user directly via REST.
 */
import { createDiscordClient } from '../discord/client.js';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Forward a Discord DM to Poke for processing.
 *
 * Composes a message instructing Poke to reply via `discord_send_message`
 * to the given DM channel, then POSTs it to the Poke Inbound API.
 *
 * If the POST fails at any stage (network, non-2xx, JSON parse error) a
 * fallback DM is sent to the user so they know the bridge is down.
 *
 * @param message      The raw text the owner sent from Discord.
 * @param dmChannelId  The DM channel ID for replies (and fallback errors).
 * @param pokeApiKey   Poke Kitchen API key (V2, not `pk_` prefixed).
 * @param pokeApiUrl   Base URL of the Poke API.
 * @param discordToken Discord bot token for REST calls (used for the
 *                     fallback DM only — the forward itself does not
 *                     touch Discord's API).
 */
export async function forwardToPoke(
  message: string,
  dmChannelId: string,
  pokeApiKey: string,
  pokeApiUrl: string,
  discordToken: string,
): Promise<void> {
  const pokeMessage =
    `User sent via Discord DM: ${message}\n\nReply using discord_send_message to channel_id: ${dmChannelId}. Keep it concise.`;

  try {
    const res = await fetch(`${pokeApiUrl}/api/v1/inbound/api-message`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pokeApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message: pokeMessage }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '<unable to read body>');
      throw new Error(`Poke API returned ${res.status}: ${body}`);
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unknown error';
    console.error('forwardToPoke failed:', reason);

    // Best-effort fallback DM so the user isn't left wondering.
    try {
      const rest = createDiscordClient(discordToken);
      const cid = encodeURIComponent(dmChannelId);
      await rest.post(`/channels/${cid}/messages`, {
        body: {
          content: `Sorry, I couldn't reach Poke right now. Error: ${reason}`,
        },
      });
    } catch (dmErr) {
      console.error('Failed to send fallback DM:', dmErr);
    }
  }
}
