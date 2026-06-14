/**
 * Shared test setup and utilities for Discord Poke MCP server tests.
 *
 * Provides:
 * - A mock REST client factory for faking Discord API calls
 * - A fetch-like Response wrapper for raw REST testing
 * - A mock SSE transport for testing tool handlers through the MCP server
 */
import { vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mock REST client
// ---------------------------------------------------------------------------

/**
 * Create a fake discord.js REST instance whose methods are all vitest fns.
 * Assign return values per-test via `mockRest.get.mockResolvedValueOnce(...)` etc.
 */
export function createMockRest() {
  return {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    setToken: vi.fn(),
  };
}

export type MockRest = ReturnType<typeof createMockRest>;

// ---------------------------------------------------------------------------
// Module mocking helpers
// ---------------------------------------------------------------------------

// Vitest hoists vi.mock calls; we use vi.hoisted so the mutable factory
// reference is available at the top level where vi.mock is expanded.
const { __mockDiscordClientFactory } = vi.hoisted(() => ({
  __mockDiscordClientFactory: null as (() => MockRest) | null,
}));

vi.mock('../src/discord/client.js', () => ({
  createDiscordClient: vi.fn(() => __mockDiscordClientFactory?.()),
}));

/**
 * Mock `../src/discord/client.js` so that `createDiscordClient` returns the
 * supplied fake REST instance.
 *
 * Call this inside `beforeEach` with the mock REST you want the client
 * factory to produce.
 */
export function mockCreateDiscordClient(rest: MockRest) {
  __mockDiscordClientFactory = () => rest;
}

// ---------------------------------------------------------------------------
// Response helpers
// ---------------------------------------------------------------------------

/**
 * Wrap raw data in a minimal fetch-like Response so that tests of the raw
 * REST layer (e.g. client.ts) can assert on status / json without hitting
 * the network.
 */
export function mockDiscordResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : status === 401 ? 'Unauthorized' : status === 403 ? 'Forbidden' : status === 404 ? 'Not Found' : 'Error',
    json: async () => data,
    text: async () => JSON.stringify(data),
    headers: new Headers({ 'content-type': 'application/json' }),
  } as Response;
}

// ---------------------------------------------------------------------------
// MCP transport helper
// ---------------------------------------------------------------------------

/**
 * Return a minimal mock SSE transport that satisfies the MCP Transport
 * interface without starting a real server. Useful for integration-style
 * tests that register tools on an McpServer and invoke them via the handler
 * callback.
 */
export function createMockTransport() {
  return {
    start: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    send: vi.fn().mockResolvedValue(undefined),
    onmessage: null as ((msg: unknown) => void) | null,
    onclose: null as (() => void) | null,
    onerror: null as ((err: Error) => void) | null,
  };
}
