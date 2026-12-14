// MRKT NFT — Telegram bot webhook (v53): escrow buttons (Item received / Complete / Refund), saves the Telegram Business connection, owner /credit command for My Gifts
// One-time setup after deploy: open https://YOUR-SITE.vercel.app/api/bot?setup=1 in the browser.
import crypto from 'node:crypto';
import { getDeal, saveDeal, tg, tellUser, adminText, adminKeyboard, esc, db, creditGift } from './deal.js';

const secret = () => crypto.createHash('sha256').update('mrkt-hook:' + (process.env.BOT_TOKEN || '')).digest('hex').slice(0, 48);

export default async function handler(req, res) {
  if (!process.env.BOT_TOKEN || !process.env.OWNER_CHAT_ID) return res.status(500).send('BOT_TOKEN / OWNER_CHAT_ID not set');

  // Setup: points the bot's webhook at this site (the secret is made from your bot token, nothing to copy)
  if (req.method === 'GET') {
    if (req.query?.setup !== '1') return res.status(200).send('MRKT bot is running');
    const url = `https://${req.headers.host}/api/bot`;
    const r = await tg('setWebhook', { url, secret_token: secret(), allowed_updates: ['message', 'callback_query', 'business_connection'] });
    return res.status(200).send(r.ok ? 'Webhook set ✅ ' + url : 'Webhook failed: ' + (r.description || 'unknown'));
  }

  if (req.headers['x-telegram-bot-api-secret-token'] !== secret()) return res.status(401).send('no');
  let u = req.body;
  if (typeof u === 'string') { try { u = JSON.parse(u); } catch { u = {}; } }
  const owner = String(process.env.OWNER_CHAT_ID);

  try {
    // Telegram Business: the MRKT account connected this bot (Settings → Telegram Business → Chatbots)
    const bc = u?.business_connection;
    if (bc) {
      if (bc.is_enabled) await db(['SET', 'bizconn', bc.id]); else await db(['DEL', 'bizconn']);
      await tg('sendMessage', { chat_id: owner, text: bc.is_enabled ? '✅ Business account connected. Gifts sent to it are now added to My Gifts automatically.' + (bc.rights?.can_view_gifts_and_stars ? '' : '\n⚠️ Turn on the "Gifts and Stars" permission for the bot, or gifts cannot be read.') : '⚠️ Business account disconnected. Use /credit to add gifts by hand.' });
      return res.status(200).send('ok');
    }

    // Owner: /credit <user id> <gift link> puts a gift you received into that user's Unlisted
    const txt = u?.message?.text || '';
    if (txt.startsWith('/credit') && String(u.message.from?.id) === owner) {
      const [, uid, link] = txt.trim().split(/\s+/);
      const r = uid && link ? await creditGift(uid, link) : { error: 'bad' };
      const msg = r.gift ? `✅ ${r.gift.name} #${r.gift.num} added to Unlisted for user ${uid}`
        : r.error === 'taken' ? '⚠️ This gift is already in another user\'s My Gifts'
        : 'Use: /credit <user id> t.me/nft/GiftName-123';
      await tg('sendMessage', { chat_id: owner, text: msg });
      if (r.gift) await tg('sendMessage', { chat_id: uid, parse_mode: 'HTML', text: `🎁 <b>${esc(r.gift.name)} #${esc(r.gift.num)}</b> was added to your My Gifts (Unlisted).` });
      return res.status(200).send('ok');
    }

    // /start: button that opens the Mini App
    if (u?.message?.text?.startsWith('/start')) {
      const site = `https://${req.headers.host}`;
      await tg('sendMessage', {
        chat_id: u.message.chat.id,
        text: 'Welcome to MRKT NFT 👋\nBuy gifts, Stars, Premium and trade safely with escrow.',
        reply_markup: { inline_keyboard: [[{ text: 'Open MRKT', web_app: { url: site } }]] }
      });
      return res.status(200).send('ok');
    }

    const q = u?.callback_query;
    if (q && String(q.data || '').startsWith('dl:')) {
      if (String(q.from?.id) !== owner) { await tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Not allowed' }); return res.status(200).send('ok'); }
      const [, act, id] = q.data.split(':');
      const d = await getDeal(id);
      if (!d) { await tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Deal not found' }); return res.status(200).send('ok'); }
      let note = '';
      if (act === 'recv' && ['paid', 'item_sent', 'disputed'].includes(d.status)) {
        d.status = 'item_received'; note = 'Item received';
        await tellUser(d.buyer?.id, `📦 The seller's item for deal <b>${id}</b> reached MRKT. It will be delivered to you soon.`, d);
        await tellUser(d.seller?.id, `📦 MRKT received your item for deal <b>${id}</b>. Your payout is on the way.`, d);
      } else if (act === 'done' && ['item_received', 'disputed'].includes(d.status)) {
        d.status = 'completed'; d.completedAt = Date.now(); note = 'Completed';
        await tellUser(d.buyer?.id, `🏁 Deal <b>${id}</b> is complete. The item was sent to you. Thanks for using MRKT!`, d);
        await tellUser(d.seller?.id, `🏁 Deal <b>${id}</b> is complete. Your TON was sent to your wallet.`, d);
      } else if (act === 'refund' && ['paid', 'item_sent', 'item_received', 'disputed'].includes(d.status)) {
        d.status = 'refunded'; note = 'Marked refunded';
        await tellUser(d.buyer?.id, `↩️ Deal <b>${id}</b> was refunded. Your TON was sent back to your wallet.`, d);
        await tellUser(d.seller?.id, `↩️ Deal <b>${id}</b> was cancelled and the buyer was refunded.`, d);
      } else {
        await tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Already ' + d.status });
        return res.status(200).send('ok');
      }
      await saveDeal(d);
      await tg('answerCallbackQuery', { callback_query_id: q.id, text: note });
      await tg('editMessageText', {
        chat_id: q.message.chat.id, message_id: q.message.message_id,
        text: adminText(d, `✏️ <b>${esc(note)}</b>`), parse_mode: 'HTML', disable_web_page_preview: true,
        reply_markup: adminKeyboard(d)
      });
    }
  } catch (_) {}
  return res.status(200).send('ok');
}
