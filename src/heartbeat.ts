import cron from 'node-cron';
import { runAgentLoop } from './agent';
import { sendProactiveMessage } from './bot';
import { getPendingTasks, markTaskRunning, markTaskDone, markTaskFailed } from './taskQueue';
import { getActiveAlerts, markAlertTriggered, evaluateCondition } from './alerts';
import { getCryptoPrice } from './feeds';
import { getRecentMessages, storeMemory, getSetting, setSetting } from './db';
import { generateEmbedding } from './embeddings';
import { getDueReminders, markReminderFired } from './reminders';
import { getAllSchedules, isDue, markScheduleRan } from './scheduler';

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

    // 3. Weekly Self-Reflection & Memory Consolidation (Every Sunday at 02:00 AM)
    cron.schedule('0 2 * * 0', async () => {
        console.log('[Heartbeat] Firing Weekly Memory Reflection...');
        await triggerSelfReflection();
    });

    // 4. Background Task Queue Drainer (Every minute)
    cron.schedule('* * * * *', async () => {
        // -- Fire due reminders --
        const dueReminders = getDueReminders();
        for (const reminder of dueReminders) {
            try {
                await sendProactiveMessage(`⏰ **Reminder:** ${reminder.message}`);
                markReminderFired(reminder.id);
            } catch (e: any) {
                console.error(`[Reminders] Failed to fire reminder ${reminder.id}:`, e.message);
            }
        }

        // -- Run due scheduled automations --
        const schedules = getAllSchedules().filter(s => s.enabled);
        for (const schedule of schedules) {
            if (isDue(schedule.cron, schedule.lastRun)) {
                console.log(`[Scheduler] Firing automation [${schedule.id}]: "${schedule.name}"`);
                markScheduleRan(schedule.id);
                runAgentLoop(schedule.goal)
                    .then(result => sendProactiveMessage(`⏰ **Automation: ${schedule.name}**\n\n${result.substring(0, 2000)}`))
                    .catch((e: any) => console.error(`[Scheduler] Automation ${schedule.id} failed:`, e.message));
            }
        }
        // -- Run alert evaluator --
        const activeAlerts = getActiveAlerts();
        for (const alert of activeAlerts) {
            try {
                let context: Record<string, any> = {};
                if (alert.dataSource.startsWith('crypto:')) {
                    const coinId = alert.dataSource.substring('crypto:'.length);
                    const data = await getCryptoPrice(coinId);
                    context = { price: data.price, change24h: data.change24h, name: data.name };
                }
                // (page: and rss: triggers would be added similarly)
                if (Object.keys(context).length > 0 && evaluateCondition(alert.condition, context)) {
                    // Replace {{variable}} in message template
                    const msg = alert.message.replace(/\{\{(\w+)\}\}/g, (_: string, key: string) => String(context[key] ?? ''));
                    console.log(`[Alerts] 🔔 Alert "${alert.name}" fired!`);
                    await sendProactiveMessage(`🔔 **Alert: ${alert.name}**\n\n${msg}`);
                    markAlertTriggered(alert.id);
                }
            } catch (e: any) {
                console.error(`[Alerts] Error evaluating alert ${alert.id}:`, e.message);
            }
        }

        // -- Drain task queue --
        const pending = getPendingTasks();
        for (const task of pending) {
            markTaskRunning(task.id);
            console.log(`[TaskQueue] Processing task ${task.id}: "${task.goal}"`);
            try {
                const result = await runAgentLoop(task.goal);
                markTaskDone(task.id, result);
                await sendProactiveMessage(`✅ Background task \`${task.id}\` complete!\n\n${result.substring(0, 2000)}`);
            } catch (err: any) {
                markTaskFailed(task.id, err.message);
                console.error(`[TaskQueue] Task ${task.id} failed:`, err);
            }
        }

        // -- Auto-summarize conversation history every 20 messages --
        try {
            const lastCount = parseInt(getSetting('last_summary_count') || '0', 10);
            const messages = getRecentMessages(25);
            if (messages.length - lastCount >= 20) {
                const conversation = messages
                    .slice(0, -5) // keep last 5 fresh
                    .map(m => `${m.role}: ${m.content.substring(0, 300)}`)
                    .join('\n');
                const summaryPrompt = `Summarize the following conversation in 3-5 bullet points. Focus on facts, decisions, and user preferences:\n\n${conversation}`;
                const summary = await runAgentLoop(summaryPrompt);
                const vec = await generateEmbedding(summary).catch(() => undefined);
                storeMemory(`[SUMMARY] ${summary}`, vec);
                setSetting('last_summary_count', String(messages.length));
                console.log('[Heartbeat] Conversation auto-summarized and stored to memory.');
            }
        } catch (e: any) {
            console.error('[Heartbeat] Auto-summarization failed:', e.message);
        }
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

async function triggerSelfReflection() {
    try {
        const reflectionPrompt = `[SYSTEM INJECTION: WEEKLY SELF-REFLECTION]
You are performing a self-improvement cycle. Please:
1. Use search_memory with broad queries like "user" and "preferences" to review what you know.
2. Identify any contradictions, outdated info, or gaps.
3. Use store_memory to update or consolidate key facts.
4. Do NOT send a message to the user. This is a silent internal process.
Respond with a very brief internal log of what you reviewed and updated.`;

        console.log('[Heartbeat] Running self-reflection agent loop...');
        await runAgentLoop(reflectionPrompt);
        console.log('[Heartbeat] Self-reflection complete.');
    } catch (error) {
        console.error('[Heartbeat] Self-reflection failed:', error);
    }
}
