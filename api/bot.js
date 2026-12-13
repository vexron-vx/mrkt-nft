// MRKT NFT — Telegram bot webhook: your buttons for escrow deals (Item received / Complete / Refund)
// One-time setup after deploy: open https://YOUR-SITE.vercel.app/api/bot?setup=1 in the browser.
import crypto from 'node:crypto';
import { getDeal, saveDeal, tg, tellUser, adminText, adminKeyboard, esc } from './deal.js';

const secret = () => crypto.createHash('sha256').update('mrkt-hook:' + (process.env.BOT_TOKEN || '')).digest('hex').slice(0, 48);

export default async function handler(req, res) {
  if (!process.env.BOT_TOKEN || !process.env.OWNER_CHAT_ID) return res.status(500).send('BOT_TOKEN / OWNER_CHAT_ID not set');

  // Setup: points the bot's webhook at this site (the secret is made from your bot token, nothing to copy)
  if (req.method === 'GET') {
    if (req.query?.setup !== '1') return res.status(200).send('MRKT bot is running');
    const url = `https://${req.headers.host}/api/bot`;
    const r = await tg('setWebhook', { url, secret_token: secret(), allowed_updates: ['message', 'callback_query'] });
    return res.status(200).send(r.ok ? 'Webhook set ✅ ' + url : 'Webhook failed: ' + (r.description || 'unknown'));
  }

  if (req.headers['x-telegram-bot-api-secret-token'] !== secret()) return res.status(401).send('no');
  let u = req.body;
  if (typeof u === 'string') { try { u = JSON.parse(u); } catch { u = {}; } }
  const owner = String(process.env.OWNER_CHAT_ID);

  try {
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
      if (act === 'recv' && ['accepted', 'item_sent', 'paid', 'disputed'].includes(d.status)) {
        d.status = 'item_received'; note = 'Item received';
        await tellUser(d.buyer?.id, `📦 The seller's item for deal <b>${id}</b> is securely held by MRKT Escrow. Please proceed to pay <b>${d.priceTon} TON</b> in the Mini App.`, d);
        await tellUser(d.seller?.id, `📦 MRKT Escrow confirmed receipt of your item for deal <b>${id}</b>. Buyer has been asked to pay.`, d);
      } else if (act === 'done' && ['paid', 'item_received', 'disputed'].includes(d.status)) {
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
