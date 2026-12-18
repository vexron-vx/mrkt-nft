// MRKT NFT — Crash game API (v71: in-memory cache of the current round/history/online = far fewer database calls on the free plan; v70: shared cached GET for round/bets/online + cached crash news, light 'me' ping; v62: min bet 0.01 TON; v61: longer parked requests + faster crash answer; v60: instant crash news via short wait, real online count; v59: max 127x) (Vercel serverless function), file: api/crash.js
// Uses the same env vars as api/deal.js: BOT_TOKEN, OWNER_CHAT_ID, KV_REST_API_URL, KV_REST_API_TOKEN (Upstash)
// Optional: CRASH_MAX_BET (TON, default 10), CRASH_MIN_BET (TON, default 0.01), TONCENTER_API_KEY
//
// Anti-cheat design:
//  - The crash point is made ONLY on the server from a 256-bit random secret (crypto.randomBytes).
//    The browser never gets the secret or the crash time until the round has crashed.
//  - Before betting closes, everyone sees sha256(secret). After the crash the secret is shown,
//    so anyone can check the round was fixed in advance and never changed after bets came in.
//  - Cash-out uses the SERVER clock, not the phone's clock, so a modified app can't cash out late.
//  - Balance changes use atomic Redis INCRBY/DECRBY and one-time locks (no double cash-out / double deposit).
import crypto from 'node:crypto';
import { db, tg, ESCROW_WALLET } from './deal.js';

export const config = { maxDuration: 15 }; // parked requests wait up to 8s

const BET_MS = 7000;          // betting window
const PAUSE_MS = 3500;        // pause after a crash before the next round
const GROWTH = 0.00006;       // multiplier = e^(GROWTH * ms)  -> 2x ≈ 11.5s, 10x ≈ 38s
const MAX_CRASH = 127;          // the plane never goes above 127x
const NANO = 1e9;
const ONLINE_MS = 70000; // phones ping every ~30s
const MIN_BET = Number(process.env.CRASH_MIN_BET || 0.01);
const MAX_BET = Number(process.env.CRASH_MAX_BET || 10);

const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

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
    return u ? { id: u.id, name: [u.first_name, u.last_name].filter(Boolean).join(' ') || u.username || 'Player', username: u.username || '', photo_url: u.photo_url || '' } : null;
  } catch { return null; }
}

// Crash point from the secret (same formula anyone can re-run to verify a round)
export function crashFromSeed(seed) {
  const h = crypto.createHmac('sha256', seed).update('MRKT-crash').digest('hex');
  if (parseInt(h.slice(0, 8), 16) % 33 === 0) return 1.0; // ~3% instant crash = house edge
  const e = 2 ** 52;
  const r = parseInt(h.slice(0, 13), 16);
  const x = Math.floor((100 * e - r) / (e - r)) / 100;
  return Math.min(MAX_CRASH, Math.max(1, x));
}
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const multAt = (ms) => Math.floor(Math.exp(GROWTH * Math.max(0, ms)) * 100) / 100;
const msFor = (m) => Math.log(m) / GROWTH;
const toNano = (ton) => Math.round(ton * NANO);
const fromNano = (n) => Number(n || 0) / NANO;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// v71: a round never changes during its life (until crashAt + PAUSE_MS), so each server copy keeps it in memory
// and only asks the database again when it has ended. Same answers, far fewer database calls.
let RC = null;
async function getRound() {
  if (RC && Date.now() < RC.crashAt + PAUSE_MS) return RC;
  const s = await db(['GET', 'crash:cur']);
  RC = s ? JSON.parse(s) : null;
  return RC;
}
let HC = { id: -1, v: [] };
async function histFor(r) {
  if (HC.id === r.id) return HC.v; // history only changes when a new round starts
  const v = ((await db(['LRANGE', 'crash:hist', 0, 19])) || []).map(x => JSON.parse(x));
  HC = { id: r.id, v };
  return v;
}
let OC = { t: 0, n: 0 };
async function onlineCount(at) {
  if (at - OC.t < 15000) return OC.n; // count refreshed every 15s
  await db(['ZREMRANGEBYSCORE', 'crash:online', 0, at - ONLINE_MS]);
  OC = { t: at, n: Number(await db(['ZCARD', 'crash:online'])) || 0 };
  return OC.n;
}

// Pay one bet once (manual cash-out or auto cash-out). Returns the multiplier paid or 0.
async function payBet(roundId, uid, bet, mult) {
  const ok = await db(['SET', `crash:paid:${roundId}:${uid}`, '1', 'NX', 'EX', 86400]);
  if (!ok) return 0;
  const win = Math.floor(bet.amount * mult);
  await db(['INCRBY', `crash:bal:${uid}`, win]);
  bet.cashed = mult;
  bet.win = win;
  await db(['HSET', `crash:bets:${roundId}`, String(uid), JSON.stringify(bet)]);
  return mult;
}

// Moves the game forward. Serverless = no loop, so whoever calls first after a round ends starts the next one.
async function advance() {
  for (let tries = 0; tries < 6; tries++) {
    const now = Date.now();
    const cur = await getRound();
    if (cur && now < cur.crashAt + PAUSE_MS) return cur;
    const lock = await db(['SET', 'crash:lock', String(now), 'NX', 'PX', 4000]);
    if (!lock) { await sleep(250); continue; }
    try {
      const again = await getRound();
      if (again && Date.now() < again.crashAt + PAUSE_MS) return again;
      if (again) {
        // settle auto cash-outs of the finished round
        const raw = (await db(['HGETALL', `crash:bets:${again.id}`])) || [];
        for (let i = 0; i < raw.length; i += 2) {
          const bet = JSON.parse(raw[i + 1]);
          if (!bet.cashed && bet.auto && bet.auto <= again.crash) await payBet(again.id, raw[i], bet, bet.auto);
        }
        await db(['LPUSH', 'crash:hist', JSON.stringify({ id: again.id, crash: again.crash, hash: again.hash, seed: again.seed })]);
        await db(['LTRIM', 'crash:hist', 0, 29]);
        await db(['EXPIRE', `crash:bets:${again.id}`, 86400 * 3]);
      }
      const seed = crypto.randomBytes(32).toString('hex');
      const crash = crashFromSeed(seed);
      const betEnd = Date.now() + BET_MS;
      const round = { id: (again?.id || 0) + 1, seed, hash: sha256(seed), crash, betEnd, crashAt: betEnd + Math.ceil(msFor(crash)) };
      await db(['SET', 'crash:cur', JSON.stringify(round)]);
      RC = round;
      return round;
    } finally {
      await db(['DEL', 'crash:lock']);
    }
  }
  const cur = await getRound();
  if (!cur) throw new Error('Game is starting, try again');
  return cur;
}

// What the phone is allowed to see (secret + crash time hidden until the crash)
function publicRound(r, now) {
  const phase = now < r.betEnd ? 'betting' : now < r.crashAt ? 'running' : 'crashed';
  const out = { id: r.id, hash: r.hash, betEnd: r.betEnd, phase, nextAt: r.crashAt + PAUSE_MS };
  if (phase === 'running') out.mult = multAt(now - r.betEnd);
  if (phase === 'crashed') { out.crash = r.crash; out.seed = r.seed; out.crashAt = r.crashAt; out.nextAt = r.crashAt + PAUSE_MS; }
  else delete out.nextAt;
  return out;
}
async function publicBets(r, now) {
  const raw = (await db(['HGETALL', `crash:bets:${r.id}`])) || [];
  const m = now < r.crashAt ? multAt(now - r.betEnd) : r.crash;
  const list = [];
  for (let i = 0; i < raw.length; i += 2) {
    const b = JSON.parse(raw[i + 1]);
    let cashed = b.cashed || 0;
    if (!cashed && b.auto && now >= r.betEnd && b.auto <= m) cashed = b.auto; // auto already reached
    list.push({ uid: Number(raw[i]), name: b.name, photo: b.photo, amount: fromNano(b.amount), auto: b.auto || 0, cashed, win: cashed ? fromNano(Math.floor(b.amount * cashed)) : 0 });
  }
  return list.sort((a, b) => b.amount - a.amount).slice(0, 50);
}
async function balanceOf(uid) { return fromNano(await db(['GET', `crash:bal:${uid}`])); }

async function findPayment(code) {
  const headers = process.env.TONCENTER_API_KEY ? { 'X-API-Key': process.env.TONCENTER_API_KEY } : {};
  const r = await fetch(`https://toncenter.com/api/v3/transactions?account=${ESCROW_WALLET}&limit=100&sort=desc`, { headers });
  if (!r.ok) return null;
  const j = await r.json();
  for (const tx of j.transactions || []) {
    const msg = tx.in_msg;
    const c = msg?.message_content?.decoded?.comment ?? msg?.message_content?.decoded?.text;
    if (c && c.trim() === code && !tx.description?.aborted) return { hash: tx.hash, nano: Number(BigInt(msg.value || '0')) };
  }
  return null;
}


// v70: public, shared answers. Vercel's CDN caches them, so 1000 phones asking the same thing
// cost about one server/database call instead of 1000. No secrets here: the crash point is
// only sent after the crash has happened.
async function handleGet(req, res) {
  if (!DB_URL || !DB_TOKEN) { res.setHeader('Cache-Control', 'no-store'); return res.status(500).json({ error: 'Database not connected' }); }
  const q = req.query || {};
  try {
    let r = await advance();
    if (q.v === 'crash') {
      // Crash news: wait (max 8s) until this round crashes. Once crashed, the answer never changes,
      // so the CDN keeps it and every other phone gets it instantly.
      const id = Number(q.id) || 0;
      let at = Date.now();
      if (r.id === id && at < r.crashAt) {
        await sleep(Math.max(0, Math.min(r.crashAt, at + 8000) - at) + 2);
        at = Date.now();
      }
      const round = publicRound(r, at);
      if (r.id === id && round.phase === 'crashed') res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
      else res.setHeader('Cache-Control', 'no-store');
      return res.json({ now: at, round });
    }
    // Round + bets + history + online, shared by everyone for one second (the phone adds k = current second).
    const at = Date.now();
    const out = { now: at, round: publicRound(r, at) };
    await Promise.all([
      publicBets(r, at).then(v => { out.bets = v; }),
      histFor(r).then(v => { out.hist = v; }),
      onlineCount(at).then(v => { out.online = v; }),
    ]);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=2');
    return res.json(out);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(500).json({ error: e.message || 'Server error' });
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') return handleGet(req, res);
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.BOT_TOKEN) return res.status(500).json({ error: 'BOT_TOKEN not set' });
  if (!DB_URL || !DB_TOKEN) return res.status(500).json({ error: 'Database not connected' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  const me = verifyInitData(b.initData);
  if (!me) return res.status(401).json({ error: 'Open MRKT inside Telegram' });
  const uid = String(me.id);

  try {
    const action = b.action || 'state';
    if (action === 'me') {
      // v70 light ping: online mark + balance + server time (2 database calls)
      const t = Date.now();
      const [, bal] = await Promise.all([db(['ZADD', 'crash:online', t, uid]), balanceOf(uid)]);
      return res.json({ now: Date.now(), balance: bal });
    }
    const r = await advance();
    const now = Date.now();

    if (action === 'state') {
      // While the plane flies, hold the answer until the crash happens (or 1.5s), so phones learn about the crash right away.
      // The crash point itself is never sent before it happens.
      let at = now;
      if (b.wait && now >= r.betEnd && now < r.crashAt) {
        const hold = Math.max(500, Math.min(8000, Number(b.waitMs) || 1500));
        await sleep(Math.max(0, Math.min(r.crashAt, now + hold) - now) + 2);
        at = Date.now();
      }
      const round = publicRound(r, at);
      // The crash answer goes out right away; bets, history and balance follow on the next request.
      if (b.wait && round.phase === 'crashed') return res.json({ now: at, round });
      const out = { now: at, round };
      const jobs = [publicBets(r, at).then(v => { out.bets = v; })];
      if (b.ping) jobs.push((async () => {
        await db(['ZADD', 'crash:online', at, uid]);
        out.online = Math.max(1, await onlineCount(at));
      })());
      if (b.withHist) jobs.push(histFor(r).then(v => { out.hist = v; }));
      if (b.withBal) jobs.push(balanceOf(uid).then(v => { out.balance = v; }));
      await Promise.all(jobs);
      return res.json(out);
    }

    if (action === 'bet') {
      if (now >= r.betEnd) return res.status(400).json({ error: 'Betting is closed, wait for the next round' });
      const amount = Math.floor(Number(b.amount) * 100) / 100;
      if (!(amount >= MIN_BET && amount <= MAX_BET)) return res.status(400).json({ error: `Bet ${MIN_BET} – ${MAX_BET} TON` });
      let auto = Math.floor(Number(b.auto || 0) * 100) / 100;
      if (!(auto >= 1.01)) auto = 0;
      auto = Math.min(auto, MAX_CRASH);
      const nano = toNano(amount);
      const left = await db(['DECRBY', `crash:bal:${uid}`, nano]);
      if (Number(left) < 0) { await db(['INCRBY', `crash:bal:${uid}`, nano]); return res.status(400).json({ error: 'Not enough balance, deposit TON first' }); }
      const bet = { name: me.name, photo: me.photo_url, amount: nano, auto, at: now };
      const added = await db(['HSETNX', `crash:bets:${r.id}`, uid, JSON.stringify(bet)]);
      if (!added) { await db(['INCRBY', `crash:bal:${uid}`, nano]); return res.status(400).json({ error: 'You already bet this round' }); }
      return res.json({ ok: true, balance: fromNano(left) });
    }

    if (action === 'cashout') {
      if (now < r.betEnd) return res.status(400).json({ error: 'Round has not started' });
      if (now >= r.crashAt) return res.status(400).json({ error: 'Too late, it crashed' });
      const s = await db(['HGET', `crash:bets:${r.id}`, uid]);
      if (!s) return res.status(400).json({ error: 'No bet this round' });
      const bet = JSON.parse(s);
      let m = multAt(now - r.betEnd);
      if (bet.auto && bet.auto <= m) m = bet.auto;
      const paid = await payBet(r.id, uid, bet, m);
      if (!paid) return res.status(400).json({ error: 'Already cashed out' });
      return res.json({ ok: true, mult: paid, win: fromNano(Math.floor(bet.amount * paid)), balance: await balanceOf(uid) });
    }

    if (action === 'depositStart') {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const rnd = crypto.randomBytes(8);
      let code = 'CRASH-';
      rnd.forEach(n => { code += chars[n % chars.length]; });
      await db(['SET', `crash:dep:${code}`, uid, 'EX', 86400 * 2]);
      return res.json({ code, wallet: ESCROW_WALLET });
    }

    if (action === 'depositCheck') {
      const code = String(b.code || '');
      const owner = await db(['GET', `crash:dep:${code}`]);
      if (owner !== uid) return res.status(400).json({ error: 'Unknown deposit' });
      const pay = await findPayment(code);
      if (!pay) return res.json({ found: false, balance: await balanceOf(uid) });
      const first = await db(['SET', `crash:tx:${pay.hash}`, uid, 'NX']);
      if (first) {
        await db(['INCRBY', `crash:bal:${uid}`, pay.nano]);
        await db(['DEL', `crash:dep:${code}`]);
      }
      return res.json({ found: true, ton: fromNano(pay.nano), balance: await balanceOf(uid) });
    }

    if (action === 'withdraw') {
      const amount = Math.floor(Number(b.amount) * 100) / 100;
      const wallet = String(b.wallet || '').trim();
      if (!(amount >= 0.5)) return res.status(400).json({ error: 'Minimum withdrawal 0.5 TON' });
      if (!/^[EU]Q[A-Za-z0-9_-]{46}$/.test(wallet)) return res.status(400).json({ error: 'Connect your wallet first' });
      const nano = toNano(amount);
      const left = await db(['DECRBY', `crash:bal:${uid}`, nano]);
      if (Number(left) < 0) { await db(['INCRBY', `crash:bal:${uid}`, nano]); return res.status(400).json({ error: 'Not enough balance' }); }
      const id = 'W' + crypto.randomBytes(4).toString('hex').toUpperCase();
      await db(['SET', `crash:wd:${id}`, JSON.stringify({ uid, name: me.name, username: me.username, amount, wallet, at: now }), 'EX', 86400 * 30]);
      if (process.env.OWNER_CHAT_ID) {
        await tg('sendMessage', {
          chat_id: process.env.OWNER_CHAT_ID, parse_mode: 'HTML',
          text: `💸 <b>Crash withdrawal ${id}</b>\nUser: ${me.name}${me.username ? ' @' + me.username : ''} (<code>${uid}</code>)\nAmount: <b>${amount} TON</b>\nWallet: <code>${wallet}</code>\n\nSend it manually from the MRKT wallet.`
        }).catch(() => {});
      }
      return res.json({ ok: true, id, balance: fromNano(left) });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Server error' });
  }
}
