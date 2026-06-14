/**
 * Tests for Discord guild & channel tools:
 *   - discord_list_guilds   (handleListGuilds)
 *   - discord_list_channels (handleListChannels)
 *
 * Covers success paths, structured error responses (token missing, 403
 * Forbidden), and edge cases (empty results).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Handlers under test – these export plain functions that accept a REST
// client and return a CallToolResult.
import { handleListGuilds, handleListChannels, handleGenerateInvite } from '../../src/tools/guilds.js';

import { createMockRest, MockRest } from '../setup.js';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const sampleGuilds = [
  { id: '100000000000000001', name: 'Test Server', icon: 'abc123' },
  { id: '100000000000000002', name: 'Dev Server', icon: null },
];

const sampleChannels = [
  { id: '200000000000000001', name: 'general', type: 0, topic: 'Welcome!' },
  { id: '200000000000000002', name: 'random', type: 0, topic: null },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal DiscordAPIError-like object (has code + message). */
function discordError(code: number, message: string): Error {
  const err = new Error(message);
  (err as Error & { code: number }).code = code;
  return err;
}

describe('handleListGuilds', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success -----------------------------------------------------------

  it('returns a list of guilds when the API responds normally', async () => {
    // Arrange: mock GET /users/@me/guilds to return sample data
    rest.get.mockResolvedValueOnce(sampleGuilds);

    // Act
    const result = await handleListGuilds(rest);

    // Assert
    expect(rest.get).toHaveBeenCalledOnce();
    expect(result.isError).toBeFalsy();
    expect(result.content[0].type).toBe('text');
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.guilds).toHaveLength(2);
    expect(parsed.guilds[0].id).toBe('100000000000000001');
    expect(parsed.guilds[0].name).toBe('Test Server');
  });

  // -- Error: token missing / 401 ----------------------------------------

  it('returns a structured error when token is missing (API returns 401)', async () => {
    // Arrange: the REST client throws a 401-style Discord error
    rest.get.mockRejectedValueOnce(discordError(401, '401: Unauthorized'));

    // Act
    const result = await handleListGuilds(rest);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].type).toBe('text');
    expect(result.content[0].text).toContain('Unauthorized');
  });

  // -- Error: 403 Forbidden ----------------------------------------------

  it('returns a structured error when Discord returns 403 Forbidden', async () => {
    rest.get.mockRejectedValueOnce(discordError(403, '403: Forbidden'));

    const result = await handleListGuilds(rest);

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('403');
  });

  // -- Edge: empty guild list --------------------------------------------

  it('returns an empty guild list when the bot is in no servers', async () => {
    rest.get.mockResolvedValueOnce([]);

    const result = await handleListGuilds(rest);

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.guilds).toEqual([]);
  });
});

describe('handleListChannels', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success -----------------------------------------------------------

  it('returns a list of channels for a valid guild_id', async () => {
    rest.get.mockResolvedValueOnce(sampleChannels);

    const result = await handleListChannels(rest, {
      guild_id: '100000000000000001',
    });

    expect(rest.get).toHaveBeenCalledOnce();
    // Verify it passes the guild_id into the API path
    const callUrl = rest.get.mock.calls[0][0] as string;
    expect(callUrl).toContain('100000000000000001');

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.channels).toHaveLength(2);
    expect(parsed.channels[0].name).toBe('general');
  });

  // -- Error: token missing / 401 ----------------------------------------

  it('returns a structured error when token is missing (API returns 401)', async () => {
    rest.get.mockRejectedValueOnce(discordError(401, '401: Unauthorized'));

    const result = await handleListChannels(rest, {
      guild_id: '100000000000000001',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Unauthorized');
  });

  // -- Error: 403 Forbidden ----------------------------------------------

  it('returns a structured error when Discord returns 403 Forbidden', async () => {
    rest.get.mockRejectedValueOnce(discordError(403, '403: Forbidden'));

    const result = await handleListChannels(rest, {
      guild_id: '100000000000000001',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('403');
  });

  // -- Edge: empty channel list ------------------------------------------

  it('returns an empty channel list when the guild has no text channels', async () => {
    rest.get.mockResolvedValueOnce([]);

    const result = await handleListChannels(rest, {
      guild_id: '100000000000000001',
    });

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.channels).toEqual([]);
  });
});

describe('handleGenerateInvite', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  it('generates a general invite URL with correct permissions when no guild_id is provided', async () => {
    // The handler fetches the bot's application ID from /oauth2/applications/@me
    rest.get.mockResolvedValueOnce({ id: 'bot-client-id-123', name: 'TestBot' });

    const result = await handleGenerateInvite(rest, {});

    expect(rest.get).toHaveBeenCalledWith('/oauth2/applications/@me');
    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.invite_url).toContain('discord.com/oauth2/authorize');
    expect(parsed.invite_url).toContain('client_id=bot-client-id-123');
    expect(parsed.invite_url).toContain('scope=bot+applications.commands');
    expect(parsed.invite_url).not.toContain('guild_id');
    expect(parsed.guild_specific).toBe(false);
    expect(parsed.bot_name).toBe('TestBot');
  });

  it('generates a guild-specific invite URL that locks to one server', async () => {
    rest.get.mockResolvedValueOnce({ id: 'client-456', name: 'ServerBot' });

    const result = await handleGenerateInvite(rest, { guild_id: 'guild-789' });

    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.invite_url).toContain('guild_id=guild-789');
    expect(parsed.invite_url).toContain('disable_guild_select=true');
    expect(parsed.guild_specific).toBe(true);
  });

  it('returns structured error when the application fetch fails', async () => {
    rest.get.mockRejectedValueOnce(new Error('401: Unauthorized'));

    const result = await handleGenerateInvite(rest, {});

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Unauthorized');
  });

  it('includes all required permissions in the URL', async () => {
    rest.get.mockResolvedValueOnce({ id: 'client-999', name: 'PermBot' });

    const result = await handleGenerateInvite(rest, {});

    const parsed = JSON.parse(result.content[0].text);
    // 0x0000000000000800 | 0x0000000000000400 | 0x0000000000010000 |
    // 0x0000000000000040 | 0x0000000000002000 | 0x0000000000004000 |
    // 0x0000000000008000 = 126016
    expect(parsed.invite_url).toContain('permissions=126016');
  });
});
