import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';

const execAsync = promisify(exec);

export async function executeCommand(command: string): Promise<string> {
    try {
        console.log(`[Local Tool] Executing Shell Command: ${command}`);
        // Wrap the command in powershell since Node on Windows defaults to cmd.exe
        const psCommand = `powershell.exe -Command "${command.replace(/"/g, '\\"')}"`;
        const { stdout, stderr } = await execAsync(psCommand);
        let result = "";
        if (stdout) result += `STDOUT:\n${stdout}\n`;
        if (stderr) result += `STDERR:\n${stderr}\n`;
        return result.trim() || "Command executed successfully with no output.";
    } catch (error: any) {
        return `Error executing command: ${error.message}`;
    }
}

export async function readFile(filePath: string): Promise<string> {
    try {
        console.log(`[Local Tool] Reading file: ${filePath}`);
        // Read file as utf-8, limit size to 50k characters to prevent context window overflow
        const content = await fs.promises.readFile(filePath, 'utf-8');
        if (content.length > 50000) {
            return content.substring(0, 50000) + "\n\n...[FILE TRUNCATED FOR CONTEXT WINDOW LIMITS]...";
        }
        return content;
    } catch (error: any) {
        return `Error reading file ${filePath}: ${error.message}`;
    }
}

export async function writeFile(filePath: string, content: string): Promise<string> {
    try {
        console.log(`[Local Tool] Writing to file: ${filePath}`);

        // Ensure the directory exists
        const dir = path.dirname(filePath);
        if (!fs.existsSync(dir)) {
            await fs.promises.mkdir(dir, { recursive: true });
        }

        await fs.promises.writeFile(filePath, content, 'utf-8');
        return `Successfully wrote to ${filePath}`;
    } catch (error: any) {
        return `Error writing to file ${filePath}: ${error.message}`;
    }
}

export async function listDirectory(dirPath: string): Promise<string> {
    try {
        console.log(`[Local Tool] Listing directory: ${dirPath}`);
        const resolvedPath = path.resolve(dirPath);
        const files = await fs.promises.readdir(resolvedPath, { withFileTypes: true });

        let output = `Contents of ${resolvedPath}:\n`;
        for (const file of files) {
            output += `${file.isDirectory() ? '[DIR]' : '[FILE]'} ${file.name}\n`;
        }
        return output;
    } catch (error: any) {
        return `Error listing directory ${dirPath}: ${error.message}`;
    }
}
