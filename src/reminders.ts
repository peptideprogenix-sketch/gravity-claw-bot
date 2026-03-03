import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

const REMINDERS_PATH = path.join(process.cwd(), 'data', 'reminders.json');

export interface Reminder {
    id: string;
    message: string;
    fireAt: string;  // ISO timestamp
    fired: boolean;
    createdAt: string;
}

function load(): Reminder[] {
    const dir = path.dirname(REMINDERS_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(REMINDERS_PATH)) fs.writeFileSync(REMINDERS_PATH, '[]');
    try { return JSON.parse(fs.readFileSync(REMINDERS_PATH, 'utf-8')); } catch { return []; }
}

function save(reminders: Reminder[]): void {
    fs.writeFileSync(REMINDERS_PATH, JSON.stringify(reminders, null, 2));
}

export function createReminder(message: string, fireAt: string): Reminder {
    const reminders = load();
    const r: Reminder = {
        id: randomUUID().substring(0, 8),
        message,
        fireAt,
        fired: false,
        createdAt: new Date().toISOString()
    };
    reminders.push(r);
    save(reminders);
    return r;
}

export function listReminders(): Reminder[] {
    return load().filter(r => !r.fired);
}

export function deleteReminder(id: string): boolean {
    const reminders = load();
    const idx = reminders.findIndex(r => r.id === id);
    if (idx === -1) return false;
    reminders.splice(idx, 1);
    save(reminders);
    return true;
}

export function markReminderFired(id: string): void {
    const reminders = load();
    const r = reminders.find(r => r.id === id);
    if (r) { r.fired = true; save(reminders); }
}

/**
 * Returns all pending reminders that are due (fireAt <= now).
 */
export function getDueReminders(): Reminder[] {
    const now = new Date();
    return load().filter(r => !r.fired && new Date(r.fireAt) <= now);
}

export function formatReminders(): string {
    const pending = listReminders();
    if (pending.length === 0) return '_No pending reminders._';
    return pending.map(r => {
        const when = new Date(r.fireAt).toLocaleString();
        return `• [${r.id}] **${r.message}** — due ${when}`;
    }).join('\n');
}
