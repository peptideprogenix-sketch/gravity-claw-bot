import fs from 'fs';
import path from 'path';
import vm from 'vm';
import OpenAI from 'openai';

const SKILLS_DIR = path.join(process.cwd(), 'data', 'skills');
const SKILLS_INDEX = path.join(process.cwd(), 'data', 'skills.json');

export interface DynamicSkill {
    name: string;
    description: string;
    parameters: Record<string, any>;
    code: string; // The raw JS function body
    createdAt: string;
}

// In-memory registry: populated on startup and after new skill creation
let runtimeSkills: DynamicSkill[] = [];

/**
 * Loads all persisted skills from `data/skills.json` into memory.
 * Call this once at boot time.
 */
export function loadDynamicSkills(): void {
    if (!fs.existsSync(SKILLS_DIR)) {
        fs.mkdirSync(SKILLS_DIR, { recursive: true });
    }

    if (!fs.existsSync(SKILLS_INDEX)) {
        fs.writeFileSync(SKILLS_INDEX, JSON.stringify([], null, 2));
    }

    try {
        const raw = fs.readFileSync(SKILLS_INDEX, 'utf-8');
        runtimeSkills = JSON.parse(raw) as DynamicSkill[];
        if (runtimeSkills.length > 0) {
            console.log(`[Dynamic Skills] Loaded ${runtimeSkills.length} persisted skill(s).`);
        }
    } catch (e) {
        console.error('[Dynamic Skills] Failed to load skills index:', e);
        runtimeSkills = [];
    }
}

/**
 * Returns all loaded dynamic skills as OpenAI tool definitions
 * so they can be injected into the live agent loop.
 */
export function getDynamicSkillTools(): OpenAI.Chat.Completions.ChatCompletionTool[] {
    return runtimeSkills.map(skill => ({
        type: 'function' as const,
        function: {
            name: `skill__${skill.name}`,
            description: `[User-created skill] ${skill.description}`,
            parameters: {
                type: 'object' as const,
                properties: skill.parameters,
                required: Object.keys(skill.parameters)
            }
        }
    }));
}

/**
 * Executes a dynamic skill by name given a set of arguments.
 */
export async function executeDynamicSkill(skillName: string, args: Record<string, any>): Promise<string> {
    const skill = runtimeSkills.find(s => s.name === skillName);
    if (!skill) {
        return `Error: skill "${skillName}" not found in dynamic registry.`;
    }

    try {
        const sandbox = {
            args,
            result: undefined as any,
            Math, Date, JSON, Array, String, Number, Object,
            fetch: (await import('node-fetch')).default,
        };

        const context = vm.createContext(sandbox);
        const script = new vm.Script(`(async () => { ${skill.code} })()`);
        await script.runInContext(context, { timeout: 10000 });

        return context.result !== undefined ? String(context.result) : 'Skill ran, but `result` was not set.';
    } catch (e: any) {
        return `Skill execution error: ${e.message}`;
    }
}

/**
 * Creates and persists a new dynamic skill.
 */
export function createDynamicSkill(skill: Omit<DynamicSkill, 'createdAt'>): string {
    // Validate name (no spaces, alphanumeric + underscore only)
    if (!/^[a-z_][a-z0-9_]*$/.test(skill.name)) {
        return `Error: Skill name "${skill.name}" is invalid. Use lowercase letters, digits and underscores only.`;
    }

    if (runtimeSkills.find(s => s.name === skill.name)) {
        return `Error: A skill named "${skill.name}" already exists.`;
    }

    const newSkill: DynamicSkill = {
        ...skill,
        createdAt: new Date().toISOString()
    };

    runtimeSkills.push(newSkill);

    // Save the updated index to disk
    fs.writeFileSync(SKILLS_INDEX, JSON.stringify(runtimeSkills, null, 2));
    console.log(`[Dynamic Skills] New skill created: "${newSkill.name}"`);

    return `Skill "${newSkill.name}" successfully created and registered. You can now call it using skill__${newSkill.name}.`;
}

/**
 * Returns a human-readable list of all registered dynamic skills.
 */
export function listDynamicSkills(): string {
    if (runtimeSkills.length === 0) {
        return 'No custom skills created yet.';
    }
    return runtimeSkills
        .map(s => `• **${s.name}**: ${s.description} _(created ${s.createdAt})_`)
        .join('\n');
}
