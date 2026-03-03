import nodemailer from 'nodemailer';

function createTransport() {
    const host = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (!host || !user || !pass) {
        throw new Error('Email not configured. Please set SMTP_HOST, SMTP_USER, and SMTP_PASS environment variables.');
    }

    return nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass }
    });
}

export interface EmailOptions {
    to: string;
    subject: string;
    body: string;
    cc?: string;
    replyTo?: string;
}

/**
 * Sends an email via configured SMTP.
 */
export async function sendEmail(opts: EmailOptions): Promise<string> {
    const transport = createTransport();
    const from = process.env.SMTP_FROM || process.env.SMTP_USER;

    const info = await transport.sendMail({
        from,
        to: opts.to,
        cc: opts.cc,
        replyTo: opts.replyTo,
        subject: opts.subject,
        text: opts.body,
        html: opts.body.replace(/\n/g, '<br>')
    });

    return `Email sent successfully to ${opts.to}. Message ID: ${info.messageId}`;
}

/**
 * Formats an email draft for user preview (does NOT send).
 */
export function draftEmail(opts: EmailOptions): string {
    const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'Not configured';
    return `📧 **Email Draft Preview**\n\n**From:** ${from}\n**To:** ${opts.to}${opts.cc ? `\n**CC:** ${opts.cc}` : ''}\n**Subject:** ${opts.subject}\n\n${opts.body}\n\n_Reply "send" to send this email, or ask me to modify it._`;
}
