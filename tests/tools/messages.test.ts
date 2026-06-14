/**
 * Tests for Discord message tools:
 *   - discord_read_messages  (handleReadMessages)
 *   - discord_send_message   (handleSendMessage)
 *
 * Covers success paths, structured error responses (404 channel not found,
 * content exceeds 2000 chars), client-side query filtering, and empty
 * message lists.
 */
import { describe, it, expect, beforeEach } from 'vitest';

// Handlers under test – these export plain functions that accept a REST
// client and parameters, returning a CallToolResult.
import { handleReadMessages, handleSendMessage } from '../../src/tools/messages.js';

import { createMockRest, MockRest } from '../setup.js';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const sampleMessages = [
  {
    id: '300000000000000001',
    author: { id: '400000000000000001', username: 'alice', discriminator: '1234', avatar: 'def456' },
    content: 'Hello everyone!',
    timestamp: '2026-06-13T10:00:00.000Z',
    embeds: [],
  },
  {
    id: '300000000000000002',
    author: { id: '400000000000000002', username: 'bob', discriminator: '5678', avatar: null },
    content: 'Deploy is done',
    timestamp: '2026-06-13T10:05:00.000Z',
    embeds: [],
  },
  {
    id: '300000000000000003',
    author: { id: '400000000000000001', username: 'alice', discriminator: '1234', avatar: 'def456' },
    content: 'Can someone review my PR?',
    timestamp: '2026-06-13T10:10:00.000Z',
    embeds: [
      { type: 'rich', title: 'Fix login bug', url: 'https://github.com/owner/repo/pull/42' },
    ],
  },
];

const sendResponse = {
  id: '300000000000000010',
  channel_id: '200000000000000001',
  timestamp: '2026-06-13T12:00:00.000Z',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal DiscordAPIError-like object. */
function discordError(code: number, message: string): Error {
  const err = new Error(message);
  (err as Error & { code: number }).code = code;
  return err;
}

// ---------------------------------------------------------------------------
// handleReadMessages
// ---------------------------------------------------------------------------

describe('handleReadMessages', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success: normal response -------------------------------------------

  it('returns messages when the API responds normally', async () => {
    rest.get.mockResolvedValueOnce(sampleMessages);

    const result = await handleReadMessages(rest, {
      channel_id: '200000000000000001',
    });

    expect(rest.get).toHaveBeenCalledOnce();
    // Verify the channel_id is used in the API path
    const callUrl = rest.get.mock.calls[0][0] as string;
    expect(callUrl).toContain('200000000000000001');

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.messages).toHaveLength(3);
    expect(parsed.messages[0].author.username).toBe('alice');
    expect(parsed.messages[2].embeds).toHaveLength(1);
  });

  // -- Success: query param filters results client-side -------------------

  it('filters messages client-side when a query param is provided', async () => {
    // The API returns all messages; the handler filters by `query` locally
    rest.get.mockResolvedValueOnce(sampleMessages);

    const result = await handleReadMessages(rest, {
      channel_id: '200000000000000001',
      query: 'deploy',
    });

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    // Only bob's "Deploy is done" message should match
    expect(parsed.messages).toHaveLength(1);
    expect(parsed.messages[0].content).toBe('Deploy is done');
  });

  it('returns no messages when the query matches nothing', async () => {
    rest.get.mockResolvedValueOnce(sampleMessages);

    const result = await handleReadMessages(rest, {
      channel_id: '200000000000000001',
      query: 'nonexistent',
    });

    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.messages).toEqual([]);
  });

  // -- Error: channel not found (404) -------------------------------------

  it('returns a structured error when the channel is not found (404)', async () => {
    rest.get.mockRejectedValueOnce(discordError(404, '404: Not Found'));

    const result = await handleReadMessages(rest, {
      channel_id: '999999999999999999',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('404');
  });

  // -- Edge: empty messages list ------------------------------------------

  it('returns an empty messages list when the channel has no messages', async () => {
    rest.get.mockResolvedValueOnce([]);

    const result = await handleReadMessages(rest, {
      channel_id: '200000000000000001',
    });

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.messages).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// handleSendMessage
// ---------------------------------------------------------------------------

describe('handleSendMessage', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success -----------------------------------------------------------

  it('sends a message and returns message_id, channel_id, and timestamp', async () => {
    rest.post.mockResolvedValueOnce(sendResponse);

    const result = await handleSendMessage(rest, {
      channel_id: '200000000000000001',
      content: 'Hello from tests!',
    });

    expect(rest.post).toHaveBeenCalledOnce();
    const callUrl = rest.post.mock.calls[0][0] as string;
    expect(callUrl).toContain('200000000000000001');

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.message_id).toBe('300000000000000010');
    expect(parsed.channel_id).toBe('200000000000000001');
    expect(parsed.timestamp).toBe('2026-06-13T12:00:00.000Z');
  });

  // -- Error: channel not found (404) -------------------------------------

  it('returns a structured error when the channel is not found (404)', async () => {
    rest.post.mockRejectedValueOnce(discordError(404, '404: Not Found'));

    const result = await handleSendMessage(rest, {
      channel_id: '999999999999999999',
      content: 'Hello!',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('404');
  });

  // -- Error: content exceeds 2000 characters -----------------------------

  it('returns a structured error when the message content exceeds 2000 characters', async () => {
    const longContent = 'a'.repeat(2001);

    const result = await handleSendMessage(rest, {
      channel_id: '200000000000000001',
      content: longContent,
    });

    // The handler should reject this before making an API call
    expect(rest.post).not.toHaveBeenCalled();
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('2000');
  });

  // -- Success: embed -----------------------------------------------------

  it('includes embed fields in the POST body when embed_title is provided', async () => {
    rest.post.mockResolvedValueOnce(sendResponse);

    await handleSendMessage(rest, {
      channel_id: '200000000000000001',
      content: 'Check this out!',
      embed_title: 'Release Notes',
      embed_description: 'v2.1 includes performance improvements',
      embed_color: 0x00ff00,
    });

    expect(rest.post).toHaveBeenCalledOnce();
    // Verify the embed was built into the body
    const postBody = (rest.post.mock.calls[0][1] as { body: Record<string, unknown> }).body;
    const embeds = postBody.embeds as Array<Record<string, unknown>>;
    expect(embeds).toHaveLength(1);
    expect(embeds[0].title).toBe('Release Notes');
    expect(embeds[0].description).toBe('v2.1 includes performance improvements');
    expect(embeds[0].color).toBe(0x00ff00);
  });

  it('includes embed_url in the embed when provided', async () => {
    rest.post.mockResolvedValueOnce(sendResponse);

    await handleSendMessage(rest, {
      channel_id: '200000000000000001',
      content: 'See this PR',
      embed_title: 'PR #42',
      embed_url: 'https://github.com/owner/repo/pull/42',
    });

    expect(rest.post).toHaveBeenCalledOnce();
    const postBody = (rest.post.mock.calls[0][1] as { body: Record<string, unknown> }).body;
    const embeds = postBody.embeds as Array<Record<string, unknown>>;
    expect(embeds).toHaveLength(1);
    expect(embeds[0].title).toBe('PR #42');
    expect(embeds[0].url).toBe('https://github.com/owner/repo/pull/42');
  });
});
