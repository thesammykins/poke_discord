/**
 * Tests for Poke Inbound API bridge: request formatting, auth header,
 * error fallback to Discord DM, and channel_id in message body.
 *
 * Mocks global fetch so that forwardToPoke calls are intercepted without
 * real network requests.  Also mocks createDiscordClient for the
 * fallback-DM path.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Hoisted mocks
// ---------------------------------------------------------------------------

const { mockFetchJson, mockFetchText, mockFetchOk, mockFetchStatus } =
  vi.hoisted(() => ({
    mockFetchJson: vi.fn<[], Promise<unknown>>(),
    mockFetchText: vi.fn<[], Promise<string>>(),
    mockFetchOk: true,
    mockFetchStatus: 200,
  }));

// Mock global fetch
const mockFetch = vi.fn<Parameters<typeof fetch>, ReturnType<typeof fetch>>();
vi.stubGlobal('fetch', mockFetch);

// Before each test, wire fetch to return controlled values
function setupFetch(resolved: boolean, ok: boolean, status: number, json?: unknown, text?: string) {
  mockFetch.mockReset();
  if (resolved) {
    mockFetch.mockResolvedValue({
      ok,
      status,
      json: json !== undefined ? vi.fn().mockResolvedValue(json) : vi.fn(),
      text: text !== undefined ? vi.fn().mockResolvedValue(text) : vi.fn(),
    } as unknown as Response);
  } else {
    mockFetch.mockRejectedValue(new Error(text ?? 'Network error'));
  }
}

// Mock the REST client factory for fallback DM sends
// rest.post() returns a Promise in @discordjs/rest.
const mockRestPost = vi.fn(() => Promise.resolve());
vi.mock('../../src/discord/client.js', () => ({
  createDiscordClient: vi.fn(() => ({
    get: vi.fn(),
    post: mockRestPost,
  })),
}));

// The function under test
import { forwardToPoke } from '../../src/bot/poke-bridge.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DM_CHANNEL_ID = 'dm-channel-1';
const POKE_API_KEY = 'poke-key-123';
const POKE_API_URL = 'https://poke.com';
const DISCORD_TOKEN = 'discord-token';
const USER_MESSAGE = 'hello from discord';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('forwardToPoke', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // -- Successful forward -------------------------------------------------

  it('POSTs the user message to the Poke Inbound API with correct URL and auth header', async () => {
    setupFetch(true, true, 200, { success: true });

    await forwardToPoke(USER_MESSAGE, DM_CHANNEL_ID, POKE_API_KEY, POKE_API_URL, DISCORD_TOKEN);

    expect(mockFetch).toHaveBeenCalledOnce();

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit | undefined];
    expect(url).toBe('https://poke.com/api/v1/inbound/api-message');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toBeDefined();
    const headers = init!.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer poke-key-123');
    expect(headers['Content-Type']).toBe('application/json');
  });

  // -- Request body contains user message and channel_id ------------------

  it('includes the user message and dmChannelId in the request body', async () => {
    setupFetch(true, true, 200, { success: true });

    await forwardToPoke(USER_MESSAGE, DM_CHANNEL_ID, POKE_API_KEY, POKE_API_URL, DISCORD_TOKEN);

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init!.body as string);

    // The body should contain the user's original message
    expect(body.message).toContain(USER_MESSAGE);
    // The body should contain the DM channel ID so Poke can reply via discord_send_message
    expect(body.message).toContain(DM_CHANNEL_ID);
  });

  // -- Handles Poke API error (non-ok response) ---------------------------

  it('sends a fallback DM when the Poke API returns a non-ok status', async () => {
    setupFetch(true, false, 500, undefined, 'Internal Server Error');

    await forwardToPoke(USER_MESSAGE, DM_CHANNEL_ID, POKE_API_KEY, POKE_API_URL, DISCORD_TOKEN);

    // Should NOT throw — fallback DM should have been sent to the user
    // Verify REST client posted an error message to the DM channel
    expect(mockRestPost).toHaveBeenCalled();
    const [url, opts] = mockRestPost.mock.calls[0] as [string, { body?: { content?: string } } | undefined];
    expect(url).toContain(`/channels/${DM_CHANNEL_ID}`);
    // The fallback DM should indicate an error occurred
    expect(opts?.body?.content).toMatch(/error|failed|unable/i);
  });

  // -- Handles network error (fetch rejects) ------------------------------

  it('sends a fallback DM when the Poke API request fails with a network error', async () => {
    setupFetch(false, false, 0, undefined, 'Connection refused');

    await forwardToPoke(USER_MESSAGE, DM_CHANNEL_ID, POKE_API_KEY, POKE_API_URL, DISCORD_TOKEN);

    // Should NOT throw — fallback DM should have been sent
    expect(mockRestPost).toHaveBeenCalled();
    const [url, opts] = mockRestPost.mock.calls[0] as [string, { body?: { content?: string } } | undefined];
    expect(url).toContain(`/channels/${DM_CHANNEL_ID}`);
    expect(opts?.body?.content).toMatch(/error|failed|unable/i);
  });

  // -- Content-Type header is JSON ---------------------------------------

  it('sets Content-Type: application/json on the Poke API request', async () => {
    setupFetch(true, true, 200, { success: true });

    await forwardToPoke(USER_MESSAGE, DM_CHANNEL_ID, POKE_API_KEY, POKE_API_URL, DISCORD_TOKEN);

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = init!.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
  });
});
