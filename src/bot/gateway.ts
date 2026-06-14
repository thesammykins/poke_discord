/**
 * Discord Gateway connection via WebSocket.
 *
 * Connects to the Discord Gateway, listens for DM messages from the
 * configured owner, and invokes a callback for each qualifying message.
 * Only DMs from the owner (non-bot, non-guild, matching ownerId) are
 * forwarded; all other messages are silently ignored.
 */
import { WebSocketManager, WebSocketShardEvents } from '@discordjs/ws';
import { GatewayIntentBits, type GatewayDispatchPayload } from 'discord-api-types/v10';
import { createDiscordClient } from '../discord/client.js';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** A direct-message received from the owner that should be forwarded to Poke. */
export interface DmMessage {
  authorId: string;
  authorUsername: string;
  content: string;
  channelId: string;
  messageId: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Schema for the `MESSAGE_CREATE` gateway payload carried inside `data.d`.
 *
 * WARNING: We intentionally use weak typing here (Record<string, unknown>)
 * so that the gateway listener has exactly zero coupling to a specific
 * discord-api-types message version.  The fields we read (`id`, `author`,
 * `content`, `channel_id`, `guild_id`) have been stable for years.
 */
type MessagePayload = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

/**
 * Connect to the Discord Gateway and start listening for owner DMs.
 *
 * @param token       Discord bot token (same as used for REST).
 * @param ownerId     Discord user ID authorised to trigger Direct Mode.
 * @param onDm        Callback invoked for every valid DM from the owner.
 * @returns An object with a `stop()` function that gracefully tears down
 *          the gateway connection.
 */
export async function startGateway(
  token: string,
  ownerId: string,
  onDm: (msg: DmMessage) => void,
): Promise<{ stop: () => void }> {
  const rest = createDiscordClient(token);

  const manager = new WebSocketManager({
    token,
    intents:
      GatewayIntentBits.Guilds |
      GatewayIntentBits.GuildMessages |
      GatewayIntentBits.DirectMessages |
      GatewayIntentBits.MessageContent,
    rest,
    shardCount: 1,
  });

  manager.on(WebSocketShardEvents.Dispatch, (payload: GatewayDispatchPayload) => {
    // GatewayDispatchPayload is a discriminated union on `.t`.
    // We narrow only on the fields shared by ALL dispatch members.
    const raw = payload as { t?: string; d?: unknown };
    if (raw.t !== 'MESSAGE_CREATE') return;

    const data = raw.d as MessagePayload;
    if (!data) return;

    // Ignore guild messages — Direct Mode only handles DMs.
    if (data.guild_id != null) return;

    // Guard: only respond to the configured owner.
    const author = data.author as Record<string, unknown> | undefined;
    if (!author || author.id !== ownerId) return;

    // Guard: ignore the bot's own messages.
    if (author.bot) return;

    // Fire-and-forget typing indicator (don't block the main flow).
    const channelId = data.channel_id as string;
    const cid = encodeURIComponent(channelId);
    rest.post(`/channels/${cid}/typing`).catch(() => {
      // Typing indicator failures are non-critical — swallow.
    });

    const msg: DmMessage = {
      authorId: author.id as string,
      authorUsername: (author.username as string) || 'unknown',
      content: (data.content as string) || '',
      channelId,
      messageId: data.id as string,
    };

    onDm(msg);
  });

  await manager.connect();
  console.log('Discord bot connected');

  return {
    stop() {
      console.log('Discord bot disconnecting');
      manager.destroy();
    },
  };
}
