import 'dotenv/config';
import { setupBot } from './bot';
import { setupDiscord } from './discord';
import { initDb } from './db';
import { setupHeartbeat } from './heartbeat';
import { setupServer, setWebhookHandler } from './server';
import { loadDynamicSkills } from './dynamicTools';
import { runAgentLoop } from './agent';
import { sendProactiveMessage } from './bot';

async function main() {
    initDb();
    loadDynamicSkills(); // Load user-created skills from data/skills.json

    // Boot the Live Canvas Web/WS Server
    setupServer();

    // Register the webhook handler so POST /webhook triggers the agent
    setWebhookHandler(async (payload: any) => {
        const prompt = `[WEBHOOK EVENT] An external service triggered this event.\nPayload:\n${JSON.stringify(payload, null, 2)}\n\nAnalyze this event and take appropriate action or summarize it for the user.`;
        const response = await runAgentLoop(prompt);
        await sendProactiveMessage(`🌐 **Webhook Event Received**\n\n${response.substring(0, 2000)}`);
    });


    const token = process.env.TELEGRAM_BOT_TOKEN;
    const allowedUserIdStr = process.env.TELEGRAM_ALLOWED_USER_ID;

    if (token && allowedUserIdStr) {
        const allowedUserId = parseInt(allowedUserIdStr, 10);
        if (isNaN(allowedUserId)) {
            console.error('[Startup Error] TELEGRAM_ALLOWED_USER_ID must be a valid number');
        } else {
            console.log(`[Security] Enforcing strict access for Telegram User ID: ${allowedUserId}`);
            console.log(`[Security] Telegram Long-Polling started. No web server exposed.`);

            const bot = setupBot(token, allowedUserId);

            bot.catch((err) => {
                console.error('[Fatal Telegram Error]', err);
            });

            bot.start({
                onStart: (botInfo) => {
                    console.log(`[Telegram] Bot successfully started as @${botInfo.username}`);
                    // Only start heartbeat cron jobs after at least one bot system is up
                    setupHeartbeat();
                }
            }).catch(console.error);
        }
    } else {
        console.log('[Startup Warning] Telegram credentials missing. Skipping Telegram bot initialization.');
    }

    // DISCORD INITIALIZATION
    const discordToken = process.env.DISCORD_BOT_TOKEN;
    const discordAllowedUserId = process.env.DISCORD_ALLOWED_USER_ID;

    if (discordToken && discordAllowedUserId) {
        console.log(`[Security] Enforcing strict access for Discord User ID: ${discordAllowedUserId}`);
        setupDiscord(discordToken, discordAllowedUserId).catch(err => {
            console.error('[Startup Error] Failed to initialize Discord client.', err);
        });
    } else {
        console.log('[Startup Warning] Discord credentials missing. Skipping Discord bot initialization.');
    }
}

main().catch(console.error);
