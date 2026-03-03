/**
 * Browser automation module for Gravity Claw — Level 20.
 * Uses Playwright (Chromium) with lazy initialization.
 * Headless + no-sandbox is safe for Railway/Docker environments.
 */
import { chromium, Browser, Page } from 'playwright-core';
import path from 'path';
import fs from 'fs';

let browser: Browser | null = null;
let page: Page | null = null;

/** Lazily start the browser on first use */
async function getPage(): Promise<Page> {
    if (!browser || !browser.isConnected()) {
        browser = await chromium.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
        });
    }
    if (!page || page.isClosed()) {
        page = await browser.newPage();
        // Set a realistic viewport and user agent
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.setExtraHTTPHeaders({
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        });
    }
    return page;
}

/** Navigate to a URL and wait until the page settles */
export async function browserNavigate(url: string): Promise<string> {
    const p = await getPage();
    const response = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    const title = await p.title();
    const status = response?.status() ?? '?';
    return `Navigated to: ${url}\nPage title: ${title}\nHTTP status: ${status}`;
}

/** Extract visible text content and links from the current page */
export async function browserExtract(limit = 3000): Promise<string> {
    const p = await getPage();
    const url = p.url();
    const title = await p.title();

    // Extract main text
    const text = await p.evaluate(() => {
        // Remove script/style elements and get clean text
        const clone = document.body.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('script, style, nav, footer, header, [aria-hidden="true"]').forEach(el => el.remove());
        return (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
    });

    // Extract links
    const links = await p.evaluate(() =>
        Array.from(document.querySelectorAll('a[href]'))
            .slice(0, 15)
            .map(a => `${(a as HTMLAnchorElement).href} — ${(a as HTMLAnchorElement).textContent?.trim().substring(0, 60)}`)
    );

    const truncatedText = text.substring(0, limit);
    const linkSection = links.length > 0 ? `\n\nLinks found:\n${links.join('\n')}` : '';
    return `URL: ${url}\nTitle: ${title}\n\nContent:\n${truncatedText}${linkSection}`;
}

/** Click an element by CSS selector or visible text */
export async function browserClick(selector: string): Promise<string> {
    const p = await getPage();
    try {
        // Try as CSS selector first
        const el = p.locator(selector).first();
        await el.click({ timeout: 8000 });
        await p.waitForLoadState('domcontentloaded').catch(() => { });
        const title = await p.title();
        return `Clicked "${selector}". Current page: ${title} (${p.url()})`;
    } catch {
        // Try as visible text
        try {
            await p.getByText(selector, { exact: false }).first().click({ timeout: 8000 });
            await p.waitForLoadState('domcontentloaded').catch(() => { });
            return `Clicked text "${selector}". Current page: ${await p.title()} (${p.url()})`;
        } catch (e: any) {
            return `Could not click "${selector}": ${e.message}`;
        }
    }
}

/** Fill a form field by CSS selector */
export async function browserFill(selector: string, value: string): Promise<string> {
    const p = await getPage();
    try {
        await p.fill(selector, value, { timeout: 8000 });
        return `Filled "${selector}" with the provided value.`;
    } catch (e: any) {
        return `Could not fill "${selector}": ${e.message}`;
    }
}

/** Take a screenshot of the current page and save it */
export async function browserScreenshot(): Promise<string> {
    const p = await getPage();
    const screenshotDir = path.join(process.cwd(), 'data', 'screenshots');
    if (!fs.existsSync(screenshotDir)) fs.mkdirSync(screenshotDir, { recursive: true });
    const filename = `screenshot_${Date.now()}.png`;
    const filepath = path.join(screenshotDir, filename);
    await p.screenshot({ path: filepath, fullPage: false });
    const title = await p.title();
    return `[IMAGE_FILE:${filepath}] Screenshot of "${title}" saved. URL: ${p.url()}`;
}

/** Gracefully close the browser */
export async function closeBrowser(): Promise<void> {
    if (browser) {
        await browser.close();
        browser = null;
        page = null;
    }
}
