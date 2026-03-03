import 'dotenv/config';
import { setupBot } from './bot';
import { setupDiscord } from './discord';
import { initDb } from './db';
import { setupHeartbeat } from './heartbeat';
import { setupServer } from './server';
import { loadDynamicSkills } from './dynamicTools';

async function main() {
    initDb();
    loadDynamicSkills(); // Load user-created skills from data/skills.json

    // Boot the Live Canvas Web/WS Server
    setupServer();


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
