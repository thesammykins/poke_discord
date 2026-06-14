/**
 * Tests for Discord message actions: add_reaction, delete_message, edit_message
 *
 * Covers success paths and structured error responses (403 Forbidden, 404
 * Not Found) for reaction management and message modification operations.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Handlers under test (created by sibling agent in Sprint 2)
import {
  handleAddReaction,
  handleDeleteMessage,
  handleEditMessage,
} from '../../src/tools/reactions.js';

import { createMockRest, MockRest } from '../setup.js';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const CHANNEL_ID = '200000000000000001';
const MESSAGE_ID = '300000000000000001';
const EMOJI = '👍'; // emoji that requires encoding

const editResponse = {
  id: MESSAGE_ID,
  content: 'Edited message content',
  channel_id: CHANNEL_ID,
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
// handleAddReaction
// ---------------------------------------------------------------------------

describe('handleAddReaction', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success: add a reaction --------------------------------------------

  it('adds a reaction successfully and returns { success: true }', async () => {
    // The handler uses PUT to add a reaction to a message
    rest.put.mockResolvedValueOnce(undefined);

    const result = await handleAddReaction(rest, {
      channel_id: CHANNEL_ID,
      message_id: MESSAGE_ID,
      emoji: EMOJI,
    });

    // Verify the PUT was called with the correct URL including encoded emoji
    expect(rest.put).toHaveBeenCalledOnce();
    const callUrl = rest.put.mock.calls[0][0] as string;
    expect(callUrl).toContain(`/channels/${CHANNEL_ID}`);
    expect(callUrl).toContain(`/messages/${MESSAGE_ID}`);
    expect(callUrl).toContain('reactions');
    // The emoji should be URL-encoded in the path
    expect(callUrl).toContain(encodeURIComponent(EMOJI));

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.success).toBe(true);
  });

  // -- Error: 403 Forbidden (missing permissions) -------------------------

  it('returns a structured error when the bot lacks permission to add reactions (403)', async () => {
    rest.put.mockRejectedValueOnce(discordError(403, '403: Missing Permissions'));

    const result = await handleAddReaction(rest, {
      channel_id: CHANNEL_ID,
      message_id: MESSAGE_ID,
      emoji: EMOJI,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('403');
  });
});

// ---------------------------------------------------------------------------
// handleDeleteMessage
// ---------------------------------------------------------------------------

describe('handleDeleteMessage', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success: delete a message ------------------------------------------

  it('deletes a message successfully and returns { success: true }', async () => {
    // Discord returns 204 No Content on successful DELETE; no body
    rest.delete.mockResolvedValueOnce(undefined);

    const result = await handleDeleteMessage(rest, {
      channel_id: CHANNEL_ID,
      message_id: MESSAGE_ID,
    });

    expect(rest.delete).toHaveBeenCalledOnce();
    const callUrl = rest.delete.mock.calls[0][0] as string;
    expect(callUrl).toContain(`/channels/${CHANNEL_ID}`);
    expect(callUrl).toContain(`/messages/${MESSAGE_ID}`);

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.success).toBe(true);
  });

  // -- Error: 404 Not Found (message doesn't exist) -----------------------

  it('returns a structured error when the message is not found (404)', async () => {
    rest.delete.mockRejectedValueOnce(discordError(404, '404: Unknown Message'));

    const result = await handleDeleteMessage(rest, {
      channel_id: CHANNEL_ID,
      message_id: '999999999999999999',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('404');
  });
});

// ---------------------------------------------------------------------------
// handleEditMessage
// ---------------------------------------------------------------------------

describe('handleEditMessage', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success: edit a message --------------------------------------------

  it('edits a message successfully and returns message_id and content', async () => {
    rest.patch.mockResolvedValueOnce(editResponse);

    const result = await handleEditMessage(rest, {
      channel_id: CHANNEL_ID,
      message_id: MESSAGE_ID,
      content: 'Edited message content',
    });

    expect(rest.patch).toHaveBeenCalledOnce();
    const callUrl = rest.patch.mock.calls[0][0] as string;
    expect(callUrl).toContain(`/channels/${CHANNEL_ID}`);
    expect(callUrl).toContain(`/messages/${MESSAGE_ID}`);

    // Verify the body contains the new content
    const callBody = rest.patch.mock.calls[0][1] as { body?: { content?: string } } | undefined;
    expect(callBody?.body).toBeDefined();
    expect(callBody?.body?.content).toBe('Edited message content');

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.message_id).toBe(MESSAGE_ID);
    expect(parsed.content).toBe('Edited message content');
  });

  // -- Error: 403 Forbidden (can't edit others' messages) -----------------

  it('returns a structured error when the bot cannot edit the message (403)', async () => {
    rest.patch.mockRejectedValueOnce(discordError(403, '403: Cannot edit this message'));

    const result = await handleEditMessage(rest, {
      channel_id: CHANNEL_ID,
      message_id: MESSAGE_ID,
      content: 'Attempted edit',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('403');
  });
});
