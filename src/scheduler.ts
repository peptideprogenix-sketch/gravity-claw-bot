/**
 * Scheduled Automations engine for Gravity Claw — Level 21.
 * Persistent schedules backed by data/schedules.json.
 * Each schedule uses a cron expression and natural-language goal.
 */
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

const SCHEDULES_PATH = path.join(process.cwd(), 'data', 'schedules.json');

export interface Schedule {
    id: string;
    name: string;
    goal: string;
    cron: string;         // Standard 5-field cron expression
    enabled: boolean;
    lastRun: string | null;
    nextRun: string | null;
    runCount: number;
    createdAt: string;
}

function load(): Schedule[] {
    const dir = path.dirname(SCHEDULES_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(SCHEDULES_PATH)) fs.writeFileSync(SCHEDULES_PATH, '[]');
    try { return JSON.parse(fs.readFileSync(SCHEDULES_PATH, 'utf-8')); } catch { return []; }
}

function save(schedules: Schedule[]): void {
    fs.writeFileSync(SCHEDULES_PATH, JSON.stringify(schedules, null, 2));
}

/** Parse cron expression and return whether it's due now (within the current minute window). */
export function isDue(cronExpr: string, lastRun: string | null): boolean {
    try {
        const [minute, hour, dom, month, dow] = cronExpr.trim().split(' ');
        const now = new Date();
        const match = (field: string, value: number): boolean => {
            if (field === '*') return true;
            if (field.includes('/')) {
                const [, step] = field.split('/');
                return value % parseInt(step, 10) === 0;
            }
            if (field.includes(',')) return field.split(',').map(Number).includes(value);
            if (field.includes('-')) {
                const [from, to] = field.split('-').map(Number);
                return value >= from && value <= to;
            }
            return parseInt(field, 10) === value;
        };

        const matches =
            match(minute, now.getMinutes()) &&
            match(hour, now.getHours()) &&
            match(dom, now.getDate()) &&
            match(month, now.getMonth() + 1) &&
            match(dow, now.getDay());

        if (!matches) return false;

        // Avoid double-firing within the same minute
        if (lastRun) {
            const last = new Date(lastRun);
            const diffMs = now.getTime() - last.getTime();
            if (diffMs < 58_000) return false; // fired less than 58s ago
        }

        return true;
    } catch {
        return false;
    }
}

export function createSchedule(name: string, goal: string, cron: string): Schedule {
    const schedules = load();
    const schedule: Schedule = {
        id: randomUUID().substring(0, 8),
        name,
        goal,
        cron,
        enabled: true,
        lastRun: null,
        nextRun: null,
        runCount: 0,
        createdAt: new Date().toISOString()
    };
    schedules.push(schedule);
    save(schedules);
    return schedule;
}

export function listSchedules(): Schedule[] {
    return load().filter(s => s.enabled);
}

export function getAllSchedules(): Schedule[] {
    return load();
}

export function deleteSchedule(id: string): boolean {
    const schedules = load();
    const idx = schedules.findIndex(s => s.id === id);
    if (idx === -1) return false;
    schedules.splice(idx, 1);
    save(schedules);
    return true;
}

export function markScheduleRan(id: string): void {
    const schedules = load();
    const s = schedules.find(s => s.id === id);
    if (s) {
        s.lastRun = new Date().toISOString();
        s.runCount++;
        save(schedules);
    }
}

export function formatSchedules(): string {
    const active = listSchedules();
    if (active.length === 0) return '_No active automations._';
    return active.map(s => {
        const lastRan = s.lastRun ? new Date(s.lastRun).toLocaleString() : 'Never';
        return `• [${s.id}] **${s.name}** | \`${s.cron}\` | runs: ${s.runCount} | last: ${lastRan}\n  _${s.goal.substring(0, 80)}_`;
    }).join('\n\n');
}
