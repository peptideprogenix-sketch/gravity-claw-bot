import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import OpenAI from 'openai';

// Store active MCP clients
const activeClients: { [name: string]: Client } = {};

/**
 * Connects to a local MCP server via STDIO.
 * 
 * @param name A unique name for this server connection
 * @param command The executable command (e.g., 'npx', 'python')
 * @param args Arguments to pass to the command (e.g., ['-y', '@modelcontextprotocol/server-everything'])
 */
export async function connectMcpServer(name: string, command: string, args: string[]) {
    try {
        console.log(`[MCP Bridge] Connecting to server '${name}' via: ${command} ${args.join(' ')}`);

        const transport = new StdioClientTransport({
            command,
            args,
            env: process.env as Record<string, string> // Pass down API keys if the MCP server needs them
        });

        const client = new Client(
            { name: `gravity-claw-${name}`, version: '1.0.0' },
            { capabilities: { tools: {} } as any }
        );

        await client.connect(transport);
        activeClients[name] = client;

        console.log(`[MCP Bridge] Connected to '${name}' successfully.`);
    } catch (error) {
        console.error(`[MCP Bridge] Failed to connect to server '${name}':`, error);
    }
}

/**
 * Dynamically fetches all available tools from all connected MCP servers, 
 * and maps them into the OpenAI JSON schema format so Kimi can see them.
 */
export async function getDynamicMcpTools(): Promise<OpenAI.Chat.Completions.ChatCompletionTool[]> {
    const aiTools: OpenAI.Chat.Completions.ChatCompletionTool[] = [];

    for (const [serverName, client] of Object.entries(activeClients)) {
        try {
            const response = await client.listTools();
            for (const tool of response.tools) {
                aiTools.push({
                    type: 'function',
                    function: {
                        // Prefix the tool name so we know which MCP server it belongs to later
                        name: `mcp__${serverName}__${tool.name}`,
                        description: `[Provided by ${serverName}] ${tool.description || ''}`,
                        parameters: tool.inputSchema as any
                    }
                });
            }
        } catch (error) {
            console.error(`[MCP Bridge] Error fetching tools from ${serverName}:`, error);
        }
    }

    return aiTools;
}

/**
 * Routes a tool call execution request to the appropriate connected MCP server.
 */
export async function callMcpTool(prefixedName: string, args: any): Promise<string> {
    try {
        // Parse "mcp__serverName__toolName"
        const parts = prefixedName.split('__');
        if (parts.length !== 3 || parts[0] !== 'mcp') {
            throw new Error(`Invalid MCP tool name formulation: ${prefixedName}`);
        }

        const serverName = parts[1];
        const toolName = parts[2];
        const client = activeClients[serverName];

        if (!client) {
            throw new Error(`MCP Client '${serverName}' is not connected.`);
        }

        console.log(`[MCP Bridge] Executing tool '${toolName}' on server '${serverName}'`);

        // Execute on the target MCP server
        const result = await client.callTool({
            name: toolName,
            arguments: args
        });

        // The MCP SDK returns an array of content blocks (text, images, etc.)
        let output = "";
        for (const block of result.content as any[]) {
            if (block.type === 'text') {
                output += block.text + "\n";
            } else {
                output += `[Unsupported content block type: ${(block as any).type}]\n`;
            }
        }

        if (result.isError) {
            return `MCP Tool returned an error:\n${output}`;
        }

        return output.trim() || "MCP Tool executed successfully with no output.";

    } catch (error: any) {
        console.error(`[MCP Bridge Error]`, error);
        return `Error routing to MCP tool: ${error.message}`;
    }
}
