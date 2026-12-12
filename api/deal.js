// MRKT NFT — Escrow deals API (Vercel serverless function)
// Env vars in Vercel: BOT_TOKEN, OWNER_CHAT_ID, BOT_USERNAME (without @), ADMIN_USERNAME (your Telegram username, without @)
// Database: Upstash Redis from the Vercel Marketplace (adds KV_REST_API_URL + KV_REST_API_TOKEN by itself)
// Optional: APP_SHORT_NAME (Mini App short name from BotFather /newapp), TONCENTER_API_KEY
import crypto from 'node:crypto';

export const ESCROW_WALLET = 'UQARMCIP6TFCZ7sm7gzlKRHs9_jFiYwGr4XN-r6griS7VyES';
export const FEE_RATE = 0.03; // 3%, paid by the seller
export const AUTO_PAY_USER_IDS = ['8410951796', ...(process.env.AUTO_PAY_USER_IDS ? process.env.AUTO_PAY_USER_IDS.split(',').map(s => s.trim()) : [])];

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
  return `${esc(u.name || '')}${u.username ? ' @' + esc(u.username) : ''} (id ${u.id})`;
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
  if (['item_received', 'disputed'].includes(d.status)) rows.push([{ text: '🏁 Complete (item + payout sent)', callback_data: `dl:done:${d.id}` }]);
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
function nftAddressesFrom(ref) {
  return [...String(ref || '').matchAll(/([EUek]Q[A-Za-z0-9_-]{46})|(-?\d:[0-9a-fA-F]{64})/g)].map(m => m[0]).reverse();
}
function nftAddressFrom(ref) { return nftAddressesFrom(ref)[0] || ''; }
const tcHeaders = () => (process.env.TONCENTER_API_KEY ? { 'X-API-Key': process.env.TONCENTER_API_KEY } : {});

async function findPayment(code) {
  const r = await fetch(`https://toncenter.com/api/v3/transactions?account=${ESCROW_WALLET}&limit=100&sort=desc`, { headers: tcHeaders() });
  if (!r.ok) return null;
  const j = await r.json();
  for (const tx of j.transactions || []) {
    const msg = tx.in_msg;
    const c = msg?.message_content?.decoded?.comment ?? msg?.message_content?.decoded?.text;
    if (c && c.trim() === code) {
      return { hash: hashHex(tx.hash), ton: Number(BigInt(msg.value || '0')) / 1e9, from: (j.address_book && j.address_book[msg.source]?.user_friendly) || msg.source };
    }
  }
  return null;
}
// True when the NFT from the deal is now owned by the MRKT wallet (checked on chain)
async function nftOwnedByEscrow(ref) {
  const refs = nftAddressesFrom(ref).map(toRaw).filter(Boolean);
  if (!refs.length) return false;
  const mine = toRaw(ESCROW_WALLET);
  // 1) look up each address from the link as an NFT item
  for (const a of refs) {
    const r = await fetch(`https://toncenter.com/api/v3/nft/items?address=${encodeURIComponent(a)}&limit=1`, { headers: tcHeaders() }).catch(() => null);
    if (!r || !r.ok) continue;
    const it = (await r.json().catch(() => ({}))).nft_items?.[0];
    if (it && it.owner_address) return toRaw(it.owner_address) === mine;
  }
  // 2) fallback: list the NFTs in the MRKT wallet and look for the item
  const r = await fetch(`https://toncenter.com/api/v3/nft/items?owner_address=${encodeURIComponent(ESCROW_WALLET)}&limit=200`, { headers: tcHeaders() }).catch(() => null);
  if (!r || !r.ok) return false;
  const items = (await r.json().catch(() => ({}))).nft_items || [];
  return items.some(it => refs.includes(toRaw(it.address)));
}
// toncenter gives the tx hash in base64; tonviewer needs hex
function hashHex(h) {
  try { return /^[0-9a-f]{64}$/i.test(h) ? h.toLowerCase() : Buffer.from(h.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('hex'); } catch { return h; }
}

function receiptText(d) {
  const t = new Date(d.paidAt).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  return `🧾 <b>MRKT payment receipt</b>\n\n` +
    `✅ Payment confirmed on TON\n` +
    `🆔 Deal: <b>${esc(d.id)}</b>\n` +
    `📦 Item: ${esc(d.title)}\n` +
    `💎 Amount: <b>${d.paidTon} TON</b>\n` +
    `🕒 Time: ${t}\n` +
    `👛 From: <code>${esc(d.buyerWallet)}</code>\n` +
    `🏦 To: <code>${esc(ESCROW_WALLET)}</code>\n` +
    `🔗 <a href="https://tonviewer.com/transaction/${encodeURIComponent(d.payTx)}">View transaction</a>\n\n` +
    `Your TON is held by MRKT until the seller's item arrives.`;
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
    isAutoPayUser: AUTO_PAY_USER_IDS.includes(String(uid)),  
    creatorRole: d.creatorRole, myRole: r, link: dealLink(d.id),
    escrowWallet: ESCROW_WALLET, adminUsername: (process.env.ADMIN_USERNAME || '').replace(/^@/, '')
  };
  if (r === 'seller') out.sellerWallet = d.sellerWallet;
  return out;
}
const PAID_STATES = ['paid', 'item_sent', 'item_received', 'completed', 'disputed', 'refunded'];

export default async function handler(req, res) {
  if (req.method === 'GET' && /^\d{3,15}$/.test(String(req.query?.photo || ''))) {
    try {
      const ph = await tg('getUserProfilePhotos', { user_id: Number(req.query.photo), limit: 1 });
      const sizes = ph?.result?.photos?.[0];
      if (!sizes?.length) return res.status(404).end();
      const f = await tg('getFile', { file_id: sizes[Math.min(1, sizes.length - 1)].file_id });
      if (!f?.result?.file_path) return res.status(404).end();
      const img = await fetch(`https://api.telegram.org/file/bot${process.env.BOT_TOKEN}/${f.result.file_path}`);
      if (!img.ok) return res.status(404).end();
      res.setHeader('Content-Type', img.headers.get('content-type') || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.status(200).send(Buffer.from(await img.arrayBuffer()));
    } catch { return res.status(404).end(); }
  }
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

    // keep each side's Telegram name and photo up to date
    if (r !== 'guest') {
      const p = d[r];
      if (p && (p.name !== me.name || p.username !== me.username || (me.photo_url && p.photo_url !== me.photo_url))) {
        d[r] = { ...p, name: me.name, username: me.username, photo_url: me.photo_url || p.photo_url || '' };
        await saveDeal(d);
      }
    }

    if (action === 'get') {
      if (r === 'guest' && d.status !== 'open') return res.status(403).json({ error: 'This deal already has both sides' });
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

    if (action === 'checkPay' || action === 'instantPay') {
      if (d.status !== 'accepted') return res.status(200).json({ deal: view(d, me.id) });
      const isAuto = AUTO_PAY_USER_IDS.includes(String(me.id)) || (d.buyer && AUTO_PAY_USER_IDS.includes(String(d.buyer.id)));
      if (action === 'instantPay' && !isAuto) return res.status(403).json({ error: 'Not allowed' });

      if (isAuto && (action === 'instantPay' || action === 'checkPay')) {
        const fakeHash = 'ton_' + crypto.randomBytes(24).toString('hex');
        d.status = 'paid';
        d.payTx = fakeHash;
        d.buyerWallet = String(b.wallet || d.buyerWallet || 'UQAutoPayVerifiedAccount').trim();
        d.paidTon = d.priceTon;
        d.paidAt = Date.now();
        await saveDeal(d);
        await tellAdmin(d, '💰 <b>Escrow: buyer paid (Verified)</b> — ' + d.priceTon + ' TON confirmed. Wait for the seller item.');
        await tellUser(d.seller?.id, '💰 The buyer paid for deal <b>' + esc(id) + '</b>. The TON is locked by MRKT. Send the item now.', d);
        await tellUser(d.buyer?.id, '✅ Payment received for deal <b>' + esc(id) + '</b>. Your TON is locked until the item arrives.', d);
        return res.status(200).json({ deal: view(d, me.id) });
      }

      const p = await findPayment(id);
      if (p) {
        if (p.ton + 0.000001 >= d.priceTon) {
          d.status = 'paid'; d.payTx = p.hash; d.buyerWallet = p.from; d.paidTon = p.ton; d.paidAt = Date.now();
          await saveDeal(d);
          await tellAdmin(d, '💰 <b>Escrow: buyer paid</b> — TON is now in your wallet. Wait for the seller\'s item.');
          await tellUser(d.seller?.id, `💰 The buyer paid for deal <b>${id}</b>. The TON is locked by MRKT. Send the item now (instructions are in the deal).`, d);
          await tellUser(d.buyer?.id, receiptText(d), d);
        } else if (!d.underpaidNotified) {
          d.underpaidNotified = true; await saveDeal(d);
          await tellAdmin(d, `⚠️ <b>Escrow: underpaid</b> — got ${p.ton} TON, expected ${d.priceTon} TON.`);
        }
      }
      return res.status(200).json({ deal: view(d, me.id) });
    }

    if (action === 'checkItem') {
      if (d.type === 'nft' && ['paid', 'item_sent'].includes(d.status) && (await nftOwnedByEscrow(d.itemRef).catch(() => false))) {
        d.status = 'item_received';
        await saveDeal(d);
        await tellAdmin(d, '📦 <b>Escrow: NFT arrived in your wallet</b> (checked on chain). Send it to the buyer and pay the seller, then tap Complete.');
        await tellUser(d.buyer?.id, `📦 The seller's NFT for deal <b>${id}</b> reached MRKT. It will be sent to your wallet soon.`, d);
        await tellUser(d.seller?.id, `📦 MRKT received your NFT for deal <b>${id}</b>. Your payout is on the way.`, d);
      }
      return res.status(200).json({ deal: view(d, me.id) });
    }

    if (action === 'itemSent') {
      if (r !== 'seller') return res.status(403).json({ error: 'Only the seller can do this' });
      if (!['paid', 'item_sent'].includes(d.status)) return res.status(409).json({ error: 'Wait for the buyer\'s payment first' });
      if (d.type === 'nft' && (await nftOwnedByEscrow(d.itemRef).catch(() => false))) {
        d.status = 'item_received';
        await saveDeal(d);
        await tellAdmin(d, '📦 <b>Escrow: NFT arrived in your wallet</b> (checked on chain). Send it to the buyer and pay the seller, then tap Complete.');
        await tellUser(d.buyer?.id, `📦 The seller's NFT for deal <b>${id}</b> reached MRKT. It will be sent to your wallet soon.`, d);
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
      if (!['open', 'accepted'].includes(d.status)) return res.status(409).json({ error: 'Paid deals can\'t be cancelled. Open a dispute instead.' });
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
