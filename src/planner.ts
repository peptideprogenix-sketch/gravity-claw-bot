import OpenAI from 'openai';
import { getSetting } from './db';

export interface SubTask {
    id: string;
    description: string;
    tool: string;
    args: Record<string, any>;
    dependsOn: string[]; // IDs of tasks that must complete before this one
}

export interface ExecutionPlan {
    goal: string;
    tasks: SubTask[];
}

const PLANNER_SYSTEM_PROMPT = `You are an expert AI task planner. Given a complex high-level goal, you decompose it into a structured list of concrete sub-tasks that can be executed by an AI agent.

Available tools the executor agent has:
- search_web(query): Search the internet
- search_memory(query): Query long-term semantic memory
- store_memory(content): Persist a fact to memory
- execute_command(command): Run shell commands
- read_file(filePath): Read a file
- write_file(filePath, content): Write a file
- generate_image(prompt): Generate a DALL-E 3 image, returns URL
- run_code_interpreter(code): Execute JavaScript in sandbox
- search_document(query, filename?): Search uploaded PDF chunks
- update_canvas(htmlPayload): Push HTML to Live Canvas

You MUST respond with ONLY a valid JSON object in this exact format:
{
  "goal": "the original goal",
  "tasks": [
    {
      "id": "t1",
      "description": "Human-readable description",
      "tool": "tool_name",
      "args": { "paramName": "value" },
      "dependsOn": []
    }
  ]
}

Rules:
- Tasks with no dependsOn can run in parallel
- Tasks in dependsOn must reference valid task IDs
- Keep tasks atomic and focused
- Maximum 8 sub-tasks per plan`;

/**
 * Calls the Planner LLM to decompose a goal into a structured execution plan.
 */
export async function createExecutionPlan(goal: string): Promise<ExecutionPlan> {
    const activeModelStr = getSetting('primary_model') || 'moonshot:moonshot-v1-8k';
    const [provider, modelId] = activeModelStr.split(':');

    let baseURL: string | undefined;
    let apiKey: string | undefined;

    if (provider === 'moonshot') {
        baseURL = 'https://api.moonshot.ai/v1';
        apiKey = process.env.MOONSHOT_API_KEY;
    } else if (provider === 'openai') {
        apiKey = process.env.OPENAI_API_KEY;
    } else if (provider === 'openrouter') {
        baseURL = 'https://openrouter.ai/api/v1';
        apiKey = process.env.OPENROUTER_API_KEY;
    } else if (provider === 'google') {
        baseURL = 'https://generativelanguage.googleapis.com/v1beta/openai/';
        apiKey = process.env.GOOGLE_API_KEY;
    }

    const client = new OpenAI({ baseURL, apiKey: apiKey || '' });

    const response = await client.chat.completions.create({
        model: modelId || 'moonshot-v1-8k',
        messages: [
            { role: 'system', content: PLANNER_SYSTEM_PROMPT },
            { role: 'user', content: `Goal: ${goal}` }
        ],
        response_format: { type: 'json_object' },
    });

    const raw = response.choices[0].message.content || '{}';
    try {
        return JSON.parse(raw) as ExecutionPlan;
    } catch (e) {
        throw new Error(`Planner returned invalid JSON: ${raw.substring(0, 200)}`);
    }
}
