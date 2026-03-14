const express = require('express');
const fetch = require('node-fetch');
const cheerio = require('cheerio');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function resolveUrl(base, relative) {
  try {
    return new URL(relative, base).href;
  } catch {
    return null;
  }
}

function isValidUrl(string) {
  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

app.post('/api/preview', async (req, res) => {
  const { url } = req.body;

  if (!url || !isValidUrl(url)) {
    return res.status(400).json({ error: 'Invalid URL. Please enter a valid http or https URL.' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; LinkPreviewBot/1.0)',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
      },
      redirect: 'follow',
    });

    clearTimeout(timeout);

    if (!response.ok) {
      return res.status(400).json({
        error: `URL returned status ${response.status}. The link may be broken or unavailable.`,
      });
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) {
      // Non-HTML resource — return basic info
      const parsedUrl = new URL(url);
      return res.json({
        url,
        title: parsedUrl.pathname.split('/').pop() || parsedUrl.hostname,
        description: `${contentType} — ${parsedUrl.hostname}`,
        image: null,
        favicon: `https://www.google.com/s2/favicons?domain=${parsedUrl.hostname}&sz=64`,
        domain: parsedUrl.hostname,
      });
    }

    const html = await response.text();
    const $ = cheerio.load(html);
    const parsedUrl = new URL(response.url || url);
    const baseUrl = `${parsedUrl.protocol}//${parsedUrl.host}`;

    // Extract metadata
    const ogTitle = $('meta[property="og:title"]').attr('content');
    const ogDescription = $('meta[property="og:description"]').attr('content');
    const ogImage = $('meta[property="og:image"]').attr('content');
    const ogUrl = $('meta[property="og:url"]').attr('content');
    const twitterTitle = $('meta[name="twitter:title"]').attr('content');
    const twitterDescription = $('meta[name="twitter:description"]').attr('content');
    const twitterImage = $('meta[name="twitter:image"]').attr('content');
    const metaDescription = $('meta[name="description"]').attr('content');
    const pageTitle = $('title').first().text().trim();

    // Favicon resolution
    const faviconLink =
      $('link[rel="icon"]').attr('href') ||
      $('link[rel="shortcut icon"]').attr('href') ||
      $('link[rel="apple-touch-icon"]').attr('href');

    let favicon = faviconLink
      ? resolveUrl(baseUrl, faviconLink)
      : `${baseUrl}/favicon.ico`;

    // Fallback favicon via Google's service
    if (!favicon) {
      favicon = `https://www.google.com/s2/favicons?domain=${parsedUrl.hostname}&sz=64`;
    }

    // Image resolution
    let image = ogImage || twitterImage || null;
    if (image) {
      image = resolveUrl(baseUrl, image) || image;
    }

    const result = {
      url: ogUrl || response.url || url,
      title: ogTitle || twitterTitle || pageTitle || parsedUrl.hostname,
      description: ogDescription || twitterDescription || metaDescription || null,
      image,
      favicon,
      domain: parsedUrl.hostname,
    };

    res.json(result);
  } catch (err) {
    clearTimeout(timeout);
    if (err.name === 'AbortError') {
      return res.status(408).json({ error: 'Request timed out. The URL took too long to respond.' });
    }
    if (err.code === 'ENOTFOUND' || err.code === 'ECONNREFUSED') {
      return res.status(400).json({ error: 'Could not reach that URL. Check that it exists and is accessible.' });
    }
    console.error('Preview fetch error:', err.message);
    res.status(500).json({ error: 'Failed to fetch preview. The URL may be blocked or unavailable.' });
  }
});

app.listen(PORT, () => {
  console.log(`Link Preview Cards running at http://localhost:${PORT}`);
});
