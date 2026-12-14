// MRKT NFT — Solo + PvP games API (Vercel serverless function), file: api/games.js
// Shares the balance with api/crash.js (key crash:bal:<telegram id>, in nano-TON).
// Same env vars as api/deal.js. Optional: GAMES_MAX_BET (TON, default 10), GAMES_MIN_BET (default 0.1)
//
// Fairness / anti-cheat:
//  - Every result is made on the server: HMAC-SHA256(server secret, nonce:game). The phone only sends a choice.
//  - Each player has a secret whose SHA-256 is shown in advance; "New secret" reveals the old one so past
//    results can be checked. Mines / Ladder / Snakes positions stay on the server until the game ends.
//  - Balance changes are atomic (DECRBY/INCRBY) and every action holds a per-player lock (no double cash-out).
import crypto from 'node:crypto';
import { db } from './deal.js';

const NANO = 1e9;
const MIN_BET = Number(process.env.GAMES_MIN_BET || 0.1);
const MAX_BET = Number(process.env.GAMES_MAX_BET || 10);
const EDGE = 0.97;
const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const WHEEL = [0, 1.5, 0, 1.2, 0, 2, 0, 1.5, 0, 3, 0, 1.2, 0, 1.5, 0, 4.6, 0, 1.2, 0, 1.5];
export const PLINKO = [22, 5, 2, 1.4, 0.6, 0.3, 0.6, 1.4, 2, 5, 22];
const BOXES = [0, 0.5, 2.4];
const LADDER_ROWS = 8;
const POT_MS = 30000, POT_SHOW_MS = 9000, POT_FEE = 0.05;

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
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const toNano = (t) => Math.round(t * NANO);
const fromNano = (n) => Number(n || 0) / NANO;
const r2 = (x) => Math.floor(x * 100) / 100;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---- per-player provably fair randomness ----
async function seedOf(uid) {
  let s = await db(['GET', `g:seed:${uid}`]);
  if (!s) { s = crypto.randomBytes(32).toString('hex'); const ok = await db(['SET', `g:seed:${uid}`, s, 'NX']); if (!ok) s = await db(['GET', `g:seed:${uid}`]); }
  return s;
}
// returns a function giving floats in [0,1) — all from one HMAC stream for this nonce
async function rng(uid, game) {
  const seed = await seedOf(uid);
  const nonce = await db(['INCR', `g:nonce:${uid}`]);
  let block = 0, buf = Buffer.alloc(0), pos = 0;
  const next = () => {
    if (pos + 4 > buf.length) { buf = crypto.createHmac('sha256', seed).update(`${nonce}:${game}:${block++}`).digest(); pos = 0; }
    const v = buf.readUInt32BE(pos); pos += 4; return v / 2 ** 32;
  };
  return { next, nonce };
}

async function balance(uid) { return fromNano(await db(['GET', `crash:bal:${uid}`])); }
async function debit(uid, ton) {
  if (!(ton >= MIN_BET && ton <= MAX_BET)) throw new Error(`Bet ${MIN_BET} – ${MAX_BET} TON`);
  const n = toNano(ton);
  const left = await db(['DECRBY', `crash:bal:${uid}`, n]);
  if (Number(left) < 0) { await db(['INCRBY', `crash:bal:${uid}`, n]); throw new Error('Not enough balance, deposit TON first'); }
}
async function credit(uid, ton) { if (ton > 0) await db(['INCRBY', `crash:bal:${uid}`, Math.floor(ton * NANO)]); }
const amountOf = (b) => r2(Number(b.amount));

const sessKey = (uid, g) => `g:sess:${uid}:${g}`;
async function getSess(uid, g) { const s = await db(['GET', sessKey(uid, g)]); return s ? JSON.parse(s) : null; }
async function saveSess(uid, g, s) { await db(['SET', sessKey(uid, g), JSON.stringify(s), 'EX', 86400]); }
async function endSess(uid, g) { await db(['DEL', sessKey(uid, g)]); }
const minesMult = (m, k) => { let p = 1; for (let i = 0; i < k; i++) p *= (25 - i) / (25 - m - i); return r2(EDGE * p); };
const ladderMult = (k) => r2(EDGE * Math.pow(1.5, k));
const snakesMult = (k) => r2(Math.pow(EDGE * 6 / 5, k));
function shuffle(arr, next) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
function publicSess(g, s) {
  if (!s) return null;
  if (g === 'mines') return { amount: s.amount, mines: s.mines, opened: s.opened, mult: minesMult(s.mines, s.opened.length), next: minesMult(s.mines, s.opened.length + 1) };
  if (g === 'ladder') return { amount: s.amount, row: s.row, picks: s.picks, mult: ladderMult(s.row), next: ladderMult(s.row + 1), rows: LADDER_ROWS };
  if (g === 'snakes') return { amount: s.amount, steps: s.steps, rolls: s.rolls, mult: snakesMult(s.steps), next: snakesMult(s.steps + 1) };
  return null;
}

// ---- PvP pot rounds (Arena / Race): everyone adds TON, one winner takes the pot (chance = share) ----
async function potAdvance(room) {
  for (let t = 0; t < 6; t++) {
    const now = Date.now();
    const cur = JSON.parse((await db(['GET', `pot:${room}:cur`])) || 'null');
    const due = cur && cur.endAt && now >= cur.endAt && !cur.done;
    const over = cur && cur.done && now >= cur.done + POT_SHOW_MS;
    if (cur && !due && !over) return cur;
    const lock = await db(['SET', `pot:${room}:lock`, '1', 'NX', 'PX', 4000]);
    if (!lock) { await sleep(250); continue; }
    try {
      let c = JSON.parse((await db(['GET', `pot:${room}:cur`])) || 'null');
      if (c && c.endAt && Date.now() >= c.endAt && !c.done) {
        const players = await potPlayers(room, c.id);
        if (players.length < 2) {
          for (const p of players) await credit(p.uid, p.amount);
          c = null; // refund, start again
        } else {
          const total = players.reduce((s, p) => s + p.amount, 0);
          const h = crypto.createHmac('sha256', c.seed).update('MRKT-pot').digest();
          const ticket = (h.readUInt32BE(0) / 2 ** 32) * total;
          let acc = 0, win = players[players.length - 1];
          for (const p of players) { acc += p.amount; if (ticket < acc) { win = p; break; } }
          const prize = r2(total * (1 - POT_FEE));
          await credit(win.uid, prize);
          c.done = Date.now(); c.winner = win.uid; c.ticket = ticket; c.prize = prize; c.total = total;
          await db(['SET', `pot:${room}:cur`, JSON.stringify(c)]);
          await db(['LPUSH', `pot:${room}:hist`, JSON.stringify({ id: c.id, winner: win.name, prize, total, chance: win.amount / total, seed: c.seed, hash: c.hash })]);
          await db(['LTRIM', `pot:${room}:hist`, 0, 19]);
          return c;
        }
      } else if (c && !(c.done && Date.now() >= c.done + POT_SHOW_MS)) return c;
      const seed = crypto.randomBytes(32).toString('hex');
      const n = { id: (c?.id || Number(await db(['GET', `pot:${room}:lastid`])) || 0) + 1, seed, hash: sha256(seed), endAt: 0, done: 0 };
      await db(['SET', `pot:${room}:lastid`, n.id]);
      await db(['SET', `pot:${room}:cur`, JSON.stringify(n)]);
      return n;
    } finally { await db(['DEL', `pot:${room}:lock`]); }
  }
  return JSON.parse((await db(['GET', `pot:${room}:cur`])) || 'null');
}
async function potPlayers(room, id) {
  const raw = (await db(['HGETALL', `pot:${room}:bets:${id}`])) || [];
  const out = [];
  for (let i = 0; i < raw.length; i += 2) { const p = JSON.parse(raw[i + 1]); out.push({ uid: Number(raw[i]), ...p }); }
  return out.sort((a, b) => a.at - b.at);
}
async function potView(room, c, now) {
  const players = (await potPlayers(room, c.id)).map(p => ({ uid: p.uid, name: p.name, photo: p.photo, amount: p.amount }));
  const total = players.reduce((s, p) => s + p.amount, 0);
  const v = { id: c.id, hash: c.hash, endAt: c.endAt, players, total, phase: c.done ? 'done' : c.endAt ? 'open' : 'waiting', now };
  if (c.done) Object.assign(v, { winner: c.winner, ticket: c.ticket, prize: c.prize, seed: c.seed, nextAt: c.done + POT_SHOW_MS });
  return v;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.BOT_TOKEN) return res.status(500).json({ error: 'BOT_TOKEN not set' });
  if (!DB_URL || !DB_TOKEN) return res.status(500).json({ error: 'Database not connected' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  const me = verifyInitData(b.initData);
  if (!me) return res.status(401).json({ error: 'Open MRKT inside Telegram' });
  const uid = String(me.id);
  const action = String(b.action || '');
  const game = String(b.game || '');

  // read-only actions without the lock
  try {
    if (action === 'balance') return res.json({ balance: await balance(uid) });
    if (action === 'fair') return res.json({ hash: sha256(await seedOf(uid)), nonce: Number(await db(['GET', `g:nonce:${uid}`])) || 0 });
    if (action === 'session') return res.json({ session: publicSess(game, await getSess(uid, game)), balance: await balance(uid) });
    if (action === 'potState') {
      const room = game === 'race' ? 'race' : 'arena';
      const c = await potAdvance(room);
      const out = { round: await potView(room, c, Date.now()) };
      if (b.withHist) out.hist = ((await db(['LRANGE', `pot:${room}:hist`, 0, 9])) || []).map(s => JSON.parse(s));
      if (b.withBal) out.balance = await balance(uid);
      return res.json(out);
    }
  } catch (e) { return res.status(500).json({ error: e.message || 'Server error' }); }

  const lock = await db(['SET', `g:lk:${uid}`, '1', 'NX', 'PX', 5000]).catch(() => null);
  if (!lock) return res.status(429).json({ error: 'Slow down, one action at a time' });
  try {
    if (action === 'rotate') {
      const old = await seedOf(uid);
      const fresh = crypto.randomBytes(32).toString('hex');
      await db(['SET', `g:seed:${uid}`, fresh]); await db(['DEL', `g:nonce:${uid}`]);
      return res.json({ oldSeed: old, hash: sha256(fresh) });
    }

    // ---------- instant games ----------
    if (action === 'play') {
      const amount = amountOf(b);
      if (!['coinflip', 'trading', 'wheel', 'blocks', 'escape'].includes(game)) throw new Error('Unknown game');
      await debit(uid, amount);
      const { next, nonce } = await rng(uid, game);
      let mult = 0; const out = { nonce };
      if (game === 'coinflip') {
        const side = next() < 0.5 ? 'heads' : 'tails';
        mult = side === (b.side === 'tails' ? 'tails' : 'heads') ? 1.94 : 0; out.side = side;
      } else if (game === 'trading') {
        const up = next() < 0.5;
        const open = 100, size = 1 + next() * 4, close = up ? open + size : open - size;
        const high = Math.max(open, close) + next() * 2, low = Math.min(open, close) - next() * 2;
        const path = [open]; for (let i = 1; i < 12; i++) { const target = open + (close - open) * (i / 12); path.push(+(target + (next() - 0.5) * 2.2).toFixed(2)); } path.push(close);
        out.candle = { open, close: +close.toFixed(2), high: +high.toFixed(2), low: +low.toFixed(2), path };
        mult = (up ? 'up' : 'down') === (b.dir === 'down' ? 'down' : 'up') ? 1.94 : 0;
      } else if (game === 'wheel') {
        const i = Math.floor(next() * WHEEL.length); out.index = i; mult = WHEEL[i];
      } else if (game === 'blocks') {
        const boxes = shuffle([...BOXES], next); const pick = Math.max(0, Math.min(2, Number(b.pick) || 0));
        out.boxes = boxes; out.pick = pick; mult = boxes[pick];
      } else if (game === 'escape') {
        const path = []; let k = 0; for (let i = 0; i < 10; i++) { const right = next() < 0.5; path.push(right ? 1 : 0); if (right) k++; }
        out.path = path; out.bucket = k; mult = PLINKO[k];
      }
      const win = r2(amount * mult);
      await credit(uid, win);
      return res.json({ ...out, mult, win, balance: await balance(uid) });
    }

    // ---------- step games: mines / ladder / snakes ----------
    if (['mines', 'ladder', 'snakes'].includes(game)) {
      let s = await getSess(uid, game);
      if (action === 'start') {
        if (s) throw new Error('Finish your current game first');
        const amount = amountOf(b);
        await debit(uid, amount);
        const { next, nonce } = await rng(uid, game);
        if (game === 'mines') {
          const mines = Math.max(1, Math.min(24, Math.floor(Number(b.mines) || 3)));
          const cells = shuffle([...Array(25).keys()], next).slice(0, mines);
          s = { amount, mines, bombs: cells, opened: [], nonce };
        } else if (game === 'ladder') {
          s = { amount, bad: Array.from({ length: LADDER_ROWS }, () => Math.floor(next() * 3)), row: 0, picks: [], nonce };
        } else {
          s = { amount, steps: 0, rolls: [], nonce };
        }
        await saveSess(uid, game, s);
        return res.json({ session: publicSess(game, s), balance: await balance(uid) });
      }
      if (!s) throw new Error('No active game');
      if (action === 'cashout') {
        const k = game === 'mines' ? s.opened.length : game === 'ladder' ? s.row : s.steps;
        if (k === 0) throw new Error('Make at least one move first');
        const mult = game === 'mines' ? minesMult(s.mines, k) : game === 'ladder' ? ladderMult(k) : snakesMult(k);
        await endSess(uid, game);
        const win = r2(s.amount * mult); await credit(uid, win);
        return res.json({ done: true, won: true, mult, win, reveal: game === 'mines' ? s.bombs : game === 'ladder' ? s.bad : null, balance: await balance(uid) });
      }
      if (action === 'move') {
        if (game === 'mines') {
          const tile = Math.floor(Number(b.tile));
          if (!(tile >= 0 && tile < 25) || s.opened.includes(tile)) throw new Error('Pick another tile');
          if (s.bombs.includes(tile)) { await endSess(uid, game); return res.json({ done: true, won: false, hit: tile, reveal: s.bombs, opened: s.opened, balance: await balance(uid) }); }
          s.opened.push(tile);
          if (s.opened.length === 25 - s.mines) { const mult = minesMult(s.mines, s.opened.length); await endSess(uid, game); const win = r2(s.amount * mult); await credit(uid, win); return res.json({ done: true, won: true, mult, win, reveal: s.bombs, opened: s.opened, balance: await balance(uid) }); }
          await saveSess(uid, game, s);
          return res.json({ session: publicSess(game, s) });
        }
        if (game === 'ladder') {
          const col = Math.floor(Number(b.col));
          if (!(col >= 0 && col < 3)) throw new Error('Pick a tile');
          if (s.bad[s.row] === col) { await endSess(uid, game); return res.json({ done: true, won: false, row: s.row, col, reveal: s.bad, picks: s.picks, balance: await balance(uid) }); }
          s.picks.push(col); s.row++;
          if (s.row === LADDER_ROWS) { const mult = ladderMult(s.row); await endSess(uid, game); const win = r2(s.amount * mult); await credit(uid, win); return res.json({ done: true, won: true, mult, win, reveal: s.bad, picks: s.picks, balance: await balance(uid) }); }
          await saveSess(uid, game, s);
          return res.json({ session: publicSess(game, s) });
        }
        // snakes: roll a die, 1 = snake bite
        const { next } = await rng(uid, 'snakes-roll');
        const die = 1 + Math.floor(next() * 6);
        s.rolls.push(die);
        if (die === 1) { await endSess(uid, game); return res.json({ done: true, won: false, die, rolls: s.rolls, balance: await balance(uid) }); }
        s.steps++;
        await saveSess(uid, game, s);
        return res.json({ die, session: publicSess(game, s) });
      }
    }

    // ---------- PvP pots ----------
    if (action === 'potJoin') {
      const room = game === 'race' ? 'race' : 'arena';
      const amount = amountOf(b);
      const c = await potAdvance(room);
      if (c.done) throw new Error('Round finished, wait for the next one');
      if (c.endAt && Date.now() > c.endAt - 1500) throw new Error('Too late for this round');
      await debit(uid, amount);
      const key = `pot:${room}:bets:${c.id}`;
      const prev = JSON.parse((await db(['HGET', key, uid])) || 'null');
      const p = { name: me.name, photo: me.photo_url, amount: r2((prev?.amount || 0) + amount), at: prev?.at || Date.now() };
      await db(['HSET', key, uid, JSON.stringify(p)]);
      await db(['EXPIRE', key, 86400 * 3]);
      if (!c.endAt) {
        const fresh = JSON.parse(await db(['GET', `pot:${room}:cur`]));
        if (fresh.id === c.id && !fresh.endAt) { fresh.endAt = Date.now() + POT_MS; await db(['SET', `pot:${room}:cur`, JSON.stringify(fresh)]); }
      }
      const cur = JSON.parse(await db(['GET', `pot:${room}:cur`]));
      return res.json({ round: await potView(room, cur, Date.now()), balance: await balance(uid) });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    return res.status(400).json({ error: e.message || 'Server error' });
  } finally {
    await db(['DEL', `g:lk:${uid}`]).catch(() => {});
  }
}
