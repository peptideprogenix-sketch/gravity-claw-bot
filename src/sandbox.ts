import vm from 'vm';

/**
 * Runs arbitrary javascript code in a restricted v8 sandbox.
 * This acts as a calculator and logic execution engine for the LLM.
 * 
 * @param code The javascript code to execute.
 * @returns The resulting output.
 */
export async function runCodeInterpreter(code: string): Promise<string> {
    try {
        const sandbox = {
            result: undefined, // The agent must assign its final output to this variable
            Math,
            Date,
            JSON,
            Array,
            String,
            Number,
            Object,
            console: {
                log: (...args: any[]) => {
                    // We could capture these logs in the future if we wanted
                }
            }
        };

        const context = vm.createContext(sandbox);

        const script = new vm.Script(code);

        // Execute the code safely with a timeout to prevent infinite loops
        script.runInContext(context, { timeout: 5000 });

        if (context.result === undefined) {
            return "Execution finished, but 'result' variable was undefined. Remember to assign your final answer like: result = 2+2;";
        }

        return typeof context.result === 'object' ? JSON.stringify(context.result) : String(context.result);
    } catch (e: any) {
        return `Code Execution Error: ${e.message}`;
    }
}
