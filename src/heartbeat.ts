import cron from 'node-cron';
import { runAgentLoop } from './agent';
import { sendProactiveMessage } from './bot';

/**
 * Initializes the cron jobs that give Gravity Claw its heartbeat.
 */
export function setupHeartbeat() {
    console.log('[Heartbeat] Initializing scheduling engine...');

    // For testing/demonstration, we will setup a cron job that fires exactly 1 minute from now, 
    // and then another one that fires every day at 7:00 AM.

    // 1. One-time test heartbeat (Fires 1 minute from startup)
    const testDate = new Date(Date.now() + 60000);
    const testCronString = `${testDate.getSeconds()} ${testDate.getMinutes()} ${testDate.getHours()} ${testDate.getDate()} ${testDate.getMonth() + 1} *`;

    cron.schedule(testCronString, async () => {
        console.log('[Heartbeat] Firing ONE-TIME TEST proactive briefing...');
        await triggerProactiveBriefing();
    });

    // 2. The real Morning Briefing (Every day at 07:00 AM)
    cron.schedule('0 7 * * *', async () => {
        console.log('[Heartbeat] Firing Morning Briefing...');
        await triggerProactiveBriefing();
    });

    console.log('[Heartbeat] Cron jobs scheduled. Test heartbeat will fire in exactly 1 minute.');
}

async function triggerProactiveBriefing() {
    try {
        const systemPrompt = `[SYSTEM INJECTION: HEARTBEAT EVENT] It is currently morning/startup time. 
You are waking up. Please review the user's recent memories and system status if necessary.
Generate a friendly, concise (2-3 sentences max) proactive morning briefing/check-in for the user. Do not wait for them to ask.`;

        console.log('[Heartbeat] Running Agent Loop autonomously...');
        const agentResponse = await runAgentLoop(systemPrompt);

        console.log('[Heartbeat] Agent generated briefing. Sending to Telegram...');

        // We can send this as a Voice Note if ElevenLabs is configured!
        const sendAsVoice = !!process.env.ELEVENLABS_API_KEY && !process.env.ELEVENLABS_API_KEY.includes('your_elevenlabs_api_key');

        await sendProactiveMessage(agentResponse, sendAsVoice);

        console.log('[Heartbeat] Proactive message sent successfully.');
    } catch (error) {
        console.error('[Heartbeat] Failed to trigger proactive briefing:', error);
    }
}
