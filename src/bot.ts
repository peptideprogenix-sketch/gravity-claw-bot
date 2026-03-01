import { Bot, InputFile, InlineKeyboard } from 'grammy';
import axios from 'axios';
import { runAgentLoop } from './agent';
import { saveMessage, setSetting } from './db';
import { transcribeVoice, generateVoice } from './voice';
import { askGeminiVision } from './subagents';


let activeBotInstance: Bot | null = null;
let activeAllowedUserId: number | null = null;

export function setupBot(token: string, allowedUserId: number) {
    const bot = new Bot(token);

    // Middleware to enforce User ID whitelist (SECURITY RULE #1)
    bot.use(async (ctx, next) => {
        if (!ctx.from) return;

        if (ctx.from.id !== allowedUserId) {
            console.log(`[Security] Blocked unauthorized access from user ID: ${ctx.from.id}`);
            return; // Silently ignore as per requirements
        }

        await next();
    });

    // Model selection command
    bot.command('model', async (ctx) => {
        const keyboard = new InlineKeyboard()
            .text('Moonshot (Kimi)', 'setmodel_moonshot:moonshot-v1-8k').row()
            .text('OpenAI (GPT-4o)', 'setmodel_openai:gpt-4o').row()
            .text('Anthropic (Claude 3.5)', 'setmodel_openrouter:anthropic/claude-3.5-sonnet').row()
            .text('Google (Gemini 2.5)', 'setmodel_google:gemini-2.5-flash').row()
            .text('DeepSeek (V3)', 'setmodel_openrouter:deepseek/deepseek-chat').row()
            .text('OpenRouter (Auto)', 'setmodel_openrouter:openrouter/auto');

        await ctx.reply('Select your Primary Brain:', { reply_markup: keyboard });
    });

    // Handle Inline Keyboard callbacks
    bot.on('callback_query:data', async (ctx) => {
        if (ctx.callbackQuery.data.startsWith('setmodel_')) {
            const modelTarget = ctx.callbackQuery.data.substring('setmodel_'.length);
            try {
                setSetting('primary_model', modelTarget);
                await ctx.answerCallbackQuery({ text: `Switched to ${modelTarget.split(':')[0]}!` });
                await ctx.editMessageText(`🧠 Primary brain successfully switched to: **${modelTarget}**`, { parse_mode: 'Markdown' });
            } catch (e) {
                console.error("[Bot] Failed to switch model setting", e);
                await ctx.answerCallbackQuery({ text: 'Error switching models.' });
            }
        }
    });

    bot.on('message:text', async (ctx) => {
        const userMessage = ctx.message.text;

        // Show typing indicator
        await ctx.replyWithChatAction('typing');

        // Save the incoming user message to the database
        try { saveMessage("user", userMessage); } catch (e) { console.error("Failed storing user message", e); }

        try {
            const response = await runAgentLoop(userMessage);

            // Output final response to user
            await ctx.reply(response);

            // Save the outgoing assistant response to the database
            try { saveMessage("assistant", response); } catch (e) { console.error("Failed storing assistant message", e); }

        } catch (error) {
            console.error('[Bot Error] Error processing message:', error);
            await ctx.reply('Sorry, an error occurred while processing your request.');
        }
    });

    bot.on('message:photo', async (ctx) => {
        try {
            await ctx.replyWithChatAction('typing');

            // 1. Get the highest resolution photo (the last one in the array)
            const photo = ctx.message.photo[ctx.message.photo.length - 1];

            // Note: ctx.getFile() implicitly works on the file_id if we pass it, but standard standard ctx.getFile() gets the current message's file.
            // Since ctx.getFile() defaults to the right thing, we will use ctx.api.getFile to fetch a specific one
            const file = await ctx.api.getFile(photo.file_id);
            const filePath = file.file_path;

            if (!filePath) {
                await ctx.reply("Error: Telegram did not provide a file path for the image.");
                return;
            }

            const fileUrl = `https://api.telegram.org/file/bot${token}/${filePath}`;
            const response = await axios({
                method: 'GET',
                url: fileUrl,
                responseType: 'arraybuffer'
            });

            // 2. Convert to base64 Data URI
            const base64 = Buffer.from(response.data).toString('base64');
            const dataUri = `data:image/jpeg;base64,${base64}`;

            // 3. Ask Gemini Vision to describe it
            const prompt = ctx.message.caption || "Please describe everything in this image in extreme detail, reading any text, so the main AI brain can understand it perfectly.";
            const visionAnalysis = await askGeminiVision(prompt, dataUri);

            console.log(`[Vision] Analysis: ${visionAnalysis}`);

            // 4. Feed the raw analysis into Moonshot (the main brain) so it can respond to the user naturally
            const combinedPrompt = `[System: The user just sent an image. The Gemini Vision Subagent analyzed it. Gemini's analysis: "${visionAnalysis}"]\n\nUser's question: "${ctx.message.caption || 'What do you think of this image?'}"\n\nPlease respond to the user based on the subagent's analysis.`;

            try { saveMessage("user", `[Sent an image]: ${ctx.message.caption || '<No caption>'}`); } catch (e) { }

            const agentResponse = await runAgentLoop(combinedPrompt);

            await ctx.reply(agentResponse);

            try { saveMessage("assistant", agentResponse); } catch (e) { }

        } catch (error) {
            console.error('[Bot Image Error]', error);
            await ctx.reply('Sorry, an error occurred while analyzing your image.');
        }
    });

    bot.on('message:voice', async (ctx) => {
        try {
            // Tell the user we are receiving/transcribing audio
            await ctx.replyWithChatAction('record_voice');

            // 1. Download the voice note from Telegram
            const file = await ctx.getFile();
            const filePath = file.file_path;

            if (!filePath) {
                await ctx.reply("Error: Telegram did not provide a file path for the audio.");
                return;
            }

            const fileUrl = `https://api.telegram.org/file/bot${token}/${filePath}`;
            const response = await axios({
                method: 'GET',
                url: fileUrl,
                responseType: 'arraybuffer'
            });
            const audioBuffer = Buffer.from(response.data);

            // 2. Transcribe using Whisper
            const transcribedText = await transcribeVoice(audioBuffer);
            console.log(`[Voice] Transcribed Text: ${transcribedText}`);

            // Save transcription to DB
            try { saveMessage("user", `[Voice Note Transcription]: ${transcribedText}`); } catch (e) { console.error("Failed storing transcribed message", e); }

            // 3. Keep showing chat action while processing Agent Loop
            await ctx.replyWithChatAction('typing');

            // 4. Run Agent Loop
            const agentResponse = await runAgentLoop(transcribedText);

            // Save DB response
            try { saveMessage("assistant", agentResponse); } catch (e) { console.error("Failed storing assistant message", e); }

            // 5. Check if ElevenLabs is configured. If not, reply with text.
            if (!process.env.ELEVENLABS_API_KEY || process.env.ELEVENLABS_API_KEY.includes('your_elevenlabs_api_key')) {
                await ctx.reply(`[Agent Voice Unavailable] \n\n${agentResponse}`);
                return;
            }

            // 6. Generate Voice TTS using ElevenLabs
            await ctx.replyWithChatAction('record_voice');
            const ttsAudioBuffer = await generateVoice(agentResponse);

            // 7. Send the resulting audio buffer as a Voice note to Telegram
            const inputFile = new InputFile(ttsAudioBuffer, "response.mp3");
            await ctx.replyWithVoice(inputFile, { caption: agentResponse }); // Optional caption with the text

        } catch (error) {
            console.error('[Bot Voice Error]', error);
            await ctx.reply('Sorry, an error occurred while processing your voice note.');
        }

    });

    activeBotInstance = bot;
    activeAllowedUserId = allowedUserId;

    return bot;
}

/**
 * Sends a message proactively to the user without them messaging first.
 */
export async function sendProactiveMessage(text: string, asVoice: boolean = false) {
    if (!activeBotInstance || !activeAllowedUserId) {
        console.error('[Bot] Cannot send proactive message: Bot not initialized.');
        return;
    }

    try {
        if (asVoice && process.env.ELEVENLABS_API_KEY && !process.env.ELEVENLABS_API_KEY.includes('your_elevenlabs_api_key')) {
            console.log(`[Bot] Sending proactive voice note to user...`);
            const audioBuffer = await generateVoice(text);
            const inputFile = new InputFile(audioBuffer, "proactive_briefing.mp3");
            await activeBotInstance.api.sendVoice(activeAllowedUserId, inputFile, { caption: text });
        } else {
            console.log(`[Bot] Sending proactive text message to user...`);
            await activeBotInstance.api.sendMessage(activeAllowedUserId, text);
        }
    } catch (e) {
        console.error('[Bot] Failed to send proactive message:', e);
    }
}
