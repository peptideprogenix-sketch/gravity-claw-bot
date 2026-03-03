import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

let db: ReturnType<typeof Database> | null = null;

export function initDb() {
    // Ensure data directory exists
    const dataDir = path.join(__dirname, '..', 'data');
    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }

    const dbPath = path.join(dataDir, 'gravity.db');
    db = new Database(dbPath);

    // Enable WAL mode for better concurrency performance
    db.pragma('journal_mode = WAL');

    // Create standard messages table (for conversation context)
    db.exec(`
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Create memories table (for specific facts the agent chooses to remember)
    db.exec(`
        CREATE TABLE IF NOT EXISTS memories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            content TEXT NOT NULL,
            vector TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // In case the DB was already created in earlier levels, upgrade the schema.
    try {
        db.exec("ALTER TABLE memories ADD COLUMN vector TEXT");
    } catch (e) {
        // Ignored. Assuming column already exists.
    }

    // Create settings table (for persisting app state)
    db.exec(`
        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
    `);

    // Create chunks table for Document RAG
    db.exec(`
        CREATE TABLE IF NOT EXISTS documents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            filename TEXT NOT NULL,
            chunk_index INTEGER NOT NULL,
            content TEXT NOT NULL,
            vector TEXT NOT NULL,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Complete the FTS5 setup
    // We create an FTS5 virtual table synchronized via triggers to the main memories table
    db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(content, content='memories', content_rowid='id');

        -- Triggers to keep FTS index updated when memories table changes
        CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
            INSERT INTO memories_fts(rowid, content) VALUES (new.id, new.content);
        END;
        CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
            INSERT INTO memories_fts(memories_fts, rowid, content) VALUES('delete', old.id, old.content);
        END;
        CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
            INSERT INTO memories_fts(memories_fts, rowid, content) VALUES('delete', old.id, old.content);
            INSERT INTO memories_fts(rowid, content) VALUES (new.id, new.content);
        END;
    `);

    console.log('[Database] Initialized SQLite + FTS5 successfully.');
}

export function saveMessage(role: string, content: string): void {
    if (!db) throw new Error("DB not initialized");
    const stmt = db.prepare('INSERT INTO messages (role, content) VALUES (?, ?)');
    stmt.run(role, content);
}

export function getRecentMessages(limit: number = 20): Array<{ role: string, content: string }> {
    if (!db) throw new Error("DB not initialized");
    // Fetch recent messages, ordered oldest to newest (for continuous conversation context)
    const stmt = db.prepare(`
        SELECT role, content FROM (
            SELECT role, content, timestamp 
            FROM messages 
            ORDER BY timestamp DESC 
            LIMIT ?
        )
        ORDER BY timestamp ASC
    `);
    const results = stmt.all(limit) as Array<{ role: string, content: string }>;
    return results;
}

export function storeMemory(content: string, vector?: number[]): void {
    if (!db) throw new Error("DB not initialized");
    const stmt = db.prepare('INSERT INTO memories (content, vector) VALUES (?, ?)');
    stmt.run(content, vector ? JSON.stringify(vector) : null);
}

// Math Utility for Vector Search
function cosineSimilarity(vecA: number[], vecB: number[]): number {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < vecA.length; i++) {
        dotProduct += vecA[i] * vecB[i];
        normA += vecA[i] * vecA[i];
        normB += vecB[i] * vecB[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function searchSemanticMemories(queryVector: number[], threshold: number = 0.3, limit: number = 5): Array<{ content: string; similarity: number }> {
    if (!db) throw new Error("DB not initialized");

    // We fetch all vectors into memory to calculate cosine.
    // For a massive production database, you'd use a C++ extension like sqlite-vss or pgvector, 
    // but JS Math is plenty fast for a personal assistant.
    const stmt = db.prepare('SELECT content, vector FROM memories WHERE vector IS NOT NULL');
    const rows = stmt.all() as Array<{ content: string; vector: string }>;

    const results: Array<{ content: string; similarity: number }> = [];

    for (const row of rows) {
        try {
            const rowVector = JSON.parse(row.vector) as number[];
            const similarity = cosineSimilarity(queryVector, rowVector);
            if (similarity > threshold) {
                results.push({ content: row.content, similarity });
            }
        } catch (e) {
            // Bad JSON
        }
    }

    results.sort((a, b) => b.similarity - a.similarity);
    return results.slice(0, limit);
}

export function storeDocumentChunk(filename: string, chunkIndex: number, content: string, vector: number[]): void {
    if (!db) throw new Error("DB not initialized");
    const stmt = db.prepare('INSERT INTO documents (filename, chunk_index, content, vector) VALUES (?, ?, ?, ?)');
    stmt.run(filename, chunkIndex, content, JSON.stringify(vector));
}

export function searchSemanticDocuments(queryVector: number[], filename?: string, threshold: number = 0.3, limit: number = 5): Array<{ filename: string; content: string; similarity: number }> {
    if (!db) throw new Error("DB not initialized");

    // In production you would do math in C++, but we do it in JS for simplicity.
    const stmt = db.prepare(filename ? 'SELECT filename, content, vector FROM documents WHERE filename = ?' : 'SELECT filename, content, vector FROM documents');
    const rows = (filename ? stmt.all(filename) : stmt.all()) as Array<{ filename: string; content: string; vector: string }>;

    const results: Array<{ filename: string; content: string; similarity: number }> = [];

    for (const row of rows) {
        try {
            const rowVector = JSON.parse(row.vector) as number[];
            const similarity = cosineSimilarity(queryVector, rowVector);
            if (similarity > threshold) {
                results.push({ filename: row.filename, content: row.content, similarity });
            }
        } catch (e) {
            // Bad JSON
        }
    }

    results.sort((a, b) => b.similarity - a.similarity);
    return results.slice(0, limit);
}

export function searchMemories(keyword: string): Array<{ content: string }> {
    if (!db) throw new Error("DB not initialized");
    // Search the FTS5 virtual table
    // Warning: FTS5 expects valid query syntax. For absolute safety from user input, we wrap the string in quotes
    const query = '"' + keyword + '"';
    const stmt = db.prepare(`
        SELECT content 
        FROM memories_fts 
        WHERE memories_fts MATCH ?
        ORDER BY rank 
        LIMIT 5
        `);
    try {
        const results = stmt.all(query) as Array<{ content: string }>;
        return results;
    } catch (e) {
        console.error("[Database] FTS5 search failed using query string:", query, e);
        return [];
    }
}

export function getSetting(key: string): string | null {
    if (!db) throw new Error("DB not initialized");
    const stmt = db.prepare('SELECT value FROM app_settings WHERE key = ?');
    const result = stmt.get(key) as { value: string } | undefined;
    return result ? result.value : null;
}

export function setSetting(key: string, value: string): void {
    if (!db) throw new Error("DB not initialized");
    const stmt = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
    stmt.run(key, value);
}
