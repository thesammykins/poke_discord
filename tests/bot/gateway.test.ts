/**
 * Tests for Discord Gateway DM listener: owner-only guard, non-owner ignore,
 * self-message ignore, and guild-message ignore.
 *
 * Mocks @discordjs/ws so that WebSocketManager construction is captured and
 * the dispatch handler can be exercised synchronously without a real
 * WebSocket connection.
 *
 * The startGateway function creates a REST client, constructs a
 * WebSocketManager with `rest`, `token`, `intents`, and `shardCount`,
 * registers a Dispatch listener, and calls `connect()`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---------------------------------------------------------------------------
// Hoisted + module-level mocks
// ---------------------------------------------------------------------------

const {
  mockOn,
  mockConnect,
  mockDestroy,
} = vi.hoisted(() => ({
  mockOn: vi.fn<[string, (...args: unknown[]) => void], unknown>(),
  mockConnect: vi.fn<[], Promise<void>>(),
  mockDestroy: vi.fn<[], Promise<void>>(),
}));

vi.mock('@discordjs/ws', () => ({
  WebSocketManager: vi.fn(function () {
    return {
      on: mockOn,
      connect: mockConnect,
      destroy: mockDestroy,
    };
  }),
  WebSocketShardEvents: {
    Dispatch: 'dispatch',
    Ready: 'ready',
  },
}));

// Mock the REST client factory so the gateway can call createDiscordClient
// rest.post() returns a Promise in @discordjs/rest; the mock must too
// because the gateway calls `.catch()` on the result.
const mockRestGet = vi.fn();
const mockRestPost = vi.fn(() => Promise.resolve());
vi.mock('../../src/discord/client.js', () => ({
  createDiscordClient: vi.fn(() => ({
    get: mockRestGet,
    post: mockRestPost,
  })),
}));

// The function under test (imported after mocks are hoisted)
import { startGateway, DmMessage } from '../../src/bot/gateway.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const OWNER_ID = 'owner-123';

/**
 * Build a GatewayDispatchPayload-shaped object as emitted by @discordjs/ws
 * v2.x.  The Dispatch listener receives (payload: GatewayDispatchPayload,
 * shardId: number).  We cast via `{ t?, d? }` inside the handler.
 */
function dmPayload(overrides: Record<string, unknown> = {}) {
  return {
    op: 0,
    s: 1,
    t: 'MESSAGE_CREATE',
    d: {
      id: 'msg-1',
      channel_id: 'dm-channel-1',
      author: { id: OWNER_ID, username: 'me', bot: false },
      content: 'hello',
      ...overrides,
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Retrieve the handler registered for the "dispatch" event. */
function getDispatchHandler(): (...args: unknown[]) => void {
  const dispatchCall = mockOn.mock.calls.find(
    (call) => call[0] === 'dispatch',
  );
  if (!dispatchCall) {
    throw new Error('No "dispatch" listener was registered on WebSocketManager');
  }
  return dispatchCall[1] as (...args: unknown[]) => void;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('startGateway', () => {
  let onDm: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    onDm = vi.fn();
    vi.clearAllMocks();
  });

  afterEach(() => {
    // Prevent pending timers / async work from leaking between tests
    vi.useRealTimers();
  });

  // -- Construction -------------------------------------------------------

  it('constructs a WebSocketManager and registers a dispatch listener', async () => {
    await startGateway('discord-token', OWNER_ID, onDm);

    // WebSocketManager was constructed
    const { WebSocketManager } = await import('@discordjs/ws');
    expect(WebSocketManager).toHaveBeenCalledOnce();

    // "dispatch" event listener was registered
    const dispatchCall = mockOn.mock.calls.find(
      (call) => call[0] === 'dispatch',
    );
    expect(dispatchCall).toBeDefined();
  });

  // -- DM from owner triggers callback -----------------------------------

  it('calls onDm with the message when a DM from the owner arrives', async () => {
    await startGateway('discord-token', OWNER_ID, onDm);
    const handler = getDispatchHandler();

    handler(dmPayload());

    expect(onDm).toHaveBeenCalledOnce();

    const msg: DmMessage = onDm.mock.calls[0][0];
    expect(msg.messageId).toBe('msg-1');
    expect(msg.channelId).toBe('dm-channel-1');
    expect(msg.authorId).toBe(OWNER_ID);
    expect(msg.content).toBe('hello');
  });

  // -- DM from non-owner is ignored -------------------------------------

  it('ignores DMs from users other than the configured owner', async () => {
    await startGateway('discord-token', OWNER_ID, onDm);
    const handler = getDispatchHandler();

    handler(
      dmPayload({
        author: { id: 'stranger-456', username: 'rando', bot: false },
      }),
    );

    expect(onDm).not.toHaveBeenCalled();
  });

  // -- Guild message (has guild_id) is ignored --------------------------

  it('ignores messages that have a guild_id (server, not DM)', async () => {
    await startGateway('discord-token', OWNER_ID, onDm);
    const handler = getDispatchHandler();

    handler(
      dmPayload({
        guild_id: 'guild-123',
      }),
    );

    expect(onDm).not.toHaveBeenCalled();
  });

  // -- Bot's own message is ignored -------------------------------------

  it('ignores messages sent by the bot itself (author.bot = true)', async () => {
    await startGateway('discord-token', OWNER_ID, onDm);
    const handler = getDispatchHandler();

    handler(
      dmPayload({
        author: { id: OWNER_ID, username: 'me', bot: true },
      }),
    );

    expect(onDm).not.toHaveBeenCalled();
  });
});
