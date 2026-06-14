/**
 * Discord REST client factory and token extraction helper.
 * Creates a REST client pre-configured with the bot token. The token is
 * extracted from the Authorization header and passed here – it is never
 * stored or logged.
 */
import { REST } from '@discordjs/rest';
import type { IsomorphicHeaders } from '@modelcontextprotocol/sdk/types.js';

/**
 * Creates a Discord REST client configured with the given bot token.
 * Uses Discord API v10.
 */
export function createDiscordClient(token: string): REST {
  const rest = new REST({ version: '10' });
  rest.setToken(token);
  return rest;
}

/**
 * Extracts a Bearer token from an Authorization header.
 * Throws if the header is missing, empty, or malformed.
 *
 * Accepts any object with a `headers` property that is an IsomorphicHeaders record
 * (matches the shape provided by the MCP SDK's extra.requestInfo).
 */
export function extractToken(request: { headers: IsomorphicHeaders }): string {
  const authHeader = request.headers['authorization'];
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;

  if (!raw) {
    throw new Error('Missing Authorization header. Provide a Discord bot token as "Bearer <token>".');
  }

  const match = raw.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    throw new Error('Malformed Authorization header. Expected format: "Bearer <token>".');
  }

  return match[1].trim();
}
