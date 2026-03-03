import OpenAI from 'openai';

// Explicitly use the official OpenAI client for DALL-E 3
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || '',
});

/**
 * Generates an image using OpenAI's DALL-E 3 model.
 * 
 * @param prompt The highly detailed description of the image to generate.
 * @returns The temporary URL of the generated image.
 */
export async function generateImage(prompt: string): Promise<string> {
    if (!process.env.OPENAI_API_KEY) {
        throw new Error("OPENAI_API_KEY is required for Image Generation.");
    }

    try {
        const response = await openai.images.generate({
            model: "dall-e-3",
            prompt: prompt,
            n: 1,
            size: "1024x1024",
        });

        const url = response.data?.[0]?.url;
        if (!url) throw new Error("No URL returned from OpenAI");

        return url;
    } catch (error: any) {
        console.error("[Image Error] Failed to generate image:", error);
        throw error;
    }
}
