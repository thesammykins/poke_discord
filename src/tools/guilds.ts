/**
 * MCP tools for Discord guild (server) and channel listing.
 *
 * Provides:
 * - discord_list_guilds  – list servers the bot is in
 * - discord_list_channels – list text channels in a server
 */
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createDiscordClient, extractToken } from '../discord/client.js';
import type {
  RESTGetAPICurrentUserGuildsResult,
  RESTGetAPIGuildChannelsResult,
} from 'discord-api-types/v10';

/** REST client interface that both the real @discordjs/rest and test mocks satisfy. */
export interface DiscordRestClient {
  get(url: string): Promise<unknown>;
  post(url: string, options?: { body?: unknown }): Promise<unknown>;
  put(url: string, options?: { body?: unknown }): Promise<unknown>;
  delete(url: string): Promise<unknown>;
  patch(url: string, options?: { body?: unknown }): Promise<unknown>;
}

/**
 * Core handler: list all guilds the bot belongs to.
 * Accepts a REST client directly so tests can pass a mock.
 */
export async function handleListGuilds(rest: DiscordRestClient): Promise<CallToolResult> {
  try {
    const guilds =
      (await rest.get('/users/@me/guilds')) as RESTGetAPICurrentUserGuildsResult;

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            guilds: guilds.map((g) => ({
              id: g.id,
              name: g.name,
              icon: g.icon ?? null,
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
 * Required Discord bot permissions for the generated invite URL.
 * Read Messages, Send Messages, Read Message History, Add Reactions,
 * Manage Messages (for pin/unpin/delete), Embed Links, Attach Files.
 */
const REQUIRED_PERMISSIONS =
  0x0000000000000800n | // Send Messages
  0x0000000000000400n | // Read Messages
  0x0000000000010000n | // Read Message History
  0x0000000000000040n | // Add Reactions
  0x0000000000002000n | // Manage Messages (pin/unpin, delete)
  0x0000000000004000n | // Embed Links
  0x0000000000008000n;  // Attach Files

/** Required OAuth2 scopes for the bot invite URL. */
const REQUIRED_SCOPES = ['bot', 'applications.commands'];

/**
 * Core handler: generate a Discord bot invite URL with correct permissions.
 * Fetches the bot's application/client ID from the Discord API.
 */
export async function handleGenerateInvite(
  rest: DiscordRestClient,
  args: { guild_id?: string },
): Promise<CallToolResult> {
  try {
    // Fetch the bot's application info to get the client ID
    const app = (await rest.get('/oauth2/applications/@me')) as {
      id: string;
      name: string;
    };

    const params = new URLSearchParams();
    params.set('client_id', app.id);
    params.set('permissions', REQUIRED_PERMISSIONS.toString());
    params.set('scope', REQUIRED_SCOPES.join(' '));

    // Pre-select a specific guild if requested (Discord will redirect to that server)
    if (args.guild_id) {
      params.set('guild_id', args.guild_id);
      params.set('disable_guild_select', 'true');
    }

    const inviteUrl = `https://discord.com/oauth2/authorize?${params.toString()}`;

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            invite_url: inviteUrl,
            bot_name: app.name,
            permissions: REQUIRED_PERMISSIONS.toString(),
            guild_specific: !!args.guild_id,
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
 * Core handler: list text channels in a guild.
 * Accepts a REST client directly so tests can pass a mock.
 */
export async function handleListChannels(
  rest: DiscordRestClient,
  args: { guild_id: string },
): Promise<CallToolResult> {
  try {
    const channels =
      (await rest.get(`/guilds/${args.guild_id}/channels`)) as RESTGetAPIGuildChannelsResult;

    // Filter to text channels only (type 0 = GUILD_TEXT)
    const textChannels = channels
      .filter((ch) => ch.type === 0)
      .map((ch) => ({
        id: ch.id,
        name: ch.name,
        type: ch.type,
        topic: ('topic' in ch ? ch.topic : null) as string | null,
      }));

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({ channels: textChannels }),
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
 * Registers guild-related MCP tools on the given server.
 * Wires the extracted token/client through to the core handlers.
 */
export function registerGuildTools(server: McpServer): void {
  server.tool(
    'discord_list_guilds',
    'List all Discord servers (guilds) the bot is a member of.',
    {},
    async (_args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleListGuilds(rest);
    },
  );

  server.tool(
    'discord_list_channels',
    'List text channels in a Discord server.',
    {
      guild_id: z.string().describe('The ID of the Discord server (guild)'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleListChannels(rest, args);
    },
  );

  server.tool(
    'discord_generate_invite',
    'Generate a Discord bot invite URL with the correct permissions. Use this when a user asks to add the bot to their server. Optionally pre-select a specific guild_id to lock the invite to one server.',
    {
      guild_id: z
        .string()
        .optional()
        .describe('Optional server ID to pre-select in the invite (locks invite to that server)'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleGenerateInvite(rest, args);
    },
  );
}
