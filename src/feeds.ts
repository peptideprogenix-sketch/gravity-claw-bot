/**
 * Live data feed adapters for the Gravity Claw alert engine.
 * All feeds return normalized data objects suitable for condition evaluation.
 */

/**
 * Fetches the current price and 24h change for a cryptocurrency via CoinGecko.
 * No API key required.
 */
export async function getCryptoPrice(coinId: string): Promise<{ price: number; change24h: number; name: string }> {
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coinId)}&vs_currencies=usd&include_24hr_change=true`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`CoinGecko request failed: ${res.status}`);
    const data = await res.json() as Record<string, any>;
    const coin = data[coinId];
    if (!coin) throw new Error(`Coin "${coinId}" not found on CoinGecko`);
    return {
        name: coinId,
        price: coin.usd,
        change24h: coin.usd_24h_change ?? 0
    };
}

/**
 * Parses an RSS feed URL and returns an array of headline items.
 */
export async function getRssFeed(url: string, limit = 5): Promise<{ title: string; link: string; published: string }[]> {
    const res = await fetch(url, { headers: { 'Accept': 'application/rss+xml, application/xml, text/xml' } });
    if (!res.ok) throw new Error(`RSS fetch failed: ${res.status}`);
    const xml = await res.text();

    const items: { title: string; link: string; published: string }[] = [];
    const itemRegex = /<item[^>]*>([\s\S]*?)<\/item>/gi;
    let match;
    while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
        const block = match[1];
        const title = (/<title[^>]*><!\[CDATA\[(.*?)\]\]><\/title>/i.exec(block) || /<title[^>]*>(.*?)<\/title>/i.exec(block))?.[1]?.trim() ?? 'No title';
        const link = (/<link[^>]*>(.*?)<\/link>/i.exec(block))?.[1]?.trim() ?? '';
        const published = (/<pubDate[^>]*>(.*?)<\/pubDate>/i.exec(block))?.[1]?.trim() ?? '';
        items.push({ title, link, published });
    }
    return items;
}

/**
 * Fetches a web page and returns a hash of its content for change detection.
 * Returns { hash, contentLength, changed } compared against previousHash.
 */
export async function checkPageChange(url: string, previousHash?: string): Promise<{ hash: string; contentLength: number; changed: boolean }> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Page fetch failed: ${res.status}`);
    const text = await res.text();

    // Simple hash: sum of char codes mod 1e9
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
        hash = (hash * 31 + text.charCodeAt(i)) % 1_000_000_007;
    }
    const hashStr = hash.toString();
    return {
        hash: hashStr,
        contentLength: text.length,
        changed: previousHash !== undefined && previousHash !== hashStr
    };
}
