import { Bot, InputFile, InlineKeyboard } from 'grammy';
import axios from 'axios';
import { runAgentLoop } from './agent';
import { saveMessage, setSetting, storeDocumentChunk } from './db';
import { transcribeVoice, generateVoice } from './voice';
import { askGeminiVision } from './subagents';
import { generateEmbedding } from './embeddings';
import { listDynamicSkills } from './dynamicTools';
import { PERSONAS, setActivePersona } from './personas';
import { formatProfile } from './profile';
import { formatNotesList, listNotes } from './notes';
import { formatReminders } from './reminders';
import { formatSchedules } from './scheduler';
const pdfParse = require('pdf-parse');


let activeBotInstance: Bot | null = null;
let activeAllowedUserId: number | null = null;

async function sendAgentResponse(ctx: any, statusMsg: any, response: string): Promise<string> {
    let text = response;
    const match = text.match(/\[IMAGE_URL:\s*(https?:\/\/[^\]]+)\]/i);

    if (match && match[1]) {
        const url = match[1];
        text = text.replace(match[0], '').trim();
        try { await ctx.api.deleteMessage(ctx.chat.id, statusMsg.message_id); } catch (e) { }
        await ctx.replyWithPhoto(url);
        if (text) {
            await ctx.reply(text);
        }
    } else {
        await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id, text);
    }
    return text; // Return stripped text
}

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

    bot.command('canvas', async (ctx) => {
        const domain = process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${process.env.PORT || 3000}`;
        await ctx.reply(`🎨 **Live Canvas**\n\nOpen this link to view your interactive Live Canvas in real-time:\n${domain}`, { parse_mode: 'Markdown' });
    });

    bot.command('skills', async (ctx) => {
        const skillList = listDynamicSkills();
        await ctx.reply(`🧰 **Custom Skills Registry**\n\n${skillList}`, { parse_mode: 'Markdown' });
    });

    bot.command('profile', async (ctx) => {
        const profile = formatProfile();
        await ctx.reply(`📊 **Your Profile**\n\n${profile}`, { parse_mode: 'Markdown' });
    });

    bot.command('notes', async (ctx) => {
        const notes = listNotes(10);
        const formatted = formatNotesList(notes);
        await ctx.reply(`📝 **Recent Notes**\n\n${formatted}`, { parse_mode: 'Markdown' });
    });

    bot.command('reminders', async (ctx) => {
        const formatted = formatReminders();
        await ctx.reply(`⏰ **Pending Reminders**\n\n${formatted}`, { parse_mode: 'Markdown' });
    });

    bot.command('schedules', async (ctx) => {
        const formatted = formatSchedules();
        await ctx.reply(`🤖 **Active Automations**\n\n${formatted}`, { parse_mode: 'Markdown' });
    });

    bot.command('persona', async (ctx) => {
        const keyboard = new InlineKeyboard();
        for (const p of PERSONAS) {
            keyboard.text(`${p.emoji} ${p.name}`, `setpersona_${p.id}`).row();
        }
        await ctx.reply('🎭 **Choose a Persona:**', { reply_markup: keyboard, parse_mode: 'Markdown' });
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
        } else if (ctx.callbackQuery.data.startsWith('setpersona_')) {
            const personaId = ctx.callbackQuery.data.substring('setpersona_'.length);
            const result = setActivePersona(personaId);
            await ctx.answerCallbackQuery({ text: `Persona switched!` });
            await ctx.editMessageText(result, { parse_mode: 'Markdown' });
        }
    });

    bot.on('message:text', async (ctx) => {
        const userMessage = ctx.message.text;

        // Show typing indicator
        await ctx.replyWithChatAction('typing');

        // Save the incoming user message to the database
        try { saveMessage("user", userMessage); } catch (e) { console.error("Failed storing user message", e); }

        try {
            // Send initial placeholder message
            const statusMsg = await ctx.reply('🧠 Thinking...');

            const onStatusUpdate = async (status: string) => {
                try {
                    await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id, status, { parse_mode: 'Markdown' });
                } catch (e) {
                    // Ignore errors (e.g. if the message content hasn't changed)
                }
            };

            const response = await runAgentLoop(userMessage, onStatusUpdate);

            // Output final response to user (and handle images)
            const strippedResponse = await sendAgentResponse(ctx, statusMsg, response);

            // Save the outgoing assistant response to the database
            try { saveMessage("assistant", strippedResponse); } catch (e) { console.error("Failed storing assistant message", e); }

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

            const statusMsg = await ctx.reply('🧠 Thinking about the image...');

            const onStatusUpdate = async (status: string) => {
                try {
                    await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id, status, { parse_mode: 'Markdown' });
                } catch (e) { }
            };

            const agentResponse = await runAgentLoop(combinedPrompt, onStatusUpdate);

            const strippedResponse = await sendAgentResponse(ctx, statusMsg, agentResponse);

            try { saveMessage("assistant", strippedResponse); } catch (e) { }

        } catch (error) {
            console.error('[Bot Image Error]', error);
            await ctx.reply('Sorry, an error occurred while analyzing your image.');
        }
    });

    bot.on('message:document', async (ctx) => {
        try {
            await ctx.replyWithChatAction('typing');

            const document = ctx.message.document;
            if (!document.file_name?.toLowerCase().endsWith('.pdf')) {
                await ctx.reply("I can currently only parse .pdf documents.");
                return;
            }

            const file = await ctx.api.getFile(document.file_id);
            const filePath = file.file_path;

            if (!filePath) {
                await ctx.reply("Error: Telegram did not provide a file path for the document.");
                return;
            }

            // Download file buffer
            const fileUrl = `https://api.telegram.org/file/bot${token}/${filePath}`;
            const response = await axios({
                method: 'GET',
                url: fileUrl,
                responseType: 'arraybuffer'
            });
            const pdfBuffer = Buffer.from(response.data);

            const statusMsg = await ctx.reply('📄 Extracting text from PDF...');

            // Parse the PDF
            const parsedData = await pdfParse(pdfBuffer);
            const pdfText = parsedData.text;

            if (!pdfText || pdfText.trim().length === 0) {
                await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id, "I couldn't extract any text from this PDF. It might be an image-only scan.");
                return;
            }

            await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id, '🧠 Generating semantic embeddings for document...');

            // Chunk the document into paragraphs roughly 1500 chars in length
            const chunkSize = 1500;
            const chunks = [];
            for (let i = 0; i < pdfText.length; i += chunkSize) {
                chunks.push(pdfText.substring(i, i + chunkSize));
            }

            // Embed each chunk and store in Semantic Memory (ignoring extremely tiny chunks)
            for (let i = 0; i < chunks.length; i++) {
                if (chunks[i].trim().length > 50) {
                    try {
                        const vector = await generateEmbedding(chunks[i]);
                        storeDocumentChunk(document.file_name, i, chunks[i], vector);
                    } catch (e) {
                        console.error(`[Document] Failed to embed chunk ${i}`, e);
                    }
                }
            }

            console.log(`[Document] Parsed & Embedded PDF: ${document.file_name} (${chunks.length} chunks)`);

            // Only feed the first chunk into the prompt as a preview to save context window. Let the agent use `search_document` for the rest.
            const overviewText = chunks[0] + (chunks.length > 1 ? "\n\n...[TRUNCATED. Use search_document to read the rest.]" : "");

            const combinedPrompt = `[System: The user uploaded a PDF document named "${document.file_name}". It has been chunked and saved to your semantic memory. Here is the first page preview:\n"${overviewText}"]\n\nUser's message: "${ctx.message.caption || 'Please summarize this document.'}"\n\nYou can use the search_document tool to find specific information inside this file using semantic search.`;

            try { saveMessage("user", `[Uploaded PDF: ${document.file_name}]: ${ctx.message.caption || '<No caption>'}`); } catch (e) { }

            const onStatusUpdate = async (status: string) => {
                try {
                    await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id, status, { parse_mode: 'Markdown' });
                } catch (e) { }
            };

            await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id, '🧠 Analyzing document...');
            const agentResponse = await runAgentLoop(combinedPrompt, onStatusUpdate);

            const strippedResponse = await sendAgentResponse(ctx, statusMsg, agentResponse);

            try { saveMessage("assistant", strippedResponse); } catch (e) { }

        } catch (error) {
            console.error('[Bot Document Error]', error);
            await ctx.reply('Sorry, an error occurred while processing your document.');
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
            const statusMsg = await ctx.reply('🧠 Thinking about your voice note...');

            const onStatusUpdate = async (status: string) => {
                try {
                    await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id, status, { parse_mode: 'Markdown' });
                } catch (e) { }
            };

            // 4. Run Agent Loop
            const agentResponse = await runAgentLoop(transcribedText, onStatusUpdate);

            const strippedResponse = await sendAgentResponse(ctx, statusMsg, agentResponse);

            // Save DB response
            try { saveMessage("assistant", strippedResponse); } catch (e) { console.error("Failed storing assistant message", e); }

            // 5. Check if ElevenLabs is configured. If not, reply with text.
            if (!process.env.ELEVENLABS_API_KEY || process.env.ELEVENLABS_API_KEY.includes('your_elevenlabs_api_key')) {
                await ctx.reply(`[Agent Voice Unavailable] \n\n${agentResponse}`);
                return;
            }

            // 6. Generate Voice TTS using ElevenLabs
            await ctx.replyWithChatAction('record_voice');
            const ttsAudioBuffer = await generateVoice(strippedResponse);

            // 7. Send the resulting audio buffer as a Voice note to Telegram
            const inputFile = new InputFile(ttsAudioBuffer, "response.mp3");
            await ctx.replyWithVoice(inputFile, { caption: strippedResponse }); // Optional caption with the text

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
