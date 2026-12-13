// MRKT NFT — Escrow deals API (Vercel serverless function) — v49 pay-first: buyer pays, then seller sends the item
// Env vars in Vercel: BOT_TOKEN, OWNER_CHAT_ID, BOT_USERNAME (without @), ADMIN_USERNAME (the Telegram username that receives gifts, without @)
// Database: Upstash Redis from the Vercel Marketplace (adds KV_REST_API_URL + KV_REST_API_TOKEN by itself)
// Optional: APP_SHORT_NAME (Mini App short name from BotFather /newapp), TONCENTER_API_KEY
import crypto from 'node:crypto';

export const ESCROW_WALLET = 'UQARMCIP6TFCZ7sm7gzlKRHs9_jFiYwGr4XN-r6griS7VyES';
export const FEE_RATE = 0.03; // 3%, paid by the seller

const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export async function db(cmd) {
  const r = await fetch(DB_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${DB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd)
  });
  const j = await r.json().catch(() => ({}));
  if (j.error) throw new Error('db: ' + j.error);
  return j.result;
}
export async function getDeal(id) {
  const s = await db(['GET', 'deal:' + id]);
  return s ? JSON.parse(s) : null;
}
export async function saveDeal(d) {
  d.updatedAt = Date.now();
  await db(['SET', 'deal:' + d.id, JSON.stringify(d)]);
}

export function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
export async function tg(method, body) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    return await r.json();
  } catch { return {}; }
}
export function dealLink(id) {
  const bot = (process.env.BOT_USERNAME || '').replace(/^@/, '');
  if (!bot) return '';
  const app = process.env.APP_SHORT_NAME;
  return app ? `https://t.me/${bot}/${app}?startapp=${id}` : `https://t.me/${bot}?startapp=${id}`;
}
export function money(d) {
  const fee = Math.round(d.priceTon * FEE_RATE * 10000) / 10000;
  return { fee, sellerGets: Math.round((d.priceTon - fee) * 10000) / 10000 };
}
export function who(u) {
  if (!u) return '—';
  return `${esc(u.name || '')}${u.username ? ' (@' + esc(u.username) + ')' : ''}`;
}
// Message to a deal party (works only if they have started the bot)
export async function tellUser(userId, text, d) {
  if (!userId) return;
  const link = d && dealLink(d.id);
  await tg('sendMessage', {
    chat_id: userId, text, parse_mode: 'HTML', disable_web_page_preview: true,
    ...(link ? { reply_markup: { inline_keyboard: [[{ text: 'Open deal', url: link }]] } } : {})
  });
}
export function adminKeyboard(d) {
  const rows = [];
  if (['paid', 'item_sent', 'disputed'].includes(d.status)) rows.push([{ text: '📦 Item received', callback_data: `dl:recv:${d.id}` }]);
  if (['item_received', 'disputed'].includes(d.status)) rows.push([{ text: '🏁 Complete (item to buyer + TON to seller)', callback_data: `dl:done:${d.id}` }]);
  if (['paid', 'item_sent', 'item_received', 'disputed'].includes(d.status)) rows.push([{ text: '↩️ Refund buyer', callback_data: `dl:refund:${d.id}` }]);
  return rows.length ? { inline_keyboard: rows } : undefined;
}
export function adminText(d, headline) {
  const m = money(d);
  const item = d.type === 'nft'
    ? `TON NFT: <code>${esc(d.itemRef)}</code>`
    : `Telegram Gift: ${esc(d.itemRef)}`;
  return `${headline}\n\n` +
    `🆔 <b>${esc(d.id)}</b> — ${esc(d.title)}\n` +
    `${item}\n` +
    `💎 Price: <b>${d.priceTon} TON</b> · fee ${m.fee} · seller gets <b>${m.sellerGets} TON</b>\n` +
    `🧑‍💼 Seller: ${who(d.seller)}\n` +
    `👛 Seller payout wallet: <code>${esc(d.sellerWallet || '—')}</code>\n` +
    `🛍 Buyer: ${who(d.buyer)}\n` +
    `👛 Buyer wallet: <code>${esc(d.buyerWallet || '—')}</code>\n` +
    (d.payTx ? `🔗 <a href="https://tonviewer.com/transaction/${encodeURIComponent(d.payTx)}">Payment tx</a>\n` : '') +
    `📍 Status: <b>${esc(d.status)}</b>`;
}
export async function tellAdmin(d, headline) {
  await tg('sendMessage', {
    chat_id: process.env.OWNER_CHAT_ID, text: adminText(d, headline), parse_mode: 'HTML',
    disable_web_page_preview: true, reply_markup: adminKeyboard(d)
  });
}

// Telegram Mini App initData check, so nobody can pretend to be someone else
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
    return u ? { id: u.id, name: [u.first_name, u.last_name].filter(Boolean).join(' '), username: u.username || '', photo_url: u.photo_url || '' } : null;
  } catch { return null; }
}

// "EQ.../UQ..." -> "0:abcd..." (to compare with NFT owner addresses)
function toRaw(addr) {
  try {
    if (/^-?\d+:[0-9a-fA-F]{64}$/.test(addr)) return addr.toLowerCase();
    const b = Buffer.from(addr.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (b.length !== 36) return '';
    const wc = b[1] === 0xff ? -1 : b[1];
    return `${wc}:${b.subarray(2, 34).toString('hex')}`;
  } catch { return ''; }
}
function nftAddressFrom(ref) {
  const m = String(ref || '').match(/([EU]Q[A-Za-z0-9_-]{46})|(-?\d:[0-9a-fA-F]{64})/);
  return m ? m[0] : '';
}
const tcHeaders = () => (process.env.TONCENTER_API_KEY ? { 'X-API-Key': process.env.TONCENTER_API_KEY } : {});

async function findPayment(code) {
  const r = await fetch(`https://toncenter.com/api/v3/transactions?account=${ESCROW_WALLET}&limit=100&sort=desc`, { headers: tcHeaders() });
  if (!r.ok) return null;
  const j = await r.json();
  for (const tx of j.transactions || []) {
    const msg = tx.in_msg;
    const c = msg?.message_content?.decoded?.comment ?? msg?.message_content?.decoded?.text;
    if (c && c.trim() === code) {
      return { hash: tx.hash, ton: Number(BigInt(msg.value || '0')) / 1e9, from: (j.address_book && j.address_book[msg.source]?.user_friendly) || msg.source };
    }
  }
  return null;
}
async function nftOwnedByEscrow(ref) {
  const a = nftAddressFrom(ref);
  if (!a) return false;
  const r = await fetch(`https://toncenter.com/api/v3/nft/items?address=${encodeURIComponent(a)}&limit=1`, { headers: tcHeaders() });
  if (!r.ok) return false;
  const j = await r.json();
  const owner = j.nft_items?.[0]?.owner_address;
  return !!owner && toRaw(owner) === toRaw(ESCROW_WALLET);
}


const adminUser = () => (process.env.ADMIN_USERNAME || '').trim().replace(/^@/, '');
const norm = (x) => String(x || '').trim().replace(/^@/, '').toLowerCase();

// Telegram gift link -> slug, e.g. "t.me/nft/TimelessBook-56858" -> "TimelessBook-56858"
function giftSlugFrom(ref) {
  const s = String(ref || '').trim();
  const m = s.match(/nft\/([A-Za-z0-9_]+-\d+)/) || s.match(/^([A-Za-z0-9_]+-\d+)$/);
  return m ? m[1] : '';
}
// Reads the public gift page on t.me and returns its current owner { name, username }, or null if hidden/unknown
async function giftOwner(slug) {
  if (!slug) return null;
  try {
    const r = await fetch('https://t.me/nft/' + encodeURIComponent(slug), { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) return null;
    const html = await r.text();
    const row = html.match(/<th>\s*Owner\s*<\/th>\s*<td>([\s\S]*?)<\/td>/i);
    if (!row) return null;
    const uname = (row[1].match(/href="https?:\/\/t\.me\/([A-Za-z0-9_]{4,})"/) || [])[1] || '';
    const name = row[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    return { name, username: uname };
  } catch { return null; }
}
async function nftOwner(ref) {
  const a = nftAddressFrom(ref);
  if (!a) return '';
  try {
    const r = await fetch(`https://toncenter.com/api/v3/nft/items?address=${encodeURIComponent(a)}&limit=1`, { headers: tcHeaders() });
    if (!r.ok) return '';
    const j = await r.json();
    return j.nft_items?.[0]?.owner_address || '';
  } catch { return ''; }
}
// Did the item reach MRKT? NFT: owner is the escrow wallet. Gift: owner's username is ADMIN_USERNAME.
async function itemAtEscrow(d) {
  if (d.type === 'nft') return nftOwnedByEscrow(d.itemRef).catch(() => false);
  const adm = norm(adminUser());
  if (!adm) return false;
  const o = await giftOwner(giftSlugFrom(d.itemRef));
  return !!o && norm(o.username) === adm;
}
async function markReceived(d) {
  d.status = 'item_received'; d.itemAutoChecked = true;
  await saveDeal(d);
  await tellAdmin(d, d.type === 'nft'
    ? '📦 <b>Escrow: NFT arrived in your wallet</b> (checked on chain). The buyer already paid — send the NFT to the buyer and pay the seller, then tap Complete.'
    : '📦 <b>Escrow: gift arrived in your Telegram</b> (checked automatically). The buyer already paid — send the gift to the buyer and pay the seller, then tap Complete.');
  await tellUser(d.buyer?.id, `📦 The item for deal <b>${d.id}</b> reached MRKT. It will be delivered to you shortly.`, d);
  await tellUser(d.seller?.id, `📦 MRKT received your item for deal <b>${d.id}</b>. Your payout is on the way.`, d);
}

function newId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.randomBytes(6);
  return 'DEAL-' + Array.from(b, n => chars[n % chars.length]).join('');
}
function role(d, uid) {
  if (d.seller?.id === uid) return 'seller';
  if (d.buyer?.id === uid) return 'buyer';
  return 'guest';
}
function view(d, uid) {
  const r = role(d, uid);
  const { fee, sellerGets } = money(d);
  const out = {
    id: d.id, type: d.type, title: d.title, itemRef: d.itemRef, priceTon: d.priceTon, fee, sellerGets,
    status: d.status, createdAt: d.createdAt, updatedAt: d.updatedAt,
    seller: d.seller ? { id: d.seller.id, name: d.seller.name, username: d.seller.username, photo_url: d.seller.photo_url || '' } : null,
    buyer: d.buyer ? { id: d.buyer.id, name: d.buyer.name, username: d.buyer.username, photo_url: d.buyer.photo_url || '' } : null,
    payTx: d.payTx || '', paidTon: d.paidTon || 0, paidAt: d.paidAt || 0,
    buyerWallet: d.buyerWallet || '',
    creatorRole: d.creatorRole, myRole: r, link: dealLink(d.id),
    escrowWallet: ESCROW_WALLET, adminUsername: adminUser(),
    nftAddress: d.type === 'nft' ? nftAddressFrom(d.itemRef) : '', giftSlug: d.type === 'gift' ? giftSlugFrom(d.itemRef) : ''
  };
  if (r === 'seller') out.sellerWallet = d.sellerWallet;
  return out;
}
const PAID_STATES = ['paid', 'item_sent', 'item_received', 'completed', 'disputed', 'refunded'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.BOT_TOKEN || !process.env.OWNER_CHAT_ID) return res.status(500).json({ error: 'BOT_TOKEN / OWNER_CHAT_ID not set' });
  if (!DB_URL || !DB_TOKEN) return res.status(500).json({ error: 'Database not connected' });

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  const me = verifyInitData(b.initData);
  if (!me) return res.status(401).json({ error: 'Open MRKT inside Telegram' });

  try {
    const action = b.action;

    if (action === 'create') {
      const type = b.type === 'gift' ? 'gift' : 'nft';
      const myRole = b.role === 'buyer' ? 'buyer' : 'seller';
      const price = Math.round(Number(b.priceTon) * 10000) / 10000;
      const itemRef = String(b.itemRef || '').trim().slice(0, 300);
      const title = String(b.title || '').trim().slice(0, 80) || (type === 'nft' ? 'TON NFT' : 'Telegram Gift');
      if (!(price >= 0.1 && price <= 1000000)) return res.status(400).json({ error: 'Price must be 0.1 – 1,000,000 TON' });
      if (!itemRef) return res.status(400).json({ error: 'Add the item link or address' });
      if (type === 'nft' && !nftAddressFrom(itemRef)) return res.status(400).json({ error: 'Add the NFT address (EQ… / UQ…) or a link that contains it' });
      const sellerWallet = String(b.wallet || '').trim();
      if (myRole === 'seller' && !toRaw(sellerWallet)) return res.status(400).json({ error: 'Connect the wallet you want to be paid to' });
      let id = newId();
      for (let i = 0; i < 5 && (await db(['EXISTS', 'deal:' + id])); i++) id = newId();
      const d = {
        id, type, title, itemRef, priceTon: price, status: 'open', creatorRole: myRole,
        seller: myRole === 'seller' ? me : null, buyer: myRole === 'buyer' ? me : null,
        sellerWallet: myRole === 'seller' ? sellerWallet : '', buyerWallet: '',
        createdAt: Date.now()
      };
      await saveDeal(d);
      await db(['LPUSH', 'user:' + me.id + ':deals', id]);
      return res.status(200).json({ deal: view(d, me.id) });
    }

    if (action === 'mine') {
      const ids = (await db(['LRANGE', 'user:' + me.id + ':deals', '0', '49'])) || [];
      const uniq = [...new Set(ids)];
      const list = [];
      for (const id of uniq) { const d = await getDeal(id); if (d) list.push(view(d, me.id)); }
      return res.status(200).json({ deals: list });
    }

    const id = String(b.id || '').trim().toUpperCase();
    if (!/^DEAL-[A-Z0-9]{6}$/.test(id)) return res.status(400).json({ error: 'Wrong Deal ID' });
    const d = await getDeal(id);
    if (!d) return res.status(404).json({ error: 'Deal not found' });
    const r = role(d, me.id);

    if (action === 'get') {
      if (r === 'guest' && d.status !== 'open') return res.status(403).json({ error: 'This deal already has both sides' });
      if (r !== 'guest' && ['paid', 'item_sent'].includes(d.status) && (await itemAtEscrow(d))) await markReceived(d);
      return res.status(200).json({ deal: view(d, me.id) });
    }

    if (action === 'accept') {
      if (d.status !== 'open') return res.status(409).json({ error: 'This deal is no longer open' });
      if (r !== 'guest') return res.status(400).json({ error: 'You created this deal. Send the link to the other side.' });
      if (d.creatorRole === 'buyer') {
        const w = String(b.wallet || '').trim();
        if (!toRaw(w)) return res.status(400).json({ error: 'Connect the wallet you want to be paid to' });
        d.seller = me; d.sellerWallet = w;
      } else {
        d.buyer = me;
      }
      d.status = 'accepted';
      await saveDeal(d);
      await db(['LPUSH', 'user:' + me.id + ':deals', id]);
      const other = d.creatorRole === 'seller' ? d.seller : d.buyer;
      await tellUser(other?.id, `🤝 <b>${esc(me.name)}</b> accepted deal <b>${id}</b> (${esc(d.title)}).`, d);
      return res.status(200).json({ deal: view(d, me.id) });
    }

    if (r === 'guest') return res.status(403).json({ error: 'Not your deal' });

    if (action === 'checkPay') {
      if (d.status !== 'accepted') return res.status(200).json({ deal: view(d, me.id) });
      const p = await findPayment(id);
      if (p) {
        if (p.ton + 0.000001 >= d.priceTon) {
          d.status = 'paid'; d.payTx = p.hash; d.buyerWallet = p.from; d.paidTon = p.ton; d.paidAt = Date.now();
          await saveDeal(d);
          await tellAdmin(d, '💰 <b>Escrow: buyer paid on chain</b> — TON is in your wallet. The seller now sends the item to MRKT.');
          await tellUser(d.seller?.id, `💰 The buyer paid for deal <b>${id}</b> and MRKT is holding the TON. Open the deal and send the item to MRKT now.`, d);
          await tellUser(d.buyer?.id, `✅ Payment confirmed for deal <b>${id}</b>. MRKT holds it while the seller sends the item.`, d);
        } else if (!d.underpaidNotified) {
          d.underpaidNotified = true; await saveDeal(d);
          await tellAdmin(d, `⚠️ <b>Escrow: underpaid</b> — got ${p.ton} TON, expected ${d.priceTon} TON.`);
        }
      }
      return res.status(200).json({ deal: view(d, me.id) });
    }

    // Seller: is the deal's item really in my wallet / Telegram account?
    if (action === 'checkItem') {
      if (r !== 'seller') return res.status(403).json({ error: 'Only the seller can do this' });
      if (d.type === 'nft') {
        const owner = await nftOwner(d.itemRef);
        if (!owner) return res.status(200).json({ owned: 'unknown', deal: view(d, me.id) });
        if (toRaw(owner) === toRaw(ESCROW_WALLET)) return res.status(200).json({ owned: 'escrow', deal: view(d, me.id) });
        const w = String(b.wallet || '').trim();
        return res.status(200).json({ owned: w && toRaw(owner) === toRaw(w) ? 'yes' : 'no', deal: view(d, me.id) });
      }
      const o = await giftOwner(giftSlugFrom(d.itemRef));
      if (!o) return res.status(200).json({ owned: 'unknown', deal: view(d, me.id) });
      if (adminUser() && norm(o.username) === norm(adminUser())) return res.status(200).json({ owned: 'escrow', deal: view(d, me.id) });
      const mine = (o.username && norm(o.username) === norm(me.username)) || (o.name && norm(o.name) === norm(me.name));
      return res.status(200).json({ owned: mine ? 'yes' : 'no', ownerName: o.name, deal: view(d, me.id) });
    }

    if (action === 'itemSent') {
      if (r !== 'seller') return res.status(403).json({ error: 'Only the seller can do this' });
      if (!['paid', 'item_sent'].includes(d.status)) return res.status(409).json({ error: d.status === 'open' ? 'Wait for the other side to accept the deal first' : d.status === 'accepted' ? "Wait for the buyer to pay first. Don't send the item yet." : 'This step is already done' });
      if (await itemAtEscrow(d)) {
        await markReceived(d);
        return res.status(200).json({ deal: view(d, me.id) });
      }
      if (d.status !== 'item_sent') {
        d.status = 'item_sent';
        await saveDeal(d);
        await tellAdmin(d, d.type === 'nft'
          ? '📤 <b>Escrow: seller says the NFT was sent</b> — not seen on chain yet. Check and tap Item received.'
          : '📤 <b>Escrow: seller says the gift was sent to you</b> — check your Telegram gifts and tap Item received.');
      }
      return res.status(200).json({ deal: view(d, me.id) });
    }

    if (action === 'cancel') {
      if (!['open', 'accepted'].includes(d.status)) return res.status(409).json({ error: 'Paid deals cannot be cancelled. Open a dispute.' });
      d.status = 'cancelled';
      await saveDeal(d);
      const other = r === 'seller' ? d.buyer : d.seller;
      await tellUser(other?.id, `❌ Deal <b>${id}</b> was cancelled by the ${r}.`, d);
      return res.status(200).json({ deal: view(d, me.id) });
    }

    if (action === 'dispute') {
      if (!['paid', 'item_sent', 'item_received'].includes(d.status)) return res.status(409).json({ error: 'A dispute can be opened after payment' });
      d.status = 'disputed'; d.disputeBy = r;
      d.disputeNote = String(b.note || '').slice(0, 500);
      await saveDeal(d);
      await tellAdmin(d, `🚨 <b>Escrow: dispute opened by the ${r}</b>${d.disputeNote ? '\n“' + esc(d.disputeNote) + '”' : ''}`);
      return res.status(200).json({ deal: view(d, me.id) });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    return res.status(500).json({ error: 'Server error, try again' });
  }
}
export { PAID_STATES };
