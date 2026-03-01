import 'dotenv/config';
import { setupBot } from './bot';
import { initDb } from './db';
import { setupHeartbeat } from './heartbeat';

async function main() {
    initDb();


    const token = process.env.TELEGRAM_BOT_TOKEN;
    const allowedUserIdStr = process.env.TELEGRAM_ALLOWED_USER_ID;

    // SECURITY RULE #3: Secrets in .env only
    if (!token) {
        throw new Error('TELEGRAM_BOT_TOKEN is required in .env');
    }

    if (!allowedUserIdStr) {
        throw new Error('TELEGRAM_ALLOWED_USER_ID is required in .env');
    }

    const allowedUserId = parseInt(allowedUserIdStr, 10);
    if (isNaN(allowedUserId)) {
        throw new Error('TELEGRAM_ALLOWED_USER_ID must be a valid number');
    }

    if (!process.env.MOONSHOT_API_KEY) {
        throw new Error('MOONSHOT_API_KEY is required in .env');
    }

    console.log('Starting Gravity Claw Level 1...');
    console.log(`[Security] Enforcing strict access for Telegram User ID: ${allowedUserId}`);
    console.log(`[Security] Telegram Long-Polling started. No web server exposed.`);

    const bot = setupBot(token, allowedUserId);

    // Catch-all error handler
    bot.catch((err) => {
        console.error('[Fatal Bot Error]', err);
    });

    await bot.start({
        onStart: (botInfo) => {
            console.log(`Bot successfully started as @${botInfo.username}`);
            setupHeartbeat();
        }
    });
}

main().catch(console.error);
