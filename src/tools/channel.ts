/**
 * MCP tools for Discord channel management actions.
 *
 * Provides:
 * - discord_pin_message   – pin a message in a channel
 * - discord_unpin_message – unpin a message from a channel
 */
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createDiscordClient, extractToken } from '../discord/client.js';
import type { DiscordRestClient } from './guilds.js';

/** Parameters for pinning/unpinning a message. */
export interface PinMessageArgs {
  channel_id: string;
  message_id: string;
}

/**
 * Core handler: pin a message in a channel.
 * PUT /channels/{channel_id}/pins/{message_id}
 */
export async function handlePinMessage(
  rest: DiscordRestClient,
  args: PinMessageArgs,
): Promise<CallToolResult> {
  try {
    await rest.put(`/channels/${args.channel_id}/pins/${args.message_id}`);

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({ success: true }),
        },
      ],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return {
      content: [{ type: 'text' as const, text: JSON.stringify({ error: message }) }],
      isError: true,
    };
  }
}

/**
 * Core handler: unpin a message from a channel.
 * DELETE /channels/{channel_id}/pins/{message_id}
 */
export async function handleUnpinMessage(
  rest: DiscordRestClient,
  args: PinMessageArgs,
): Promise<CallToolResult> {
  try {
    await rest.delete(`/channels/${args.channel_id}/pins/${args.message_id}`);

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({ success: true }),
        },
      ],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return {
      content: [{ type: 'text' as const, text: JSON.stringify({ error: message }) }],
      isError: true,
    };
  }
}

/**
 * Registers channel-related MCP tools on the given server.
 */
export function registerChannelTools(server: McpServer): void {
  server.tool(
    'discord_pin_message',
    'Pin a message in a Discord channel.',
    {
      channel_id: z.string().describe('The ID of the Discord channel'),
      message_id: z.string().describe('The ID of the message to pin'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handlePinMessage(rest, args);
    },
  );

  server.tool(
    'discord_unpin_message',
    'Unpin a message from a Discord channel.',
    {
      channel_id: z.string().describe('The ID of the Discord channel'),
      message_id: z.string().describe('The ID of the message to unpin'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleUnpinMessage(rest, args);
    },
  );
}
