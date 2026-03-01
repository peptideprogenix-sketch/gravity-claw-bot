import axios from 'axios';
import * as cheerio from 'cheerio';

/**
 * Performs a web search using DuckDuckGo HTML and scrapes the resulting snippets.
 * This provides out-of-the-box internet access without requiring an API key.
 * 
 * @param query The search term
 * @returns A formatted string containing the top search results
 */
export async function searchWeb(query: string): Promise<string> {
    try {
        console.log(`[Web Tool] Searching for: ${query}`);

        // We use the lite HTML version of duckduckgo as it is easier to scrape than the JS-heavy main site
        const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;

        const response = await axios.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
            }
        });

        const $ = cheerio.load(response.data);
        const results: string[] = [];

        $('.result').each((i, element) => {
            if (i >= 5) return; // Limit to top 5 results to save context window space

            const title = $(element).find('.result__title').text().trim();
            const snippet = $(element).find('.result__snippet').text().trim();
            const link = $(element).find('.result__url').text().trim();

            if (title && snippet) {
                results.push(`Title: ${title}\nURL: ${link}\nSnippet: ${snippet}\n`);
            }
        });

        if (results.length === 0) {
            return `No results found for "${query}".`;
        }

        return `Web Search Results for "${query}":\n\n` + results.join('\n');

    } catch (error: any) {
        console.error('[Web Tool] Search Error:', error.message);
        return `Failed to search the web for "${query}". Error: ${error.message}`;
    }
}
