import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

const ALERTS_PATH = path.join(process.cwd(), 'data', 'alerts.json');

export interface Alert {
    id: string;
    name: string;
    dataSource: string;       // e.g. 'crypto:bitcoin', 'rss:https://...', 'page:https://...'
    condition: string;        // JS expression string, e.g. 'price < 50000'
    message: string;          // Notification message template
    active: boolean;
    lastTriggered?: string;
    createdAt: string;
}

function loadAlerts(): Alert[] {
    const dir = path.dirname(ALERTS_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(ALERTS_PATH)) fs.writeFileSync(ALERTS_PATH, JSON.stringify([], null, 2));
    try {
        return JSON.parse(fs.readFileSync(ALERTS_PATH, 'utf-8')) as Alert[];
    } catch {
        return [];
    }
}

function saveAlerts(alerts: Alert[]): void {
    fs.writeFileSync(ALERTS_PATH, JSON.stringify(alerts, null, 2));
}

export function createAlert(params: Omit<Alert, 'id' | 'active' | 'createdAt'>): Alert {
    const alerts = loadAlerts();
    const alert: Alert = {
        ...params,
        id: randomUUID().substring(0, 8),
        active: true,
        createdAt: new Date().toISOString()
    };
    alerts.push(alert);
    saveAlerts(alerts);
    console.log(`[Alerts] Created alert "${alert.name}" (${alert.id})`);
    return alert;
}

export function listAlerts(): Alert[] {
    return loadAlerts();
}

export function deleteAlert(id: string): boolean {
    const alerts = loadAlerts();
    const idx = alerts.findIndex(a => a.id === id);
    if (idx === -1) return false;
    alerts.splice(idx, 1);
    saveAlerts(alerts);
    return true;
}

export function markAlertTriggered(id: string): void {
    const alerts = loadAlerts();
    const alert = alerts.find(a => a.id === id);
    if (alert) {
        alert.lastTriggered = new Date().toISOString();
        saveAlerts(alerts);
    }
}

/**
 * Evaluates a condition expression against a data context.
 * Returns true if the condition is met.
 */
export function evaluateCondition(condition: string, context: Record<string, any>): boolean {
    try {
        const fn = new Function(...Object.keys(context), `return (${condition});`);
        return Boolean(fn(...Object.values(context)));
    } catch (e) {
        console.error(`[Alerts] Failed to evaluate condition "${condition}":`, e);
        return false;
    }
}

export function getActiveAlerts(): Alert[] {
    return loadAlerts().filter(a => a.active);
}
