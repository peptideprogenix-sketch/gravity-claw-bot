import OpenAI, { toFile } from 'openai';
import axios from 'axios';

// Ensure the OpenAI client uses standard OpenAI endpoints for Whisper (moonshot doesnt support it)
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || 'missing_openai_key',
    // explicitly NOT setting baseURL so it defaults to api.openai.com
});

/**
 * Transcribes OGG/Opus audio from a Buffer (downloaded from Telegram) into text using Whisper-1.
 */
export async function transcribeVoice(audioBuffer: Buffer): Promise<string> {
    if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.includes('your_openai_api_key')) {
        return "[System: Audio received, but OPENAI_API_KEY is not configured for transcription.]";
    }

    try {
        // Convert raw buffer into a File-like object that the OpenAI SDK can accept
        const file = await toFile(audioBuffer, 'voice_message.ogg', { type: 'audio/ogg' });

        const transcription = await openai.audio.transcriptions.create({
            file: file,
            model: 'whisper-1',
        });

        return transcription.text;
    } catch (error) {
        console.error('[Voice] Whisper transcription failed:', error);
        throw error;
    }
}

/**
 * Converts text back to speech using ElevenLabs and returns an MP3 Buffer.
 */
export async function generateVoice(text: string): Promise<Buffer> {
    const apiKey = process.env.ELEVENLABS_API_KEY;
    const voiceId = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM'; // Default to Rachel if not provided

    if (!apiKey || apiKey.includes('your_elevenlabs_api_key')) {
        throw new Error('ELEVENLABS_API_KEY is missing');
    }

    try {
        const response = await axios({
            method: 'POST',
            url: `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
            headers: {
                'Accept': 'audio/mpeg',
                'xi-api-key': apiKey,
                'Content-Type': 'application/json',
            },
            data: {
                text: text,
                model_id: 'eleven_monolingual_v1',
                voice_settings: {
                    stability: 0.5,
                    similarity_boost: 0.5
                }
            },
            responseType: 'arraybuffer' // Request raw binary audio buffer
        });

        return Buffer.from(response.data);
    } catch (error) {
        console.error('[Voice] ElevenLabs TTS generation failed:', error);
        throw error;
    }
}
