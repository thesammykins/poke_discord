/**
 * MCP tools for Discord user lookup and guild member search.
 *
 * Provides:
 * - discord_get_user            – get user info by ID
 * - discord_search_guild_members – search members in a guild
 */
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createDiscordClient, extractToken } from '../discord/client.js';
import { formatDiscordError } from '../utils/formatting.js';
import type { DiscordRestClient } from './guilds.js';
import type {
  RESTGetAPIUserResult,
  RESTGetAPIGuildMembersSearchResult,
} from 'discord-api-types/v10';

/** Parameters for getting a user. */
export interface GetUserArgs {
  user_id: string;
}

/** Parameters for searching guild members. */
export interface SearchGuildMembersArgs {
  guild_id: string;
  query: string;
  limit?: number;
}

/**
 * Core handler: get a Discord user by ID.
 */
export async function handleGetUser(
  rest: DiscordRestClient,
  args: GetUserArgs,
): Promise<CallToolResult> {
  try {
    const user = (await rest.get(`/users/${args.user_id}`)) as RESTGetAPIUserResult;

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            id: user.id,
            username: user.username,
            discriminator: user.discriminator,
            avatar: user.avatar ?? null,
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
 * Core handler: search for members in a guild by username/nickname.
 * Uses Discord's guild member search endpoint.
 */
export async function handleSearchGuildMembers(
  rest: DiscordRestClient,
  args: SearchGuildMembersArgs,
): Promise<CallToolResult> {
  try {
    const limit = Math.min(Math.max(args.limit ?? 10, 1), 100);
    const queryParams = new URLSearchParams();
    queryParams.set('query', args.query);
    queryParams.set('limit', String(limit));

    const results = (await rest.get(
      `/guilds/${args.guild_id}/members/search?${queryParams.toString()}`,
    )) as RESTGetAPIGuildMembersSearchResult;

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            members: results.map((member) => ({
              user: {
                id: member.user.id,
                username: member.user.username,
                discriminator: member.user.discriminator,
                avatar: member.user.avatar ?? null,
              },
              nick: member.nick ?? null,
              roles: member.roles,
            })),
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
 * Registers user-related MCP tools on the given server.
 */
export function registerUserTools(server: McpServer): void {
  server.tool(
    'discord_get_user',
    'Get information about a Discord user by their user ID.',
    {
      user_id: z.string().describe('The Discord user ID to look up'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleGetUser(rest, args);
    },
  );

  server.tool(
    'discord_search_guild_members',
    'Search for members in a Discord server (guild) by username or nickname.',
    {
      guild_id: z
        .string()
        .describe('The ID of the Discord server to search in'),
      query: z.string().describe('Search query for member names/nicks'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .default(10)
        .optional()
        .describe('Max results to return (1–100, default 10)'),
    },
    async (args, extra) => {
      const token = extractToken(extra.requestInfo ?? { headers: {} });
      const rest = createDiscordClient(token) as unknown as DiscordRestClient;
      return handleSearchGuildMembers(rest, args);
    },
  );
}
