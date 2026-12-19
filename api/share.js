// Vexo MRKT — rich share card (v72): the message shows the gift/NFT picture instead of the bot's picture. File: api/share.js
// Uses Telegram Bot API savePreparedInlineMessage + WebApp.shareMessage (Telegram 8.0+).
// Env vars: same as api/deal.js (BOT_TOKEN, BOT_USERNAME, APP_SHORT_NAME optional, KV_REST_API_URL, KV_REST_API_TOKEN)
import crypto from 'node:crypto';
import { getDeal, tg, dealLink, esc } from './deal.js';

function verifyInitData(initData) {
  try {
    if (!initData) return null;
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;
    params.delete('hash');
    const dataCheck = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
    const secret = crypto.createHmac('sha256', 'WebAppData').update(process.env.BOT_TOKEN).digest();
    const calc = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
    if (calc !== hash) return null;
    const u = JSON.parse(params.get('user') || 'null');
    return u ? { id: u.id } : null;
  } catch { return null; }
}

const SLUG_RE = /^[A-Za-z0-9]+-\d+$/;
const giftSlugFrom = (ref) => { const m = /(?:nft\/)?([A-Za-z0-9]+-\d+)/.exec(String(ref || '')); return m ? m[1] : ''; };
const giftPhoto = (slug) => `https://nft.fragment.com/gift/${slug.toLowerCase()}.medium.jpg`;

// TON NFT picture from tonapi (largest preview)
async function nftPhoto(ref) {
  const m = /([EU]Q[A-Za-z0-9_-]{46})/.exec(String(ref || ''));
  if (!m) return '';
  try {
    const r = await fetch('https://tonapi.io/v2/nfts/' + m[1]);
    const j = await r.json();
    const p = (j.previews || []).sort((a, b) => parseInt(b.resolution) - parseInt(a.resolution))[0];
    return p?.url || '';
  } catch { return ''; }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.BOT_TOKEN) return res.status(500).json({ error: 'BOT_TOKEN not set' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  const me = verifyInitData(b.initData);
  if (!me) return res.status(401).json({ error: 'Open Vexo inside Telegram' });

  let photo = '', caption = '', link = '', btn = 'Open in Vexo MRKT';
  if (b.kind === 'deal') {
    const d = await getDeal(String(b.id || '').toUpperCase());
    if (!d) return res.status(404).json({ error: 'Deal not found' });
    if (d.seller?.id !== me.id && d.buyer?.id !== me.id) return res.status(403).json({ error: 'Not your deal' });
    photo = d.type === 'gift' ? (giftSlugFrom(d.itemRef) ? giftPhoto(giftSlugFrom(d.itemRef)) : '') : await nftPhoto(d.itemRef);
    caption = `🤝 <b>Vexo MRKT secure deal</b>\n<b>${esc(d.title)}</b>\nPrice: <b>${d.priceTon} TON</b>\nDeal: <code>${esc(d.id)}</code>`;
    link = dealLink(d.id); btn = 'Open deal';
  } else if (b.kind === 'gift') {
    const slug = String(b.slug || '');
    if (!SLUG_RE.test(slug)) return res.status(400).json({ error: 'Bad gift' });
    photo = giftPhoto(slug);
    const name = esc(String(b.name || slug).slice(0, 60)), sub = esc(String(b.subtext || '').slice(0, 30));
    const price = Number(b.priceTon) > 0 ? `\nPrice: <b>${Math.round(Number(b.priceTon) * 100) / 100} TON</b>` : '';
    caption = `🎁 <b>${name}</b> ${sub}${price}\nOn Vexo MRKT`;
    link = dealLink('gift_' + slug); btn = 'Open gift';
  } else return res.status(400).json({ error: 'Unknown share' });

  if (!link) return res.status(500).json({ error: 'Set BOT_USERNAME in Vercel' });
  const markup = { inline_keyboard: [[{ text: btn, url: link }]] };
  const result = photo
    ? { type: 'photo', id: crypto.randomBytes(8).toString('hex'), photo_url: photo, thumbnail_url: photo, caption, parse_mode: 'HTML', reply_markup: markup }
    : { type: 'article', id: crypto.randomBytes(8).toString('hex'), title: 'Vexo', input_message_content: { message_text: caption, parse_mode: 'HTML' }, reply_markup: markup };
  const r = await tg('savePreparedInlineMessage', {
    user_id: me.id, result, allow_user_chats: true, allow_bot_chats: true, allow_group_chats: true, allow_channel_chats: true
  });
  if (!r.ok) return res.status(500).json({ error: r.description || 'Telegram refused the share' });
  return res.status(200).json({ id: r.result.id });
}
