# Product Spec: Discord Integration for Poke

## Problem Statement
Poke users who use Discord for community, gaming, or work communication have no way to interact with Discord through Poke. They must switch contexts to check messages, send updates, or manage servers. A Discord integration lets users stay in their messaging flow while staying on top of Discord.

## Dual-Mode Design

The server operates in two modes simultaneously. The same deployment, same process, same Discord bot token.

### Mode 1: MCP Server (Poke → Discord)
Poke's AI calls the server as an MCP integration, using our 12 tools to read/write Discord on the user's behalf. The user talks to Poke through Apple Messages, Telegram, WhatsApp, or RCS — the existing Poke experience.

### Mode 2: Discord Bot Bridge (Discord → Poke → Discord)
The user DMs the bot directly in Discord. The bot forwards the message to Poke's Inbound API (`POST /api/v1/inbound/api-message`). Poke processes it, calls our MCP tools, and responds back to the DM — the user never leaves Discord.

## User Experience

### Mode 1: Poke Native (existing flow)
1. User deploys the server (Fly.io, Railway, etc.) and obtains a public URL.
2. User goes to **poke.com/integrations/new**, enters the integration name ("Discord"), the MCP server URL, and their Discord bot token as the API key.
3. Poke connects and the user can immediately start chatting naturally:
   - "What's happening in my #general channel?"
   - "Send a message to #announcements that the deploy is done"
   - "Who posted last in #dev-chat?"
   - "DM @alice and ask if she's free for a call at 3pm"
   - "List all the servers I'm in"

### Mode 2: Discord Direct (new)
1. Same deployment as Mode 1. Additional env var: `POKE_API_KEY`.
2. The bot connects to Discord Gateway on startup. It appears online in the user's server.
3. User opens a DM with the bot and types naturally:
   - "what's happening in #general?"
   - "send a message to #announcements: deploy is live"
   - "who's in this server?"
   - "pin the last message in #dev"
4. The bot forwards the message to Poke's Inbound API with context (DM channel ID, guild ID).
5. Poke processes the request, calls our MCP tools, and uses `discord_send_message` to reply in the DM.
6. User sees Poke's response appear in the DM thread.

### User Stories (prioritized)

**P0 — Read Messages**
- As a user, I can ask Poke to read recent messages from any channel my bot has access to
- As a user, I can ask Poke to search for messages containing specific keywords
- Poke summarizes messages naturally, showing author, timestamp, and content

**P0 — Send Messages**
- As a user, I can ask Poke to send a message to any text channel my bot has access to
- As a user, I can ask Poke to send a DM to a specific user
- Poke confirms delivery and shows a preview of what was sent

**P0 — Discord Direct Mode**
- As a user, I can DM the bot in Discord and have Poke process my request
- As a user, I can receive Poke's responses directly in my Discord DM
- The bot shows a typing indicator while Poke is processing

**P1 — Server/Channel Discovery**
- As a user, I can ask Poke to list my servers (guilds) and channels
- As a user, I can ask Poke about channel topics and member counts

**P1 — Message Actions**
- As a user, I can ask Poke to react to a message with an emoji
- As a user, I can ask Poke to delete a message the bot sent
- As a user, I can ask Poke to edit a message the bot sent

**P2 — Rich Content**
- As a user, I can ask Poke to send messages with embeds, attachments, or code blocks
- As a user, I can ask Poke to pin/unpin messages

**P2 — Server Management (read-only)**
- As a user, I can ask Poke about server member lists and roles
- Poke never performs destructive server actions (kick, ban, channel delete) unless explicitly configured

### Invariants & Edge Cases
- The bot only accesses servers/channels where it has been invited with appropriate permissions
- Rate limiting is handled gracefully with clear error messages
- Messages over 2000 characters (Discord limit) are split or truncated with a user warning
- If the bot token expires or is revoked, Poke surfaces a clear "reconnect" prompt
- DMs to users who have blocked the bot or have DMs disabled return a clear error
- In Direct Mode, the bot only accepts DMs from the configured owner (DISCORD_OWNER_ID env var) to prevent abuse
- In Direct Mode, the bot provides a response within 15 seconds or sends a "still working..." status
- If the Poke API key is missing, Direct Mode is gracefully disabled (MCP mode still works)

### Success Criteria
- Users can read and send messages in Discord through natural conversation with Poke in both modes
- The integration works after a single setup step (paste URL + token into Poke for MCP mode)
- Direct Mode works with 3 extra env vars (POKE_API_KEY, DISCORD_OWNER_ID, DISCORD_BOT_TOKEN)
- Response time for reads is under 3 seconds for recent messages
- The server runs reliably as a long-lived process
- Both modes coexist in a single deployment without conflicts
