import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

const NOTES_PATH = path.join(process.cwd(), 'data', 'notes.json');

export interface Note {
    id: string;
    title: string;
    content: string;
    tags: string[];
    createdAt: string;
    updatedAt: string;
}

function load(): Note[] {
    const dir = path.dirname(NOTES_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(NOTES_PATH)) fs.writeFileSync(NOTES_PATH, '[]');
    try { return JSON.parse(fs.readFileSync(NOTES_PATH, 'utf-8')); } catch { return []; }
}

function save(notes: Note[]): void {
    fs.writeFileSync(NOTES_PATH, JSON.stringify(notes, null, 2));
}

export function createNote(title: string, content: string, tags: string[] = []): Note {
    const notes = load();
    const note: Note = {
        id: randomUUID().substring(0, 8),
        title,
        content,
        tags: tags.map(t => t.toLowerCase()),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };
    notes.push(note);
    save(notes);
    return note;
}

export function listNotes(limit = 10): Note[] {
    return load().slice(-limit).reverse();
}

export function searchNotes(query: string): Note[] {
    const q = query.toLowerCase();
    return load().filter(n =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some(t => t.includes(q))
    );
}

export function deleteNote(id: string): boolean {
    const notes = load();
    const idx = notes.findIndex(n => n.id === id);
    if (idx === -1) return false;
    notes.splice(idx, 1);
    save(notes);
    return true;
}

export function formatNotesList(notes: Note[]): string {
    if (notes.length === 0) return '_No notes found._';
    return notes.map(n => {
        const tags = n.tags.length > 0 ? ` [${n.tags.join(', ')}]` : '';
        const date = n.createdAt.substring(0, 10);
        return `• [${n.id}] **${n.title}**${tags} — ${date}`;
    }).join('\n');
}
