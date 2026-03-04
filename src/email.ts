/**
 * Gmail API integration using OAuth2 — Level 22.
 * Replaces SMTP nodemailer with Google's official Gmail API.
 *
 * Required env vars:
 *   GMAIL_CLIENT_ID      — OAuth2 client ID from GCP
 *   GMAIL_CLIENT_SECRET  — OAuth2 client secret from GCP
 *   GMAIL_REFRESH_TOKEN  — Long-lived refresh token (get via scripts/gmail-auth.ts)
 *   GMAIL_USER           — Your Gmail address (e.g. peptideprogenix@gmail.com)
 */
import { google } from 'googleapis';

function createGmailClient() {
    const clientId = process.env.GMAIL_CLIENT_ID;
    const clientSecret = process.env.GMAIL_CLIENT_SECRET;
    const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
    const user = process.env.GMAIL_USER;

    if (!clientId || !clientSecret || !refreshToken || !user) {
        throw new Error(
            'Gmail API not configured. Please set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, and GMAIL_USER env vars.'
        );
    }

    const oauth2 = new google.auth.OAuth2(clientId, clientSecret, 'urn:ietf:wg:oauth:2.0:oob');
    oauth2.setCredentials({ refresh_token: refreshToken });
    return { gmail: google.gmail({ version: 'v1', auth: oauth2 }), user };
}

function encodeEmail(to: string, subject: string, body: string, from: string, cc?: string): string {
    const lines = [
        `From: ${from}`,
        `To: ${to}`,
        ...(cc ? [`Cc: ${cc}`] : []),
        `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`,
        'Content-Type: text/plain; charset=UTF-8',
        'MIME-Version: 1.0',
        '',
        body
    ];
    return Buffer.from(lines.join('\r\n')).toString('base64url');
}

/** Send an email via Gmail API. */
export async function sendEmail(opts: { to: string; subject: string; body: string; cc?: string }): Promise<string> {
    const { gmail, user } = createGmailClient();
    const raw = encodeEmail(opts.to, opts.subject, opts.body, user, opts.cc);
    const result = await gmail.users.messages.send({ userId: 'me', requestBody: { raw } });
    return `Email sent to ${opts.to} ✅ (Message ID: ${result.data.id})`;
}

/** Preview an email draft without sending. */
export function draftEmail(opts: { to: string; subject: string; body: string; cc?: string }): string {
    const from = process.env.GMAIL_USER || 'Not configured';
    return `📧 **Email Draft Preview**\n\n**From:** ${from}\n**To:** ${opts.to}${opts.cc ? `\n**CC:** ${opts.cc}` : ''}\n**Subject:** ${opts.subject}\n\n${opts.body}\n\n_Reply "send" to confirm, or ask me to modify._`;
}

/** Fetch unread emails from inbox. */
export async function readEmails(maxResults = 10): Promise<string> {
    const { gmail } = createGmailClient();
    const list = await gmail.users.messages.list({ userId: 'me', q: 'is:unread in:inbox', maxResults });
    const messages = list.data.messages || [];
    if (!messages.length) return 'No unread emails in your inbox.';

    const details = await Promise.all(
        messages.slice(0, maxResults).map((m: { id?: string }) => gmail.users.messages.get({ userId: 'me', id: m.id!, format: 'metadata', metadataHeaders: ['From', 'Subject', 'Date'] }))
    );

    return details.map((d: any, i: number) => {
        const h: Record<string, string | undefined> = Object.fromEntries((d.data.payload?.headers || []).map((h: { name: string, value: string }) => [h.name, h.value]));
        return `${i + 1}. **${h['Subject'] || '(no subject)'}**\n   From: ${h['From']}\n   Date: ${h['Date']}\n   ID: ${d.data.id}`;
    }).join('\n\n');
}

/** Search Gmail inbox. */
export async function searchEmails(query: string, maxResults = 8): Promise<string> {
    const { gmail } = createGmailClient();
    const list = await gmail.users.messages.list({ userId: 'me', q: query, maxResults });
    const messages = list.data.messages || [];
    if (!messages.length) return `No emails found for query: "${query}"`;

    const details = await Promise.all(
        messages.map((m: { id?: string }) => gmail.users.messages.get({ userId: 'me', id: m.id!, format: 'metadata', metadataHeaders: ['From', 'Subject', 'Date'] }))
    );

    return `Found ${messages.length} email(s) for "${query}":\n\n` + details.map((d: any, i: number) => {
        const h: Record<string, string | undefined> = Object.fromEntries((d.data.payload?.headers || []).map((h: { name: string, value: string }) => [h.name, h.value]));
        return `${i + 1}. **${h['Subject'] || '(no subject)'}**\n   From: ${h['From']}\n   Date: ${h['Date']}`;
    }).join('\n\n');
}

/** Read the body of a specific email by message ID. */
export async function getEmailBody(messageId: string): Promise<string> {
    const { gmail } = createGmailClient();
    const msg = await gmail.users.messages.get({ userId: 'me', id: messageId, format: 'full' });
    const headers: Record<string, string | undefined> = Object.fromEntries((msg.data.payload?.headers || []).map((h: { name: string, value: string }) => [h.name, h.value]));

    let body = '';
    const parts = msg.data.payload?.parts || [];
    const textPart = parts.find((p: any) => p.mimeType === 'text/plain');
    if (textPart?.body?.data) {
        body = Buffer.from(textPart.body.data, 'base64').toString('utf-8');
    } else if (msg.data.payload?.body?.data) {
        body = Buffer.from(msg.data.payload.body.data, 'base64').toString('utf-8');
    }

    return `**From:** ${headers['From']}\n**Subject:** ${headers['Subject']}\n**Date:** ${headers['Date']}\n\n${body.substring(0, 3000)}`;
}
