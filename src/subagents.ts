import { callLLM } from './llm';

/**
 * Subagent: Codex (OpenAI)
 * Purpose: Writing code, building scripts, and API design.
 */
export async function askCodex(prompt: string): Promise<string> {
    console.log(`[Subagent: Codex] Processing coding request...`);
    const systemPrompt = `You are Codex, an expert software engineering agent. You write extremely clean, correct, and secure code. Always output fully functional code. Be concise and prioritize accuracy.`;
    return await callLLM({
        provider: 'openai',
        model: 'gpt-4o', // or could be gpt-4-turbo, gpt-4o is the current premium coding standard
        systemPrompt: systemPrompt,
        userPrompt: prompt
    });
}

/**
 * Subagent: DeepSeek Research (DeepSeek)
 * Purpose: Exhaustive research, complex analysis, and data breakdowns.
 */
export async function askDeepSeek(prompt: string): Promise<string> {
    console.log(`[Subagent: DeepSeek] Processing research request...`);
    const systemPrompt = `You are a DeepSeek Research Analyst. Your job is to conduct comprehensive analysis, summarize complex topics, and provide structured insights. Break down your answers logically.`;
    return await callLLM({
        provider: 'deepseek',
        model: 'deepseek-chat', // DeepSeek V3 is aliased to deepseek-chat
        systemPrompt: systemPrompt,
        userPrompt: prompt
    });
}

/**
 * Subagent: Gemini Vision (Google)
 * Purpose: Image analysis and vision tasks. Fallback to OpenRouter or OpenAI if blocked.
 */
export async function askGeminiVision(prompt: string, imageBase64: string): Promise<string> {
    console.log(`[Subagent: Gemini Vision] Processing visual analysis request...`);
    const systemPrompt = `You are a highly capable Vision AI. Analyze the provided image carefully and answer the user's questions about it. Extensively detail what you see if asked.`;

    try {
        return await callLLM({
            provider: 'google',
            model: 'gemini-2.5-flash',
            systemPrompt: systemPrompt,
            userPrompt: prompt,
            imageBase64: imageBase64
        });
    } catch (error: any) {
        console.warn(`[Subagent: Gemini Vision] Gemini failed, attempting OpenRouter fallback:`, error.message);
        // Fallback array for vision
        return await callLLM({
            provider: 'openrouter',
            model: 'google/gemini-2.5-flash', // OpenRouter fallback representation
            systemPrompt: systemPrompt,
            userPrompt: prompt,
            imageBase64: imageBase64
        });
    }
}

/**
 * Subagent: Claude Emergency (Anthropic)
 * Purpose: Last resort fallback or specialized writing.
 */
export async function askClaudeEmergency(prompt: string): Promise<string> {
    console.log(`[Subagent: Claude] Processing emergency fallback request...`);
    const systemPrompt = `You are an Emergency Anthropic Claude System Fallback Context. You are stepping in because the primary logic failed. Respond directly and helpfully to the user.`;

    return await callLLM({
        provider: 'anthropic',
        model: 'claude-3-5-sonnet-latest',
        systemPrompt: systemPrompt,
        userPrompt: prompt
    });
}
