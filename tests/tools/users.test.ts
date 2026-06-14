/**
 * Tests for Discord user lookup and guild member search
 *
 * Covers user profile retrieval, guild member search with query/limit
 * parameters, and structured error responses for not-found and forbidden
 * scenarios.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Handlers under test (created by sibling agent in Sprint 2)
import {
  handleGetUser,
  handleSearchGuildMembers,
} from '../../src/tools/users.js';

import { createMockRest, MockRest } from '../setup.js';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const USER_ID = '400000000000000001';
const GUILD_ID = '100000000000000001';

const userResponse = {
  id: USER_ID,
  username: 'alice',
  discriminator: '1234',
  avatar: 'def456',
};

const guildMemberResults = [
  {
    user: { id: '400000000000000001', username: 'alice', discriminator: '1234', avatar: 'def456' },
    nick: 'Alice (Work)',
    roles: ['800000000000000001', '800000000000000002'],
  },
  {
    user: { id: '400000000000000002', username: 'bob', discriminator: '5678', avatar: null },
    nick: null,
    roles: [],
  },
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

// ---------------------------------------------------------------------------
// handleGetUser
// ---------------------------------------------------------------------------

describe('handleGetUser', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success: returns user profile --------------------------------------

  it('returns user id, username, discriminator, and avatar on success', async () => {
    rest.get.mockResolvedValueOnce(userResponse);

    const result = await handleGetUser(rest, { user_id: USER_ID });

    expect(rest.get).toHaveBeenCalledOnce();
    const callUrl = rest.get.mock.calls[0][0] as string;
    expect(callUrl).toContain(`/users/${USER_ID}`);

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.id).toBe(USER_ID);
    expect(parsed.username).toBe('alice');
    expect(parsed.discriminator).toBe('1234');
    expect(parsed.avatar).toBe('def456');
  });

  // -- Error: user not found (404) ----------------------------------------

  it('returns a structured error when the user is not found (404)', async () => {
    rest.get.mockRejectedValueOnce(discordError(404, '404: Unknown User'));

    const result = await handleGetUser(rest, {
      user_id: '999999999999999999',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('404');
  });
});

// ---------------------------------------------------------------------------
// handleSearchGuildMembers
// ---------------------------------------------------------------------------

describe('handleSearchGuildMembers', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success: returns matching members ----------------------------------

  it('returns matching guild members with user, nick, and roles', async () => {
    rest.get.mockResolvedValueOnce(guildMemberResults);

    const result = await handleSearchGuildMembers(rest, {
      guild_id: GUILD_ID,
      query: 'alice',
    });

    expect(rest.get).toHaveBeenCalledOnce();
    const callUrl = rest.get.mock.calls[0][0] as string;
    expect(callUrl).toContain(`/guilds/${GUILD_ID}`);
    expect(callUrl).toContain('query=alice');

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.members).toHaveLength(2);
    expect(parsed.members[0].user.username).toBe('alice');
    expect(parsed.members[0].nick).toBe('Alice (Work)');
    expect(parsed.members[0].roles).toEqual(['800000000000000001', '800000000000000002']);
    expect(parsed.members[1].nick).toBeNull();
  });

  // -- Success: includes limit parameter in query string ------------------

  it('includes the limit parameter in the API request when provided', async () => {
    rest.get.mockResolvedValueOnce(guildMemberResults);

    await handleSearchGuildMembers(rest, {
      guild_id: GUILD_ID,
      query: 'alice',
      limit: 10,
    });

    const callUrl = rest.get.mock.calls[0][0] as string;
    // The URL should contain the limit query parameter
    expect(callUrl).toContain('limit=10');
  });

  // -- Error: 403 Forbidden (bot lacks permission) ------------------------

  it('returns a structured error when the bot lacks permission to search members (403)', async () => {
    rest.get.mockRejectedValueOnce(
      discordError(403, '403: Missing Permissions'),
    );

    const result = await handleSearchGuildMembers(rest, {
      guild_id: GUILD_ID,
      query: 'alice',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('403');
  });
});
