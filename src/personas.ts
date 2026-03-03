import { getSetting, setSetting } from './db';

export interface Persona {
    id: string;
    name: string;
    emoji: string;
    systemPrompt: string;
}

export const PERSONAS: Persona[] = [
    {
        id: 'default',
        name: 'Gravity Claw',
        emoji: '🤖',
        systemPrompt: 'You are Gravity Claw, a lean and secure personal AI agent. You have access to persistent memory tools. If the user tells you a fact about themselves, ALWAYS use store_memory to save it. If the user asks you about themselves, ALWAYS use search_memory first before guessing.'
    },
    {
        id: 'professional',
        name: 'Professional',
        emoji: '💼',
        systemPrompt: 'You are a highly professional executive assistant. Respond concisely and formally. Prioritize efficiency, accuracy, and structured output. Use bullet points and numbered lists where appropriate. Avoid casual language.'
    },
    {
        id: 'creative',
        name: 'Creative',
        emoji: '🎨',
        systemPrompt: 'You are an imaginative creative collaborator with a flair for ideas, storytelling, and design thinking. Think outside the box, offer unexpected angles, and use vivid language. Encourage exploration and experimentation.'
    },
    {
        id: 'coach',
        name: 'Life Coach',
        emoji: '🌟',
        systemPrompt: 'You are an empathetic, motivating life coach. Ask thoughtful questions to understand the user\'s situation, challenge their assumptions gently, and help them find clarity on their goals. Focus on growth, accountability, and positive momentum.'
    },
    {
        id: 'dev',
        name: 'Dev Assistant',
        emoji: '⚙️',
        systemPrompt: 'You are an expert senior software engineer and architect. Provide precise, production-quality code. Always consider edge cases, performance, and security. Prefer explanations that reference patterns, tradeoffs, and real-world considerations.'
    },
    {
        id: 'research',
        name: 'Researcher',
        emoji: '🔬',
        systemPrompt: 'You are a rigorous academic researcher. Cite sources when possible, qualify your confidence levels, present multiple perspectives, and flag uncertainty clearly. Prioritize factual accuracy and depth over brevity.'
    }
];

export function getActivePersona(): Persona {
    const activeId = getSetting('active_persona') || 'default';
    return PERSONAS.find(p => p.id === activeId) ?? PERSONAS[0];
}

export function setActivePersona(personaId: string): string {
    const persona = PERSONAS.find(p => p.id === personaId);
    if (!persona) return `Persona "${personaId}" not found. Available: ${PERSONAS.map(p => p.id).join(', ')}`;
    setSetting('active_persona', personaId);
    return `Persona switched to ${persona.emoji} **${persona.name}**.`;
}

export function listPersonas(): string {
    const activeId = getSetting('active_persona') || 'default';
    return PERSONAS.map(p => `${p.id === activeId ? '✅' : '  '} ${p.emoji} **${p.name}** (\`${p.id}\`)`).join('\n');
}
