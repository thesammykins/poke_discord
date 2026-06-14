/**
 * MCP tools for Discord message reading and sending.
 *
 * Provides:
 * - discord_read_messages – read recent messages from a channel
 * - discord_send_message  – send a message to a channel
 */
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createDiscordClient, extractToken } from '../discord/client.js';
import { truncateMessage, formatTimestamp } from '../utils/formatting.js';
import type { DiscordRestClient } from './guilds.js';
import type {
  RESTGetAPIChannelMessagesResult,
  RESTPostAPIChannelMessageResult,
} from 'discord-api-types/v10';

/** Parameters for reading messages. */
export interface ReadMessagesArgs {
  channel_id: string;
  limit?: number;
  before?: string;
  query?: string;
}

/** Parameters for sending a message. */
export interface SendMessageArgs {
  channel_id: string;
  content: string;
  reply_to?: string;
  embed_title?: string;
  embed_description?: string;
  embed_url?: string;
  embed_color?: number;
}

/**
 * Core handler: read recent messages from a channel, with optional keyword filter.
 * Accepts a REST client directly so tests can pass a mock.
 */
export async function handleReadMessages(
  rest: DiscordRestClient,
  args: ReadMessagesArgs,
): Promise<CallToolResult> {
  try {
    const queryParams = new URLSearchParams();
    queryParams.set('limit', String(args.limit ?? 20));
    if (args.before) {
      queryParams.set('before', args.before);
    }

    const messages = (await rest.get(
      `/channels/${args.channel_id}/messages?${queryParams.toString()}`,
    )) as RESTGetAPIChannelMessagesResult;

    let filtered = messages.map((msg) => ({
      id: msg.id,
      author: {
        username: msg.author.username,
        id: msg.author.id,
      },
      content: msg.content,
      timestamp: msg.timestamp,
      embeds: msg.embeds ?? [],
    }));

    // Client-side keyword filter
    if (args.query) {
      const keyword = args.query.toLowerCase();
      filtered = filtered.filter((msg) =>
        msg.content.toLowerCase().includes(keyword),
      );
    }

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            messages: filtered.map((msg) => ({
              ...msg,
              timestamp: formatTimestamp(msg.timestamp),
            })),
          }),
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
 * Core handler: send a message to a channel.
 * Validates content length before making the API call.
 * Accepts a REST client directly so tests can pass a mock.
 */
export async function handleSendMessage(
  rest: DiscordRestClient,
  args: SendMessageArgs,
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
    const body: Record<string, unknown> = {
      content: truncateMessage(args.content),
    };

    if (args.reply_to) {
      body.message_reference = { message_id: args.reply_to };
    }

    // Build embed if any embed param is provided
    if (args.embed_title || args.embed_description) {
      body.embeds = [{
        title: args.embed_title,
        description: args.embed_description,
        url: args.embed_url,
        color: args.embed_color,
      }];
    }

    const result = (await rest.post(`/channels/${args.channel_id}/messages`, {
      body,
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
    const message = error instanceof Error ? error.message : 'Unknown error';
    return {
      content: [{ type: 'text' as const, text: JSON.stringify({ error: message }) }],
      isError: true,
    };
  }
}

/**
 * Registers message-related MCP tools on the given server.
 * Wires the extracted token/client through to the core handlers.
 */
export function registerMessageTools(server: McpServer): void {
  server.tool(
    'discord_read_messages',
    'Read recent messages from a Discord channel, with optional keyword filtering.',
    {
      channel_id: z.string().describe('The ID of the Discord channel to read from'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .default(20)
        .optional()
        .describe('Number of messages to fetch (1–100, default 20)'),
      before: z
        .string()
        .optional()
        .describe('Snowflake ID to fetch messages before this message'),
      query: z
        .string()
        .optional()
        .describe('Optional keyword to filter messages client-side (case-insensitive)'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleReadMessages(rest, args);
    },
  );

  server.tool(
    'discord_send_message',
    'Send a message to a Discord channel.',
    {
      channel_id: z.string().describe('The ID of the Discord channel to send to'),
      content: z.string().min(1).describe('The message content to send'),
      reply_to: z
        .string()
        .optional()
        .describe('Message ID to reply to (creates a reply/thread reference)'),
      embed_title: z
        .string()
        .optional()
        .describe('Title for a rich embed attached to the message'),
      embed_description: z
        .string()
        .optional()
        .describe('Description text for the embed'),
      embed_url: z
        .string()
        .optional()
        .describe('URL that the embed title links to'),
      embed_color: z
        .number()
        .int()
        .optional()
        .describe('Color of the embed sidebar, as a decimal integer'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleSendMessage(rest, args);
    },
  );
}
