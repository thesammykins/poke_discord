# Publishing as a Poke Recipe

## Prerequisites
- A Poke account with Kitchen access (poke.com/kitchen)
- The server deployed and publicly accessible (e.g. on Fly.io)
- Node.js 18+ (for CLI method)

## Method 1: Kitchen Web UI

1. Go to https://poke.com/kitchen and click **Create recipe**
2. **Basics**: Name it "Discord", description: "Interact with Discord servers via natural language"
3. **Onboarding Context**:
   - inputContext: "You control a Discord bot that reads and sends messages. Use the Discord tools to help the user."
   - prefilledFirstText: "List my Discord servers"
4. **Integrations**: Add the MCP integration:
   - URL: `https://your-server.fly.dev/sse` (replace with actual)
   - The user will provide their Discord bot token as the API key during setup
5. Click **Publish** to get a share link like `https://poke.com/r/<id>`

## Onboarding New Servers

After connecting Poke to Discord, users can add the bot to any server they manage:

1. In Poke (or via DM in Discord with Direct Mode), say:
   - "Generate an invite link for my bot"
   - "Invite yourself to my gaming server" (specify server name and Poke will use `discord_generate_invite` with `guild_id`)
2. Poke uses the `discord_generate_invite` tool to create a properly-scoped OAuth2 URL
3. The user clicks the link and authorizes the bot to join the server
4. The bot now has access to that server — say "List my Discord servers" to verify

The invite URL includes all required permissions (Read/Send Messages, Reactions, Embeds, Attachments) and is scoped to `bot` + `applications.commands`.

## Method 2: CLI

```bash
# Login
npx poke@latest login

# Add the MCP integration (replace URL)
npx poke@latest mcp add https://your-server.fly.dev/sse -n "Discord"

# Create recipe with tunnel (for local dev)
npx poke@latest tunnel http://localhost:3000 -n "Discord" --recipe
```

The recipe will be manageable from Kitchen.
