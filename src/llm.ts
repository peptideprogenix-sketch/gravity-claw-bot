import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';

type SupportedProvider = 'openai' | 'deepseek' | 'google' | 'openrouter' | 'anthropic';

interface LLMConfig {
    provider: SupportedProvider;
    model: string;
    systemPrompt: string;
    userPrompt: string;
    imageBase64?: string; // Only used for Vision tasks (e.g. Gemini/OpenAI)
}

/**
 * Universal LLM execution function.
 * Routes requests to the appropriate provider SDK based on configuration.
 */
export async function callLLM({ provider, model, systemPrompt, userPrompt, imageBase64 }: LLMConfig): Promise<string> {

    // 1. Anthropic (Requires native SDK)
    if (provider === 'anthropic') {
        const apiKey = process.env.ANTHROPIC_API_KEY;
        if (!apiKey || apiKey.includes('your_anthropic')) {
            throw new Error('Anthropic API key is missing.');
        }

        const anthropic = new Anthropic({ apiKey });

        const messages: Anthropic.MessageParam[] = [];
        if (imageBase64) {
            // Anthropic vision format
            // Extract media type from base64 if present, or default to jpeg
            let mediaType: "image/jpeg" | "image/png" | "image/gif" | "image/webp" = "image/jpeg";
            let b64Data = imageBase64;

            if (imageBase64.startsWith('data:')) {
                const match = imageBase64.match(/^data:(image\/[a-z]+);base64,(.*)$/);
                if (match) {
                    mediaType = match[1] as any;
                    b64Data = match[2];
                }
            }

            messages.push({
                role: 'user',
                content: [
                    { type: 'image', source: { type: 'base64', media_type: mediaType, data: b64Data } },
                    { type: 'text', text: userPrompt }
                ]
            });
        } else {
            messages.push({ role: 'user', content: userPrompt });
        }

        const response = await anthropic.messages.create({
            model: model,
            system: systemPrompt,
            max_tokens: 4000,
            messages: messages
        });

        if (response.content[0].type === 'text') {
            return response.content[0].text;
        }
        return "No text response received.";
    }

    // 2. OpenAI SDK Compatible Providers (OpenAI, DeepSeek, Google, OpenRouter)
    let baseURL: string | undefined = undefined;
    let apiKey: string | undefined = undefined;

    switch (provider) {
        case 'openai':
            apiKey = process.env.OPENAI_API_KEY;
            // baseURL defaults to api.openai.com
            break;
        case 'deepseek':
            apiKey = process.env.DEEPSEEK_API_KEY;
            baseURL = 'https://api.deepseek.com';
            break;
        case 'google':
            apiKey = process.env.GOOGLE_API_KEY;
            baseURL = 'https://generativelanguage.googleapis.com/v1beta/openai/';
            break;
        case 'openrouter':
            apiKey = process.env.OPENROUTER_API_KEY;
            baseURL = 'https://openrouter.ai/api/v1';
            break;
        default:
            throw new Error(`Unsupported provider: ${provider}`);
    }

    if (!apiKey || apiKey.includes('your_')) {
        throw new Error(`API key for provider ${provider} is missing.`);
    }

    const client = new OpenAI({
        apiKey: apiKey,
        baseURL: baseURL
    });

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
        { role: 'system', content: systemPrompt }
    ];

    if (imageBase64) {
        // OpenAI Vision format (Supported by Google Gemini via OpenAI SDK as well)
        let b64Data = imageBase64;
        if (!imageBase64.startsWith('data:')) {
            b64Data = `data:image/jpeg;base64,${imageBase64}`;
        }

        messages.push({
            role: 'user',
            content: [
                { type: 'text', text: userPrompt },
                { type: 'image_url', image_url: { url: b64Data } }
            ]
        });
    } else {
        messages.push({ role: 'user', content: userPrompt });
    }

    const response = await client.chat.completions.create({
        model: model,
        messages: messages,
    });

    return response.choices[0]?.message?.content || "No response received.";
}
