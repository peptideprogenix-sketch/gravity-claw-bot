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

export function validatePath(targetPath: string): string {
    const resolvedPath = path.resolve(targetPath);
    const allowedDir = path.resolve(process.env.ALLOWED_DIR || process.cwd());

    if (!resolvedPath.startsWith(allowedDir)) {
        throw new Error(`Security Violation: Path '${resolvedPath}' is outside the allowed directory '${allowedDir}'.`);
    }
    return resolvedPath;
}

export async function readFile(filePath: string): Promise<string> {
    try {
        const securePath = validatePath(filePath);
        console.log(`[Local Tool] Reading file: ${securePath}`);

        const stats = await fs.promises.stat(securePath);
        if (stats.size > 1024 * 1024) { // 1MB limit
            return `Error: File size (${Math.round(stats.size / 1024)}KB) exceeds the 1MB limit.`;
        }

        const content = await fs.promises.readFile(securePath, 'utf-8');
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
        const securePath = validatePath(filePath);
        console.log(`[Local Tool] Writing to file: ${securePath}`);

        const dir = path.dirname(securePath);
        if (!fs.existsSync(dir)) {
            await fs.promises.mkdir(dir, { recursive: true });
        }

        await fs.promises.writeFile(securePath, content, 'utf-8');
        return `Successfully wrote to ${securePath}`;
    } catch (error: any) {
        return `Error writing to file ${filePath}: ${error.message}`;
    }
}

export async function listDirectory(dirPath: string): Promise<string> {
    try {
        const securePath = validatePath(dirPath);
        console.log(`[Local Tool] Listing directory: ${securePath}`);
        const files = await fs.promises.readdir(securePath, { withFileTypes: true });

        let output = `Contents of ${securePath}:\n`;
        for (const file of files) {
            output += `${file.isDirectory() ? '[DIR]' : '[FILE]'} ${file.name}\n`;
        }
        return output;
    } catch (error: any) {
        return `Error listing directory ${dirPath}: ${error.message}`;
    }
}

export async function deleteFile(filePath: string): Promise<string> {
    try {
        const securePath = validatePath(filePath);
        console.log(`[Local Tool] Deleting file/directory: ${securePath}`);

        const stats = await fs.promises.stat(securePath);
        if (stats.isDirectory()) {
            await fs.promises.rm(securePath, { recursive: true, force: true });
            return `Successfully deleted directory ${securePath}`;
        } else {
            await fs.promises.unlink(securePath);
            return `Successfully deleted file ${securePath}`;
        }
    } catch (error: any) {
        return `Error deleting ${filePath}: ${error.message}`;
    }
}

export async function searchFiles(dirPath: string, pattern: string): Promise<string> {
    try {
        const securePath = validatePath(dirPath);
        console.log(`[Local Tool] Searching in: ${securePath} for '${pattern}'`);

        const regex = new RegExp(pattern, 'i');
        const results: string[] = [];

        async function walk(currentPath: string) {
            if (results.length > 50) return; // limit output size
            const files = await fs.promises.readdir(currentPath, { withFileTypes: true });

            for (const file of files) {
                if (results.length > 50) return;
                const fullPath = path.join(currentPath, file.name);

                // Exclude massive binary folders
                if (file.isDirectory()) {
                    if (file.name !== 'node_modules' && file.name !== '.git') {
                        await walk(fullPath);
                    }
                } else {
                    // Check filename
                    if (regex.test(file.name)) {
                        results.push(fullPath);
                        continue;
                    }

                    // Check small file content
                    try {
                        const stats = await fs.promises.stat(fullPath);
                        if (stats.size < 500000) { // 500KB
                            const content = await fs.promises.readFile(fullPath, 'utf-8');
                            if (regex.test(content)) {
                                results.push(fullPath);
                            }
                        }
                    } catch (e) { /* ignore read errors */ }
                }
            }
        }

        await walk(securePath);

        if (results.length === 0) return `No matches found for '${pattern}' in ${securePath}`;
        return `Matches found:\n` + results.join('\n');

    } catch (error: any) {
        return `Error searching files in ${dirPath}: ${error.message}`;
    }
}
