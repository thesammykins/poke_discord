# Tech Spec: Discord Integration for Poke

## Architecture Overview

The server runs a single Node.js process exposing **two modes** simultaneously:

### Mode 1: MCP Server (Poke calls our tools)
```
User → Apple Messages/Telegram/etc → Poke AI → MCP (SSE) → Server → Discord REST API
```

### Mode 2: Discord Bot Bridge (Discord DMs → Poke → Discord)
```
User → Discord DM → Bot (Gateway) → Poke Inbound API → Poke AI → MCP (SSE) → Server → Discord REST API
                                                                                              ↓
                                                                                   User ← Discord DM
```

The bot listens for DMs via Discord Gateway. When the authorized user sends a DM, the bot:
1. Sends a typing indicator
2. POSTs the message to `https://poke.com/api/v1/inbound/api-message` with instructions to reply via `discord_send_message` back to the DM channel
3. Poke processes it, calls our MCP tools, sends the response to the DM

Both modes share the same Discord REST client, same tool implementations, same token.

## Technology Stack
- **Runtime**: Node.js (≥22) with TypeScript
- **MCP SDK**: `@modelcontextprotocol/sdk` for MCP server with SSE transport
- **Discord REST**: `@discordjs/rest` + `discord-api-types`
- **Discord Gateway**: `@discordjs/ws` for WebSocket connection (bot presence + DM listening)
- **Poke API**: `POST https://poke.com/api/v1/inbound/api-message` (REST call, no SDK needed)
- **Deployment**: Docker container, Fly.io (free tier)
- **Package manager**: `pnpm`

## MCP Tool Schema

### Tools (exposed to Poke via MCP)

| Tool Name | Parameters | Returns | Description |
|-----------|-----------|---------|-------------|
| `discord_list_guilds` | — | `{ guilds: [{ id, name, icon }] }` | List servers the bot is in |
| `discord_list_channels` | `guild_id: string` | `{ channels: [{ id, name, type, topic }] }` | List text channels in a server |
| `discord_read_messages` | `channel_id: string, limit?: number, before?: string, query?: string` | `{ messages: [{ id, author, content, timestamp, embeds }] }` | Read recent messages, optionally filtered |
| `discord_send_message` | `channel_id: string, content: string, reply_to?: string, embed_title?: string, embed_description?: string, embed_url?: string, embed_color?: number` | `{ message_id, channel_id, timestamp }` | Send a message, optionally with a rich embed |
| `discord_send_dm` | `user_id: string, content: string` | `{ message_id, channel_id, timestamp }` | Send a DM to a user |
| `discord_get_user` | `user_id: string` | `{ id, username, discriminator, avatar }` | Get user info |
| `discord_add_reaction` | `channel_id: string, message_id: string, emoji: string` | `{ success: true }` | Add a reaction to a message |
| `discord_delete_message` | `channel_id: string, message_id: string` | `{ success: true }` | Delete a bot message |
| `discord_edit_message` | `channel_id: string, message_id: string, content: string` | `{ message_id, content }` | Edit a bot message |
| `discord_search_guild_members` | `guild_id: string, query: string, limit?: number` | `{ members: [{ user: {...}, nick, roles }] }` | Search server members |
| `discord_pin_message` | `channel_id: string, message_id: string` | `{ success: true }` | Pin a message in a channel |
| `discord_unpin_message` |
 | `channel_id: string, message_id: string` | `{ success: true }` | Unpin a message in a channel |
### Transport
- **SSE (Server-Sent Events)** endpoint at `POST /sse` for MCP messages
- The server listens on `$PORT` (default 3000)

## Authentication & Security
- The Discord bot token is passed as the `Authorization: Bearer <token>` header from Poke (standard MCP auth via the API key field)
- The server extracts it and initializes the Discord REST client per-request
- Token is never logged or persisted
- CORS is configured to allow Poke's domain

## Environment Variables

| Variable | Required | Mode | Description |
|----------|----------|------|-------------|
| `PORT` | No (default 3000) | Both | HTTP server port |
| `DISCORD_BOT_TOKEN` | Yes | Both | Discord bot token for REST + Gateway |
| `DISCORD_OWNER_ID` | For Direct Mode | Direct | Discord user ID authorized to DM the bot |
| `POKE_API_KEY` | For Direct Mode | Direct | Poke Kitchen API key (V2, not `pk_` prefixed) |
| `POKE_API_URL` | No | Direct | Poke API base URL (default: `https://poke.com`) |

If `POKE_API_KEY` or `DISCORD_OWNER_ID` are unset, Direct Mode is silently disabled. The MCP server still runs.

## Bot Bridge Implementation

### Gateway Connection (`src/bot/gateway.ts`)
- Uses `@discordjs/ws` for WebSocket connection to Discord Gateway
- Subscribes to `Guilds`, `GuildMessages`, `DirectMessages`, `MessageContent` intents
- On `MESSAGE_CREATE` in a DM channel: check sender === `DISCORD_OWNER_ID`, then process
- Sets bot presence to online
- Handles reconnection, heartbeats, resume

### Poke Bridge (`src/bot/poke-bridge.ts`)
- `forwardToPoke(userMessage: string, dmChannelId: string, guildId?: string): Promise<void>`
- Sends typing indicator via REST: `POST /channels/{dm_channel_id}/typing`
- POSTs to `https://poke.com/api/v1/inbound/api-message` with:
```json
{
  "message": "User sent via Discord DM: {userMessage}\n\nReply using discord_send_message to channel_id: {dmChannelId}. Keep it concise."
}
```
- Poke processes this, calls `discord_send_message` MCP tool, reply appears in the DM
- On failure: sends error message to the DM via REST directly

### Startup (`src/bot/index.ts`)
- `startBot(token: string, ownerId: string, pokeApiKey: string): Promise<void>`
- Connects Gateway, registers message handler
- Called from `src/index.ts` if env vars are present
- Returns cleanup function for graceful shutdown

## Project Structure (updated)
```
discord_poke/
├── specs/discord-poke-integration/
│   ├── PRODUCT.md
│   └── TECH.md
├── src/
│   ├── index.ts             # Entry point: MCP server + bot startup
│   ├── tools/
│   │   ├── guilds.ts        # discord_list_guilds, discord_list_channels
│   │   ├── messages.ts      # discord_read_messages, discord_send_message
│   │   ├── reactions.ts     # discord_add_reaction, delete, edit
│   │   ├── dms.ts           # discord_send_dm
│   │   ├── users.ts         # discord_get_user, discord_search_guild_members
│   │   └── channel.ts       # discord_pin_message, discord_unpin_message
│   ├── bot/
│   │   ├── index.ts         # Bot startup + graceful shutdown
│   │   ├── gateway.ts       # Discord Gateway connection, DM listener
│   │   └── poke-bridge.ts   # Forward DM → Poke Inbound API
│   ├── discord/
│   │   └── client.ts        # Discord REST client factory
│   └── utils/
│       └── formatting.ts    # Message formatting, error formatting
├── tests/
│   ├── tools/               # Tool unit tests (6 files, 36 tests)
│   ├── bot/
│   │   ├── gateway.test.ts  # Gateway + DM listener tests
│   │   └── poke-bridge.test.ts # Poke API bridge tests
│   └── setup.ts             # Test helpers
├── Dockerfile
├── docker-compose.yml
├── fly.toml
├── .github/workflows/ci.yml
├── package.json
├── tsconfig.json
└── README.md
```

## Key Design Decisions
1. **MCP + Gateway coexist** — The server process runs both an HTTP server (for MCP SSE) and a WebSocket client (for Discord Gateway). They don't conflict: one listens, one connects.
2. **Shared tool layer** — The bot bridge doesn't reimplement Discord operations. It forwards to Poke, and Poke calls the same MCP tools the MCP mode uses. Zero duplication.
3. **Single owner for Direct Mode** — Only the configured `DISCORD_OWNER_ID` can DM the bot. This prevents random Discord users from consuming your Poke quota.
4. **Poke API is fire-and-forget** — We POST to Poke's Inbound API and don't wait for a response. Poke's response comes back through the MCP tool calls (which write to the DM channel).
5. **Stateless token handling** — The token is extracted from each MCP request's auth header. No sessions, no token storage.
6. **No caching** — Simplicity first. Discord's REST API is fast enough for conversational use.

## Multi-Sprint Plan

### Sprint 1–3: Complete (MCP Server)
MCP server with 12 tools, 36 tests, Docker, CI/CD, README, Fly.io config.

### Sprint 4: Discord Bot Bridge (Direct Mode)
**Goal**: DM the bot in Discord, Poke responds in the same thread.
- Add `@discordjs/ws` dependency
- Implement `src/bot/gateway.ts` — Gateway connection, DM listener, owner-only guard, typing indicator
- Implement `src/bot/poke-bridge.ts` — forward DM to Poke Inbound API with reply channel context
- Implement `src/bot/index.ts` — start/stop lifecycle
- Wire `src/index.ts` to conditionally start bot when env vars are set
- Write tests: gateway message routing, poke-bridge request building, owner guard
- Update README with Direct Mode setup
**Deliverable**: Dual-mode deployment. DM the bot and get Poke-powered responses.

## Testing Strategy
- Unit tests with `vitest` using mocked `@discordjs/rest`, `@discordjs/ws` responses
- Gateway tests: mock WebSocket events (MESSAGE_CREATE in DMs), verify owner guard, typing indicator call
- Poke bridge tests: verify correct POST body format, error handling
- Test files in `/tests/` directory as per project rules
