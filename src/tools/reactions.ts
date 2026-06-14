/**
 * MCP tools for Discord message reactions, deletion, and editing.
 *
 * Provides:
 * - discord_add_reaction   – add a reaction emoji to a message
 * - discord_delete_message – delete a bot message
 * - discord_edit_message   – edit a bot message's content
 */
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createDiscordClient, extractToken } from '../discord/client.js';
import { truncateMessage } from '../utils/formatting.js';
import type { DiscordRestClient } from './guilds.js';
import { formatDiscordError } from '../utils/formatting.js';

/** Parameters for adding a reaction. */
export interface AddReactionArgs {
  channel_id: string;
  message_id: string;
  emoji: string;
}

/** Parameters for deleting a message. */
export interface DeleteMessageArgs {
  channel_id: string;
  message_id: string;
}

/** Parameters for editing a message. */
export interface EditMessageArgs {
  channel_id: string;
  message_id: string;
  content: string;
}

/**
 * Core handler: add a reaction emoji to a message.
 * URL-encodes the emoji parameter for path safety.
 */
export async function handleAddReaction(
  rest: DiscordRestClient,
  args: AddReactionArgs,
): Promise<CallToolResult> {
  try {
    const encoded = encodeURIComponent(args.emoji);
    await rest.put(
      `/channels/${args.channel_id}/messages/${args.message_id}/reactions/${encoded}/@me`,
    );

    return {
      content: [
        { type: 'text' as const, text: JSON.stringify({ success: true }) },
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
 * Core handler: delete a message.
 * Note: Discord REST only allows deleting the bot's own messages
 * or messages in channels where the bot has MANAGE_MESSAGES.
 */
export async function handleDeleteMessage(
  rest: DiscordRestClient,
  args: DeleteMessageArgs,
): Promise<CallToolResult> {
  try {
    await rest.delete(
      `/channels/${args.channel_id}/messages/${args.message_id}`,
    );

    return {
      content: [
        { type: 'text' as const, text: JSON.stringify({ success: true }) },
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
 * Core handler: edit a bot message's content.
 * Truncates content to 2000 characters before sending.
 */
export async function handleEditMessage(
  rest: DiscordRestClient,
  args: EditMessageArgs,
): Promise<CallToolResult> {
  try {
    const content = truncateMessage(args.content);

    const result = (await rest.patch(
      `/channels/${args.channel_id}/messages/${args.message_id}`,
      { body: { content } },
    )) as { id: string; content: string };

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            message_id: result.id,
            content: result.content,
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
 * Registers reaction/message-modification MCP tools on the given server.
 */
export function registerReactionTools(server: McpServer): void {
  server.tool(
    'discord_add_reaction',
    'Add a reaction emoji to a Discord message.',
    {
      channel_id: z
        .string()
        .describe('The ID of the channel containing the message'),
      message_id: z.string().describe('The ID of the message to react to'),
      emoji: z
        .string()
        .describe('The emoji to add (e.g. 👍, 😂, or custom emoji name)'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleAddReaction(rest, args);
    },
  );

  server.tool(
    'discord_delete_message',
    "Delete a message. The bot can only delete its own messages or messages in channels where it has MANAGE_MESSAGES permission.",
    {
      channel_id: z
        .string()
        .describe('The ID of the channel containing the message'),
      message_id: z.string().describe('The ID of the message to delete'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleDeleteMessage(rest, args);
    },
  );

  server.tool(
    'discord_edit_message',
    'Edit the bot\'s own message in a Discord channel.',
    {
      channel_id: z
        .string()
        .describe('The ID of the channel containing the message'),
      message_id: z.string().describe('The ID of the message to edit'),
      content: z.string().min(1).describe('New message content (max 2000 chars)'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleEditMessage(rest, args);
    },
  );
}
