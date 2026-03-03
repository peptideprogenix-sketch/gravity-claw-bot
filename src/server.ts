import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import fs from 'fs';

const app = express();
const port = process.env.PORT || 3000;

// Serve static files from the public directory
app.use(express.static(path.join(process.cwd(), 'public')));
app.use(express.json()); // Parse JSON webhook payloads

// Store active WebSocket connections
const clients = new Set<WebSocket>();

// Webhook callback — set by index.ts after agent is ready
let webhookHandler: ((payload: any) => Promise<void>) | null = null;
export function setWebhookHandler(fn: (payload: any) => Promise<void>): void {
    webhookHandler = fn;
}

export function setupServer() {
    // POST /webhook — external services can POST JSON to trigger the agent
    app.post('/webhook', async (req, res) => {
        const secret = process.env.WEBHOOK_SECRET;
        if (secret && req.headers['x-webhook-secret'] !== secret) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        console.log('[Webhook] Received payload:', JSON.stringify(req.body).substring(0, 200));
        if (webhookHandler) {
            webhookHandler(req.body).catch((e: any) => console.error('[Webhook] Handler error:', e));
        }
        res.json({ status: 'accepted' });
    });

    // GET /dashboard — serve the Mission Control dashboard
    app.get('/dashboard', (_req, res) => {
        const dashPath = path.join(process.cwd(), 'public', 'dashboard.html');
        if (fs.existsSync(dashPath)) {
            res.sendFile(dashPath);
        } else {
            res.status(404).send('Dashboard not found.');
        }
    });

    const server = app.listen(port, () => {
        console.log(`[Canvas Server] Express running on http://localhost:${port}`);
        console.log(`[Dashboard] Mission Control: http://localhost:${port}/dashboard`);
    });

    const wss = new WebSocketServer({ server });

    wss.on('connection', (ws) => {
        console.log(`[Canvas Server] New WebSocket connection established.`);
        clients.add(ws);

        ws.on('message', (raw) => {
            try {
                const msg = JSON.parse(raw.toString());
                if (msg.type === 'get_dashboard_state' || msg.type === 'dashboard_hello') {
                    // Serve live state from disk
                    const alertsPath = path.join(process.cwd(), 'data', 'alerts.json');
                    const tasksPath = path.join(process.cwd(), 'data', 'tasks.json');
                    const alerts = fs.existsSync(alertsPath) ? JSON.parse(fs.readFileSync(alertsPath, 'utf-8')) : [];
                    const tasks = fs.existsSync(tasksPath) ? JSON.parse(fs.readFileSync(tasksPath, 'utf-8')) : [];

                    const state = {
                        persona: '🤖 Gravity Claw (Default)',
                        memoryCount: '?',
                        alerts: alerts.filter((a: any) => a.active),
                        tasks: tasks.slice(-10)
                    };
                    ws.send(JSON.stringify({ event: 'dashboard_state', payload: JSON.stringify(state) }));
                }
            } catch { }
        });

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
