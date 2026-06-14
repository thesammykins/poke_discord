/**
 * Tests for Discord DM sending: send_dm
 *
 * Covers the two-step DM flow (create DM channel → send message), error
 * handling for blocked users and failed sends, and content length validation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Handler under test (created by sibling agent in Sprint 2)
import { handleSendDm } from '../../src/tools/dms.js';

import { createMockRest, MockRest } from '../setup.js';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const USER_ID = '400000000000000001';
const DM_CHANNEL_ID = '500000000000000001';
const MESSAGE_ID = '300000000000000020';

const dmChannelResponse = {
  id: DM_CHANNEL_ID,
  type: 1, // DM channel type
};

const messageResponse = {
  id: MESSAGE_ID,
  content: 'Hello from DM!',
  channel_id: DM_CHANNEL_ID,
  timestamp: '2026-06-13T12:00:00.000Z',
};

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
// handleSendDm
// ---------------------------------------------------------------------------

describe('handleSendDm', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success: sends a DM via the two-step flow --------------------------

  it('creates a DM channel then sends a message, returning message_id, channel_id, and timestamp', async () => {
    // First POST: create DM channel → returns channel object
    rest.post.mockResolvedValueOnce(dmChannelResponse);
    // Second POST: send message to DM channel → returns message object
    rest.post.mockResolvedValueOnce(messageResponse);

    const result = await handleSendDm(rest, {
      user_id: USER_ID,
      content: 'Hello from DM!',
    });

    // Two API calls should have been made
    expect(rest.post).toHaveBeenCalledTimes(2);

    // First call: open DM channel
    const firstCallUrl = rest.post.mock.calls[0][0] as string;
    expect(firstCallUrl).toBe('/users/@me/channels');
    const firstCallBody = rest.post.mock.calls[0][1] as { body?: { recipient_id?: string } } | undefined;
    expect(firstCallBody?.body?.recipient_id).toBe(USER_ID);

    // Second call: send message to the created DM channel
    const secondCallUrl = rest.post.mock.calls[1][0] as string;
    expect(secondCallUrl).toContain(`/channels/${DM_CHANNEL_ID}`);
    expect(secondCallUrl).toContain('/messages');

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.message_id).toBe(MESSAGE_ID);
    expect(parsed.channel_id).toBe(DM_CHANNEL_ID);
    expect(parsed.timestamp).toBe('2026-06-13T12:00:00.000Z');
  });

  // -- Error: DM channel creation fails (user blocked / doesn't allow DMs)

  it('returns a structured error when the DM channel cannot be created (user blocked)', async () => {
    rest.post.mockRejectedValueOnce(
      discordError(403, '403: Cannot send messages to this user'),
    );

    const result = await handleSendDm(rest, {
      user_id: USER_ID,
      content: 'Hello!',
    });

    // Only the first API call should have been attempted
    expect(rest.post).toHaveBeenCalledTimes(1);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('403');
  });

  // -- Error: DM channel created but message send fails -------------------

  it('returns a structured error when the DM channel is created but message send fails', async () => {
    // First POST succeeds (channel creation)
    rest.post.mockResolvedValueOnce(dmChannelResponse);
    // Second POST fails (e.g., rate limit or network error)
    rest.post.mockRejectedValueOnce(
      discordError(429, '429: Rate limited'),
    );

    const result = await handleSendDm(rest, {
      user_id: USER_ID,
      content: 'Hello!',
    });

    // Both API calls should have been attempted
    expect(rest.post).toHaveBeenCalledTimes(2);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('429');
  });

  // -- Error: content exceeds 2000 characters -----------------------------

  it('returns a structured error when content exceeds 2000 characters, before making API calls', async () => {
    const longContent = 'a'.repeat(2001);

    const result = await handleSendDm(rest, {
      user_id: USER_ID,
      content: longContent,
    });

    // No API calls should have been made — rejected early
    expect(rest.post).not.toHaveBeenCalled();
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('2000');
  });
});
