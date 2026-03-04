import OpenAI from 'openai';
import { storeMemory, searchMemories, searchSemanticMemories, searchSemanticDocuments, getRecentMessages, getSetting } from './db';
import { executeCommand, readFile, writeFile, listDirectory, deleteFile, searchFiles } from './localTools';
import { getDynamicMcpTools, callMcpTool } from './mcp';
import { askCodex, askDeepSeek, askClaudeEmergency } from './subagents';
import { searchWeb } from './webTools';
import { broadcastToCanvas } from './server';
import { generateEmbedding } from './embeddings';
import { generateImage } from './image';
import { runCodeInterpreter } from './sandbox';
import { getDynamicSkillTools, createDynamicSkill, executeDynamicSkill, listDynamicSkills } from './dynamicTools';
import { createExecutionPlan, SubTask } from './planner';
import { enqueueTask, getTaskStatus } from './taskQueue';
import { createAlert, listAlerts, deleteAlert } from './alerts';
import { getCryptoPrice, getRssFeed, checkPageChange } from './feeds';
import { loadProfile, updateProfile, getProfileSnapshot, formatProfile } from './profile';
import { getActivePersona, setActivePersona, listPersonas, PERSONAS } from './personas';
import { listPullRequests, getPullRequest, createIssue, listCommits, searchCode } from './github';
import { sendEmail, draftEmail, readEmails, searchEmails, getEmailBody } from './email';
import { createReminder, listReminders, deleteReminder, formatReminders } from './reminders';
import { createNote, listNotes, searchNotes, deleteNote, formatNotesList } from './notes';
import { browserNavigate, browserExtract, browserClick, browserFill, browserScreenshot } from './browser';
import { createSchedule, listSchedules, deleteSchedule, formatSchedules } from './scheduler';

const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
    {
        type: 'function',
        function: {
            name: 'get_current_time',
            description: 'Get the current local time.',
            parameters: {
                type: 'object',
                properties: {},
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'store_memory',
            description: 'Save an important fact or preference about the user into long-term persistent memory.',
            parameters: {
                type: 'object',
                properties: {
                    content: {
                        type: 'string',
                        description: 'The fact or context to remember (e.g., "User favorite color is blue" or "User lives in New York").'
                    }
                },
                required: ['content']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'search_memory',
            description: 'Search the long-term persistent memory for previously stored facts using semantic vector search. You can search using natural language or concepts.',
            parameters: {
                type: 'object',
                properties: {
                    query: {
                        type: 'string',
                        description: 'A concept, question, or natural language query to search for (e.g. "What is the user\'s favorite sport?").'
                    }
                },
                required: ['query']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'search_document',
            description: 'Search through previously uploaded PDF documents using semantic vector math to find specific paragraphs or information.',
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: 'The question or concept to search the document for.' },
                    filename: { type: 'string', description: 'Optional. The specific filename to restrict the search to.' }
                },
                required: ['query']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'execute_command',
            description: 'Execute a shell command on the host Windows machine using child_process.exec. Use this to access the operating system.',
            parameters: {
                type: 'object',
                properties: {
                    command: {
                        type: 'string',
                        description: 'The exact Windows shell command to run (e.g. "dir", "mkdir foo", "Get-Process").'
                    }
                },
                required: ['command']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'read_file',
            description: 'Read the text contents of a local file path.',
            parameters: {
                type: 'object',
                properties: {
                    filePath: { type: 'string', description: 'The absolute or relative path to the file.' }
                },
                required: ['filePath']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'write_file',
            description: 'Create or overwrite a file at a local path with specific content.',
            parameters: {
                type: 'object',
                properties: {
                    filePath: { type: 'string', description: 'The absolute or relative path to the file.' },
                    content: { type: 'string', description: 'The text content to write into the file.' }
                },
                required: ['filePath', 'content']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'list_directory',
            description: 'List all files and folders residing in a specific local directory path.',
            parameters: {
                type: 'object',
                properties: {
                    dirPath: { type: 'string', description: 'The absolute or relative directory path to inspect.' }
                },
                required: ['dirPath']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'delegate_to_coder',
            description: 'Delegate complex coding, script generation, and API design to the OpenAI Codex (GPT) subagent. Pass a highly detailed prompt of what you need coded.',
            parameters: {
                type: 'object',
                properties: { prompt: { type: 'string', description: 'The detailed coding request.' } },
                required: ['prompt']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'delegate_to_researcher',
            description: 'Delegate complex web research, exhaustive analysis, and data breakdowns to the DeepSeek V3 subagent.',
            parameters: {
                type: 'object',
                properties: { prompt: { type: 'string', description: 'The detailed research topic.' } },
                required: ['prompt']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'delegate_to_emergency',
            description: 'Fallback subagent: Anthropic Claude. Use ONLY if primary logic or other subagents fail critically.',
            parameters: {
                type: 'object',
                properties: { prompt: { type: 'string', description: 'The prompt to fallback to.' } },
                required: ['prompt']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'delete_file',
            description: 'Deletes a file or directory at the specified local path.',
            parameters: {
                type: 'object',
                properties: { filePath: { type: 'string', description: 'The absolute or relative path to delete.' } },
                required: ['filePath']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'search_files',
            description: 'Search for files by filename or content (regex pattern) within a directory.',
            parameters: {
                type: 'object',
                properties: {
                    dirPath: { type: 'string', description: 'The directory to search inside.' },
                    pattern: { type: 'string', description: 'The regex pattern to search for.' }
                },
                required: ['dirPath', 'pattern']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'search_web',
            description: 'Search the live internet for recent news, events, and information not contained in your training data.',
            parameters: {
                type: 'object',
                properties: { query: { type: 'string', description: 'The search query to look up on DuckDuckGo.' } },
                required: ['query']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'update_canvas',
            description: 'Push interactive UI components (HTML/JS/CSS) to the user\'s Live Canvas website in real-time. Use this to render rich charts, forms, data tables, or mini-apps. Ensure you wrap your UI in Tailwind classes for styling.',
            parameters: {
                type: 'object',
                properties: { htmlPayload: { type: 'string', description: 'The raw HTML string of the widget or UI component. Can include <script> tags for Chart.js or interactive logic.' } },
                required: ['htmlPayload']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'generate_image',
            description: 'Generate an AI image using DALL-E 3 based on a highly detailed prompt. Returns the URL of the generated image. You MUST format the URL in your final response to the user exactly like this: [IMAGE_URL: https://...]',
            parameters: {
                type: 'object',
                properties: { prompt: { type: 'string', description: 'The exhaustive, highly detailed description of the image to generate.' } },
                required: ['prompt']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'run_code_interpreter',
            description: 'Execute sandboxed Javascript/Node.js code to perform exact mathematical calculations, data analysis, string manipulation, or logic. This is a pure V8 sandbox. Use it when you need to compute something accurately without hallucinating. The last executed line should assign the final output to a variable named `result`.',
            parameters: {
                type: 'object',
                properties: { code: { type: 'string', description: 'The raw javascript code to execute. Must end with assigning the answer to `result`. Example: "const result = Math.sqrt(144);"' } },
                required: ['code']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'create_tool',
            description: 'Create a new persistent custom skill/tool that you can call in future conversations. The skill body is raw JavaScript code that assigns its output to `result`. Args are accessed via the `args` object.',
            parameters: {
                type: 'object',
                properties: {
                    name: { type: 'string', description: 'Snake_case name for the new skill (e.g., get_stock_price).' },
                    description: { type: 'string', description: 'Clear description of what this skill does.' },
                    parameters: { type: 'object', description: 'A JSON Schema properties object describing the skill\'s input parameters (same format as OpenAI tool parameters.properties).' },
                    code: { type: 'string', description: 'The raw JavaScript function body. Access input args via `args.paramName`. Must assign the return value to `result`.' }
                },
                required: ['name', 'description', 'parameters', 'code']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'list_skills',
            description: 'List all custom skills you have created and persisted so far.',
            parameters: { type: 'object', properties: {} }
        }
    },
    {
        type: 'function',
        function: {
            name: 'plan_and_execute',
            description: 'For COMPLEX multi-step goals, use this to automatically create a structured execution plan and run all sub-tasks. Independent tasks run in parallel. Use this when the goal requires 3+ distinct actions.',
            parameters: {
                type: 'object',
                properties: { goal: { type: 'string', description: 'The complete high-level goal to plan and execute.' } },
                required: ['goal']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'spawn_agent',
            description: 'Spawn a fresh AI sub-agent with a custom persona and goal. The sub-agent has access to all tools. Use this to create specialised agents (e.g. a Security Auditor or Legal Reviewer).',
            parameters: {
                type: 'object',
                properties: {
                    persona: { type: 'string', description: 'A system prompt describing the sub-agent persona (e.g. "You are an expert security researcher...").' },
                    task: { type: 'string', description: 'The specific task for the sub-agent to complete.' }
                },
                required: ['persona', 'task']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'queue_task',
            description: 'Queue a long-running background task. Returns a task ID. The task will be processed in the background and you will be notified when complete.',
            parameters: {
                type: 'object',
                properties: { goal: { type: 'string', description: 'The background task goal to enqueue.' } },
                required: ['goal']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'get_task_status',
            description: 'Check the status and result of a previously queued background task by its task ID.',
            parameters: {
                type: 'object',
                properties: { taskId: { type: 'string', description: 'The task ID returned from queue_task.' } },
                required: ['taskId']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'set_alert',
            description: 'Create a persistent real-time alert. The condition is a JS expression evaluated against data from the source (e.g. crypto price). Examples: dataSource="crypto:bitcoin", condition="price < 50000".',
            parameters: {
                type: 'object',
                properties: {
                    name: { type: 'string', description: 'A short name for this alert (e.g. "BTC dip alert").' },
                    dataSource: { type: 'string', description: 'Data source identifier. Formats: "crypto:<coin-id>", "rss:<url>", "page:<url>".' },
                    condition: { type: 'string', description: 'JS expression evaluated against fetch data. For crypto: access `price`, `change24h`. Evaluates to true = fire.' },
                    message: { type: 'string', description: 'Notification message to send when alert fires. Can reference data like "BTC is now ${{price}}".' }
                },
                required: ['name', 'dataSource', 'condition', 'message']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'list_alerts',
            description: 'List all configured real-time alerts.',
            parameters: { type: 'object', properties: {} }
        }
    },
    {
        type: 'function',
        function: {
            name: 'delete_alert',
            description: 'Delete a real-time alert by its ID.',
            parameters: {
                type: 'object',
                properties: { alertId: { type: 'string', description: 'The alert ID to delete.' } },
                required: ['alertId']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'get_crypto_price',
            description: 'Get the current price and 24h change of a cryptocurrency from CoinGecko (free, no API key needed). Use the CoinGecko coin ID (e.g. "bitcoin", "ethereum", "solana").',
            parameters: {
                type: 'object',
                properties: { coinId: { type: 'string', description: 'The CoinGecko coin ID (e.g. bitcoin, ethereum, solana).' } },
                required: ['coinId']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'get_rss_feed',
            description: 'Fetch and read the latest headlines from any RSS feed URL.',
            parameters: {
                type: 'object',
                properties: {
                    url: { type: 'string', description: 'The RSS feed URL to read.' },
                    limit: { type: 'number', description: 'Max number of items to return (default 5).' }
                },
                required: ['url']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'check_page',
            description: 'Monitor a webpage for content changes. Returns a hash. If called again with the previous hash, it reports whether the page has changed.',
            parameters: {
                type: 'object',
                properties: {
                    url: { type: 'string', description: 'The page URL to check.' },
                    previousHash: { type: 'string', description: 'Optional. Hash from a previous check to detect changes.' }
                },
                required: ['url']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'update_profile',
            description: 'Update a specific field in the user\'s long-term profile. Categories: identity (name, location, occupation), preferences (language, tone, topics), goals (short_term, long_term, projects), context (current_mood, recent_event).',
            parameters: {
                type: 'object',
                properties: {
                    category: { type: 'string', enum: ['identity', 'preferences', 'goals', 'context'], description: 'Profile category.' },
                    key: { type: 'string', description: 'The field name to set (e.g. "name", "location").' },
                    value: { type: 'string', description: 'The value to store.' }
                },
                required: ['category', 'key', 'value']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'get_profile',
            description: 'Retrieve and display the user\'s full structured profile.',
            parameters: { type: 'object', properties: {} }
        }
    },
    {
        type: 'function',
        function: {
            name: 'set_persona',
            description: 'Switch the active AI persona. Available personas: default, professional, creative, coach, dev, research.',
            parameters: {
                type: 'object',
                properties: { personaId: { type: 'string', description: 'The persona ID to activate.' } },
                required: ['personaId']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'github_list_prs',
            description: 'List pull requests for a GitHub repository.',
            parameters: {
                type: 'object',
                properties: {
                    owner: { type: 'string', description: 'Repository owner (username or org).' },
                    repo: { type: 'string', description: 'Repository name.' },
                    state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'PR state filter (default: open).' }
                },
                required: ['owner', 'repo']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'github_get_pr',
            description: 'Get details and file changes of a specific pull request.',
            parameters: {
                type: 'object',
                properties: {
                    owner: { type: 'string' },
                    repo: { type: 'string' },
                    prNumber: { type: 'number', description: 'The PR number.' }
                },
                required: ['owner', 'repo', 'prNumber']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'github_create_issue',
            description: 'Create a new GitHub issue in a repository.',
            parameters: {
                type: 'object',
                properties: {
                    owner: { type: 'string' },
                    repo: { type: 'string' },
                    title: { type: 'string', description: 'Issue title.' },
                    body: { type: 'string', description: 'Issue body / description.' },
                    labels: { type: 'array', items: { type: 'string' }, description: 'Optional labels.' }
                },
                required: ['owner', 'repo', 'title', 'body']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'github_list_commits',
            description: 'List recent commits for a GitHub repository.',
            parameters: {
                type: 'object',
                properties: {
                    owner: { type: 'string' },
                    repo: { type: 'string' },
                    limit: { type: 'number', description: 'Number of commits (default 10).' }
                },
                required: ['owner', 'repo']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'github_search_code',
            description: 'Search code across GitHub. Optionally scope to a specific owner or repo.',
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: 'Search query.' },
                    owner: { type: 'string', description: 'Optional GitHub username/org to scope search.' },
                    repo: { type: 'string', description: 'Optional repo name to scope search (requires owner).' }
                },
                required: ['query']
            }
        }
    },
    // ─── EMAIL ───────────────────────────────────────────────────────────────
    {
        type: 'function',
        function: {
            name: 'send_email',
            description: 'Send an email via SMTP. Requires SMTP_HOST, SMTP_USER, SMTP_PASS env vars.',
            parameters: {
                type: 'object',
                properties: {
                    to: { type: 'string', description: 'Recipient email address.' },
                    subject: { type: 'string', description: 'Email subject line.' },
                    body: { type: 'string', description: 'Email body text.' },
                    cc: { type: 'string', description: 'Optional CC email address.' }
                },
                required: ['to', 'subject', 'body']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'draft_email',
            description: 'Preview an email draft before sending — shows the composed email without sending it.',
            parameters: {
                type: 'object',
                properties: {
                    to: { type: 'string' },
                    subject: { type: 'string' },
                    body: { type: 'string' },
                    cc: { type: 'string' }
                },
                required: ['to', 'subject', 'body']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'read_emails',
            description: 'Read unread emails from Gmail inbox.',
            parameters: {
                type: 'object',
                properties: { maxResults: { type: 'number', description: 'Max emails to return (default 10).' } }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'search_emails',
            description: 'Search Gmail using Gmail search syntax (e.g. "from:john", "subject:invoice", "is:unread").',
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: 'Gmail search query.' },
                    maxResults: { type: 'number', description: 'Max results (default 8).' }
                },
                required: ['query']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'get_email_body',
            description: 'Get the full body of a specific email by its message ID.',
            parameters: {
                type: 'object',
                properties: { messageId: { type: 'string', description: 'Gmail message ID (from read_emails or search_emails).' } },
                required: ['messageId']
            }
        }
    },
    // ─── REMINDERS ───────────────────────────────────────────────────────────
    {
        type: 'function',
        function: {
            name: 'set_reminder',
            description: 'Set a timed reminder. The agent will fire a proactive message at the specified time. Use ISO 8601 format for fireAt (e.g. "2025-06-01T09:00:00").',
            parameters: {
                type: 'object',
                properties: {
                    message: { type: 'string', description: 'The reminder message to send when it fires.' },
                    fireAt: { type: 'string', description: 'ISO 8601 timestamp for when to fire the reminder.' }
                },
                required: ['message', 'fireAt']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'list_reminders',
            description: 'List all pending (not yet fired) reminders.',
            parameters: { type: 'object', properties: {} }
        }
    },
    {
        type: 'function',
        function: {
            name: 'delete_reminder',
            description: 'Delete a reminder by its ID.',
            parameters: {
                type: 'object',
                properties: { reminderId: { type: 'string', description: 'The reminder ID to delete.' } },
                required: ['reminderId']
            }
        }
    },
    // ─── NOTES ───────────────────────────────────────────────────────────────
    {
        type: 'function',
        function: {
            name: 'create_note',
            description: 'Create a structured note with a title, content, and optional tags.',
            parameters: {
                type: 'object',
                properties: {
                    title: { type: 'string', description: 'Note title.' },
                    content: { type: 'string', description: 'Note content.' },
                    tags: { type: 'array', items: { type: 'string' }, description: 'Optional tags for organization.' }
                },
                required: ['title', 'content']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'list_notes',
            description: 'List the most recent notes.',
            parameters: {
                type: 'object',
                properties: { limit: { type: 'number', description: 'Max number to return (default 10).' } }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'search_notes',
            description: 'Search notes by keywords or tags.',
            parameters: {
                type: 'object',
                properties: { query: { type: 'string', description: 'Search query (matches title, content, or tags).' } },
                required: ['query']
            }
        }
    },
    // ─── BROWSER ─────────────────────────────────────────────────────────────
    {
        type: 'function',
        function: {
            name: 'browser_navigate',
            description: 'Navigate the controlled Chromium browser to a URL. Must be called before extract/click/fill/screenshot.',
            parameters: {
                type: 'object',
                properties: { url: { type: 'string', description: 'The full URL to navigate to (include https://).' } },
                required: ['url']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_extract',
            description: 'Extract visible text content and links from the current browser page. Works on JavaScript-rendered SPAs.',
            parameters: {
                type: 'object',
                properties: { limit: { type: 'number', description: 'Max characters to return (default 3000).' } }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_click',
            description: 'Click an element on the current page. Accepts CSS selector (e.g. "button#submit") or visible text (e.g. "Sign in").',
            parameters: {
                type: 'object',
                properties: { selector: { type: 'string', description: 'CSS selector or visible text of the element to click.' } },
                required: ['selector']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_fill',
            description: 'Fill a form input field on the current page.',
            parameters: {
                type: 'object',
                properties: {
                    selector: { type: 'string', description: 'CSS selector of the input field (e.g. "input[name=email]").' },
                    value: { type: 'string', description: 'Value to type into the field.' }
                },
                required: ['selector', 'value']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_screenshot',
            description: 'Take a screenshot of the current browser page. The image will be sent to you in Telegram/Discord.',
            parameters: { type: 'object', properties: {} }
        }
    },
    // ─── SCHEDULER ───────────────────────────────────────────────────────────
    {
        type: 'function',
        function: {
            name: 'schedule_automation',
            description: 'Schedule a recurring automation. The agent will run the goal autonomously on the given cron schedule and send you the result.',
            parameters: {
                type: 'object',
                properties: {
                    name: { type: 'string', description: 'Short display name for this automation.' },
                    goal: { type: 'string', description: 'The natural language goal to execute on schedule.' },
                    cron: { type: 'string', description: 'Standard 5-field cron expression (e.g. "0 8 * * *" = every day at 8am).' }
                },
                required: ['name', 'goal', 'cron']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'list_schedules',
            description: 'List all active scheduled automations.',
            parameters: { type: 'object', properties: {} }
        }
    },
    {
        type: 'function',
        function: {
            name: 'delete_schedule',
            description: 'Delete a scheduled automation by ID.',
            parameters: {
                type: 'object',
                properties: { scheduleId: { type: 'string', description: 'The schedule ID to delete.' } },
                required: ['scheduleId']
            }
        }
    }
];


/** 
 * Helper used by plan_and_execute: runs a single named tool with the given args 
 * and returns its string result. This allows parallel execution of sub-tasks.
 */
async function runToolByName(toolName: string, args: Record<string, any>): Promise<string> {
    try {
        if (toolName === 'search_web') return await searchWeb(args.query);
        if (toolName === 'execute_command') return await executeCommand(args.command);
        if (toolName === 'read_file') return await readFile(args.filePath);
        if (toolName === 'write_file') return await writeFile(args.filePath, args.content);
        if (toolName === 'list_directory') return await listDirectory(args.dirPath);
        if (toolName === 'run_code_interpreter') return await runCodeInterpreter(args.code);
        if (toolName === 'generate_image') return await generateImage(args.prompt);
        if (toolName === 'store_memory') {
            const vec = await generateEmbedding(args.content).catch(() => undefined);
            storeMemory(args.content, vec);
            return 'Memory stored.';
        }
        if (toolName === 'search_memory') {
            const vec = await generateEmbedding(args.query).catch(() => null);
            if (vec) {
                const results = searchSemanticMemories(vec);
                return results.map(r => r.content).join('\n') || 'No memories found.';
            }
            return searchMemories(args.query).map(r => r.content).join('\n') || 'No memories found.';
        }
        return `Tool "${toolName}" not available in plan executor.`;
    } catch (e: any) {
        return `Tool "${toolName}" failed: ${e.message}`;
    }
}

export async function runAgentLoop(userMessage: string, onStatusUpdate?: (status: string) => void): Promise<string> {
    // Build dynamic system prompt: persona + profile snapshot
    const activePersona = getActivePersona();
    const profileSnapshot = getProfileSnapshot();
    const profileContext = profileSnapshot ? `\n\nKnown user profile: ${profileSnapshot}` : '';
    const systemContent = activePersona.systemPrompt + profileContext;

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
        { role: 'system', content: systemContent }
    ];

    // INJECT RECENT CONTEXT
    // Fetch the last 10 back-and-forth messages (excluding this current one) to give the LLM short-term memory
    const history = getRecentMessages(10);
    for (const msg of history) {
        // Only safely inject valid roles known by type
        if (msg.role === 'user' || msg.role === 'assistant' || msg.role === 'system') {
            messages.push({ role: msg.role as any, content: msg.content });
        }
    }

    // Add the current message
    messages.push({ role: 'user', content: userMessage });

    const MAX_ITERATIONS = 5;
    let iterations = 0;

    // Dynamically fetch user's active model choice
    const activeModelStr = getSetting('primary_model') || 'moonshot:moonshot-v1-8k';
    const [provider, modelId] = activeModelStr.split(':');

    let baseURL: string | undefined = undefined;
    let apiKey: string | undefined = undefined;

    if (provider === 'moonshot') {
        baseURL = 'https://api.moonshot.ai/v1';
        apiKey = process.env.MOONSHOT_API_KEY;
    } else if (provider === 'openai') {
        baseURL = undefined; // defaults to api.openai.com
        apiKey = process.env.OPENAI_API_KEY;
    } else if (provider === 'openrouter') {
        baseURL = 'https://openrouter.ai/api/v1';
        apiKey = process.env.OPENROUTER_API_KEY;
    } else if (provider === 'google') {
        baseURL = 'https://generativelanguage.googleapis.com/v1beta/openai/';
        apiKey = process.env.GOOGLE_API_KEY;
    }

    const dynamicAiClient = new OpenAI({
        baseURL,
        apiKey: apiKey || 'missing_key_for_provider_' + provider
    });

    while (iterations < MAX_ITERATIONS) {
        iterations++;

        if (onStatusUpdate && iterations > 1) {
            onStatusUpdate(`🧠 Thinking (Iteration ${iterations}/${MAX_ITERATIONS})...`);
        }

        try {
            // Dynamically combine hardcoded local tools with connected MCP Server tools + custom user-created skills
            const dynamicMcpTools = await getDynamicMcpTools();
            const dynamicSkills = getDynamicSkillTools();
            const allTools = [...tools, ...dynamicMcpTools, ...dynamicSkills];

            const response = await dynamicAiClient.chat.completions.create({
                model: modelId || 'moonshot-v1-8k',
                messages: messages,
                tools: allTools,
            });

            const choice = response.choices[0];
            const message = choice.message;

            messages.push(message as any);

            if (message.tool_calls && message.tool_calls.length > 0) {
                for (const rawToolCall of message.tool_calls) {
                    const toolCall = rawToolCall as any;
                    console.log(`[Agent] Requesting tool: ${toolCall.function.name}`);

                    if (onStatusUpdate) {
                        onStatusUpdate(`🛠️ Executing: \`${toolCall.function.name}\``);
                    }

                    let toolResultContent = '';
                    const args = toolCall.function.arguments ? JSON.parse(toolCall.function.arguments) : {};

                    if (toolCall.function.name === 'get_current_time') {
                        toolResultContent = new Date().toISOString();
                    } else if (toolCall.function.name === 'send_email') {
                        toolResultContent = await sendEmail({ to: args.to, subject: args.subject, body: args.body, cc: args.cc });
                    } else if (toolCall.function.name === 'draft_email') {
                        toolResultContent = draftEmail({ to: args.to, subject: args.subject, body: args.body, cc: args.cc });
                    } else if (toolCall.function.name === 'read_emails') {
                        toolResultContent = await readEmails(args.maxResults);
                    } else if (toolCall.function.name === 'search_emails') {
                        toolResultContent = await searchEmails(args.query, args.maxResults);
                    } else if (toolCall.function.name === 'get_email_body') {
                        toolResultContent = await getEmailBody(args.messageId);
                    } else if (toolCall.function.name === 'store_memory') {
                        try {
                            const vector = await generateEmbedding(args.content);
                            storeMemory(args.content, vector);
                            toolResultContent = "Memory and semantic vector stored successfully.";
                        } catch (e) {
                            console.error("[Agent Error] Failed to generate embedding for memory:", e);
                            storeMemory(args.content); // Fallback to raw text without semantic powers
                            toolResultContent = "Memory stored via fallback (Vector generation failed).";
                        }
                    } else if (toolCall.function.name === 'search_memory') {
                        try {
                            const queryStr = args.query || args.keyword; // accommodate old cached tool calls using keyword
                            const queryVector = await generateEmbedding(queryStr);
                            const results = searchSemanticMemories(queryVector);

                            // If semantic yields nothing, try a fallback keyword search just in case
                            if (results.length === 0) {
                                const fbResults = searchMemories(queryStr);
                                if (fbResults.length === 0) {
                                    toolResultContent = "No semantic or keyword memories found for that query.";
                                } else {
                                    toolResultContent = "Found exact keyword memories:\n" + fbResults.map((r: any) => "- " + r.content).join("\n");
                                }
                            } else {
                                toolResultContent = "Found semantic memories:\n" + results.map((r: any) => `- ${r.content} (Confidence: ${(r.similarity * 100).toFixed(1)}%)`).join("\n");
                            }
                        } catch (e) {
                            console.error("[Agent Error] Semantic Search failed, falling back to keyword:", e);
                            const fallbackQuery = args.query || args.keyword;
                            const fbResults = searchMemories(fallbackQuery);
                            toolResultContent = "Found via fallback keyword search:\n" + fbResults.map((r: any) => "- " + r.content).join("\n");
                        }
                    } else if (toolCall.function.name === 'search_document') {
                        try {
                            const queryVector = await generateEmbedding(args.query);
                            const results = searchSemanticDocuments(queryVector, args.filename);
                            if (results.length === 0) {
                                toolResultContent = "No relevant document segments found.";
                            } else {
                                toolResultContent = "Found relevant document segments:\n" + results.map((r: any) => `[From ${r.filename}]: ${r.content}`).join("\n\n");
                            }
                        } catch (e) {
                            console.error("[Agent Error] Document Search failed:", e);
                            toolResultContent = "Document search failed due to embedding error.";
                        }
                    } else if (toolCall.function.name === 'execute_command') {
                        // In Level 4, we directly execute. Note: In a production open bot, this requires extreme safety. 
                        // Since this bot is strictly whitelisted to your Telegram ID, it acts as your personal root delegate.
                        toolResultContent = await executeCommand(args.command);
                    } else if (toolCall.function.name === 'read_file') {
                        toolResultContent = await readFile(args.filePath);
                    } else if (toolCall.function.name === 'write_file') {
                        toolResultContent = await writeFile(args.filePath, args.content);
                    } else if (toolCall.function.name === 'list_directory') {
                        toolResultContent = await listDirectory(args.dirPath);
                    } else if (toolCall.function.name === 'delete_file') {
                        toolResultContent = await deleteFile(args.filePath);
                    } else if (toolCall.function.name === 'search_files') {
                        toolResultContent = await searchFiles(args.dirPath, args.pattern);
                    } else if (toolCall.function.name === 'search_web') {
                        toolResultContent = await searchWeb(args.query);
                    } else if (toolCall.function.name === 'delegate_to_coder') {
                        toolResultContent = await askCodex(args.prompt);
                    } else if (toolCall.function.name === 'delegate_to_researcher') {
                        toolResultContent = await askDeepSeek(args.prompt);
                    } else if (toolCall.function.name === 'delegate_to_emergency') {
                        toolResultContent = await askClaudeEmergency(args.prompt);
                    } else if (toolCall.function.name === 'update_canvas') {
                        broadcastToCanvas('html_update', args.htmlPayload);
                        toolResultContent = "Canvas successfully updated with the HTML payload.";
                    } else if (toolCall.function.name === 'generate_image') {
                        const url = await generateImage(args.prompt);
                        toolResultContent = `Image generated successfully at URL: ${url}`;
                    } else if (toolCall.function.name === 'run_code_interpreter') {
                        toolResultContent = await runCodeInterpreter(args.code);
                        console.log(`[Interpreter] Result: ${toolResultContent}`);
                    } else if (toolCall.function.name === 'create_tool') {
                        toolResultContent = createDynamicSkill({
                            name: args.name,
                            description: args.description,
                            parameters: args.parameters,
                            code: args.code
                        });
                    } else if (toolCall.function.name === 'list_skills') {
                        toolResultContent = listDynamicSkills();
                    } else if (toolCall.function.name === 'send_email') {
                        toolResultContent = await sendEmail({ to: args.to, subject: args.subject, body: args.body, cc: args.cc });
                    } else if (toolCall.function.name === 'draft_email') {
                        toolResultContent = draftEmail({ to: args.to, subject: args.subject, body: args.body, cc: args.cc });
                    } else if (toolCall.function.name === 'set_reminder') {
                        const r = createReminder(args.message, args.fireAt);
                        const when = new Date(args.fireAt).toLocaleString();
                        toolResultContent = `Reminder [${r.id}] set! I'll remind you: "${r.message}" at ${when}.`;
                    } else if (toolCall.function.name === 'list_reminders') {
                        toolResultContent = formatReminders();
                    } else if (toolCall.function.name === 'delete_reminder') {
                        const ok = deleteReminder(args.reminderId);
                        toolResultContent = ok ? `Reminder ${args.reminderId} deleted.` : `Reminder ${args.reminderId} not found.`;
                    } else if (toolCall.function.name === 'create_note') {
                        const note = createNote(args.title, args.content, args.tags || []);
                        toolResultContent = `Note [${note.id}] created: "${note.title}"${note.tags.length ? ` [${note.tags.join(', ')}]` : ''}`;
                    } else if (toolCall.function.name === 'list_notes') {
                        const notes = listNotes(args.limit || 10);
                        toolResultContent = formatNotesList(notes);
                    } else if (toolCall.function.name === 'search_notes') {
                        const results = searchNotes(args.query);
                        toolResultContent = results.length > 0 ? `Found ${results.length} note(s):\n${formatNotesList(results)}` : 'No notes found matching that query.';
                    } else if (toolCall.function.name.startsWith('skill__')) {
                        const skillName = toolCall.function.name.substring('skill__'.length);
                        toolResultContent = await executeDynamicSkill(skillName, args);
                    } else if (toolCall.function.name === 'update_profile') {
                        toolResultContent = updateProfile(args.category, args.key, args.value);
                    } else if (toolCall.function.name === 'get_profile') {
                        toolResultContent = formatProfile();
                    } else if (toolCall.function.name === 'set_persona') {
                        toolResultContent = setActivePersona(args.personaId);
                    } else if (toolCall.function.name === 'github_list_prs') {
                        toolResultContent = await listPullRequests(args.owner, args.repo, args.state);
                    } else if (toolCall.function.name === 'github_get_pr') {
                        toolResultContent = await getPullRequest(args.owner, args.repo, args.prNumber);
                    } else if (toolCall.function.name === 'github_create_issue') {
                        toolResultContent = await createIssue(args.owner, args.repo, args.title, args.body, args.labels);
                    } else if (toolCall.function.name === 'github_list_commits') {
                        toolResultContent = await listCommits(args.owner, args.repo, args.limit);
                    } else if (toolCall.function.name === 'github_search_code') {
                        toolResultContent = await searchCode(args.query, args.owner, args.repo);
                    } else if (toolCall.function.name === 'set_alert') {
                        const alert = createAlert({ name: args.name, dataSource: args.dataSource, condition: args.condition, message: args.message });
                        toolResultContent = `Alert "${alert.name}" created with ID: ${alert.id}. It will be checked every minute.`;
                    } else if (toolCall.function.name === 'list_alerts') {
                        const alerts = listAlerts();
                        if (alerts.length === 0) {
                            toolResultContent = 'No alerts configured.';
                        } else {
                            toolResultContent = alerts.map(a =>
                                `[${a.id}] ${a.name} | source: ${a.dataSource} | condition: ${a.condition} | ${a.active ? '🟢 active' : '🔴 inactive'} | last triggered: ${a.lastTriggered || 'never'}`
                            ).join('\n');
                        }
                    } else if (toolCall.function.name === 'delete_alert') {
                        const deleted = deleteAlert(args.alertId);
                        toolResultContent = deleted ? `Alert ${args.alertId} deleted.` : `Alert ${args.alertId} not found.`;
                    } else if (toolCall.function.name === 'schedule_automation') {
                        const s = createSchedule(args.name, args.goal, args.cron);
                        toolResultContent = `Automation [${s.id}] scheduled!\n• **${s.name}** — \`${s.cron}\`\n• Goal: ${s.goal}\n\nIt will run automatically on schedule and send you the results.`;
                    } else if (toolCall.function.name === 'list_schedules') {
                        toolResultContent = formatSchedules();
                    } else if (toolCall.function.name === 'delete_schedule') {
                        const ok = deleteSchedule(args.scheduleId);
                        toolResultContent = ok ? `Schedule ${args.scheduleId} deleted.` : `Schedule ${args.scheduleId} not found.`;
                    } else if (toolCall.function.name === 'get_crypto_price') {
                        const data = await getCryptoPrice(args.coinId);
                        toolResultContent = `${data.name.toUpperCase()} price: $${data.price.toLocaleString()} USD | 24h change: ${data.change24h.toFixed(2)}%`;
                    } else if (toolCall.function.name === 'get_rss_feed') {
                        const items = await getRssFeed(args.url, args.limit || 5);
                        toolResultContent = items.map((i, n) => `${n + 1}. ${i.title}\n   ${i.link}`).join('\n\n') || 'No items found.';
                    } else if (toolCall.function.name === 'check_page') {
                        const result = await checkPageChange(args.url, args.previousHash);
                        toolResultContent = `Page hash: ${result.hash} | Content length: ${result.contentLength} bytes | Changed: ${result.changed ? 'YES ⚠️' : 'No'}`;
                    } else if (toolCall.function.name === 'browser_navigate') {
                        toolResultContent = await browserNavigate(args.url);
                    } else if (toolCall.function.name === 'browser_extract') {
                        toolResultContent = await browserExtract(args.limit);
                    } else if (toolCall.function.name === 'browser_click') {
                        toolResultContent = await browserClick(args.selector);
                    } else if (toolCall.function.name === 'browser_fill') {
                        toolResultContent = await browserFill(args.selector, args.value);
                    } else if (toolCall.function.name === 'browser_screenshot') {
                        toolResultContent = await browserScreenshot();
                    } else if (toolCall.function.name === 'plan_and_execute') {
                        try {
                            if (onStatusUpdate) onStatusUpdate('📐 Creating execution plan...');
                            const plan = await createExecutionPlan(args.goal);
                            const taskResults: Record<string, string> = {};

                            // Topological execution: run tasks respecting dependencies
                            const remaining = [...plan.tasks];
                            let iteration = 0;
                            while (remaining.length > 0 && iteration < 10) {
                                iteration++;
                                // Find tasks whose dependencies are all satisfied
                                const ready = remaining.filter(t =>
                                    t.dependsOn.every(dep => dep in taskResults)
                                );
                                if (ready.length === 0) break; // circular dependency guard

                                if (onStatusUpdate) onStatusUpdate(`⚡ Running ${ready.length} parallel task(s)...`);

                                // Execute ready tasks in parallel
                                const results = await Promise.allSettled(
                                    ready.map(async (task: SubTask) => {
                                        const result = await runToolByName(task.tool, task.args);
                                        return { id: task.id, result };
                                    })
                                );

                                for (const res of results) {
                                    if (res.status === 'fulfilled') {
                                        taskResults[res.value.id] = res.value.result;
                                    }
                                }

                                // Remove completed tasks
                                const doneIds = new Set(ready.map(t => t.id));
                                remaining.splice(0, remaining.length, ...remaining.filter(t => !doneIds.has(t.id)));
                            }

                            const summary = Object.entries(taskResults)
                                .map(([id, result]) => `[${id}]: ${result.substring(0, 300)}`)
                                .join('\n\n');

                            toolResultContent = `Plan executed with ${Object.keys(taskResults).length}/${plan.tasks.length} tasks:\n\n${summary}`;
                        } catch (e: any) {
                            toolResultContent = `Plan-and-Execute failed: ${e.message}`;
                        }
                    } else if (toolCall.function.name === 'spawn_agent') {
                        if (onStatusUpdate) onStatusUpdate(`🤖 Spawning sub-agent...`);
                        // Run a fresh isolated agent loop with the given persona injected as a system message
                        const spawnedResult = await runAgentLoop(
                            `[SYSTEM PERSONA OVERRIDE: ${args.persona}]\n\nYour task: ${args.task}`,
                            onStatusUpdate
                        );
                        toolResultContent = `Sub-agent result:\n${spawnedResult}`;
                    } else if (toolCall.function.name === 'queue_task') {
                        const taskId = enqueueTask(args.goal);
                        toolResultContent = `Task queued successfully with ID: ${taskId}. It will be processed in the background. Use get_task_status with this ID to check progress.`;
                    } else if (toolCall.function.name === 'get_task_status') {
                        const task = getTaskStatus(args.taskId);
                        if (!task) {
                            toolResultContent = `No task found with ID: ${args.taskId}`;
                        } else if (task.status === 'done') {
                            toolResultContent = `Task ${task.id} is complete!\nResult: ${task.result}`;
                        } else if (task.status === 'failed') {
                            toolResultContent = `Task ${task.id} failed.\nError: ${task.error}`;
                        } else {
                            toolResultContent = `Task ${task.id} is ${task.status}. Goal: "${task.goal}"\nCreated: ${task.createdAt}`;
                        }
                    } else if (toolCall.function.name.startsWith('mcp__')) {
                        // Route requests meant for external MCP connections to the bridge
                        toolResultContent = await callMcpTool(toolCall.function.name, args);
                    } else {
                        toolResultContent = `Error: Unknown tool ${toolCall.function.name}`;
                    }

                    if (onStatusUpdate) {
                        onStatusUpdate(`✅ Finished: \`${toolCall.function.name}\``);
                    }

                    // Broadcast tool activity to the dashboard in real-time
                    broadcastToCanvas('tool_call', JSON.stringify({
                        tool: toolCall.function.name,
                        timestamp: new Date().toISOString()
                    }));

                    messages.push({
                        role: 'tool',
                        tool_call_id: toolCall.id,
                        content: toolResultContent
                    });
                }
                // Loop continues to let Kimi see the tool result and respond
            } else {
                // No tool use, we have our final text response
                return message.content || "I don't have a response.";
            }
        } catch (error) {
            console.error('[Agent Error] API request failed:', error);
            return "Sorry, I encountered an error while processing your request.";
        }
    }

    return "Error: Maximum agent iterations reached. Safety limit triggered.";
}
