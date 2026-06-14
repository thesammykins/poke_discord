/**
 * Tests for Discord channel actions: pin_message, unpin_message
 *
 * Covers success paths for pin and unpin, and a 404 error on pin.
 */
import { describe, it, expect, beforeEach } from 'vitest';

import { handlePinMessage, handleUnpinMessage } from '../../src/tools/channel.js';
import { createMockRest, MockRest } from '../setup.js';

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
// handlePinMessage
// ---------------------------------------------------------------------------

describe('handlePinMessage', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success -----------------------------------------------------------

  it('pins a message and returns success', async () => {
    // PUT /channels/{channel_id}/pins/{message_id}
    rest.put.mockResolvedValueOnce(undefined);

    const result = await handlePinMessage(rest, {
      channel_id: '200000000000000001',
      message_id: '300000000000000001',
    });

    expect(rest.put).toHaveBeenCalledOnce();
    const callUrl = rest.put.mock.calls[0][0] as string;
    // Verify the URL contains pins and the message_id
    expect(callUrl).toContain('pins');
    expect(callUrl).toContain('300000000000000001');

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.success).toBe(true);
  });

  // -- Error: channel or message not found (404) -------------------------

  it('returns a structured error when the channel or message is not found (404)', async () => {
    rest.put.mockRejectedValueOnce(discordError(404, '404: Not Found'));

    const result = await handlePinMessage(rest, {
      channel_id: '999999999999999999',
      message_id: '999999999999999999',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('404');
  });
});

// ---------------------------------------------------------------------------
// handleUnpinMessage
// ---------------------------------------------------------------------------

describe('handleUnpinMessage', () => {
  let rest: MockRest;

  beforeEach(() => {
    rest = createMockRest();
  });

  // -- Success -----------------------------------------------------------

  it('unpins a message and returns success', async () => {
    // DELETE /channels/{channel_id}/pins/{message_id}
    rest.delete.mockResolvedValueOnce(undefined);

    const result = await handleUnpinMessage(rest, {
      channel_id: '200000000000000001',
      message_id: '300000000000000001',
    });

    expect(rest.delete).toHaveBeenCalledOnce();
    const callUrl = rest.delete.mock.calls[0][0] as string;
    // Verify the URL contains pins and the message_id
    expect(callUrl).toContain('pins');
    expect(callUrl).toContain('300000000000000001');

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.success).toBe(true);
  });
});
