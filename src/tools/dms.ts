/**
 * MCP tools for Discord direct messages.
 *
 * Provides:
 * - discord_send_dm – send a direct message to a user
 */
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createDiscordClient, extractToken } from '../discord/client.js';
import { truncateMessage, formatDiscordError } from '../utils/formatting.js';
import type { DiscordRestClient } from './guilds.js';
import type { RESTPostAPIChannelMessageResult } from 'discord-api-types/v10';

/** Parameters for sending a DM. */
export interface SendDmArgs {
  user_id: string;
  content: string;
}

/**
 * Core handler: send a DM to a user.
 * Two-step process:
 * 1. POST /users/@me/channels with { recipient_id } to get or create a DM channel
 * 2. POST /channels/{dm_channel_id}/messages with the content
 * Content is truncated to 2000 characters.
 */
export async function handleSendDm(
  rest: DiscordRestClient,
  args: SendDmArgs,
): Promise<CallToolResult> {
  // Validate content length before making any API call
  if (args.content.length > 2000) {
    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            error: `Message content exceeds Discord's 2000 character limit (${args.content.length} chars)`,
          }),
        },
      ],
      isError: true,
    };
  }

  try {
    // Step 1: get or create DM channel
    let dmChannel: { id: string };

    try {
      dmChannel = (await rest.post('/users/@me/channels', {
        body: { recipient_id: args.user_id },
      })) as { id: string };
    } catch (error) {
      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              error: `Cannot open DM with user ${args.user_id}: ${formatDiscordError(error)}`,
            }),
          },
        ],
        isError: true,
      };
    }

    // Step 2: send message to the DM channel
    const content = truncateMessage(args.content);

    const result = (await rest.post(`/channels/${dmChannel.id}/messages`, {
      body: { content },
    })) as RESTPostAPIChannelMessageResult;

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            message_id: result.id,
            channel_id: result.channel_id,
            timestamp: result.timestamp,
          }),
        },
      ],
    };
  } catch (error) {
    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({ error: formatDiscordError(error) }),
        },
      ],
      isError: true,
    };
  }
}

/**
 * Registers DM MCP tools on the given server.
 */
export function registerDmTools(server: McpServer): void {
  server.tool(
    'discord_send_dm',
    'Send a direct message (DM) to a Discord user.',
    {
      user_id: z.string().describe('The Discord user ID to send a DM to'),
      content: z.string().min(1).describe('The message content to send (max 2000 chars)'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleSendDm(rest, args);
    },
  );
}
