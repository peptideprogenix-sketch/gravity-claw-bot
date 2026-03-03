import fs from 'fs';
import path from 'path';

const PROFILE_PATH = path.join(process.cwd(), 'data', 'profile.json');

export interface UserProfile {
    identity: Record<string, string>;    // name, location, occupation, timezone, etc.
    preferences: Record<string, string>; // language, tone, topics of interest, etc.
    goals: Record<string, string>;       // short-term, long-term, projects, etc.
    context: Record<string, string>;     // current mood, recent events, devices, etc.
    updatedAt: string;
}

const DEFAULT_PROFILE: UserProfile = {
    identity: {},
    preferences: {},
    goals: {},
    context: {},
    updatedAt: new Date().toISOString()
};

function ensureDir() {
    const dir = path.dirname(PROFILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function loadProfile(): UserProfile {
    ensureDir();
    if (!fs.existsSync(PROFILE_PATH)) {
        fs.writeFileSync(PROFILE_PATH, JSON.stringify(DEFAULT_PROFILE, null, 2));
        return { ...DEFAULT_PROFILE };
    }
    try {
        return JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf-8')) as UserProfile;
    } catch {
        return { ...DEFAULT_PROFILE };
    }
}

export function updateProfile(category: keyof Omit<UserProfile, 'updatedAt'>, key: string, value: string): string {
    const profile = loadProfile();
    if (!profile[category]) (profile[category] as any) = {};
    (profile[category] as Record<string, string>)[key] = value;
    profile.updatedAt = new Date().toISOString();
    fs.writeFileSync(PROFILE_PATH, JSON.stringify(profile, null, 2));
    return `Profile updated: ${category}.${key} = "${value}"`;
}

/**
 * Returns a compact single-paragraph profile snapshot suitable for injection 
 * into the system prompt to give Kimi instant context about the user.
 */
export function getProfileSnapshot(): string {
    const p = loadProfile();
    const parts: string[] = [];

    if (Object.keys(p.identity).length > 0) {
        parts.push('User identity: ' + Object.entries(p.identity).map(([k, v]) => `${k}=${v}`).join(', '));
    }
    if (Object.keys(p.preferences).length > 0) {
        parts.push('Preferences: ' + Object.entries(p.preferences).map(([k, v]) => `${k}=${v}`).join(', '));
    }
    if (Object.keys(p.goals).length > 0) {
        parts.push('Goals: ' + Object.entries(p.goals).map(([k, v]) => `${k}=${v}`).join(', '));
    }
    if (Object.keys(p.context).length > 0) {
        parts.push('Context: ' + Object.entries(p.context).map(([k, v]) => `${k}=${v}`).join(', '));
    }

    return parts.length > 0 ? parts.join(' | ') : '';
}

export function formatProfile(): string {
    const p = loadProfile();
    const sections = [
        { label: '👤 Identity', data: p.identity },
        { label: '⚙️ Preferences', data: p.preferences },
        { label: '🎯 Goals', data: p.goals },
        { label: '📍 Context', data: p.context },
    ];
    return sections
        .map(s => `**${s.label}**\n` + (Object.keys(s.data).length === 0 ? '_empty_' : Object.entries(s.data).map(([k, v]) => `• ${k}: ${v}`).join('\n')))
        .join('\n\n') + `\n\n_Last updated: ${p.updatedAt}_`;
}
