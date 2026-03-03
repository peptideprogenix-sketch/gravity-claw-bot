import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

const QUEUE_PATH = path.join(process.cwd(), 'data', 'tasks.json');

export type TaskStatus = 'pending' | 'running' | 'done' | 'failed';

export interface QueuedTask {
    id: string;
    goal: string;
    status: TaskStatus;
    result?: string;
    error?: string;
    createdAt: string;
    completedAt?: string;
}

function loadQueue(): QueuedTask[] {
    const dir = path.dirname(QUEUE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(QUEUE_PATH)) fs.writeFileSync(QUEUE_PATH, JSON.stringify([], null, 2));
    try {
        return JSON.parse(fs.readFileSync(QUEUE_PATH, 'utf-8')) as QueuedTask[];
    } catch {
        return [];
    }
}

function saveQueue(tasks: QueuedTask[]): void {
    fs.writeFileSync(QUEUE_PATH, JSON.stringify(tasks, null, 2));
}

/**
 * Enqueues a new background goal and returns the task ID.
 */
export function enqueueTask(goal: string): string {
    const tasks = loadQueue();
    const task: QueuedTask = {
        id: randomUUID().substring(0, 8),
        goal,
        status: 'pending',
        createdAt: new Date().toISOString()
    };
    tasks.push(task);
    saveQueue(tasks);
    console.log(`[TaskQueue] Enqueued task ${task.id}: "${goal}"`);
    return task.id;
}

/**
 * Returns the status and result of a queued task.
 */
export function getTaskStatus(taskId: string): QueuedTask | null {
    return loadQueue().find(t => t.id === taskId) ?? null;
}

/**
 * Marks a task as running.
 */
export function markTaskRunning(taskId: string): void {
    const tasks = loadQueue();
    const task = tasks.find(t => t.id === taskId);
    if (task) { task.status = 'running'; saveQueue(tasks); }
}

/**
 * Marks a task as done with a result.
 */
export function markTaskDone(taskId: string, result: string): void {
    const tasks = loadQueue();
    const task = tasks.find(t => t.id === taskId);
    if (task) {
        task.status = 'done';
        task.result = result;
        task.completedAt = new Date().toISOString();
        saveQueue(tasks);
    }
}

/**
 * Marks a task as failed.
 */
export function markTaskFailed(taskId: string, error: string): void {
    const tasks = loadQueue();
    const task = tasks.find(t => t.id === taskId);
    if (task) {
        task.status = 'failed';
        task.error = error;
        task.completedAt = new Date().toISOString();
        saveQueue(tasks);
    }
}

/**
 * Returns all pending tasks ready to be processed.
 */
export function getPendingTasks(): QueuedTask[] {
    return loadQueue().filter(t => t.status === 'pending');
}
