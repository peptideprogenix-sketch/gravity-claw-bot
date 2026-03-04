/**
 * One-time OAuth2 setup script to generate your Gmail refresh token.
 * Run: npx tsx scripts/gmail-auth.ts
 *
 * 1. It prints an authorization URL — open it in your browser
 * 2. Sign in with peptideprogenix@gmail.com and grant access
 * 3. Copy the authorization code and paste it here
 * 4. It prints your REFRESH TOKEN — save it to Railway as GMAIL_REFRESH_TOKEN
 */
import { google } from 'googleapis';
import * as readline from 'readline';

const CLIENT_ID = process.env.GMAIL_CLIENT_ID || '';
const CLIENT_SECRET = process.env.GMAIL_CLIENT_SECRET || '';
const REDIRECT_URI = 'urn:ietf:wg:oauth:2.0:oob'; // Desktop app flow

if (!CLIENT_ID || !CLIENT_SECRET) {
    console.error('❌ Please set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET first:');
    console.error('   GMAIL_CLIENT_ID=xxx GMAIL_CLIENT_SECRET=yyy npx tsx scripts/gmail-auth.ts');
    process.exit(1);
}

const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

const SCOPES = [
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.modify'
];

const authUrl = oauth2Client.generateAuthUrl({ access_type: 'offline', scope: SCOPES, prompt: 'consent' });

console.log('\n🔗 Open this URL in your browser:\n');
console.log(authUrl);
console.log('\nAfter granting access, paste the authorization code below:\n');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('Authorization code: ', async (code) => {
    rl.close();
    const { tokens } = await oauth2Client.getToken(code.trim());
    console.log('\n✅ SUCCESS! Add these to your Railway environment variables:\n');
    console.log(`GMAIL_CLIENT_ID=${CLIENT_ID}`);
    console.log(`GMAIL_CLIENT_SECRET=${CLIENT_SECRET}`);
    console.log(`GMAIL_REFRESH_TOKEN=${tokens.refresh_token}`);
    console.log(`GMAIL_USER=peptideprogenix@gmail.com`);
    console.log('\n🚀 Done! Railway will redeploy and Gmail will be connected.');
});
