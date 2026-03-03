import OpenAI from 'openai';

// We explicitly use the official OpenAI client for embeddings, as OpenRouter doesn't support embeddings.
// The user must have OPENAI_API_KEY in their env.
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || '',
});

/**
 * Generates a mathematical vector embedding for a given text string using OpenAI's highly efficient text-embedding-3-small model.
 * 
 * @param text The input string to embed.
 * @returns An array of floating point numbers representing the semantic meaning.
 */
export async function generateEmbedding(text: string): Promise<number[]> {
    if (!process.env.OPENAI_API_KEY) {
        throw new Error("OPENAI_API_KEY is required for Semantic Memory/Embeddings.");
    }

    try {
        const response = await openai.embeddings.create({
            model: "text-embedding-3-small",
            input: text,
            encoding_format: "float",
        });

        return response.data[0].embedding;
    } catch (error: any) {
        console.error("[Embeddings Error] Failed to generate vector:", error);
        throw error;
    }
}
