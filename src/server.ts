import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';

const app = express();
const port = process.env.PORT || 3000;

// Serve static files from the public directory
app.use(express.static(path.join(process.cwd(), 'public')));

// Store active WebSocket connections
const clients = new Set<WebSocket>();

export function setupServer() {
    const server = app.listen(port, () => {
        console.log(`[Canvas Server] Express running on http://localhost:${port}`);
    });

    const wss = new WebSocketServer({ server });

    wss.on('connection', (ws) => {
        console.log(`[Canvas Server] New WebSocket connection established.`);
        clients.add(ws);

        ws.on('close', () => {
            console.log(`[Canvas Server] WebSocket connection closed.`);
            clients.delete(ws);
        });
    });

    return server;
}

/**
 * Broadcasts a payload to all connected frontend clients
 * @param event The event type (e.g. 'html_update', 'notification')
 * @param payload The raw string data of the injection
 */
export function broadcastToCanvas(event: string, payload: string) {
    const message = JSON.stringify({ event, payload });
    for (const client of clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    }
}
