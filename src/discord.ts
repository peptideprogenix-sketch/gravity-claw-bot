import { Client, GatewayIntentBits, Message } from 'discord.js';
import { runAgentLoop } from './agent';
import { saveMessage } from './db';
import { listDynamicSkills } from './dynamicTools';
import { setActivePersona, listPersonas } from './personas';
import { formatProfile } from './profile';
import { formatNotesList, listNotes } from './notes';
import { formatReminders } from './reminders';
import { formatSchedules } from './scheduler';

let activeDiscordClient: Client | null = null;
let activeAllowedUserId: string | null = null;

async function sendDiscordAgentResponse(message: Message, statusMsg: Message, response: string): Promise<string> {
    let text = response;
    const match = text.match(/\[IMAGE_URL:\s*(https?:\/\/[^\]]+)\]/i);

    if (match && match[1]) {
        const url = match[1];
        text = text.replace(match[0], '').trim();
        try { await statusMsg.delete(); } catch (e) { }
        if (text) {
            await message.reply({ content: text, files: [url] });
        } else {
            await message.reply({ files: [url] });
        }
    } else {
        await statusMsg.edit(text);
    }
    return text;
}

export async function setupDiscord(token: string, allowedUserIdStr: string) {
    const client = new Client({
        intents: [
            GatewayIntentBits.Guilds,
            GatewayIntentBits.GuildMessages,
            GatewayIntentBits.MessageContent,
            GatewayIntentBits.DirectMessages,
        ]
    });

    client.on('ready', () => {
        console.log(`[Discord] Logged in as ${client.user?.tag}!`);
    });

    client.on('messageCreate', async (message: Message) => {
        // Ignore bot messages
        if (message.author.bot) return;

        // Security Rule #1: strict whitelist checking
        if (message.author.id !== allowedUserIdStr) {
            console.log(`[Discord Security] Ignored message from unauthorized user ID: ${message.author.id}`);
            return;
        }

        const userMessage = message.content;
        if (!userMessage.trim() && message.attachments.size === 0) return;

        if (userMessage.startsWith('/canvas')) {
            const domain = process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${process.env.PORT || 3000}`;
            await message.reply(`🎨 **Live Canvas**\n\nOpen this link to view your interactive Live Canvas in real-time:\n${domain}`);
            return;
        }

        if (userMessage.startsWith('/skills')) {
            const skillList = listDynamicSkills();
            await message.reply(`🧰 **Custom Skills Registry**\n\n${skillList}`);
            return;
        }

        if (userMessage.startsWith('/profile')) {
            await message.reply(`📊 **Your Profile**\n\n${formatProfile()}`);
            return;
        }

        if (userMessage.startsWith('/notes')) {
            const notes = listNotes(10);
            await message.reply(`📝 **Recent Notes**\n\n${formatNotesList(notes)}`);
            return;
        }

        if (userMessage.startsWith('/reminders')) {
            await message.reply(`⏰ **Pending Reminders**\n\n${formatReminders()}`);
            return;
        }

        if (userMessage.startsWith('/schedules')) {
            await message.reply(`🤖 **Active Automations**\n\n${formatSchedules()}`);
            return;
        }

        if (userMessage.startsWith('/persona')) {
            const arg = userMessage.split(' ')[1];
            if (arg) {
                await message.reply(setActivePersona(arg));
            } else {
                await message.reply(`🎭 **Available Personas:**\n\n${listPersonas()}\n\nUse /persona <id> to switch.`);
            }
            return;
        }

        // Note: For now, we only handle strictly text. Discord attachments/voice would need separate routing like Telegram.
        try {
            saveMessage("user", `[Discord] ${userMessage}`);
        } catch (e) {
            console.error("[Discord] Failed storing user message", e);
        }

        try {
            // Send initial placeholder message
            const statusMsg = await message.reply('🧠 Thinking...');

            // Real-time State Streaming UI for Discord
            const onStatusUpdate = async (status: string) => {
                try {
                    await statusMsg.edit(status);
                } catch (e) {
                    // Ignore minor edit errors (e.g., rate limits or identical content)
                }
            };

            const response = await runAgentLoop(userMessage, onStatusUpdate);

            // Output final response to user and natively attach images if present
            const strippedResponse = await sendDiscordAgentResponse(message, statusMsg, response);

            try {
                saveMessage("assistant", `[Discord] ${strippedResponse}`);
            } catch (e) {
                console.error("[Discord] Failed storing assistant message", e);
            }

        } catch (error) {
            console.error('[Discord Error] Error processing message:', error);
            await message.reply('Sorry, an error occurred while processing your request on Discord.');
        }
    });

    try {
        await client.login(token);
        activeDiscordClient = client;
        activeAllowedUserId = allowedUserIdStr;
        console.log(`[Discord] Bot initialization complete.`);
    } catch (err) {
        console.error(`[Fatal Discord Error] Could not login:`, err);
    }

    return client;
}
