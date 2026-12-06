// Vercel serverless: look up a public Telegram profile by username (name + photo)
// GET /api/tg-user?u=username  ->  { found, username, name, photo }
function pick(html, re) {
  const m = html.match(re);
  return m ? m[1] : '';
}
function decode(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  const u = String((req.query && req.query.u) || '').replace(/^@/, '').trim();
  if (!/^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(u)) {
    return res.status(200).json({ found: false, username: u });
  }
  try {
    const r = await fetch('https://t.me/' + u, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TelegramBot/1.0)', 'Accept-Language': 'en' }
    });
    const html = await r.text();
    const title = decode(pick(html, /<div class="tgme_page_title"[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/i)).replace(/<[^>]+>/g, '').trim();
    if (!title) return res.status(200).json({ found: false, username: u });
    let photo = pick(html, /<img class="tgme_page_photo_image" src="([^"]+)"/i);
    if (!photo) {
      const og = pick(html, /<meta property="og:image" content="([^"]+)"/i);
      if (og && !/telegram\.org\/img\//i.test(og)) photo = og;
    }
    return res.status(200).json({ found: true, username: u, name: title, photo: decode(photo) });
  } catch (e) {
    return res.status(500).json({ error: 'lookup_failed' });
  }
}
