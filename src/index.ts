/**
 * Discord MCP Server for Poke — main entry point.
 *
 * Sets up an HTTP server with SSE transport for MCP communication.
 * Registers guild and message tools for Discord interaction.
 */
import http from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { registerGuildTools } from './tools/guilds.js';
import { registerMessageTools } from './tools/messages.js';
import { registerReactionTools } from './tools/reactions.js';
import { registerDmTools } from './tools/dms.js';
import { registerUserTools } from './tools/users.js';
import { registerChannelTools } from './tools/channel.js';

const PORT = parseInt(process.env.PORT || '3000', 10);

/**
 * Active SSE transports, keyed by session ID.
 * Each transport represents an open SSE connection from Poke.
 */
const transports = new Map<string, SSEServerTransport>();

/**
 * Creates a new MCP server instance with all tools registered.
 */
function createMcpServer(): McpServer {
  const server = new McpServer({
    name: 'discord-poke',
    version: '1.0.0',
  });

  registerGuildTools(server);
  registerMessageTools(server);
  registerReactionTools(server);
  registerDmTools(server);
  registerUserTools(server);
  registerChannelTools(server);

  return server;
}

/**
 * Handle the /sse endpoint for both SSE connection establishment and message delivery.
 */
async function handleSse(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const sessionId = url.searchParams.get('sessionId');

  if (sessionId) {
    // POST with sessionId: deliver a JSON-RPC message to the existing transport
    const transport = transports.get(sessionId);
    if (!transport) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Session not found' }));
      return;
    }
    await transport.handlePostMessage(req, res);
  } else {
    // Initial connection: establish SSE stream
    const transport = new SSEServerTransport('/sse', res);
    transports.set(transport.sessionId, transport);

    transport.onclose = () => {
      transports.delete(transport.sessionId);
    };

    const mcpServer = createMcpServer();
    await mcpServer.connect(transport);
    // Response stays open for SSE — do not end it
  }
}

const server = http.createServer(
  async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const url = req.url || '/';
    const method = req.method || 'GET';

    // Health check
    if (url === '/health' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }

    // SSE endpoint
    if (url.startsWith('/sse')) {
      try {
        await handleSse(req, res);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Internal error';
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: message }));
        }
        console.error('SSE handler error:', error);
      }
      return;
    }

    // 404 for unknown routes
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  },
);

server.listen(PORT, async () => {
  console.log(`Discord Poke MCP server listening on port ${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
  console.log(`SSE endpoint: http://localhost:${PORT}/sse`);

  // Conditionally start the Discord Bot Bridge if the required env vars are set.
  // Direct Mode routes owner DMs to Poke for natural-language Discord interaction.
  const { startBot } = await import('./bot/index.js');
  const bot = startBot();

  // Store the stop handle so graceful-shutdown signals can tear down the bot.
  let _bot: Awaited<typeof bot> | undefined;
  bot.then((b) => { _bot = b; });

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    if (_bot) await (await _bot).stop();
    server.close();
    process.exit(0);
  });
  process.on('SIGINT', async () => {
    if (_bot) await (await _bot).stop();
    server.close();
    process.exit(0);
  });
});
