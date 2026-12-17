// MRKT NFT v68: stays full screen after coming back (retries + on resume), bottom bar never drops to the floor after a long pause, auto-reload when an old cached version opens, smoother Crash (cached sky, lighter players list, no FPS meter); v67: gift link buttons always shown, bot name fetched after Telegram is ready (retry), server falls back to getMe; v66: nicer Provably fair shield, profile pictures for the Crash players (owner phone), live bets list (under 800) in the other games (owner phone), own link for every gift (t.me/bot?startapp=gift_Slug opens that gift) + Copy/Share link button; v65: TON logo instead of the word TON on every amount, solid Provably fair shield, smaller Crash players text, min bet/deposit 0.01; v64: Crash players always on for the owner's phone (no button), bare MRKT labels renamed to Portals; v63: Crash plane stays on the line and flies flatter as it climbs (no steep nose-up), plain shield icon, load-test players with real-looking names and no TEST tags (still only on the owner's phone); v62: Crash load test (owner only, 1000–2000 simulated players, FPS meter, never shown to other players), min bet 0.01 TON, players list shows top 100 for speed; v61: Crash: smooth countdown, explodes the moment it crashes (server holds the answer until the crash), higher FPS, compact controls side by side, real online players count; v60: Crash plane moves smoothly (no jumps from server clock updates, fewer re-renders), clearer propeller engine sound; v59: Crash: cartoon propeller plane in Portals blue with Pepe pilot in an open cockpit, spinning propeller + smoke puffs, moving night background (stars, mountains, clouds), propeller engine sound, deep realistic explosion sound, max 127x; v58: custom vector art for every game card, Portals jet + natural explosion + engine sound in Crash, all 10 other games playable (server-side results); v57: Portals-style Games hub (all game cards) + live Crash game with server-side provably fair rounds, deposits and withdrawals; v56: Portals Pepe in Add gift Item circle, Portals-exact action icons, bottom bar stays in place with the keyboard, empty state above the bottom bar, no grey gap under TON Connect; v55: shorter My Gifts tabs + action bar, bottom bar stays put when the keyboard opens and sits lower, TON Connect footer without extra bottom space; v54: My Gifts title, Portals-style action bar, Portals ✓ label in Add gift card, swipe down to close sheets; v53: Add gift sheet starts below Telegram's top buttons; Telegram add without a gift link (open MRKT chat, send gift, auto-credit); v52: Add gift / gift sheets open above the app header and bottom bar; v51: Add gift sheet like Portals (blue header, Item › MRKT card with MRKT logo, fits the screen, pinned button), animated heart; v50: Portals-style My Gifts page (Unlisted/Listed, Add via Telegram or Blockchain, Withdraw/Send/Sell); v49: pay-first escrow again (buyer pays, then seller sends the item); v48: Portals MRKT logo in a bigger middle circle, dark-check badge; v47: Portales MRKT name + BotFather-style verified badge; v46: smaller deal circles + longer lines, verified tick on Escrow, tidy TON decimals; v45: gift transfer opens the MRKT chat; one-tap item transfer + auto item check; NFT-first escrow (seller sends item after accept, then buyer pays) + safe profile photos
import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { createPortal } from 'react-dom';
import { 
  TonConnectUIProvider, 
  useTonConnectUI, 
  useTonAddress, 
  useTonWallet 
} from '@tonconnect/ui-react';

// Exact Fragment / Telegram TON Diamond Icon
// Official Fragment TON Crystal SVG icon extracted directly from fragment.com auction.css
// 🔴 آدرس کیف پول شما برای دریافت تمام پرداخت‌های TON:
const OWNER_RECIPIENT_WALLET = "UQARMCIP6TFCZ7sm7gzlKRHs9_jFiYwGr4XN-r6griS7VyES";

// ---- Order system: order code in the TON comment + report to /api/order (bot notifies the owner) ----
function makeOrderCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const rnd = new Uint8Array(6);
  crypto.getRandomValues(rnd);
  rnd.forEach(n => { out += chars[n % chars.length]; });
  return 'MRKT-' + out;
}
function crc32c(bytes: number[]): number {
  let c = 0xffffffff;
  for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0x82f63b78 : c >>> 1; }
  return (c ^ 0xffffffff) >>> 0;
}
// Text comment as a TON cell (BOC, base64) without extra libraries
function commentPayload(text: string): string {
  const data = [0, 0, 0, 0, ...Array.from(new TextEncoder().encode(text))];
  const cell = [0, data.length * 2, ...data];
  const bytes = [0xb5, 0xee, 0x9c, 0x72, 0x41, 0x01, 0x01, 0x01, 0x00, cell.length, 0x00, ...cell];
  const crc = crc32c(bytes);
  bytes.push(crc & 255, (crc >>> 8) & 255, (crc >>> 16) & 255, (crc >>> 24) & 255);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
// "EQ.../UQ..." or "0:hex" -> { wc, hash bytes }
function parseTonAddr(addr: string): { wc: number; hash: number[] } | null {
  try {
    const raw = addr.match(/^(-?\d+):([0-9a-fA-F]{64})$/);
    if (raw) return { wc: Number(raw[1]), hash: (raw[2].match(/../g) || []).map(h => parseInt(h, 16)) };
    const bin = atob(addr.replace(/-/g, '+').replace(/_/g, '/'));
    if (bin.length !== 36) return null;
    const b = Array.from(bin, ch => ch.charCodeAt(0));
    return { wc: b[1] === 0xff ? -1 : b[1], hash: b.slice(2, 34) };
  } catch { return null; }
}
// NFT transfer message (TEP-62) as a one-cell BOC, base64, without extra libraries
function nftTransferPayload(newOwner: string, responseTo: string): string {
  const to = parseTonAddr(newOwner), back = parseTonAddr(responseTo);
  if (!to || !back) throw new Error('Wrong wallet address');
  const bits: number[] = [];
  const put = (v: number | bigint, n: number) => { const x = BigInt(v); for (let i = n - 1; i >= 0; i--) bits.push(Number((x >> BigInt(i)) & 1n)); };
  const addr = (a: { wc: number; hash: number[] }) => { put(2, 2); put(0, 1); put(a.wc & 0xff, 8); a.hash.forEach(h => put(h, 8)); };
  put(0x5fcc3d14, 32);                 // op: transfer
  put(BigInt(Date.now()), 64);         // query_id
  addr(to);                            // new_owner = Portals escrow
  addr(back);                          // response_destination = seller (gets the extra TON back)
  put(0, 1);                           // no custom_payload
  put(1, 4); put(1, 8);                // forward_amount = 1 nanoton
  put(0, 1);                           // empty forward_payload
  const len = bits.length;
  const full = Math.floor(len / 8), d2 = Math.ceil(len / 8) + full;
  if (len % 8) { bits.push(1); while (bits.length % 8) bits.push(0); }
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const cell = [0, d2, ...data];
  const bytes = [0xb5, 0xee, 0x9c, 0x72, 0x41, 0x01, 0x01, 0x01, 0x00, cell.length, 0x00, ...cell];
  const crc = crc32c(bytes);
  bytes.push(crc & 255, (crc >>> 8) & 255, (crc >>> 16) & 255, (crc >>> 24) & 255);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
// Ask the server every 6s (up to ~3 min) until it sees the payment on TON; then the bot messages you
function reportOrder(order: { code: string; items: { name: string; priceTon: number }[]; totalTon: number; buyerWallet: string }) {
  const initData = (window as any).Telegram?.WebApp?.initData || '';
  let tries = 0;
  const tick = async () => {
    tries++;
    try {
      const r = await fetch('/api/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...order, initData })
      });
      const j = await r.json().catch(() => ({}));
      if (j.status === 'paid') return;
    } catch (_) {}
    if (tries < 30) setTimeout(tick, 6000);
  };
  setTimeout(tick, 8000);
}

function Check({ on }: { on: boolean }) {
  return (
    <span className={`w-[22px] h-[22px] shrink-0 rounded-[7px] flex items-center justify-center transition-colors ${on ? 'bg-[#2481cc]' : 'border-2 border-[#3a4556]'}`}>
      {on && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7"/></svg>}
    </span>
  );
}

function TonIcon({ size = 18, className = "" }: { size?: number; className?: string }) {
  const width = Math.round(size * (14 / 17));
  return (
    <svg 
      width={width} 
      height={size} 
      viewBox="0 0 14 17" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
      className={"inline-block shrink-0 align-middle " + className}
    >
      <path 
        d="M8.97 2.56C9.55 2.56 9.84 2.56 10.1 2.64 10.34 2.71 10.55 2.83 10.74 2.99 10.95 3.16 11.1 3.41 11.41 3.89L12.8 6.04C13 6.36 13.11 6.52 13.13 6.69 13.16 6.84 13.14 6.99 13.09 7.13 13.02 7.29 12.89 7.43 12.62 7.7L7.49 12.83C7.25 13.07 7.13 13.18 6.99 13.23 6.87 13.27 6.74 13.27 6.62 13.23 6.48 13.18 6.36 13.07 6.12 12.83L.99 7.7C.72 7.43.59 7.29.52 7.13.47 6.99.45 6.84.47 6.69.5 6.52.61 6.36.81 6.04L2.19 3.89C2.51 3.41 2.66 3.16 2.87 2.99 3.06 2.83 3.27 2.71 3.5 2.64 3.77 2.56 4.05 2.56 4.63 2.56H8.97Z" 
        fill="#4CB2FF"
      />
      <path 
        d="M8.56 4.25C8.49 4.06 8.22 4.06 8.15 4.25L7.67 5.57C7.64 5.65 7.57 5.71 7.49 5.74L6.18 6.23C5.99 6.3 5.99 6.57 6.18 6.64L7.49 7.13C7.57 7.16 7.64 7.22 7.67 7.3L8.15 8.62C8.22 8.81 8.49 8.81 8.56 8.62L9.05 7.3C9.08 7.22 9.14 7.16 9.22 7.13L10.54 6.64C10.73 6.57 10.73 6.3 10.54 6.23L9.22 5.74C9.14 5.71 9.08 5.65 9.05 5.57L8.56 4.25Z" 
        fill="#ffffff"
      />
    </svg>
  );
}

// TON logo used in place of the word "TON" next to amounts
const TI = ({ s = 13 }: { s?: number }) => <TonIcon size={s} className="mx-[3px] -translate-y-[1px]" />;

interface Item {
  id: string;
  name: string;
  subtext: string;
  badge?: string;
  priceTon: number;
  timeLeft: string;
  isUrgent?: boolean;
  image?: string;
  slug?: string;
  attrs?: { model?: [string, string]; backdrop?: [string, string]; symbol?: [string, string]; issued?: string };
  col?: string;
  listed?: number;
  endsAt?: number;
}

// Reliability: everything is served from our own site (public/), online sources are only a backup
const giftImg = (slug: string) => `/gifts/${slug}.jpg`;
const giftImgRemote = (slug: string) => `https://nft.fragment.com/gift/${slug}.medium.jpg`;
function loadScriptWithFallback(urls: string[], timeoutMs = 6000): Promise<void> {
  return new Promise((resolve, reject) => {
    const tryAt = (i: number) => {
      if (i >= urls.length) return reject(new Error('script failed'));
      const sc = document.createElement('script');
      let done = false;
      const fail = () => { if (done) return; done = true; sc.remove(); tryAt(i + 1); };
      const timer = setTimeout(fail, timeoutMs);
      sc.src = urls[i];
      sc.async = true;
      sc.onload = () => { if (done) return; done = true; clearTimeout(timer); resolve(); };
      sc.onerror = () => { clearTimeout(timer); fail(); };
      document.head.appendChild(sc);
    };
    tryAt(0);
  });
}
async function fetchJsonWithFallback(urls: string[], timeoutMs = 8000): Promise<any> {
  for (const u of urls) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      const r = await fetch(u, { signal: ctrl.signal });
      clearTimeout(t);
      if (r.ok) return await r.json();
    } catch (_) {}
  }
  throw new Error('json failed');
}
// If our local image is missing, switch to Fragment's copy, then to a neutral placeholder
const imgFallback = (slug?: string) => (e: React.SyntheticEvent<HTMLImageElement>) => {
  const el = e.currentTarget;
  const step = el.dataset.fb || '0';
  if (step === '0' && slug) { el.dataset.fb = '1'; el.src = giftImgRemote(slug); }
  else if (step !== '2') { el.dataset.fb = '2'; el.style.visibility = 'hidden'; }
};
const GIFT_ATTRS: Record<string, Item['attrs']> = {
 "plushpepe-1821": {
  "model": [
   "Gummy Frog",
   "3%"
  ],
  "backdrop": [
   "Platinum",
   "2%"
  ],
  "symbol": [
   "Ring",
   "0.4%"
  ],
  "issued": "2825 of 2861"
 },
 "plushpepe-1056": {
  "model": [
   "Christmas",
   "2%"
  ],
  "backdrop": [
   "Black",
   "2%"
  ],
  "symbol": [
   "Champagne",
   "0.5%"
  ],
  "issued": "2825 of 2861"
 },
 "plushpepe-1515": {
  "model": [
   "Cozy Galaxy",
   "1%"
  ],
  "backdrop": [
   "Electric Purple",
   "2%"
  ],
  "symbol": [
   "Doberman",
   "0.4%"
  ],
  "issued": "2825 of 2861"
 },
 "plushpepe-1163": {
  "model": [
   "Red Menace",
   "3%"
  ],
  "backdrop": [
   "Black",
   "2%"
  ],
  "symbol": [
   "Love Letter",
   "0.3%"
  ],
  "issued": "2825 of 2861"
 },
 "durovscap-1": {
  "model": [
   "Shadow",
   "2%"
  ],
  "backdrop": [
   "Shamrock Green",
   "2%"
  ],
  "symbol": [
   "Ram of Amun",
   "1%"
  ],
  "issued": "4710 of 4774"
 },
 "heroichelmet-680": {
  "model": [
   "Mercurial",
   "2.5%"
  ],
  "backdrop": [
   "Onyx Black",
   "1.2%"
  ],
  "symbol": [
   "Imperial Lion",
   "0.2%"
  ],
  "issued": "3441 of 3794"
 },
 "astralshard-50": {
  "model": [
   "Ivy Vine",
   "1.7%"
  ],
  "backdrop": [
   "Copper",
   "2%"
  ],
  "symbol": [
   "Mafdet",
   "1%"
  ],
  "issued": "5711 of 6196"
 },
 "preciouspeach-100": {
  "model": [
   "Cherry Secret",
   "0.2%"
  ],
  "backdrop": [
   "Mystic Pearl",
   "2%"
  ],
  "symbol": [
   "Carrot",
   "0.6%"
  ],
  "issued": "3010 of 3160"
 },
 "swisswatch-400": {
  "model": [
   "Outer Space",
   "2%"
  ],
  "backdrop": [
   "Grape",
   "1.5%"
  ],
  "symbol": [
   "Wreath",
   "0.8%"
  ],
  "issued": "26132 of 29323"
 },
 "signetring-200": {
  "model": [
   "Pristine",
   "2%"
  ],
  "backdrop": [
   "Cobalt Blue",
   "2%"
  ],
  "symbol": [
   "Inca Sun",
   "1%"
  ],
  "issued": "17006 of 18499"
 },
 "kissedfrog-700": {
  "model": [
   "Bronze",
   "2%"
  ],
  "backdrop": [
   "Pine Green",
   "2%"
  ],
  "symbol": [
   "Heart",
   "0.6%"
  ],
  "issued": "14094 of 14278"
 },
 "scaredcat-800": {
  "model": [
   "Puss in Boots",
   "4%"
  ],
  "backdrop": [
   "Sky Blue",
   "1.5%"
  ],
  "symbol": [
   "Love Lock",
   "0.2%"
  ],
  "issued": "19289 of 19289"
 },
 "lolpop-79571": {
  "model": [
   "Tsunami",
   "1.2%"
  ],
  "backdrop": [
   "Black",
   "1.5%"
  ],
  "symbol": [
   "All-Seeing Eye",
   "0.4%"
  ],
  "issued": "435481 of 468745"
 },
 "toybear-100": {
  "model": [
   "Blueprint",
   "0.5%"
  ],
  "backdrop": [
   "Strawberry",
   "1.5%"
  ],
  "symbol": [
   "Origami",
   "0.5%"
  ],
  "issued": "56285 of 57724"
 },
 "berrybox-100": {
  "model": [
   "Eiffel 95",
   "2%"
  ],
  "backdrop": [
   "Pacific Cyan",
   "2%"
  ],
  "symbol": [
   "Moon",
   "1.1%"
  ],
  "issued": "53739 of 66580"
 },
 "genielamp-100": {
  "model": [
   "White Sprite",
   "3%"
  ],
  "backdrop": [
   "Cyberpunk",
   "1.5%"
  ],
  "symbol": [
   "Scarab",
   "1%"
  ],
  "issued": "6614 of 7666"
 },
 "vintagecigar-100": {
  "model": [
   "Blue Ghoul",
   "3%"
  ],
  "backdrop": [
   "Burgundy",
   "1%"
  ],
  "symbol": [
   "Sparks",
   "0.8%"
  ],
  "issued": "26902 of 31024"
 },
 "jellybunny-100": {
  "model": [
   "Firefruit",
   "0.5%"
  ],
  "backdrop": [
   "Desert Sand",
   "2%"
  ],
  "symbol": [
   "Paw",
   "0.4%"
  ],
  "issued": "109153 of 129350"
 }
} as any;
// 10,000 gifts list: loaded from /gifts-data.json (our own site), Black backdrops & most valuable first
type GiftCol = { slug: string; name: string; count: number };
const colThumb = (slug: string) => `/collections/${slug}.webp`;
const colThumbRemote = (slug: string) => `https://fragment.com/file/gifts/${slug}/thumb.webp`;
// gifts-data.json v2: real Fragment listings, rarity %, our price = 15% below the Fragment price
function giftsFromData(data: any): { items: Item[]; cols: GiftCol[] } {
  const cols: GiftCol[] = (data?.cols || []).map((c: any[]) => ({ slug: c[0], name: c[1], count: c[2] }));
  const names = data?.names || {};
  // v3 = compact format (string table + collection index), split in 2 files so phone downloads stay small
  const S: string[] | null = data?.v === 3 ? (data.s || []) : null;
  const rows: any[][] = S ? (data?.items || []).map((r: any[]) => [data.cols[r[0]][0], r[1], S[r[2]], S[r[3]], S[r[4]], S[r[5]], S[r[6]], S[r[7]], S[r[8]], S[r[9]], r[10], r[11], r[12]]) : (data?.items || []);
  const items = rows.map((r: any[], i: number) => {
    const [col, num, nm, m, mp, b, bp, sy, sp, issued, price, listed, ends] = r;
    const slug = col + '-' + num;
    const black = b === 'Black' || b === 'Onyx Black';
    return {
      id: 'd' + i, name: nm || names[col] || col, subtext: '#' + num, badge: black ? 'Black' : undefined,
      priceTon: price, timeLeft: 'Instant Sale', image: giftImgRemote(slug), slug, col,
      listed: listed ?? 99999, endsAt: ends || 0,
      attrs: { model: m ? [m, mp || ''] : undefined, backdrop: b ? [b, bp || ''] : undefined, symbol: sy ? [sy, sp || ''] : undefined, issued: issued || undefined }
    } as Item;
  });
  return { items, cols };
}
let GIFT_COLS_CACHE: GiftCol[] = [];
// Backdrop colours (centre, edge) from Fragment, for the colour dots in Filters
let GIFT_BD: Record<string, string[]> = {};
type AttrKey = 'model' | 'backdrop' | 'symbol';
const NONE = '__none__';
// Start downloading the gifts list right away (during the splash), so the Gifts tab opens already filled
let giftsListPromise: Promise<Item[]> | null = null;
function loadGiftsList(): Promise<Item[]> {
  if (!giftsListPromise) {
    giftsListPromise = fetchJsonWithFallback(['/gifts-data.json'], 15000)
      .then(async d => {
        const r = giftsFromData(d); GIFT_COLS_CACHE = r.cols; GIFT_BD = d?.bd || {};
        let items = r.items;
        if (d?.parts > 1) {
          try { const d2 = await fetchJsonWithFallback(['/gifts-data-2.json'], 15000); items = items.concat(giftsFromData(d2).items.map((it, i) => ({ ...it, id: 'e' + i }))); } catch { /* part 2 missing: show part 1 only */ }
        }
        return items;
      })
      .catch(e => { giftsListPromise = null; throw e; });
  }
  return giftsListPromise;
}
if (typeof window !== 'undefined') { loadGiftsList().catch(() => {}); }
type SortMode = 'desc' | 'asc' | 'recent' | 'ending';
const SORT_LABELS: [SortMode, string][] = [['desc', 'Price high to low'], ['asc', 'Price low to high'], ['recent', 'Recently listed'], ['ending', 'Ending soon']];
const hoursLeft = (i: Item) => {
  if (i.endsAt) return (i.endsAt - Date.now() / 1000) / 3600;
  const d = /(\d+)\s*day/.exec(i.timeLeft); const h = /(\d+)\s*hour/.exec(i.timeLeft);
  return d || h ? (d ? +d[1] * 24 : 0) + (h ? +h[1] : 0) : 1e9;
};
const isBlackGift = (i: Item) => i.badge === 'Black' || /Black/.test(i.attrs?.backdrop?.[0] || '');
const GIFT_PAGE = 60;

const gift = (id: string, name: string, slug: string, priceTon: number, badge?: string): Item => ({
  id, name, subtext: '#' + slug.split('-').pop(), badge, priceTon, timeLeft: 'Instant Sale', image: giftImg(slug), slug, attrs: GIFT_ATTRS[slug]
});

// Animated gift (same Lottie animation Telegram / Fragment play), loaded lazily, static image until ready
let lottieLoader: Promise<any> | null = null;
function loadLottie(): Promise<any> {
  if ((window as any).lottie) return Promise.resolve((window as any).lottie);
  if (!lottieLoader) {
    lottieLoader = loadScriptWithFallback([
      '/lottie_light.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie_light.min.js',
      'https://unpkg.com/lottie-web@5.12.2/build/player/lottie_light.min.js'
    ]).then(() => (window as any).lottie).catch((e) => { lottieLoader = null; throw e; });
  }
  return lottieLoader;
}

function GiftAnimation({ slug, image, name, size = 200 }: { slug: string; image?: string; name: string; size?: number }) {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const animRef = React.useRef<any>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    Promise.all([
      loadLottie(),
      fetchJsonWithFallback([`/gifts/${slug}.json`, `https://nft.fragment.com/gift/${slug}.lottie.json`])
    ]).then(([lottie, data]) => {
      if (cancelled || !boxRef.current || !lottie) return;
      animRef.current = lottie.loadAnimation({
        container: boxRef.current,
        renderer: 'svg',
        loop: true,
        autoplay: true,
        animationData: data,
        rendererSettings: { progressiveLoad: true, preserveAspectRatio: 'xMidYMid slice' }
      });
      animRef.current.addEventListener('DOMLoaded', () => !cancelled && setReady(true));
    }).catch(() => {});
    return () => { cancelled = true; animRef.current?.destroy(); animRef.current = null; };
  }, [slug]);
  return (
    <div
      className="relative mx-auto rounded-[14px] overflow-hidden bg-[#121820]"
      style={{ width: size, height: size }}
      onClick={() => { animRef.current?.goToAndPlay(0, true); }}
    >
      {image && <img src={image} alt={name} draggable={false} onError={imgFallback(slug)} className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${ready ? 'opacity-0' : 'opacity-100'}`} />}
      <div ref={boxRef} className={`absolute inset-0 transition-opacity duration-300 ${ready ? 'opacity-100' : 'opacity-0'}`} />
    </div>
  );
}

const DATA: Record<string, { title: string; subtitle: string; notice: string; prefix: string; placeholder: string; items: Item[] }> = {
  numbers: {
    title: 'Buy and Sell Collectible Numbers',
    subtitle: 'Trade Telegram IDs and collectibles safely on TON blockchain',
    notice: 'All 136,566 numbers sold out in Dec 2022. Live trading active.',
    prefix: '+888',
    placeholder: 'Enter a phone number...',
    items: [
      { id: 'n1', name: '+888 0555 1212', subtext: '+888.t.me', badge: 'Resale', priceTon: 4200, timeLeft: '12 hours left', isUrgent: true },
      { id: 'n2', name: '+888 0102 0315', subtext: '+888.t.me', badge: 'Resale', priceTon: 6825, timeLeft: '6 days left', isUrgent: true },
      { id: 'n3', name: '+888 0937 9370', subtext: '+888.t.me', badge: 'Resale', priceTon: 10280, timeLeft: '123 days left' },
      { id: 'n4', name: '+888 0111 5588', subtext: '+888.t.me', badge: 'Resale', priceTon: 13334, timeLeft: '171 days left' },
      { id: 'n5', name: '+888 0777 9999', subtext: '+888.t.me', badge: 'Rare', priceTon: 18500, timeLeft: '45 days left' },
      { id: 'n6', name: '+888 0000 1312', subtext: '+888.t.me', badge: 'Resale', priceTon: 25560, timeLeft: '117 days left' }
    ]
  },
  gifts: {
    title: 'Buy and Sell Telegram Gifts',
    subtitle: 'Trade limited edition NFT gifts verified on TON blockchain',
    notice: 'Official Telegram NFT Collectibles. Instant ownership transfer.',
    prefix: '🎁',
    placeholder: 'Search gift name or ID...',
    items: [
      gift('g1', 'Plush Pepe', 'plushpepe-1821', 88888),
      gift('g2', 'Plush Pepe', 'plushpepe-1056', 50000),
      gift('g3', 'Plush Pepe', 'plushpepe-1515', 48000),
      gift('g4', 'Plush Pepe', 'plushpepe-1163', 42000),
      gift('g5', "Durov's Cap", 'durovscap-1', 30000),
      gift('g6', 'Heroic Helmet', 'heroichelmet-680', 20000),
      gift('g7', 'Astral Shard', 'astralshard-50', 4200),
      gift('g8', 'Precious Peach', 'preciouspeach-100', 2350),
      gift('g9', 'Swiss Watch', 'swisswatch-400', 1890),
      gift('g10', 'Signet Ring', 'signetring-200', 1530),
      gift('g11', 'Genie Lamp', 'genielamp-100', 980),
      gift('g12', 'Vintage Cigar', 'vintagecigar-100', 760),
      gift('g13', 'Kissed Frog', 'kissedfrog-700', 540),
      gift('g14', 'Scared Cat', 'scaredcat-800', 410),
      gift('g15', 'Jelly Bunny', 'jellybunny-100', 397.8),
      gift('g16', 'Toy Bear', 'toybear-100', 120),
      gift('g17', 'Lol Pop', 'lolpop-79571', 66.3),
      gift('g18', 'Berry Box', 'berrybox-100', 51)
    ]
  },
  stars: {
    title: 'Buy Telegram Stars with TON',
    subtitle: 'Instant delivery of official Stars to your Telegram account',
    notice: 'Telegram Stars can be used for mini-apps, content, and bot payments.',
    prefix: '⭐',
    placeholder: 'Enter amount or username...',
    items: [
      { id: 's1', name: '1,000 Telegram Stars', subtext: 'Starter Pack', badge: 'Fast', priceTon: 6, timeLeft: 'Instant' },
      { id: 's2', name: '5,000 Telegram Stars', subtext: 'Most Popular', badge: 'Popular', priceTon: 28, timeLeft: 'Instant' },
      { id: 's3', name: '10,000 Telegram Stars', subtext: 'Creator Pack', badge: 'Top Seller', priceTon: 55, timeLeft: 'Instant' },
      { id: 's4', name: '25,000 Telegram Stars', subtext: 'Whale Bundle', badge: 'Whale', priceTon: 135, timeLeft: 'Instant' }
    ]
  },
  premium: {
    title: 'Telegram Premium Subscriptions',
    subtitle: 'Gift or activate Telegram Premium using TON crypto',
    notice: 'Fast activation via Telegram username. 100% genuine.',
    prefix: '👑',
    placeholder: 'Enter recipient @username...',
    items: [
      { id: 'p1', name: '3 Months Telegram Premium', subtext: 'Standard Activation', badge: 'Standard', priceTon: 5.5, timeLeft: 'Instant' },
      { id: 'p2', name: '6 Months Telegram Premium', subtext: 'Popular Choice', badge: 'Popular', priceTon: 10, timeLeft: 'Instant' },
      { id: 'p3', name: '12 Months Telegram Premium', subtext: 'Best Value Deal', badge: 'Best Value', priceTon: 18, timeLeft: 'Instant' }
    ]
  },
  escrow: {
    title: 'Secure Escrow Trading',
    subtitle: 'Safe mediator for trading Telegram channels, bots, and collectibles',
    notice: 'Protected by smart escrow contract. Funds locked until both parties confirm.',
    prefix: '🛡️',
    placeholder: 'Enter Deal ID or username...',
    items: [
      { id: 'e1', name: 'Username Transfer: @dex_bot', subtext: 'Escrow Deal', badge: 'Locked', priceTon: 750, timeLeft: 'Awaiting inspection' },
      { id: 'e2', name: 'Channel Transfer: @crypto_news', subtext: 'Escrow Deal', badge: 'In Progress', priceTon: 2500, timeLeft: 'Waiting for transfer' }
    ]
  }
};

// ---- Premium: same prices as Fragment (change here) ----
const PREMIUM_PLANS = [
  { months: 12, label: '1 year', badge: '-52%', ton: 37.87, usd: '$28.99' },
  { months: 6, label: '6 months', badge: '-47%', ton: 20.88, usd: '$15.99' },
  { months: 3, label: '3 months', badge: '-20%', ton: 15.66, usd: '$11.99' },
];
const PREMIUM_SALE = '-20% SALE';
// Telegram Premium star, same drawing Fragment uses
const TG_PREMIUM_D = "m8.88 13.45 2.89-5.71c.33-.66 1.14-.93 1.8-.6.25.13.46.35.59.61l2.73 5.51c.22.45.66.76 1.16.82l5.7.68c.78.09 1.33.79 1.24 1.57-.04.31-.18.61-.41.84l-4.52 4.42c-.18.18-.27.43-.23.68l.75 5.98c.1.85-.5 1.63-1.36 1.74-.32.04-.65-.02-.94-.18l-4.77-2.59c-.34-.19-.76-.19-1.11-.01l-4.93 2.52c-.7.35-1.55.07-1.91-.62-.13-.26-.18-.55-.14-.84l.4-2.74c.19-1.34 1.03-2.51 2.23-3.12l5.49-2.78c.15-.08.2-.26.13-.4-.06-.12-.18-.18-.31-.16l-6.71.95c-1.02.15-2.06-.14-2.87-.79l-2.23-1.82c-.64-.51-.73-1.45-.22-2.09.24-.29.59-.48.97-.53l5.73-.74c.36-.04.68-.27.85-.6z";
function PremiumGlyph({ size = 18, color = '#248bda' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0.6 6.6 24.6 23.2" className="shrink-0">
      <path d={TG_PREMIUM_D} fill={color} />
    </svg>
  );
}
// Looks up a public Telegram username (name + photo) through /api/tg-user
function useTgLookup(value: string) {
  const [res, setRes] = useState<{ status: 'idle' | 'loading' | 'found' | 'notfound' | 'error'; name?: string; photo?: string; username?: string }>({ status: 'idle' });
  useEffect(() => {
    const u = cleanUsername(value);
    if (!u) { setRes({ status: 'idle' }); return; }
    if (!/^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(u)) { setRes({ status: 'notfound', username: u }); return; }
    setRes({ status: 'loading', username: u });
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 9000);
        const r = await fetch('/api/tg-user?u=' + encodeURIComponent(u), { signal: ctrl.signal });
        clearTimeout(to);
        const j = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (j && j.found) setRes({ status: 'found', name: j.name || u, photo: j.photo || '', username: j.username || u });
        else if (j && j.found === false) setRes({ status: 'notfound', username: u });
        else setRes({ status: 'error', username: u });
      } catch (_) {
        if (!cancelled) setRes({ status: 'error', username: u });
      }
    }, 550);
    return () => { cancelled = true; clearTimeout(t); };
  }, [value]);
  return res;
}

// ---- Escrow deal statuses ----
const ESC_STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: 'Waiting', cls: 'bg-white/10 text-[#c3cbd6]' },
  accepted: { label: 'Waiting for Payment', cls: 'bg-amber-400/15 text-amber-300' },
  item_sent: { label: 'Item in Transit', cls: 'bg-[#2481cc]/20 text-[#5fb1f5]' },
  item_received: { label: 'Item at Portals · Delivering', cls: 'bg-emerald-500/15 text-emerald-300' },
  paid: { label: 'Paid · Waiting for Item', cls: 'bg-[#2481cc]/20 text-[#5fb1f5]' },
  completed: { label: 'Completed', cls: 'bg-emerald-500/15 text-emerald-300' },
  disputed: { label: 'Dispute', cls: 'bg-red-500/15 text-red-300' },
  cancelled: { label: 'Cancelled', cls: 'bg-white/[0.06] text-[#8794a8]' },
  refunded: { label: 'Refunded', cls: 'bg-white/[0.06] text-[#8794a8]' },
};

// ---- Stars: 50 Stars = 0.7623 TON ----
const STARS_PRICE_PER_50 = 0.7623;
const STARS_MIN = 50;
const STARS_MAX = 10000000;
const STAR_PACKAGES = [50, 500, 2500];
const STAR_PACKAGES_MORE = [5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000, 2500000, 5000000, 10000000];
function starsToTon(n: number): number {
  return Math.round((n / 50) * STARS_PRICE_PER_50 * 10000) / 10000;
}
function fmtTon(v: number): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 4 });
}
function fmtStars(n: number): string {
  if (n >= 1000000) return (n / 1000000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'M';
  if (n >= 1000) return (n / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'K';
  return String(n);
}
function cleanUsername(v: string): string {
  return v.trim().replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '').replace(/^@/, '').split(/[/?\s]/)[0];
}
// Telegram Star icon, same drawing Fragment uses
const TG_STAR_D = "M 6.67 5.74 L 8.88 1.32 C 9.13 0.81 9.74 0.6 10.25 0.86 C 10.45 0.96 10.61 1.13 10.71 1.33 L 12.79 5.59 C 12.96 5.93 13.29 6.17 13.67 6.22 L 18.03 6.74 C 18.62 6.82 19.05 7.36 18.98 7.96 C 18.95 8.2 18.84 8.43 18.66 8.61 L 15.21 12.03 C 15.07 12.16 15.01 12.36 15.03 12.56 L 15.6 17.17 C 15.69 17.83 15.22 18.44 14.57 18.52 C 14.32 18.55 14.07 18.5 13.85 18.38 L 10.21 16.38 C 9.95 16.24 9.63 16.23 9.36 16.37 L 5.59 18.32 C 5.06 18.59 4.41 18.38 4.14 17.84 C 4.03 17.64 4 17.41 4.03 17.19 L 4.33 15.07 C 4.48 14.03 5.12 13.14 6.04 12.66 L 10.23 10.51 C 10.34 10.45 10.38 10.31 10.33 10.2 C 10.28 10.11 10.19 10.06 10.09 10.08 L 4.97 10.82 C 4.19 10.93 3.39 10.71 2.78 10.2 L 1.07 8.8 C 0.58 8.4 0.51 7.68 0.9 7.18 C 1.09 6.96 1.35 6.81 1.64 6.77 L 6.02 6.2 C 6.3 6.17 6.54 5.99 6.67 5.74 Z";
function TgStarDefs() {
  return (
    <defs>
      <linearGradient x1="25%" y1="0.825%" x2="74.92%" y2="107.86%" id="mkS2"><stop stopColor="#FFD951" offset="0%" /><stop stopColor="#FFB222" offset="100%" /></linearGradient>
      <linearGradient x1="50%" y1="0%" x2="50%" y2="99.8%" id="mkS3"><stop stopColor="#E58F0D" offset="0%" /><stop stopColor="#EB7915" offset="100%" /></linearGradient>
      <filter x="-5.2%" y="-5.3%" width="110.3%" height="110.6%" filterUnits="objectBoundingBox" id="mkS4">
        <feOffset dx="1" dy="1" in="SourceAlpha" result="o" />
        <feComposite in="o" in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1" result="i" />
        <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.657 0" type="matrix" in="i" />
      </filter>
    </defs>
  );
}
function TgStarShape({ x = 0, ring }: { x?: number; ring?: string }) {
  return (
    <g transform={`translate(${x},0)`} fill="none" fillRule="evenodd">
      {ring && <path d={TG_STAR_D} stroke={ring} strokeWidth="2.67" />}
      <path d={TG_STAR_D} fill="url(#mkS2)" />
      <path d={TG_STAR_D} fill="#000" filter="url(#mkS4)" />
      <path d={TG_STAR_D} stroke="url(#mkS3)" strokeWidth="0.89" />
      {ring && <path d="M 5.2 19 L 14 19 L 9.8 16.7 L 5.2 19 Z" fill={ring} />}
    </g>
  );
}
function StarGlyph({ size = 20 }: { size?: number; ring?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" className="shrink-0">
      <TgStarDefs />
      <TgStarShape />
    </svg>
  );
}
function StarStack({ n, size = 20, ring = '#1a2230' }: { n: number; size?: number; ring?: string }) {
  const count = n >= 10000 ? 5 : n >= 1500 ? 4 : n >= 100 ? 3 : 2;
  const w = 20 + 3 * (count - 1);
  return (
    <svg width={size * w / 20} height={size} viewBox={`0 0 ${w} 20`} className="shrink-0">
      <TgStarDefs />
      {Array.from({ length: count }).map((_, i) => (
        <TgStarShape key={i} x={3 * (count - 1 - i)} ring={ring} />
      ))}
    </svg>
  );
}
// Telegram-style rolling digits: only the digits that change slide in,
// up when the amount grows, down when it shrinks — never counts through other values
function TonFrac({ v }: { v: number }) {
  const t = fmtTon(v); const i = t.indexOf('.');
  if (i < 0) return <span dir="ltr" className="whitespace-nowrap tabular-nums">{t}</span>;
  return <span dir="ltr" className="whitespace-nowrap tabular-nums">{t.slice(0, i)}<span style={{ fontSize: '0.86em' }}>{t.slice(i)}</span></span>;
}
const PORTALS_LOGO = "data:image/jpeg;base64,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";
// Telegram-style blue verified badge (same look as @BotFather)
function VerifiedTick({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0" aria-label="Verified" >
      <defs><linearGradient id="mrktVg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3fb0ff" /><stop offset="1" stopColor="#1a8ae6" /></linearGradient></defs>
      <path fill="url(#mrktVg)" d="M12.00 0.50L12.56 0.57L13.10 0.79L13.61 1.11L14.09 1.51L14.53 1.92L14.94 2.30L15.36 2.62L15.79 2.85L16.26 3.00L16.78 3.06L17.34 3.08L17.94 3.10L18.56 3.16L19.15 3.29L19.68 3.52L20.13 3.87L20.48 4.32L20.71 4.85L20.84 5.44L20.90 6.06L20.92 6.66L20.94 7.22L21.00 7.74L21.15 8.21L21.38 8.64L21.70 9.06L22.08 9.47L22.49 9.91L22.89 10.39L23.21 10.90L23.43 11.44L23.50 12.00L23.43 12.56L23.21 13.10L22.89 13.61L22.49 14.09L22.08 14.53L21.70 14.94L21.38 15.36L21.15 15.79L21.00 16.26L20.94 16.78L20.92 17.34L20.90 17.94L20.84 18.56L20.71 19.15L20.48 19.68L20.13 20.13L19.68 20.48L19.15 20.71L18.56 20.84L17.94 20.90L17.34 20.92L16.78 20.94L16.26 21.00L15.79 21.15L15.36 21.38L14.94 21.70L14.53 22.08L14.09 22.49L13.61 22.89L13.10 23.21L12.56 23.43L12.00 23.50L11.44 23.43L10.90 23.21L10.39 22.89L9.91 22.49L9.47 22.08L9.06 21.70L8.64 21.38L8.21 21.15L7.74 21.00L7.22 20.94L6.66 20.92L6.06 20.90L5.44 20.84L4.85 20.71L4.32 20.48L3.87 20.13L3.52 19.68L3.29 19.15L3.16 18.56L3.10 17.94L3.08 17.34L3.06 16.78L3.00 16.26L2.85 15.79L2.62 15.36L2.30 14.94L1.92 14.53L1.51 14.09L1.11 13.61L0.79 13.10L0.57 12.56L0.50 12.00L0.57 11.44L0.79 10.90L1.11 10.39L1.51 9.91L1.92 9.47L2.30 9.06L2.62 8.64L2.85 8.21L3.00 7.74L3.06 7.22L3.08 6.66L3.10 6.06L3.16 5.44L3.29 4.85L3.52 4.32L3.87 3.87L4.32 3.52L4.85 3.29L5.44 3.16L6.06 3.10L6.66 3.08L7.22 3.06L7.74 3.00L8.21 2.85L8.64 2.62L9.06 2.30L9.47 1.92L9.91 1.51L10.39 1.11L10.90 0.79L11.44 0.57Z" />
      <path fill="none" stroke="#141b26" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" d="M7.6 12.3l3 3 5.9-6.1" />
    </svg>
  );
}
function AnimatedTon({ value, className = '' }: { value: number; className?: string }) {
  const text = fmtTon(value);
  const prevRef = useRef<{ text: string; value: number }>({ text, value });
  const [state, setState] = useState<{ text: string; prev: string; dir: 'up' | 'down' | ''; id: number }>({ text, prev: text, dir: '', id: 0 });
  useEffect(() => {
    const p = prevRef.current;
    if (p.text === text) return;
    setState(st => ({ text, prev: p.text, dir: value > p.value ? 'up' : 'down', id: st.id + 1 }));
    prevRef.current = { text, value };
  }, [text, value]);
  const cur = state.text;
  const prev = state.prev;
  // align by the decimal point so the same place values are compared
  const split = (t: string) => { const i = t.indexOf('.'); return i < 0 ? [t, ''] : [t.slice(0, i), t.slice(i)]; };
  const [ci, cf] = split(cur);
  const [pi, pf] = split(prev);
  const lenChanged = ci.length !== pi.length;
  return (
    <span className={'inline-flex tabular-nums ' + className} style={{ overflow: 'hidden', lineHeight: 1.15, alignItems: 'baseline' }}>
      {cur.split('').map((ch, i) => {
        let changed: boolean;
        if (i < ci.length) {
          const pIdx = pi.length - (ci.length - i);
          changed = lenChanged || pIdx < 0 || pi[pIdx] !== ch;
        } else {
          const fIdx = i - ci.length;
          changed = lenChanged || pf[fIdx] !== ch;
        }
        const anim = state.dir && changed;
        return (
          <span
            key={anim ? `${i}-${state.id}` : `${i}-s`}
            className={anim ? (state.dir === 'up' ? 'mk-dig-up' : 'mk-dig-down') : ''}
            style={{ display: 'inline-block', fontSize: i >= ci.length ? '0.86em' : undefined }}
          >{ch}</span>
        );
      })}
    </span>
  );
}

function MarketplaceContent() {
  const [activeTab, setActiveTab] = useState<'numbers' | 'gifts' | 'stars' | 'premium' | 'escrow'>('numbers');
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('desc');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [giftData, setGiftData] = useState<Item[] | null>(null);
  const [giftCol, setGiftCol] = useState('');
  const [giftFilter, setGiftFilter] = useState<'all' | 'sale' | 'black'>('all');
  const [showColSheet, setShowColSheet] = useState(false);
  const [colClosing, setColClosing] = useState(false);
  // Fragment-style Filters sheet: Collection / Model / Backdrop / Symbol
  const [giftAttr, setGiftAttr] = useState<Record<AttrKey, string[]>>({ model: [], backdrop: [], symbol: [] });
  const [showFilters, setShowFilters] = useState(false);
  const [filtersClosing, setFiltersClosing] = useState(false);
  const [openAttr, setOpenAttr] = useState<AttrKey | ''>('');
  const [attrSearch, setAttrSearch] = useState('');
  const [colSearch, setColSearch] = useState('');
  const [giftShown, setGiftShown] = useState(GIFT_PAGE);
  const giftSentinel = React.useRef<HTMLDivElement>(null);
  const [filterAuction, setFilterAuction] = useState<'all' | 'auctions' | 'direct'>('auctions');
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [bidAmount, setBidAmount] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSideMenu, setShowSideMenu] = useState(false);
  const [menuClosing, setMenuClosing] = useState(false);
  const [modalClosing, setModalClosing] = useState(false);
  const [cart, setCart] = useState<Item[]>([]);
  const [showCart, setShowCart] = useState(false);
  const [cartClosing, setCartClosing] = useState(false);
  const [cartBump, setCartBump] = useState(0);
  const [page, setPage] = useState<'games' | 'market' | 'gifts' | 'event' | 'profile'>('market');
  const [tgUser, setTgUser] = useState<any>(null);
  // Stars tab
  const [starRecipient, setStarRecipient] = useState('');
  const [starLookup, setStarLookup] = useState<{ status: 'idle' | 'loading' | 'found' | 'notfound' | 'error'; name?: string; photo?: string; username?: string }>({ status: 'idle' });
  const [starCustom, setStarCustom] = useState('');
  const [starPackage, setStarPackage] = useState<number>(50);
  const [starShowMore, setStarShowMore] = useState(false);
  const [starPaying, setStarPaying] = useState(false);
  const [starDone, setStarDone] = useState('');
  // Premium tab
  const [premRecipient, setPremRecipient] = useState('');
  const premLookup = useTgLookup(premRecipient);
  const [premMonths, setPremMonths] = useState<number>(12);
  const [premPaying, setPremPaying] = useState(false);
  const [premDone, setPremDone] = useState('');
  // Escrow tab (real deals through /api/deal)
  const [escView, setEscView] = useState<'home' | 'create' | 'deal'>('home');
  const [escDeals, setEscDeals] = useState<any[] | null>(null);
  const [escDeal, setEscDeal] = useState<any>(null);
  const [escSearch, setEscSearch] = useState('');
  const [escBusy, setEscBusy] = useState('');
  const [escErr, setEscErr] = useState('');
  const [escCopied, setEscCopied] = useState('');
  const [escForm, setEscForm] = useState<{ role: 'seller' | 'buyer'; type: 'nft' | 'gift'; title: string; itemRef: string; price: string }>({ role: 'seller', type: 'nft', title: '', itemRef: '', price: '' });
  const escPollRef = useRef<any>(null);
  const [escItem, setEscItem] = useState<{ owned: string; ownerName?: string } | null>(null);
  const inCart = (id: string) => cart.some(c => c.id === id);
  const toggleCart = (item: Item) => {
    setCart(prev => prev.some(c => c.id === item.id) ? prev.filter(c => c.id !== item.id) : [...prev, item]);
    setCartBump(b => b + 1);
  };
  const cartTotal = cart.reduce((sum, c) => sum + c.priceTon, 0);
  const closeCart = () => {
    setCartClosing(true);
    setTimeout(() => { setShowCart(false); setCartClosing(false); }, 200);
  };
  const closeSideMenu = () => {
    setMenuClosing(true);
    setTimeout(() => { setShowSideMenu(false); setMenuClosing(false); }, 200);
  };
  const closeModal = () => {
    setModalClosing(true);
    setTimeout(() => { setSelectedItem(null); setModalClosing(false); }, 200);
  };

  // Real TON Connect hooks
  const [tonConnectUI] = useTonConnectUI();

  // ---- Custom light Connect Wallet sheet (same TON Connect protocol, no heavy default window) ----
  const [walletList, setWalletList] = useState<any[]>([]);
  const [showWallets, setShowWallets] = useState(false);
  const [walletsClosing, setWalletsClosing] = useState(false);
  const [connectingTo, setConnectingTo] = useState<string | null>(null);
  const WALLET_ORDER = ['telegram-wallet', 'tonkeeper', 'mytonwallet', 'tonhub', 'bitgetTonWallet', 'okxTonWallet'];
  const [walletView, setWalletView] = useState<'main' | 'all' | 'qr' | 'info'>('main');
  const [qrImg, setQrImg] = useState('');
  const [qrLink, setQrLink] = useState('');
  const [qrCopied, setQrCopied] = useState(false);
  const qrRef = useRef<{ link: string; at: number } | null>(null);
  const connectLinkRef = useRef<{ app: string; link: string; at: number } | null>(null);
  const tapLockRef = useRef(0);
  const openWalletPicker = () => {
    if ((tonConnectUI as any).connected) return; // already connected: never start a second request
    setConnectingTo(null); setWalletView('main'); setShowWallets(true);
  };
  const closeWalletPicker = () => {
    setWalletsClosing(true);
    setTimeout(() => { setShowWallets(false); setWalletsClosing(false); setConnectingTo(null); setWalletView('main'); }, 200);
  };
  const openDefaultModal = () => { setShowWallets(false); setWalletsClosing(false); tonConnectUI.openModal(); };
  // Open a wallet link from inside Telegram (t.me links stay in Telegram, others open the wallet app)
  const openExternal = (link: string) => {
    const tg = (window as any).Telegram?.WebApp;
    if (/^https:\/\/t\.me\//.test(link) && tg?.openTelegramLink) tg.openTelegramLink(link);
    else if (tg?.openLink && tg.initData) tg.openLink(link);
    else window.open(link, '_blank');
  };
  // QR: one universal TON Connect link for every wallet (reused while it is fresh, so scanning = one request)
  const openQr = async () => {
    setWalletView('qr');
    if ((tonConnectUI as any).connected) return;
    const now = Date.now();
    let link = qrRef.current && now - qrRef.current.at < 5 * 60 * 1000 ? qrRef.current.link : '';
    if (!link) {
      setQrImg(''); setQrLink('');
      const c: any = (tonConnectUI as any).connector;
      if (!c) return;
      try {
        let list: any[] = walletList;
        if (!list.length) { try { list = await tonConnectUI.getWallets(); } catch (_) { list = []; } }
        const bridges = Array.from(new Set(list.filter((w: any) => w.bridgeUrl).map((w: any) => w.bridgeUrl))).map(b => ({ bridgeUrl: b }));
        const l = c.connect(bridges.length ? bridges : [{ bridgeUrl: 'https://bridge.tonapi.io/bridge' }]);
        if (typeof l !== 'string') return;
        link = l;
        qrRef.current = { link, at: now };
        connectLinkRef.current = null; // old wallet link is replaced by this one
      } catch (_) { return; }
    }
    setQrLink(link);
    try { setQrImg(await QRCode.toDataURL(link, { margin: 1, width: 520, errorCorrectionLevel: 'M', color: { dark: '#0f0f0f', light: '#f1f2f4' } })); } catch (_) {}
  };
  // Keeps the wallet connection alive: after the Mini App sits in the background for a long time the
  // live line to the wallet can die silently, so requests never reach the wallet. Reopen it (cheap, no UI).
  const wakeRef = useRef(0);
  const wakeBridge = (force = false) => {
    const now = Date.now();
    if (!force && now - wakeRef.current < 1500) return;
    wakeRef.current = now;
    try { const c: any = (tonConnectUI as any).connector; const r = c?.unPauseConnection?.(); if (r && r.catch) r.catch(() => {}); } catch (_) {}
  };
  const rememberWallet = (w: any) => {
    try { localStorage.setItem('mrkt_wallet', JSON.stringify({ appName: w.appName, name: w.name, universalLink: w.universalLink || '', deepLink: w.deepLink || '' })); } catch (_) {}
  };
  const connectTo = (w: any) => {
    const c: any = (tonConnectUI as any).connector;
    if (!c) { openDefaultModal(); return; }
    if ((tonConnectUI as any).connected) { closeWalletPicker(); return; }
    // ignore double taps
    const now = Date.now();
    if (now - tapLockRef.current < 900) return;
    tapLockRef.current = now;
    rememberWallet(w);
    setConnectingTo(w.appName);
    // an old unanswered request (older than 2 minutes) is dropped, so a fresh one is made
    if (connectLinkRef.current && now - connectLinkRef.current.at > 2 * 60 * 1000) connectLinkRef.current = null;
    try {
      const cached = connectLinkRef.current;
      const fresh = cached && cached.app === w.appName && now - cached.at < 2 * 60 * 1000;
      if ((w.injected || w.embedded) && w.jsBridgeKey) {
        if (fresh) return;
        connectLinkRef.current = { app: w.appName, link: '', at: now };
        qrRef.current = null;
        c.connect({ jsBridgeKey: w.jsBridgeKey });
        return;
      }
      // Same wallet tapped again within 15s: do nothing, the wallet already has this request
      if (fresh && cached!.link && now - cached!.at < 15000) return;
      // Same wallet tapped again: reopen the SAME request instead of creating a new one
      let link = fresh && cached!.link ? cached!.link : '';
      if (!link) {
        const l = c.connect({ universalLink: w.universalLink, bridgeUrl: w.bridgeUrl });
        if (typeof l !== 'string') return;
        link = l;
        connectLinkRef.current = { app: w.appName, link, at: now };
        qrRef.current = null;
      }
      // ret=none: after approving, the wallet does not try to jump back by itself
      // (Tonkeeper shows "unknown error" when that jump back fails). The user returns with Back.
      if (!/^https:\/\/t\.me\//.test(link) && !/[?&]ret=/.test(link)) link += (link.includes('?') ? '&' : '?') + 'ret=none';
      openExternal(link);
    } catch (_) {
      openDefaultModal();
    }
  };
  // Payments: open the connected wallet app ourselves so the confirm request shows up right away
  const openWalletForPayment = () => {
    const ui: any = tonConnectUI;
    const w: any = ui.wallet;
    if (!w || w.provider === 'injected') return;
    let info: any = null;
    try { info = JSON.parse(localStorage.getItem('mrkt_wallet') || 'null'); } catch (_) {}
    const appName = w.device?.appName;
    if (!info || (appName && info.appName !== appName && (info.name || '').toLowerCase() !== String(appName).toLowerCase())) {
      info = walletList.find((x: any) => x.appName === appName || (x.name || '').toLowerCase() === String(appName || '').toLowerCase()) || (w.universalLink ? w : null);
    }
    const ul: string = info?.universalLink || '';
    if (!ul) return;
    if (/^https:\/\/t\.me\//.test(ul)) { openExternal(ul); return; }
    openExternal(ul + (ul.includes('?') ? '&' : '?') + 'ret=back'); // return to the Mini App after confirming
  };
  const payWithWallet = async (tx: any) => {
    wakeBridge(true); // make sure the wallet's answer can come back, even after a long pause
    const p = tonConnectUI.sendTransaction(tx, { returnStrategy: 'none', skipRedirectToWallet: 'always' } as any);
    openWalletForPayment(); // same tap = Telegram lets the wallet open instantly
    return p;
  };
  // Reopen the wallet line every time the Mini App comes back to the front
  useEffect(() => {
    const onVis = () => { if (!document.hidden) wakeBridge(); };
    const onFront = () => wakeBridge();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onFront);
    window.addEventListener('pageshow', onFront);
    window.addEventListener('online', onFront);
    const tg = (window as any).Telegram?.WebApp;
    try { tg?.onEvent?.('activated', onFront); } catch (_) {}
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onFront);
      window.removeEventListener('pageshow', onFront);
      window.removeEventListener('online', onFront);
      try { tg?.offEvent?.('activated', onFront); } catch (_) {}
    };
  }, [tonConnectUI]);
  // Close the sheet as soon as a wallet gets connected
  useEffect(() => {
    const off = tonConnectUI.onStatusChange((w: any) => { connectLinkRef.current = null; qrRef.current = null; if (w) { setShowWallets(false); setWalletsClosing(false); setConnectingTo(null); } });
    return () => { try { off(); } catch (_) {} };
  }, [tonConnectUI]);

  // Warm up the Connect Wallet window: fetch the wallets list and their icons in the background
  // right after start, so the window opens instantly instead of loading when tapped.
  useEffect(() => {
    let cancelled = false;
    const warm = () => {
      tonConnectUI.getWallets().then((wallets: any[]) => {
        if (cancelled) return;
        const ranked = [...wallets].sort((a, b) => {
          const ia = WALLET_ORDER.indexOf(a.appName), ib = WALLET_ORDER.indexOf(b.appName);
          return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
        });
        setWalletList(ranked);
        wallets.forEach(w => {
          if (!w?.imageUrl) return;
          const img = new Image();
          img.decoding = 'async';
          img.src = w.imageUrl;
        });
      }).catch(() => {});
    };
    const t = setTimeout(warm, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [tonConnectUI]);
  const userFriendlyAddress = useTonAddress();
  const rawWallet = useTonWallet();

  // Reactive state so wallet changes instantly update without page refresh
  const [activeAddress, setActiveAddress] = useState<string>(userFriendlyAddress || '');

  useEffect(() => {
    const syncWallet = () => {
      const addr = userFriendlyAddress || (tonConnectUI.account ? tonConnectUI.account.address : '');
      const isConnected = !!(tonConnectUI.connected || rawWallet || tonConnectUI.account);
      setActiveAddress(isConnected ? addr : '');
    };

    syncWallet();

    const unsubscribe = tonConnectUI.onStatusChange((wallet) => {
      if (wallet && wallet.account) {
        setActiveAddress(userFriendlyAddress || wallet.account.address);
      } else {
        setActiveAddress('');
      }
    });

    const handleFocus = () => {
      syncWallet();
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);

    return () => {
      unsubscribe();
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [tonConnectUI, userFriendlyAddress, rawWallet]);

  // ---- Splash: preload every NFT image first, progress bar fills, then the app opens ----
  const [booting, setBooting] = useState(true);
  const [splashOut, setSplashOut] = useState(false);
  const [loadPct, setLoadPct] = useState(0);
  useEffect(() => {
    let done = false;
    const finish = () => {
      if (done) return; done = true;
      setLoadPct(100);
      setTimeout(() => { setSplashOut(true); setTimeout(() => setBooting(false), 400); }, 350);
    };
    const slugs = Array.from(new Set(Object.values(DATA).flatMap(d => d.items).filter(i => i.slug).map(i => i.slug as string)));
    const total = slugs.length + 2; // +1 fonts, +1 gifts list
    let loaded = 0;
    const tick = () => { loaded++; setLoadPct(Math.min(99, Math.round((loaded / total) * 100))); };
    const preload = (slug: string) => new Promise<void>(resolve => {
      const img = new Image();
      let tried = false;
      img.decoding = 'async';
      img.onload = () => { (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => { tick(); resolve(); }); };
      img.onerror = () => { if (!tried) { tried = true; img.src = giftImgRemote(slug); } else { tick(); resolve(); } };
      img.src = giftImg(slug);
    });
    const fonts = ((document as any).fonts?.ready ?? Promise.resolve()).then(tick);
    const minWait = new Promise(r => setTimeout(r, 1200));
    // Real gifts list: fetch it and preload the first cards' pictures, so Gifts looks final from the first moment
    const giftsReady = loadGiftsList().then(list => {
      setGiftData(list);
      const first = [...list].sort((a, b) => (Number(isBlackGift(b)) - Number(isBlackGift(a))) || (b.priceTon - a.priceTon)).slice(0, 12);
      return Promise.all(first.map(it => new Promise<void>(resolve => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => { (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => resolve()); };
        img.onerror = () => resolve();
        img.src = it.image as string;
      })));
    }).catch(() => {}).then(tick);
    Promise.all([minWait, fonts, giftsReady, ...slugs.map(preload)]).then(finish);
    const cap = setTimeout(finish, 15000);
    return () => clearTimeout(cap);
  }, []);

  // ---- Stop the pull/stretch at the top and bottom of any scroll area ----
  // Android: block the very first move toward an edge (before the browser starts scrolling),
  // so the WebView never gets a chance to stretch. iOS: keep scrollers 1px away from the edge.
  useEffect(() => {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || ((window as any).Telegram?.WebApp?.platform === 'ios');
    let lastY = 0, startX = 0, startY = 0, locked: 'none' | 'x' | 'y' = 'none';
    const scrollableParent = (el: Element | null): HTMLElement | null => {
      while (el && el !== document.documentElement) {
        const h = el as HTMLElement;
        const oy = getComputedStyle(h).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && h.scrollHeight > h.clientHeight + 1) return h;
        el = h.parentElement;
      }
      return null;
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      lastY = startY = e.touches[0].clientY; startX = e.touches[0].clientX; locked = 'none';
      if (isIOS) {
        const sc = scrollableParent(e.target as Element);
        if (sc) {
          const max = sc.scrollHeight - sc.clientHeight;
          if (sc.scrollTop <= 0) sc.scrollTop = 1;
          else if (sc.scrollTop >= max) sc.scrollTop = max - 1;
        }
      }
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const y = e.touches[0].clientY, x = e.touches[0].clientX;
      if (locked === 'none') locked = Math.abs(x - startX) > Math.abs(y - startY) ? 'x' : 'y';
      const dy = y - lastY;
      lastY = y;
      if (locked === 'x' || dy === 0) return;
      const sc = scrollableParent(e.target as Element);
      if (!sc) { if (e.cancelable) e.preventDefault(); return; }
      const atTop = sc.scrollTop <= 0;
      const atBottom = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1;
      if ((atTop && dy > 0) || (atBottom && dy < 0)) { if (e.cancelable) e.preventDefault(); }
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    return () => { document.removeEventListener('touchstart', onStart); document.removeEventListener('touchmove', onMove); };
  }, []);

  const [safeTop, setSafeTop] = useState(0);
  const [safeBottom, setSafeBottom] = useState(0);

  // Keyboard open (search etc.): keep the bottom bar where it is instead of riding up on the keyboard
  const [kbOpen, setKbOpen] = useState(false);
  const [kbBase, setKbBase] = useState(0);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isField = (el: any) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
    const curH = () => (window as any).visualViewport?.height || window.innerHeight;
    let maxH = curH();
    let lastW = window.innerWidth;
    const check = () => {
      const h = curH();
      // screen turned or Telegram changed size: start measuring again
      if (Math.abs(window.innerWidth - lastW) > 40) { lastW = window.innerWidth; maxH = h; }
      if (h > maxH) maxH = h;
      const field = isField(document.activeElement);
      // no text field in focus = no keyboard: the full height is whatever we have now
      if (!field) maxH = h;
      setKbBase(maxH);
      setKbOpen(field && h < maxH - 150);
    };
    // back from the background (after hours or days): forget old sizes, drop a stuck keyboard focus
    const reset = () => {
      const a: any = document.activeElement;
      if (document.hidden) { try { if (isField(a)) a.blur(); } catch (_) {} setKbOpen(false); return; }
      maxH = curH(); lastW = window.innerWidth; setKbBase(maxH); setKbOpen(false);
      setTimeout(check, 250); setTimeout(check, 900);
    };
    const onIn = (e: any) => { if (isField(e.target)) { setKbBase(maxH); setTimeout(check, 350); } };
    const onOut = () => setTimeout(check, 120);
    const tgw = (window as any).Telegram?.WebApp;
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('pageshow', reset);
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', reset);
    (window as any).visualViewport?.addEventListener('resize', check);
    try { tgw?.onEvent?.('activated', reset); tgw?.onEvent?.('deactivated', reset); } catch (_) {}
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
      document.removeEventListener('visibilitychange', reset);
      window.removeEventListener('pageshow', reset);
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', reset);
      (window as any).visualViewport?.removeEventListener('resize', check);
      try { tgw?.offEvent?.('activated', reset); tgw?.offEvent?.('deactivated', reset); } catch (_) {}
    };
  }, []);

  const [tgReady, setTgReady] = useState(typeof window !== 'undefined' && !!(window as any).Telegram?.WebApp);

  useEffect(() => {
    if (tgReady || typeof document === 'undefined') return;
    loadScriptWithFallback(['/telegram-web-app.js', 'https://telegram.org/js/telegram-web-app.js'], 4000)
      .then(() => setTgReady(true))
      .catch(() => {});
  }, [tgReady]);

  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp) {
      const tg = (window as any).Telegram.WebApp;
      tg.ready();
      setTgUser(tg.initDataUnsafe?.user || null);
      // Full screen that stays: asked again after loading, when Telegram brings the app back, and on the first tap
      let fsFails = 0;
      const goFull = () => {
        try { tg.expand?.(); } catch (_) {}
        try { if (["android","ios"].includes(tg.platform) && tg.isVersionAtLeast?.("8.0") && !tg.isFullscreen && fsFails < 4) tg.requestFullscreen(); } catch (_) {}
        // Like Telegram's own Market: pulling down won't close the Mini App
        try { tg.disableVerticalSwipes?.(); } catch (_) {}
        try { tg.isVerticalSwipesEnabled = false; } catch (_) {}
      };
      const onFsFail = () => { fsFails++; };
      const onBack = () => { if (!document.hidden) { goFull(); setTimeout(goFull, 400); setTimeout(updateSafeTopRef, 600); } };
      const onTap = () => { if (!tg.isFullscreen || !tg.isExpanded) goFull(); };
      goFull(); setTimeout(goFull, 350); setTimeout(goFull, 1200);
      tg.onEvent?.('fullscreenFailed', onFsFail);
      tg.onEvent?.('activated', onBack);
      document.addEventListener('visibilitychange', onBack);
      window.addEventListener('pageshow', onBack);
      document.addEventListener('pointerdown', onTap, { passive: true });
      const updateSafeTopRef = () => updateSafeTop();
      tg.headerColor = '#121820';
      tg.backgroundColor = '#121820';

      // Full screen mode: keep the header below Telegram's Close / menu buttons
      const updateSafeTop = () => {
        const sys = tg.safeAreaInset?.top || 0;
        const content = tg.contentSafeAreaInset?.top || 0;
        let top = sys + content;
        // Older Telegram versions: full screen but no inset reported
        if (tg.isFullscreen && top < 60) top = 92;
        setSafeTop(top);
        // Bottom: keep the nav bar above Android's buttons (Back / Home / Recent)
        let bottom = (tg.safeAreaInset?.bottom || 0) + (tg.contentSafeAreaInset?.bottom || 0);
        if (tg.isFullscreen && tg.platform === 'android' && bottom < 40) bottom = 48;
        setSafeBottom(bottom);
      };
      updateSafeTop();
      setTimeout(updateSafeTop, 300);
      setTimeout(updateSafeTop, 1000);
      tg.onEvent?.('safeAreaChanged', updateSafeTop);
      tg.onEvent?.('contentSafeAreaChanged', updateSafeTop);
      tg.onEvent?.('fullscreenChanged', updateSafeTop);
      tg.onEvent?.('viewportChanged', updateSafeTop);
      return () => {
        tg.offEvent?.('fullscreenFailed', onFsFail);
        tg.offEvent?.('activated', onBack);
        document.removeEventListener('visibilitychange', onBack);
        window.removeEventListener('pageshow', onBack);
        document.removeEventListener('pointerdown', onTap);
        tg.offEvent?.('safeAreaChanged', updateSafeTop);
        tg.offEvent?.('contentSafeAreaChanged', updateSafeTop);
        tg.offEvent?.('fullscreenChanged', updateSafeTop);
        tg.offEvent?.('viewportChanged', updateSafeTop);
      };
    }
  }, [tgReady]);

  // Old copy kept by the phone: if a newer version is on the server, load it (also after a long pause)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mineSrc = () => (Array.from(document.querySelectorAll('script[src]')).map((x: any) => x.getAttribute('src') || '').find(x => /\/assets\/[^/]+\.js/.test(x)) || '');
    const reloadFresh = () => {
      try {
        const last = Number(sessionStorage.getItem('mrkt_reload_at') || 0);
        if (Date.now() - last < 120000) return; // at most once every 2 minutes, never a loop
        sessionStorage.setItem('mrkt_reload_at', String(Date.now()));
        const u = new URL(location.href); u.searchParams.set('_v', String(Date.now()));
        location.replace(u.toString()); // keeps Telegram's data in the # part
      } catch (_) { location.reload(); }
    };
    const check = async () => {
      const mine = mineSrc(); if (!mine) return;
      try {
        const r = await fetch('/?_=' + Date.now(), { cache: 'no-store' });
        const t = await r.text();
        const m = t.match(/\/assets\/[^"'\s]+\.js/);
        if (m && !mine.endsWith(m[0])) reloadFresh();
      } catch (_) {}
    };
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > 10 * 60 * 1000) check();
    };
    const onChunkFail = (e: any) => { try { e?.preventDefault?.(); } catch (_) {} reloadFresh(); };
    const first = setTimeout(check, 2500);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('vite:preloadError', onChunkFail as any);
    return () => { clearTimeout(first); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('vite:preloadError', onChunkFail as any); };
  }, []);

  const handleWalletClick = async () => {
    try {
      if (tonConnectUI.connected) {
        const a = userFriendlyAddress || tonConnectUI.account?.address || '';
        if (a) setActiveAddress(a);
        return;
      }
    } catch (_) {}
    openWalletPicker();
  };

  const handleDisconnect = async () => {
    try {
      await tonConnectUI.disconnect();
    } catch (e) {
      console.log('Disconnect error:', e);
    }
    setActiveAddress('');
    setShowSideMenu(false);
  };

  const currentCategory = DATA[activeTab] || DATA.numbers;

  // Load the big gifts list once, only when the Gifts tab is opened
  useEffect(() => {
    if (activeTab !== 'gifts' || giftData) return;
    let off = false;
    loadGiftsList().then(list => { if (!off) setGiftData(list); }).catch(() => { if (!off) setGiftData([]); });
    return () => { off = true; };
  }, [activeTab, giftData]);
  useEffect(() => { setGiftShown(GIFT_PAGE); }, [activeTab, search, sortMode, giftCol, giftFilter, giftAttr]);
  useEffect(() => { setGiftAttr({ model: [], backdrop: [], symbol: [] }); setAttrSearch(''); }, [giftCol]);
  useEffect(() => { setShowSortMenu(false); setShowFilterMenu(false); }, [activeTab]);

  const allItems = activeTab === 'gifts' ? (giftData === null ? [] : giftData.length ? giftData : currentCategory.items) : currentCategory.items;
  const q = search.trim().toLowerCase();
  let items = allItems.filter(item => {
    if (activeTab === 'gifts') {
      if (giftCol && item.col !== giftCol) return false;
      if (giftFilter === 'black' && !isBlackGift(item)) return false;
      for (const k of ['model', 'backdrop', 'symbol'] as AttrKey[]) {
        const sel = giftAttr[k];
        if (sel.length && !sel.includes(item.attrs?.[k]?.[0] || '')) return false;
      }
    }
    if (activeTab === 'numbers' && filterAuction === 'auctions' && !/left/.test(item.timeLeft)) return false;
    if (!q) return true;
    if (item.name.toLowerCase().includes(q) || item.subtext.toLowerCase().includes(q)) return true;
    const a = item.attrs;
    return !!a && [a.model?.[0], a.backdrop?.[0], a.symbol?.[0]].some(v => v && v.toLowerCase().includes(q));
  });

  if (sortMode === 'desc' && activeTab === 'gifts') {
    // default: Black backdrops first, then the most valuable
    items = [...items].sort((a, b) => (Number(isBlackGift(b)) - Number(isBlackGift(a))) || (b.priceTon - a.priceTon));
  } else if (sortMode === 'desc') {
    items = [...items].sort((a, b) => b.priceTon - a.priceTon);
  } else if (sortMode === 'asc') {
    items = [...items].sort((a, b) => a.priceTon - b.priceTon);
  } else if (sortMode === 'recent') {
    items = [...items].sort((a, b) => (a.listed ?? 99999) - (b.listed ?? 99999));
  } else {
    items = [...items].sort((a, b) => hoursLeft(a) - hoursLeft(b));
  }
  const closeColSheet = () => { setColClosing(true); setTimeout(() => { setShowColSheet(false); setColClosing(false); setColSearch(''); }, 200); };
  const giftCols = giftData ? GIFT_COLS_CACHE : [];
  const giftColName = giftCols.find(c => c.slug === giftCol)?.name;
  // Values (with how many gifts have each) for Model / Backdrop / Symbol, inside the chosen collection
  const attrValues = React.useMemo(() => {
    const out: Record<AttrKey, [string, number][]> = { model: [], backdrop: [], symbol: [] };
    if (!giftData) return out;
    const maps: Record<AttrKey, Map<string, number>> = { model: new Map(), backdrop: new Map(), symbol: new Map() };
    for (const it of giftData) {
      if (giftCol && it.col !== giftCol) continue;
      for (const k of ['model', 'backdrop', 'symbol'] as AttrKey[]) {
        const v = it.attrs?.[k]?.[0];
        if (v) maps[k].set(v, (maps[k].get(v) || 0) + 1);
      }
    }
    for (const k of ['model', 'backdrop', 'symbol'] as AttrKey[]) out[k] = [...maps[k].entries()].sort((a, b) => b[1] - a[1]);
    return out;
  }, [giftData, giftCol]);
  const attrActive = (['model', 'backdrop', 'symbol'] as AttrKey[]).filter(k => giftAttr[k].length);
  const isChecked = (k: AttrKey, v: string) => !giftAttr[k].length || giftAttr[k].includes(v);
  const toggleAttr = (k: AttrKey, v: string) => {
    const all = attrValues[k].map(x => x[0]);
    const cur = giftAttr[k].length ? giftAttr[k].filter(x => x !== NONE) : all;
    let next = cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v];
    if (next.length === all.length) next = [];
    else if (!next.length) next = [NONE];
    setGiftAttr(a => ({ ...a, [k]: next }));
  };
  const closeFilters = () => { setFiltersClosing(true); setTimeout(() => { setShowFilters(false); setFiltersClosing(false); setOpenAttr(''); setAttrSearch(''); }, 200); };
  const filterCount = (giftCol ? 1 : 0) + attrActive.length;
  const giftTotal = items.length;
  const giftItems = activeTab === 'gifts' ? items.slice(0, giftShown) : items;

  // Show 60 more gifts each time the bottom of the grid comes into view
  useEffect(() => {
    const el = giftSentinel.current;
    if (!el || activeTab !== 'gifts' || giftShown >= giftTotal) return;
    const io = new IntersectionObserver(es => { if (es[0].isIntersecting) setGiftShown(n => n + GIFT_PAGE); }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [activeTab, giftShown, giftTotal]);

  // Handle real bid or buy transaction via TON Connect
  const handlePlaceBid = async () => {
    // If wallet not connected yet, open TonConnect modal
    const targetAddress = activeAddress || userFriendlyAddress || (rawWallet?.account ? rawWallet.account.address : '');
    if (!targetAddress) {
      openWalletPicker();
      return;
    }

    if (!selectedItem) return;

    const offerVal = selectedItem.slug ? selectedItem.priceTon : (parseFloat(bidAmount) || selectedItem.priceTon);
    if (offerVal <= 0) return;

    try {
      setIsSubmitting(true);
      const nanoTons = (BigInt(Math.round(offerVal * 1e9))).toString();
      const orderCode = makeOrderCode();

      const transactionPayload: any = {
        validUntil: Math.floor(Date.now() / 1000) + 600,
        network: '-239',
        messages: [
          {
            address: OWNER_RECIPIENT_WALLET,
            amount: nanoTons,
            payload: commentPayload(orderCode),
          },
        ],
      };

      await payWithWallet(transactionPayload);
      reportOrder({
        code: orderCode,
        items: [{ name: `${selectedItem.name}${selectedItem.subtext && selectedItem.slug ? ' ' + selectedItem.subtext : ''}`, priceTon: offerVal }],
        totalTon: offerVal,
        buyerWallet: targetAddress
      });
      setSelectedItem(null);
      setBidAmount('');
    } catch (err: any) {
      console.log('Transaction error or cancelled:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Pay for every gift in the cart with one TON transaction
  const handleCartCheckout = async () => {
    const targetAddress = activeAddress || userFriendlyAddress || (rawWallet?.account ? rawWallet.account.address : '');
    if (!targetAddress) {
      openWalletPicker();
      return;
    }
    if (cart.length === 0 || cartTotal <= 0) return;
    try {
      setIsSubmitting(true);
      const nanoTons = (BigInt(Math.round(cartTotal * 1e9))).toString();
      const orderCode = makeOrderCode();
      await payWithWallet({
        validUntil: Math.floor(Date.now() / 1000) + 600,
        network: '-239',
        messages: [{ address: OWNER_RECIPIENT_WALLET, amount: nanoTons, payload: commentPayload(orderCode) }],
      } as any);
      reportOrder({
        code: orderCode,
        items: cart.map((c: any) => ({ name: `${c.name}${c.subtext ? ' ' + c.subtext : ''}`, priceTon: c.priceTon })),
        totalTon: cartTotal,
        buyerWallet: targetAddress
      });
      setCart([]);
      closeCart();
    } catch (err: any) {
      console.log('Cart transaction error or cancelled:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Find the Telegram profile for the username typed in the Stars tab
  useEffect(() => {
    const u = cleanUsername(starRecipient);
    if (!u) { setStarLookup({ status: 'idle' }); return; }
    if (!/^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(u)) { setStarLookup({ status: 'notfound', username: u }); return; }
    setStarLookup({ status: 'loading', username: u });
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 9000);
        const r = await fetch('/api/tg-user?u=' + encodeURIComponent(u), { signal: ctrl.signal });
        clearTimeout(to);
        const j = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (j && j.found) setStarLookup({ status: 'found', name: j.name || u, photo: j.photo || '', username: j.username || u });
        else if (j && j.found === false) setStarLookup({ status: 'notfound', username: u });
        else setStarLookup({ status: 'error', username: u });
      } catch (_) {
        if (!cancelled) setStarLookup({ status: 'error', username: u });
      }
    }, 550);
    return () => { cancelled = true; clearTimeout(t); };
  }, [starRecipient]);

  const starCustomNum = parseInt(starCustom.replace(/[^0-9]/g, ''), 10);
  const starAmount = starCustom ? (isNaN(starCustomNum) ? 0 : starCustomNum) : starPackage;
  const starAmountValid = starAmount >= STARS_MIN && starAmount <= STARS_MAX;
  const starTotal = starAmountValid ? starsToTon(starAmount) : 0;
  const starCanBuy = starAmountValid && starLookup.status === 'found' && !starPaying;

  const handleBuyStars = async () => {
    const targetAddress = activeAddress || userFriendlyAddress || (rawWallet?.account ? rawWallet.account.address : '');
    if (!targetAddress) { openWalletPicker(); return; }
    if (!starCanBuy) return;
    try {
      setStarPaying(true);
      const nanoTons = (BigInt(Math.round(starTotal * 1e9))).toString();
      const orderCode = makeOrderCode();
      await payWithWallet({
        validUntil: Math.floor(Date.now() / 1000) + 600,
        network: '-239',
        messages: [{ address: OWNER_RECIPIENT_WALLET, amount: nanoTons, payload: commentPayload(orderCode) }],
      } as any);
      reportOrder({
        code: orderCode,
        items: [{ name: `${starAmount.toLocaleString('en-US')} Telegram Stars → @${starLookup.username}`, priceTon: starTotal }],
        totalTon: starTotal,
        buyerWallet: targetAddress
      });
      setStarDone(`${starAmount.toLocaleString('en-US')} Stars for @${starLookup.username} — order ${orderCode}`);
    } catch (err: any) {
      console.log('Stars transaction error or cancelled:', err);
    } finally {
      setStarPaying(false);
    }
  };

  const premPlan = PREMIUM_PLANS.find(p => p.months === premMonths) || PREMIUM_PLANS[0];
  const premCanBuy = premLookup.status === 'found' && !premPaying;
  const handleBuyPremium = async () => {
    const targetAddress = activeAddress || userFriendlyAddress || (rawWallet?.account ? rawWallet.account.address : '');
    if (!targetAddress) { openWalletPicker(); return; }
    if (!premCanBuy) return;
    try {
      setPremPaying(true);
      const nanoTons = (BigInt(Math.round(premPlan.ton * 1e9))).toString();
      const orderCode = makeOrderCode();
      await payWithWallet({
        validUntil: Math.floor(Date.now() / 1000) + 600,
        network: '-239',
        messages: [{ address: OWNER_RECIPIENT_WALLET, amount: nanoTons, payload: commentPayload(orderCode) }],
      } as any);
      reportOrder({
        code: orderCode,
        items: [{ name: `Telegram Premium ${premPlan.label} → @${premLookup.username}`, priceTon: premPlan.ton }],
        totalTon: premPlan.ton,
        buyerWallet: targetAddress
      });
      setPremDone(`Premium ${premPlan.label} for @${premLookup.username} — order ${orderCode}`);
    } catch (err: any) {
      console.log('Premium transaction error or cancelled:', err);
    } finally {
      setPremPaying(false);
    }
  };

  // ---- Escrow deals ----
  const escApi = async (action: string, extra: any = {}) => {
    const initData = (window as any).Telegram?.WebApp?.initData || '';
    const r = await fetch('/api/deal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, initData, ...extra }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || 'Connection problem, try again');
    return j;
  };
  const escWallet = () => activeAddress || userFriendlyAddress || '';
  const escLoadMine = async () => {
    try { const j = await escApi('mine'); setEscDeals(j.deals || []); } catch (e: any) { setEscDeals([]); setEscErr(e.message); }
  };
  const escOpen = async (id: string) => {
    const clean = id.trim().toUpperCase().replace(/^.*(DEAL-[A-Z0-9]{6}).*$/, '$1');
    if (!/^DEAL-[A-Z0-9]{6}$/.test(clean)) { setEscErr('Enter a Deal ID like DEAL-7K2P9Q'); return; }
    setEscErr(''); setEscBusy('open');
    try { const j = await escApi('get', { id: clean }); setEscDeal(j.deal); setEscView('deal'); }
    catch (e: any) { setEscErr(e.message); }
    finally { setEscBusy(''); }
  };
  const escAct = async (action: string, extra: any = {}) => {
    if (!escDeal) return;
    setEscErr(''); setEscBusy(action);
    try { const j = await escApi(action, { id: escDeal.id, ...extra }); setEscDeal(j.deal); }
    catch (e: any) { setEscErr(e.message); }
    finally { setEscBusy(''); }
  };
  const escCreate = async () => {
    const price = parseFloat(escForm.price.replace(',', '.'));
    if (!escForm.itemRef.trim()) { setEscErr(escForm.type === 'nft' ? 'Add the NFT address or link' : 'Add the gift link'); return; }
    if (!(price >= 0.1)) { setEscErr('Enter a price of at least 0.1'); return; }
    if (escForm.role === 'seller' && !escWallet()) { openWalletPicker(); return; }
    setEscErr(''); setEscBusy('create');
    try {
      const j = await escApi('create', { ...escForm, priceTon: price, wallet: escWallet() });
      setEscDeal(j.deal); setEscView('deal');
      setEscForm(f => ({ ...f, title: '', itemRef: '', price: '' }));
      setEscDeals(null);
    } catch (e: any) { setEscErr(e.message); }
    finally { setEscBusy(''); }
  };
  const escAccept = async () => {
    if (escDeal?.creatorRole === 'buyer' && !escWallet()) { openWalletPicker(); return; }
    await escAct('accept', { wallet: escWallet() });
  };
  const escPay = async () => {
    if (!escDeal) return;
    if (!escWallet()) { openWalletPicker(); return; }
    setEscErr(''); setEscBusy('pay');
    try {
      await payWithWallet({
        validUntil: Math.floor(Date.now() / 1000) + 600,
        network: '-239',
        messages: [{ address: escDeal.escrowWallet || OWNER_RECIPIENT_WALLET, amount: (BigInt(Math.round(escDeal.priceTon * 1e9))).toString(), payload: commentPayload(escDeal.id) }],
      } as any);
      setEscDeal((d: any) => d ? { ...d, _checking: true } : d);
    } catch (e: any) {
      setEscErr(e?.message || 'Payment cancelled');
    } finally { setEscBusy(''); }
  };
  // Seller: check that the deal's NFT/gift is really theirs
  const escCheckItem = async () => {
    if (!escDeal || escDeal.myRole !== 'seller') return;
    try { const j = await escApi('checkItem', { id: escDeal.id, wallet: escWallet() }); setEscItem({ owned: j.owned, ownerName: j.ownerName }); if (j.deal) setEscDeal(j.deal); }
    catch (_) { setEscItem({ owned: 'unknown' }); }
  };
  // Seller: one tap transfer to Portals
  const escTransfer = async () => {
    const d = escDeal;
    if (!d) return;
    setEscErr('');
    if (d.type === 'nft') {
      const w = escWallet();
      if (!w) { openWalletPicker(); return; }
      if (!d.nftAddress) { setEscErr('NFT address not found in this deal'); return; }
      setEscBusy('transfer');
      try {
        await payWithWallet({
          validUntil: Math.floor(Date.now() / 1000) + 600,
          network: '-239',
          messages: [{ address: d.nftAddress, amount: '50000000', payload: nftTransferPayload(d.escrowWallet, w) }],
        } as any);
        const j = await escApi('itemSent', { id: d.id });
        setEscDeal(j.deal);
      } catch (e: any) { setEscErr(e?.message || 'Transfer cancelled'); }
      finally { setEscBusy(''); }
      return;
    }
    if (!d.adminUsername) { setEscErr('Portals username is not set yet. Try again later.'); return; }
    setEscBusy('transfer');
    try { const j = await escApi('itemSent', { id: d.id }); setEscDeal(j.deal); } catch (_) {}
    finally { setEscBusy(''); }
    openExternal('https://t.me/' + String(d.adminUsername).replace(/^@/, ''));
  };
  useEffect(() => {
    setEscItem(null);
    if (escDeal?.myRole === 'seller' && ['accepted', 'paid', 'item_sent'].includes(escDeal?.status) && escView === 'deal') escCheckItem();
  }, [escDeal?.id, escDeal?.status, escView]);
  const escCopy = (text: string, key: string) => {
    try { navigator.clipboard?.writeText(text); } catch (_) {}
    setEscCopied(key); setTimeout(() => setEscCopied(''), 1400);
  };
  const escShare = () => {
    if (!escDeal?.link) { escCopy(escDeal?.id || '', 'id'); return; }
    const text = `Portals secure deal ${escDeal.id}: ${escDeal.title} for ${escDeal.priceTon} TON`;
    const url = `https://t.me/share/url?url=${encodeURIComponent(escDeal.link)}&text=${encodeURIComponent(text)}`;
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink) tg.openTelegramLink(url); else window.open(url, '_blank');
  };
  // Load my deals when the tab opens
  useEffect(() => {
    if (activeTab === 'escrow' && escView === 'home' && escDeals === null) escLoadMine();
  }, [activeTab, escView, escDeals]);
  // While a deal waits for payment / item, refresh it every 6s
  useEffect(() => {
    clearInterval(escPollRef.current);
    const d = escDeal;
    if (!d || escView !== 'deal' || activeTab !== 'escrow') return;
    const waitPay = d.status === 'accepted';
    const waitOther = ['open', 'paid', 'item_sent', 'item_received', 'disputed'].includes(d.status);
    if (!waitPay && !waitOther) return;
    escPollRef.current = setInterval(async () => {
      try { const j = await escApi(waitPay ? 'checkPay' : 'get', { id: d.id }); if (j.deal && (j.deal.status !== d.status || j.deal.buyer?.name !== d.buyer?.name || j.deal.seller?.name !== d.seller?.name)) setEscDeal(j.deal); } catch (_) {}
    }, 6000);
    return () => clearInterval(escPollRef.current);
  }, [escDeal?.id, escDeal?.status, escView, activeTab]);
  // Opened from a deal link (t.me/bot?startapp=DEAL-XXXXXX) or a gift link (t.me/bot?startapp=gift_PlushPepe-123)
  const startDone = useRef(false);
  useEffect(() => {
    if (startDone.current) return;
    const tg = (window as any).Telegram?.WebApp;
    const q = new URLSearchParams(window.location.search);
    const sp = tg?.initDataUnsafe?.start_param || q.get('tgWebAppStartParam') || q.get('deal') || (q.get('gift') ? 'gift_' + q.get('gift') : '') || '';
    if (!sp) return;
    startDone.current = true;
    if (/^DEAL-[A-Z0-9]{6}$/i.test(sp)) { setPage('market'); setActiveTab('escrow'); escOpen(sp); return; }
    const g = /^gift_([A-Za-z0-9]+-\d+)$/.exec(sp);
    if (g) {
      const slug = g[1].toLowerCase();
      setPage('market'); setActiveTab('gifts');
      loadGiftsList().then(list => {
        const it = list.find(x => (x.slug || '').toLowerCase() === slug);
        if (it) { setSelectedItem(it); setBidAmount(it.priceTon.toString()); }
        else { try { tg?.showAlert ? tg.showAlert('This gift is not for sale right now.') : alert('This gift is not for sale right now.'); } catch (_) {} }
      }).catch(() => {});
    }
  }, [tgReady]);
  // Own link for every gift: t.me/<bot>/<app>?startapp=gift_<Slug> (bot + app name come from /api/deal config)
  const [linkCfg, setLinkCfg] = useState<{ bot: string; app: string }>(() => { try { return JSON.parse(localStorage.getItem('mrkt_linkcfg') || '') || { bot: '', app: '' }; } catch { return { bot: '', app: '' }; } });
  const loadLinkCfg = async (): Promise<{ bot: string; app: string }> => {
    if (!(window as any).Telegram?.WebApp?.initData) return linkCfg;
    try {
      const j = await escApi('config');
      const v = { bot: String(j.botUsername || '').replace(/^@/, '').replace(/^https?:\/\/t\.me\//, '').trim(), app: String(j.appShortName || '').trim() };
      if (v.bot) { setLinkCfg(v); try { localStorage.setItem('mrkt_linkcfg', JSON.stringify(v)); } catch (_) {} return v; }
    } catch (_) {}
    return linkCfg;
  };
  useEffect(() => { loadLinkCfg(); }, [tgReady]);
  useEffect(() => { if (selectedItem?.slug && !linkCfg.bot) loadLinkCfg(); }, [selectedItem?.slug]);
  const giftLink = (it: Item | null, c = linkCfg) => {
    if (!it?.slug || !c.bot) return '';
    return `https://t.me/${c.bot}${c.app ? '/' + c.app : ''}?startapp=gift_${it.slug}`;
  };
  const [giftLinkCopied, setGiftLinkCopied] = useState(false);
  const getGiftLink = async (it: Item) => {
    let l = giftLink(it); if (l) return l;
    l = giftLink(it, await loadLinkCfg()); if (l) return l;
    const tg = (window as any).Telegram?.WebApp;
    try { tg?.showAlert ? tg.showAlert('Link not ready: set BOT_USERNAME in Vercel and redeploy.') : alert('Link not ready'); } catch (_) {}
    return '';
  };
  const copyGiftLink = async (it: Item) => {
    const l = await getGiftLink(it); if (!l) return;
    try { await navigator.clipboard?.writeText(l); } catch (_) { try { const ta = document.createElement('textarea'); ta.value = l; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } catch (_) {} }
    setGiftLinkCopied(true); setTimeout(() => setGiftLinkCopied(false), 1400);
  };
  const shareGiftLink = async (it: Item) => {
    const l = await getGiftLink(it); if (!l) return;
    const url = `https://t.me/share/url?url=${encodeURIComponent(l)}&text=${encodeURIComponent(`${it.name} ${it.subtext || ''} on Portals`)}`;
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink) tg.openTelegramLink(url); else window.open(url, '_blank');
  };

  const CartIcon = ({ size = 18 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d="M3 4h2l2.4 10.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2"></path>
      <circle cx="9.5" cy="19.5" r="1.4"></circle>
      <circle cx="17" cy="19.5" r="1.4"></circle>
    </svg>
  );

  return (
    <div 
      dir="ltr"
      id="mk-scroll"
      className="fixed inset-0 overflow-y-auto overflow-x-hidden flex flex-col bg-[#121820] text-white antialiased select-none outline-none"
      style={{
        overscrollBehavior: 'none',
        WebkitOverflowScrolling: 'touch' as any,
        paddingBottom: `calc(max(env(safe-area-inset-bottom), ${safeBottom}px) + 88px)`,
        fontFamily: "'Inter', sans-serif",
        ['--bg' as any]: '#121820',
        ['--surface' as any]: '#1a2230',
        ['--line' as any]: '#1e293b',
        ['--accent' as any]: '#2481cc',
        ['--cyan' as any]: '#3eb8f5',
        ['--muted' as any]: '#8794a8',
        ['--r' as any]: '14px'
      }}
    >
      <style>{`
        html, body { -webkit-tap-highlight-color: transparent; overscroll-behavior: none !important; height: 100%; overflow: hidden !important; margin: 0; }
        #root { height: 100%; overflow: hidden; overscroll-behavior: none; }
        #mk-scroll { overscroll-behavior: none !important; overscroll-behavior-y: none !important; }
        #mk-scroll > * { flex-shrink: 0; }
        button { touch-action: manipulation; }
        @keyframes mkFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes mkFadeOut { from { opacity: 1 } to { opacity: 0 } }
        @keyframes mkSlideIn { from { transform: translate3d(100%,0,0) } to { transform: translate3d(0,0,0) } }
        @keyframes mkSlideOut { from { transform: translate3d(0,0,0) } to { transform: translate3d(100%,0,0) } }
        @keyframes mkSheetIn { from { transform: translate3d(0,100%,0) } to { transform: translate3d(0,0,0) } }
        @keyframes mkSheetOut { from { transform: translate3d(0,0,0) } to { transform: translate3d(0,100%,0) } }
        @keyframes mkPop { from { opacity: 0; transform: translate3d(0,-6px,0) scale(.96) } to { opacity: 1; transform: none } }
        @keyframes mkUp { from { opacity: 0; transform: translate3d(0,8px,0) } to { opacity: 1; transform: none } }
        @keyframes mkBar { from { transform: scaleX(0) } to { transform: scaleX(1) } }
        @keyframes mkDigUp { from { opacity: 0; transform: translate3d(0,70%,0) } to { opacity: 1; transform: none } }
        @keyframes mkDigDown { from { opacity: 0; transform: translate3d(0,-70%,0) } to { opacity: 1; transform: none } }
        .mk-dig-up { animation: mkDigUp .26s cubic-bezier(.2,.8,.2,1) both }
        .mk-dig-down { animation: mkDigDown .26s cubic-bezier(.2,.8,.2,1) both }
        .mk-fade { animation: mkFade .2s ease-out both; }
        .mk-fade-out { animation: mkFadeOut .2s ease-in both; }
        .mk-slide-in { animation: mkSlideIn .28s cubic-bezier(.22,1,.36,1) both; will-change: transform; }
        .mk-slide-out { animation: mkSlideOut .2s ease-in both; will-change: transform; }
        .mk-sheet-in { animation: mkSheetIn .3s cubic-bezier(.22,1,.36,1) both; will-change: transform; }
        .mk-sheet-out { animation: mkSheetOut .2s ease-in both; will-change: transform; }
        .mk-pop { animation: mkPop .18s cubic-bezier(.22,1,.36,1) both; transform-origin: top left; }
        .mk-pop-c { animation: mkPop .22s cubic-bezier(.22,1,.36,1) both; transform-origin: center; will-change: transform, opacity; }
        .mk-up { animation: mkUp .32s cubic-bezier(.22,1,.36,1) both; }
        .mk-bar { animation: mkBar .25s cubic-bezier(.22,1,.36,1) both; transform-origin: center; }
        .mk-press { transition: transform .12s ease, background-color .15s ease; }
        .mk-press:active { transform: scale(.97); }
        @media (prefers-reduced-motion: reduce) {
          .mk-fade,.mk-fade-out,.mk-slide-in,.mk-slide-out,.mk-sheet-in,.mk-sheet-out,.mk-pop,.mk-pop-c,.mk-up,.mk-bar { animation-duration: 1ms !important; }
        }
      `}</style>

      {/* Header */}
      <div data-kit-shell-part="header" className="sticky top-0 z-30 bg-[#121820] border-b border-[#1e293b] outline-none" style={{ paddingTop: Math.max(safeTop, 64) }}>
        <div className="flex items-center justify-between px-3.5 h-14">
          <div data-kit-slot="brand" className="flex items-center gap-2">
            <svg width="24" height="24" viewBox="0 0 24 24" className="shrink-0">
              <path d="M4 5h16L12 21z" fill="#2481cc"></path>
              <path d="M12 5v16M4 5l8 7 8-7" stroke="#fff" strokeWidth="1.5" fill="none" opacity=".8"></path>
            </svg>
            <span className="font-extrabold tracking-tight text-[18px]">MRKT NFT</span>
          </div>

          <div className="flex items-center gap-2">
          {/* Cart */}
          <button
            onClick={() => setShowCart(true)}
            className="relative w-9 h-9 rounded-[10px] bg-[#1a2230] border border-[#1e293b] hover:bg-[#202b3d] text-white flex items-center justify-center transition-all active:scale-95 outline-none"
            aria-label="Cart"
          >
            <CartIcon size={19} />
            {cart.length > 0 && (
              <span key={cartBump} className="mk-pop absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#2481cc] text-[10px] font-extrabold flex items-center justify-center border-2 border-[#121820]">
                {cart.length}
              </span>
            )}
          </button>

          {/* Wallet / Hamburger Menu */}
          {activeAddress ? (
            <button 
              onClick={() => setShowSideMenu(true)}
              className="w-9 h-9 rounded-[10px] bg-[#1a2230] border border-[#1e293b] hover:bg-[#202b3d] text-white flex items-center justify-center transition-all active:scale-95 outline-none"
              aria-label="Menu"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <line x1="4" y1="6" x2="20" y2="6"></line>
                <line x1="4" y1="12" x2="20" y2="12"></line>
                <line x1="4" y1="18" x2="20" y2="18"></line>
              </svg>
            </button>
          ) : (
            <button 
              onClick={handleWalletClick}
              className="h-9 px-4 rounded-full bg-[#2481cc] hover:bg-[#1d6fa5] text-[13px] font-bold text-white transition-all active:scale-95 outline-none border-0 flex items-center gap-1.5 shadow-md shadow-[#2481cc]/20"
            >
              Connect Wallet
            </button>
          )}
          </div>
        </div>

        {/* Scrolling Tabs */}
        {page === 'market' && <div className="flex gap-5 px-3.5 overflow-x-auto whitespace-nowrap outline-none border-0 select-none">
          {[
            { id: 'numbers', label: 'Numbers' },
            { id: 'gifts', label: 'Gifts' },
            { id: 'stars', label: 'Stars' },
            { id: 'premium', label: 'Premium' },
            { id: 'escrow', label: 'Escrow Trade' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id as any);
                setSearch('');
              }}
              className={`pb-3 transition-colors relative text-[14px] font-bold outline-none border-0 bg-transparent ${
                activeTab === tab.id ? 'text-white' : 'text-[#8794a8] hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              {activeTab === tab.id && (
                <span className="mk-bar absolute left-0 right-0 bottom-0 h-[3px] rounded-t bg-[#3eb8f5]"></span>
              )}
            </button>
          ))}
        </div>}
      </div>

      {page === 'market' && activeTab === 'stars' && <main key="stars" className="mk-up px-3.5 pt-5 pb-3">
        <h1 className="text-[20px] leading-[26px] font-extrabold tracking-tight text-center flex items-center justify-center gap-1.5">
          Buy Telegram Stars <StarGlyph size={17} />
        </h1>
        <p className="mt-1 text-[13px] leading-[18px] text-[#8794a8] text-center font-medium">
          Top up Stars Balance for yourself or your friends and colleagues.
        </p>

        {/* Recipient */}
        <div className="mt-5 px-1 text-[13px] font-bold text-white">Choose recipient</div>
        <div className="mt-2 flex items-center gap-2.5 h-11 px-3 rounded-[10px] bg-white/[0.05] border border-white/[0.06] focus-within:border-[#2481cc] transition-colors">
          {starLookup.status === 'found' ? (
            starLookup.photo ? (
              <img src={starLookup.photo} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
            ) : (
              <div className="w-7 h-7 rounded-full bg-[#2481cc] flex items-center justify-center text-[12px] font-extrabold shrink-0">{(starLookup.name || 'U').charAt(0)}</div>
            )
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
              <circle cx="11" cy="11" r="8"></circle>
              <path d="M21 21l-4.35-4.35"></path>
            </svg>
          )}
          <input
            type="text"
            placeholder="Enter Telegram username..."
            value={starRecipient}
            onChange={e => { setStarRecipient(e.target.value); setStarDone(''); }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="w-full bg-transparent text-sm text-white placeholder-[#8794a8] focus:outline-none font-medium"
          />
          {starLookup.status === 'loading' && (
            <span className="w-4 h-4 rounded-full border-2 border-[#2481cc] border-t-transparent animate-spin shrink-0"></span>
          )}
          {starRecipient && starLookup.status !== 'loading' && (
            <button onClick={() => { setStarRecipient(''); setStarDone(''); }} className="text-xs text-[#8794a8] hover:text-white px-1">✕</button>
          )}
        </div>
        {starLookup.status === 'found' && (
          <div className="mk-up mt-2 flex items-center gap-3 rounded-[12px] bg-[#1a2230] border border-[#2481cc]/40 px-3.5 py-2.5">
            {starLookup.photo ? (
              <img src={starLookup.photo} alt="" className="w-10 h-10 rounded-full object-cover shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-[#2481cc] flex items-center justify-center text-[16px] font-extrabold shrink-0">{(starLookup.name || 'U').charAt(0)}</div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-bold text-white truncate">{starLookup.name}</div>
              <div className="text-[12px] font-medium text-[#8794a8] truncate">@{starLookup.username}</div>
            </div>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </div>
        )}
        {starLookup.status === 'notfound' && (
          <div className="mt-2 px-1 text-[12px] font-semibold text-[#f87171]">No Telegram user found for @{starLookup.username}</div>
        )}
        {starLookup.status === 'error' && (
          <div className="mt-2 px-1 text-[12px] font-semibold text-[#fbbf24]">Couldn't check this username right now. Try again in a moment.</div>
        )}

        {/* Quantity */}
        <div className="mt-5 px-1 text-[13px] font-bold text-white">Choose quantity of Telegram Stars</div>
        <div className={`mt-2 flex items-center gap-2.5 h-11 px-3 rounded-[10px] bg-white/[0.05] border transition-colors ${starCustom && !starAmountValid ? 'border-[#f87171]/70' : 'border-white/[0.06] focus-within:border-[#2481cc]'}`}>
          <StarGlyph size={17} />
          <input
            type="text"
            inputMode="numeric"
            placeholder="Enter amount from 50 to 10,000,000"
            value={starCustom}
            onChange={e => {
              const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 8);
              setStarCustom(digits ? parseInt(digits, 10).toLocaleString('en-US') : '');
              setStarDone('');
            }}
            className="w-full bg-transparent text-sm text-white placeholder-[#8794a8] focus:outline-none font-medium"
          />
          {starCustom && starAmountValid && (
            <span className="flex items-center gap-1 shrink-0 text-[13px] font-bold text-white"><TonIcon size={13} /><AnimatedTon value={starTotal} /></span>
          )}
        </div>
        {starCustom && !starAmountValid && (
          <div className="mt-2 px-1 text-[12px] font-semibold text-[#f87171]">Enter an amount from 50 to 10,000,000 Stars</div>
        )}

        {/* Packages */}
        <div className="mt-5 px-1 text-[13px] font-bold text-white">Or select a package</div>
        <div className="mt-2 flex flex-col gap-1.5">
          {[...STAR_PACKAGES, ...(starShowMore ? STAR_PACKAGES_MORE : [])].map(n => {
            const active = !starCustom && starPackage === n;
            return (
              <button
                key={n}
                onClick={() => { setStarPackage(n); setStarCustom(''); setStarDone(''); }}
                className={`mk-press mk-up w-full h-[44px] px-3 rounded-[10px] flex items-center gap-2.5 border-[1.5px] outline-none transition-colors ${active ? 'bg-[#1a2230] border-[#2481cc]' : 'bg-[#1a2230] border-transparent hover:bg-[#202b3d]'}`}
              >
                <span className={`w-[18px] h-[18px] rounded-full shrink-0 flex items-center justify-center border-2 ${active ? 'border-[#2481cc]' : 'border-[#5b6678]'}`}>
                  {active && <span className="w-[8px] h-[8px] rounded-full bg-[#2481cc]"></span>}
                </span>
                <StarStack n={n} size={18} />
                <span className="text-[14px] font-bold text-white">{fmtStars(n)} Stars</span>
                <span className="ml-auto flex items-center gap-1 text-[14px] font-bold text-white">
                  <TonIcon size={13} /><span className="tabular-nums"><TonFrac v={starsToTon(n)} /></span>
                </span>
              </button>
            );
          })}
          <button
            onClick={() => setStarShowMore(v => !v)}
            className="mk-press w-full h-[42px] rounded-[10px] bg-[#1a2230] hover:bg-[#202b3d] flex items-center justify-center gap-1.5 text-[13px] font-bold text-[#3b9cf0] outline-none"
          >
            {starShowMore ? 'Show Less Options' : 'Show More Options'}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ transform: starShowMore ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}><path d="M6 9l6 6 6-6" /></svg>
          </button>
        </div>

        {/* Pay with TON */}
        <div className="mt-5 rounded-[10px] bg-[#1a2230] border border-[#1e293b] px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-[13px] font-bold text-[#8794a8]">Total</span>
          <span className="flex items-center gap-1 text-[15px] font-bold text-white"><TonIcon size={14} />{starAmountValid ? <AnimatedTon value={starTotal} /> : '—'}</span>
        </div>
        <button
          onClick={handleBuyStars}
          disabled={!!(activeAddress || userFriendlyAddress) && !starCanBuy}
          className={`mk-press mt-2.5 w-full h-[46px] rounded-[10px] flex items-center justify-center gap-2 text-[14px] font-bold outline-none transition-colors ${(!(activeAddress || userFriendlyAddress) || starCanBuy) ? 'bg-[#2481cc] text-white hover:bg-[#2b8fe0]' : 'bg-[#2481cc]/45 text-white/60'}`}
        >
          {starPaying ? (
            <span className="w-5 h-5 rounded-full border-2 border-white border-t-transparent animate-spin"></span>
          ) : !(activeAddress || userFriendlyAddress) ? (
            <>Connect Wallet to Buy</>
          ) : (
            <>Buy {starAmountValid ? starAmount.toLocaleString('en-US') : ''} Telegram Stars</>
          )}
        </button>
        {(activeAddress || userFriendlyAddress) && starLookup.status !== 'found' && (
          <div className="mt-2 text-center text-[12px] font-medium text-[#8794a8]">Enter a Telegram username to continue</div>
        )}
        {starDone && (
          <div className="mk-up mt-3 rounded-[12px] bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-[13px] font-semibold text-emerald-300 text-center">
            Payment sent: {starDone}
          </div>
        )}
      </main>}

      {page === 'market' && activeTab === 'premium' && <main key="premium" className="mk-up px-3.5 pt-5 pb-3">
        <h1 className="text-[20px] leading-[26px] font-extrabold tracking-tight text-center flex items-center justify-center gap-1.5">
          Buy Telegram Premium <PremiumGlyph size={18} />
        </h1>
        <p className="mt-1 text-[13px] leading-[18px] text-[#8794a8] text-center font-medium">
          Use your crypto wallet to buy a Telegram Premium subscription for yourself or your friends and colleagues.
        </p>

        {/* Recipient */}
        <div className="mt-5 px-1 text-[13px] font-bold text-white">Choose recipient</div>
        <div className="mt-2 flex items-center gap-2.5 h-11 px-3 rounded-[10px] bg-white/[0.05] border border-white/[0.06] focus-within:border-[#2481cc] transition-colors">
          {premLookup.status === 'found' ? (
            premLookup.photo ? (
              <img src={premLookup.photo} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
            ) : (
              <div className="w-7 h-7 rounded-full bg-[#2481cc] flex items-center justify-center text-[12px] font-extrabold shrink-0">{(premLookup.name || 'U').charAt(0)}</div>
            )
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
              <circle cx="11" cy="11" r="8"></circle>
              <path d="M21 21l-4.35-4.35"></path>
            </svg>
          )}
          <input
            type="text"
            placeholder="Enter Telegram username..."
            value={premRecipient}
            onChange={e => { setPremRecipient(e.target.value); setPremDone(''); }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="w-full bg-transparent text-sm text-white placeholder-[#8794a8] focus:outline-none font-medium"
          />
          {premLookup.status === 'loading' && (
            <span className="w-4 h-4 rounded-full border-2 border-[#2481cc] border-t-transparent animate-spin shrink-0"></span>
          )}
          {premRecipient && premLookup.status !== 'loading' && (
            <button onClick={() => { setPremRecipient(''); setPremDone(''); }} className="text-xs text-[#8794a8] hover:text-white px-1">✕</button>
          )}
        </div>
        {premLookup.status === 'found' && (
          <div className="mk-up mt-2 flex items-center gap-3 rounded-[12px] bg-[#1a2230] border border-[#2481cc]/40 px-3.5 py-2.5">
            {premLookup.photo ? (
              <img src={premLookup.photo} alt="" className="w-10 h-10 rounded-full object-cover shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-[#2481cc] flex items-center justify-center text-[16px] font-extrabold shrink-0">{(premLookup.name || 'U').charAt(0)}</div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-bold text-white truncate">{premLookup.name}</div>
              <div className="text-[12px] font-medium text-[#8794a8] truncate">@{premLookup.username}</div>
            </div>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </div>
        )}
        {premLookup.status === 'notfound' && (
          <div className="mt-2 px-1 text-[12px] font-semibold text-[#f87171]">No Telegram user found for @{premLookup.username}</div>
        )}
        {premLookup.status === 'error' && (
          <div className="mt-2 px-1 text-[12px] font-semibold text-[#fbbf24]">Couldn't check this username right now. Try again in a moment.</div>
        )}

        {/* Duration */}
        <div className="mt-5 px-1 flex items-center gap-2 text-[13px] font-bold text-white">
          Choose duration
          <span className="text-[10.5px] leading-[15px] font-bold px-1.5 py-[2px] rounded-[5px] text-[#5aec8c] bg-[#5aec8c]/10">{PREMIUM_SALE}</span>
        </div>
        <div className="mt-2 flex flex-col gap-1.5">
          {PREMIUM_PLANS.map(p => {
            const active = premMonths === p.months;
            return (
              <button
                key={p.months}
                onClick={() => { setPremMonths(p.months); setPremDone(''); }}
                className={`mk-press mk-up w-full h-[44px] px-3 rounded-[10px] flex items-center gap-2.5 border-[1.5px] outline-none transition-colors ${active ? 'bg-[#1a2230] border-[#2481cc]' : 'bg-[#1a2230] border-transparent hover:bg-[#202b3d]'}`}
              >
                <span className={`w-[18px] h-[18px] rounded-full shrink-0 flex items-center justify-center border-2 ${active ? 'border-[#2481cc]' : 'border-[#5b6678]'}`}>
                  {active && <span className="w-[8px] h-[8px] rounded-full bg-[#2481cc]"></span>}
                </span>
                <span className="text-[14px] font-bold text-white">{p.label}</span>
                <span className="text-[10.5px] leading-[14px] font-bold px-1 py-[1px] rounded-[4px] text-white bg-[#248bda]">{p.badge}</span>
                <span className="ml-auto flex items-center gap-1 text-[14px] font-bold text-white">
                  <TonIcon size={13} /><span className="tabular-nums"><TonFrac v={p.ton} /></span>
                </span>
                <span className="w-[52px] text-right text-[12.5px] font-medium text-[#8794a8] tabular-nums">{p.usd}</span>
              </button>
            );
          })}
        </div>

        {/* Pay with TON */}
        <div className="mt-5 rounded-[10px] bg-[#1a2230] border border-[#1e293b] px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-[13px] font-bold text-[#8794a8]">Total</span>
          <span className="flex items-center gap-1 text-[15px] font-bold text-white"><TonIcon size={14} /><AnimatedTon value={premPlan.ton} /></span>
        </div>
        <button
          onClick={handleBuyPremium}
          disabled={!!(activeAddress || userFriendlyAddress) && !premCanBuy}
          className={`mk-press mt-2.5 w-full h-[46px] rounded-[10px] flex items-center justify-center gap-2 text-[14px] font-bold outline-none transition-colors ${(!(activeAddress || userFriendlyAddress) || premCanBuy) ? 'bg-[#2481cc] text-white hover:bg-[#2b8fe0]' : 'bg-[#2481cc]/45 text-white/60'}`}
        >
          {premPaying ? (
            <span className="w-5 h-5 rounded-full border-2 border-white border-t-transparent animate-spin"></span>
          ) : !(activeAddress || userFriendlyAddress) ? (
            <>Connect Wallet to Buy</>
          ) : (
            <>Gift Telegram Premium</>
          )}
        </button>
        {(activeAddress || userFriendlyAddress) && premLookup.status !== 'found' && (
          <div className="mt-2 text-center text-[12px] font-medium text-[#8794a8]">Enter a Telegram username to continue</div>
        )}
        {premDone && (
          <div className="mk-up mt-3 rounded-[12px] bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-[13px] font-semibold text-emerald-300 text-center">
            Payment sent: {premDone}
          </div>
        )}
      </main>}

      {page === 'market' && activeTab === 'escrow' && <main key={'escrow-' + escView} className="mk-up px-3.5 pt-5 pb-3">
        {escView === 'home' && (<>
          <h1 className="text-[20px] leading-[26px] font-extrabold tracking-tight text-center">Secure Escrow Trading</h1>
          <p className="mt-1 text-[13px] leading-[18px] text-[#8794a8] text-center font-medium">
            Buy and sell TON NFTs and Telegram Gifts safely with Portals as the middleman.
          </p>
          <div className="mt-4 flex items-start gap-2.5 rounded-[12px] bg-[#1a2230] border border-[#1e293b] px-3.5 py-3">
            <span className="mt-[5px] w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
            <span className="text-[12.5px] leading-[18px] text-[#aab4c3] font-medium">The buyer's <TI s={12} /> is held by Portals until the seller's item arrives. Seller pays a 3% fee.</span>
          </div>

          <div className="mt-4 flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2.5 h-11 px-3 rounded-[10px] bg-white/[0.05] border border-white/[0.06] focus-within:border-[#2481cc] transition-colors">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><circle cx="11" cy="11" r="8"></circle><path d="M21 21l-4.35-4.35"></path></svg>
              <input
                type="text" placeholder="Enter Deal ID..." value={escSearch}
                onChange={e => { setEscSearch(e.target.value.toUpperCase()); setEscErr(''); }}
                onKeyDown={e => { if (e.key === 'Enter') escOpen(escSearch); }}
                autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                className="w-full bg-transparent text-sm text-white placeholder-[#8794a8] focus:outline-none font-medium"
              />
            </div>
            <button onClick={() => escOpen(escSearch)} className="mk-press h-11 px-4 rounded-[10px] bg-[#1a2230] border border-white/[0.06] text-[13px] font-bold text-white outline-none">
              {escBusy === 'open' ? <span className="block w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin"></span> : 'Open'}
            </button>
          </div>
          <button onClick={() => { setEscErr(''); setEscView('create'); }} className="mk-press mt-2.5 w-full h-[46px] rounded-[10px] bg-[#2481cc] hover:bg-[#2b8fe0] text-white text-[14px] font-bold flex items-center justify-center gap-2 outline-none">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            Create Deal
          </button>
          {escErr && <div className="mt-2 px-1 text-[12px] font-semibold text-[#f87171]">{escErr}</div>}

          <div className="mt-6 flex items-center justify-between px-1">
            <h2 className="text-[17px] font-extrabold tracking-tight text-white">My Deals</h2>
            <button onClick={() => { setEscDeals(null); }} className="mk-press text-[12.5px] font-bold text-[#3b9cf0] outline-none">Refresh</button>
          </div>
          <div className="mt-2 flex flex-col gap-1.5">
            {escDeals === null ? (
              [0, 1].map(i => <div key={i} className="h-[58px] rounded-[10px] bg-[#1a2230] animate-pulse"></div>)
            ) : escDeals.length === 0 ? (
              <div className="rounded-[12px] bg-[#1a2230] border border-[#1e293b] px-4 py-6 text-center">
                <div className="text-[14px] font-bold text-white">No deals yet</div>
                <div className="mt-1 text-[12.5px] font-medium text-[#8794a8]">Create a deal and send its link to the other side.</div>
              </div>
            ) : escDeals.map((d: any) => (
              <button key={d.id} onClick={() => { setEscDeal(d); setEscErr(''); setEscView('deal'); }} className="mk-press mk-up w-full px-3 py-2.5 rounded-[10px] bg-[#1a2230] hover:bg-[#202b3d] flex items-center gap-3 text-left outline-none">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-bold text-white truncate">{d.title}</div>
                  <div className="mt-0.5 text-[11.5px] font-medium text-[#8794a8] truncate">{d.id} · {d.type === 'nft' ? 'TON NFT' : 'Telegram Gift'} · you're the {d.myRole}</div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className="flex items-center gap-1 text-[13.5px] font-bold text-white"><TonIcon size={12} /><TonFrac v={d.priceTon} /></span>
                  <span className={`text-[10.5px] font-bold px-1.5 py-[1px] rounded-[5px] ${ESC_STATUS[d.status]?.cls || 'bg-white/10 text-white'}`}>{ESC_STATUS[d.status]?.label || d.status}</span>
                </div>
              </button>
            ))}
          </div>
        </>)}

        {escView === 'create' && (<>
          <div className="flex items-center gap-2">
            <button onClick={() => { setEscErr(''); setEscView('home'); }} className="mk-press w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-white outline-none">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
            <h1 className="text-[19px] font-extrabold tracking-tight">Create Deal</h1>
          </div>

          <div className="mt-4 px-1 text-[13px] font-bold text-white">I am the</div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 p-1 rounded-[11px] bg-[#1a2230]">
            {(['seller', 'buyer'] as const).map(r => (
              <button key={r} onClick={() => setEscForm(f => ({ ...f, role: r }))} className={`mk-press h-9 rounded-[8px] text-[13.5px] font-bold outline-none transition-colors ${escForm.role === r ? 'bg-[#2481cc] text-white' : 'text-[#8794a8]'}`}>{r === 'seller' ? 'Seller' : 'Buyer'}</button>
            ))}
          </div>

          <div className="mt-4 px-1 text-[13px] font-bold text-white">Item type</div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 p-1 rounded-[11px] bg-[#1a2230]">
            {(['nft', 'gift'] as const).map(t => (
              <button key={t} onClick={() => setEscForm(f => ({ ...f, type: t }))} className={`mk-press h-9 rounded-[8px] text-[13.5px] font-bold outline-none transition-colors ${escForm.type === t ? 'bg-[#2481cc] text-white' : 'text-[#8794a8]'}`}>{t === 'nft' ? 'TON NFT' : 'Telegram Gift'}</button>
            ))}
          </div>

          <div className="mt-4 px-1 text-[13px] font-bold text-white">{escForm.type === 'nft' ? 'NFT address or link' : 'Gift link'}</div>
          <input
            type="text" value={escForm.itemRef} onChange={e => { setEscForm(f => ({ ...f, itemRef: e.target.value })); setEscErr(''); }}
            placeholder={escForm.type === 'nft' ? 'EQ… or a Getgems / Tonviewer link' : 't.me/nft/PlushPepe-123'}
            autoCapitalize="none" autoCorrect="off" spellCheck={false}
            className="mt-2 w-full h-11 px-3 rounded-[10px] bg-white/[0.05] border border-white/[0.06] focus:border-[#2481cc] text-sm text-white placeholder-[#8794a8] outline-none font-medium transition-colors"
          />
          <div className="mt-4 px-1 text-[13px] font-bold text-white">Name <span className="text-[#8794a8] font-medium">(optional)</span></div>
          <input
            type="text" value={escForm.title} maxLength={80} onChange={e => setEscForm(f => ({ ...f, title: e.target.value }))}
            placeholder={escForm.type === 'nft' ? 'e.g. Anonymous Number +888…' : 'e.g. Plush Pepe #123'}
            className="mt-2 w-full h-11 px-3 rounded-[10px] bg-white/[0.05] border border-white/[0.06] focus:border-[#2481cc] text-sm text-white placeholder-[#8794a8] outline-none font-medium transition-colors"
          />
          <div className="mt-4 px-1 text-[13px] font-bold text-white">Price</div>
          <div className="mt-2 flex items-center gap-2.5 h-11 px-3 rounded-[10px] bg-white/[0.05] border border-white/[0.06] focus-within:border-[#2481cc] transition-colors">
            <TonIcon size={15} />
            <input
              type="text" inputMode="decimal" value={escForm.price}
              onChange={e => { setEscForm(f => ({ ...f, price: e.target.value.replace(/[^0-9.,]/g, '').slice(0, 12) })); setEscErr(''); }}
              placeholder="Amount"
              className="w-full bg-transparent text-sm text-white placeholder-[#8794a8] focus:outline-none font-medium"
            />
          </div>
          {(() => {
            const p = parseFloat(escForm.price.replace(',', '.')) || 0;
            const fee = Math.round(p * 0.03 * 10000) / 10000;
            return (
              <div className="mt-3 rounded-[10px] bg-[#1a2230] border border-[#1e293b] px-3.5 py-2.5 flex flex-col gap-1.5 text-[13px] font-semibold">
                <div className="flex justify-between"><span className="text-[#8794a8]">Buyer pays</span><span className="flex items-center gap-1 text-white"><TonIcon size={12} /><TonFrac v={p} /></span></div>
                <div className="flex justify-between"><span className="text-[#8794a8]">Portals fee (3%, seller)</span><span className="flex items-center gap-1 text-white"><TonIcon size={12} /><TonFrac v={fee} /></span></div>
                <div className="flex justify-between"><span className="text-[#8794a8]">Seller gets</span><span className="flex items-center gap-1 text-white font-bold"><TonIcon size={12} /><TonFrac v={Math.max(0, Math.round((p - fee) * 10000) / 10000)} /></span></div>
              </div>
            );
          })()}
          {escForm.role === 'seller' && (
            <div className="mt-2 px-1 text-[12px] font-medium text-[#8794a8]">
              {escWallet() ? <>Payout goes to your connected wallet {escWallet().slice(0, 6)}…{escWallet().slice(-4)}</> : 'Connect the wallet you want to be paid to.'}
            </div>
          )}
          {escErr && <div className="mt-2 px-1 text-[12px] font-semibold text-[#f87171]">{escErr}</div>}
          <button onClick={escCreate} className="mk-press mt-4 w-full h-[46px] rounded-[10px] bg-[#2481cc] hover:bg-[#2b8fe0] text-white text-[14px] font-bold flex items-center justify-center outline-none">
            {escBusy === 'create' ? <span className="w-5 h-5 rounded-full border-2 border-white border-t-transparent animate-spin"></span> : (escForm.role === 'seller' && !escWallet()) ? 'Connect Wallet' : 'Create Deal'}
          </button>
        </>)}

        {escView === 'deal' && escDeal && (() => {
          const d = escDeal;
          const me = d.myRole;
          const steps = ['Created', 'Accepted', 'Paid', 'Item at Portals', 'Completed'];
          const stepIdx = ({ open: 0, accepted: 1, paid: 2, item_sent: 2, item_received: 3, completed: 4, disputed: 2 } as any)[d.status] ?? 0;
          const ended = ['cancelled', 'refunded'].includes(d.status);
          const busy = (k: string) => escBusy === k;
          const Btn = ({ k, onClick, children, kind = 'primary' }: any) => (
            <button onClick={onClick} disabled={!!escBusy} className={`mk-press w-full h-[46px] rounded-[10px] text-[14px] font-bold flex items-center justify-center gap-2 outline-none transition-colors ${kind === 'primary' ? 'bg-[#2481cc] hover:bg-[#2b8fe0] text-white' : kind === 'danger' ? 'bg-red-500/10 border border-red-500/30 text-red-400' : 'bg-[#1a2230] border border-white/[0.06] text-white'}`}>
              {busy(k) ? <span className="w-5 h-5 rounded-full border-2 border-current border-t-transparent animate-spin"></span> : children}
            </button>
          );
          const Note = ({ children }: any) => <div className="rounded-[12px] bg-[#1a2230] border border-[#2481cc]/30 px-3.5 py-3 text-[12.5px] leading-[18px] font-medium text-[#c3cbd6]">{children}</div>;
          return (<>
            <div className="flex items-center gap-2">
              <button onClick={() => { setEscErr(''); setEscView('home'); setEscDeals(null); }} className="mk-press w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-white outline-none">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
              </button>
              <div className="min-w-0 flex-1">
                <h1 className="text-[18px] font-extrabold tracking-tight truncate">{d.title}</h1>
                <button onClick={() => escCopy(d.id, 'id')} className="text-[12px] font-semibold text-[#8794a8] outline-none">{escCopied === 'id' ? 'Copied ✓' : d.id + ' · copy'}</button>
              </div>
              <span className={`text-[11px] font-bold px-2 py-[3px] rounded-[6px] shrink-0 ${ESC_STATUS[d.status]?.cls || ''}`}>{ESC_STATUS[d.status]?.label || d.status}</span>
            </div>

            {!ended && (() => {
              const itemArrived = ['item_received', 'completed'].includes(d.status);
              const buyerPaid = ['paid', 'item_sent', 'item_received', 'completed'].includes(d.status);
              const isCompleted = d.status === 'completed';

              // Show photos for both sides
              const buyerPhoto = d.buyer?.photo_url || (me === 'buyer' && tgUser?.photo_url) || '';
              const sellerPhoto = d.seller?.photo_url || (me === 'seller' && tgUser?.photo_url) || '';
              const buyerName = d.buyer ? (d.buyer.name || (d.buyer.username ? '@' + d.buyer.username : 'Buyer')) : 'Buyer';
              const sellerName = d.seller ? (d.seller.name || (d.seller.username ? '@' + d.seller.username : 'Seller')) : 'Seller';

              return (
                <div className="mt-4 p-3.5 rounded-[16px] bg-gradient-to-b from-[#141b26] to-[#0f141d] border border-white/[0.08] shadow-lg">
                  {/* Status Headline */}
                  <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-white/[0.06]">
                    <span className="text-[11px] font-semibold text-[#8794a8]">Escrow Protection</span>
                    <span className="text-[11.5px] font-bold flex items-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full ${isCompleted ? 'bg-emerald-400 animate-pulse' : buyerPaid ? 'bg-emerald-400' : itemArrived ? 'bg-emerald-400' : 'bg-[#2481cc]'}`}></span>
                      <span className={isCompleted ? 'text-emerald-400' : buyerPaid ? 'text-emerald-400' : itemArrived ? 'text-emerald-400' : 'text-[#3eb8f5]'}>
                        {isCompleted ? 'Deal Complete' : itemArrived ? 'Item at Portals · Delivering' : d.status === 'item_sent' ? 'Item in Transit' : buyerPaid ? 'Paid · Waiting for Item' : d.status === 'accepted' ? 'Waiting for Payment' : 'Deal Created'}
                      </span>
                    </span>
                  </div>

                  {/* 3 Capsules Flow (compact circular capsules so text never wraps) */}
                  <div className="flex items-start justify-between gap-0.5 py-1 px-0">
                    {/* Circle 1: Seller (First Step: Seller deposits item to Portals) */}
                    <div className="flex flex-col items-center gap-1 z-10 mt-[11px] w-[70px] shrink-0 text-center">
                      <div className="relative">
                        <div className={`w-[36px] h-[36px] rounded-full p-[2px] transition-all duration-300 ${itemArrived ? 'ring-2 ring-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.35)]' : d.status === 'item_sent' ? 'ring-2 ring-[#2481cc]' : 'ring-1 ring-white/20'}`}>
                          <SafePic src={sellerPhoto} className="w-full h-full rounded-full object-cover bg-[#1e293b]" fallback={<div className="w-full h-full rounded-full bg-[#1e293b] flex items-center justify-center text-white text-[11px] font-extrabold uppercase">
                              {sellerName.replace('@', '').slice(0, 2) || 'SE'}
                            </div>} />
                        </div>
                        {itemArrived ? (
                          <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[9px] font-black shadow-md border-2 border-[#141b26]">
                            ✓
                          </span>
                        ) : d.status === 'item_sent' ? (
                          <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#2481cc] text-white flex items-center justify-center text-[8px] font-black shadow-md border-2 border-[#141b26]">
                            ⏳
                          </span>
                        ) : null}
                      </div>
                      <span className="text-[10.5px] font-bold text-white truncate max-w-[70px] px-0.5" title={sellerName}>{sellerName}</span>
                      <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-[4px] truncate max-w-[68px] ${itemArrived ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/5 text-[#8794a8]'}`}>
                        {itemArrived ? 'Item Sent ✓' : 'Seller'}
                      </span>
                    </div>

                    {/* Connecting Line 1: Seller -> Portals */}
                    <div className="flex-1 min-w-[32px] mt-[28px] relative flex flex-col items-center">
                      <div className={`w-full h-[2.5px] rounded-full transition-all duration-500 ${itemArrived ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.5)]' : d.status === 'item_sent' ? 'bg-[#2481cc]' : 'bg-[#2a3444]'}`}></div>
                      <span className={`text-[8px] font-bold mt-1 tracking-tight text-center ${itemArrived ? 'text-emerald-400' : 'text-[#6b778c]'}`}>
                        {itemArrived ? 'Arrived ✓' : d.type === 'nft' ? '2. Send NFT' : '2. Send Gift'}
                      </span>
                    </div>

                    {/* Circle 2: Portals Escrow (Center, Middleman) */}
                    <div className="flex flex-col items-center gap-1 z-10 w-[104px] shrink-0 text-center">
                      <div className="relative">
                        <div className={`w-[58px] h-[58px] rounded-full p-[2px] transition-all duration-300 ${isCompleted ? 'ring-2 ring-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.4)]' : buyerPaid ? 'ring-2 ring-emerald-400' : itemArrived ? 'ring-2 ring-[#2481cc] shadow-[0_0_12px_rgba(36,129,204,0.35)]' : 'ring-1 ring-white/20'}`}>
                          <img src={PORTALS_LOGO} alt="Portals MRKT" className="w-full h-full rounded-full object-cover bg-[#0a1230]" draggable={false} />
                        </div>
                        {isCompleted ? (
                          <span className="absolute -bottom-1 -right-1 w-4.5 h-4.5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-black shadow-md border-2 border-[#141b26]">
                            ✓
                          </span>
                        ) : itemArrived ? (
                          <span className="absolute -bottom-1 -right-1 w-4.5 h-4.5 rounded-full bg-[#2481cc] text-white flex items-center justify-center text-[9px] font-black shadow-md border-2 border-[#141b26]">
                            🔒
                          </span>
                        ) : null}
                      </div>
                      <span className="text-[11px] font-black text-white flex items-center gap-[3px] whitespace-nowrap">Portals MRKT<VerifiedTick size={12} /></span>
                      <span className="text-[9px] font-semibold text-[#8794a8]">Verified Hub</span>
                    </div>

                    {/* Connecting Line 2: Portals -> Buyer */}
                    <div className="flex-1 min-w-[32px] mt-[28px] relative flex flex-col items-center">
                      <div className={`w-full h-[2.5px] rounded-full transition-all duration-500 ${buyerPaid ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.5)]' : 'bg-[#2a3444]'}`}></div>
                      <span className={`text-[8px] font-bold mt-1 tracking-tight text-center ${buyerPaid ? 'text-emerald-400' : 'text-[#6b778c]'}`}>
                        {buyerPaid ? 'Paid ✓' : `1. Pay ${d.priceTon}T`}
                      </span>
                    </div>

                    {/* Circle 3: Buyer */}
                    <div className="flex flex-col items-center gap-1 z-10 mt-[11px] w-[70px] shrink-0 text-center">
                      <div className="relative">
                        <div className={`w-[36px] h-[36px] rounded-full p-[2px] transition-all duration-300 ${buyerPaid ? 'ring-2 ring-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.35)]' : 'ring-1 ring-white/20'}`}>
                          <SafePic src={buyerPhoto} className="w-full h-full rounded-full object-cover bg-[#1e293b]" fallback={<div className="w-full h-full rounded-full bg-[#1e293b] flex items-center justify-center text-white text-[11px] font-extrabold uppercase">
                              {buyerName.replace('@', '').slice(0, 2) || 'BU'}
                            </div>} />
                        </div>
                        {buyerPaid && (
                          <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[9px] font-black shadow-md border-2 border-[#141b26]">
                            ✓
                          </span>
                        )}
                      </div>
                      <span className="text-[10.5px] font-bold text-white truncate max-w-[70px] px-0.5" title={buyerName}>{buyerName}</span>
                      <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-[4px] truncate max-w-[68px] ${buyerPaid ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/5 text-[#8794a8]'}`}>
                        {buyerPaid ? <>Paid <TI s={11} /> ✓</> : 'Buyer'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="mt-4 rounded-[12px] bg-[#1a2230] border border-[#1e293b] px-3.5 py-3 flex flex-col gap-2 text-[13px] font-semibold">
              <div className="flex justify-between gap-3"><span className="text-[#8794a8] shrink-0">Item</span><span className="text-white truncate text-right">{d.type === 'nft' ? 'TON NFT' : 'Telegram Gift'}</span></div>
              <div className="flex justify-between gap-3"><span className="text-[#8794a8] shrink-0">Link / Address</span>
                <button onClick={() => { const l = /^https?:|^t\.me/.test(d.itemRef) ? (d.itemRef.startsWith('http') ? d.itemRef : 'https://' + d.itemRef) : 'https://tonviewer.com/' + d.itemRef; openExternal(l); }} className="text-[#3b9cf0] truncate text-right outline-none">{d.itemRef}</button>
              </div>
              <div className="flex justify-between"><span className="text-[#8794a8]">Price</span><span className="flex items-center gap-1 text-white font-bold"><TonIcon size={12} /><TonFrac v={d.priceTon} /></span></div>
              <div className="flex justify-between"><span className="text-[#8794a8]">Seller gets (−3%)</span><span className="flex items-center gap-1 text-white"><TonIcon size={12} /><TonFrac v={d.sellerGets} /></span></div>
              <div className="h-px bg-white/[0.06] my-0.5"></div>
              <div className="flex justify-between gap-3"><span className="text-[#8794a8]">Seller</span><span className="text-white truncate">{d.seller ? (d.seller.name || (d.seller.username ? '@' + d.seller.username : 'Seller')) + (me === 'seller' ? ' (you)' : '') : 'Waiting…'}</span></div>
              <div className="flex justify-between gap-3"><span className="text-[#8794a8]">Buyer</span><span className="text-white truncate">{d.buyer ? (d.buyer.name || (d.buyer.username ? '@' + d.buyer.username : 'Buyer')) + (me === 'buyer' ? ' (you)' : '') : 'Waiting…'}</span></div>
            </div>

            {/* Deal Receipt (Show once paid or completed) */}
            {['paid', 'completed'].includes(d.status) && (
              <div className="mt-3.5 p-4 rounded-[14px] bg-[#121924] border border-emerald-500/25 shadow-md flex flex-col gap-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-[11px] font-black">✓</span>
                    <span className="text-[13px] font-black tracking-tight text-white uppercase">Escrow Receipt</span>
                  </div>
                  <span className="text-[10.5px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                    {d.status === 'completed' ? 'COMPLETED' : 'PAID ON CHAIN'}
                  </span>
                </div>

                <div className="flex justify-between text-[12px]"><span className="text-[#8794a8]">Receipt ID</span><span className="font-mono text-white font-bold">{d.id}</span></div>
                <div className="flex justify-between text-[12px]"><span className="text-[#8794a8]">Total Paid</span><span className="font-bold text-white flex items-center gap-1"><TonIcon size={12} /> {d.paidTon || d.priceTon}</span></div>
                <div className="flex justify-between text-[12px]"><span className="text-[#8794a8]">Escrow Fee (3%)</span><span className="font-medium text-[#8794a8] flex items-center gap-1"><TonIcon size={12} /> {d.fee}</span></div>
                <div className="flex justify-between text-[12px]"><span className="text-[#8794a8]">Seller Net Payout</span><span className="font-bold text-emerald-400 flex items-center gap-1"><TonIcon size={12} /> {d.sellerGets}</span></div>
                {d.payTx && (
                  <div className="flex justify-between text-[12px] items-center gap-2">
                    <span className="text-[#8794a8] shrink-0">Transaction</span>
                    <button onClick={() => openExternal('https://tonviewer.com/transaction/' + d.payTx)} className="font-mono text-[11px] text-[#3b9cf0] truncate text-right underline outline-none">
                      {d.payTx.slice(0, 16)}…
                    </button>
                  </div>
                )}
                {d.paidAt && (
                  <div className="flex justify-between text-[11px]"><span className="text-[#8794a8]">Payment Time</span><span className="text-[#c3cbd6]">{new Date(d.paidAt).toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short' })}</span></div>
                )}
                <div className="pt-2 mt-1 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-[#8794a8]">
                  <span>Secured by Portals Escrow</span>
                  <button onClick={() => escCopy(`PORTALS ESCROW RECEIPT\nDeal: ${d.id}\nItem: ${d.title}\nAmount: ${d.paidTon || d.priceTon} TON\nTx: ${d.payTx}\nStatus: ${d.status}`, 'receipt')} className="text-[#3eb8f5] font-bold outline-none">
                    {escCopied === 'receipt' ? 'Copied ✓' : 'Copy Receipt'}
                  </button>
                </div>
              </div>
            )}

            {/* ACTION BUTTONS, PAY-FIRST FLOW:
                1. open: share link, accept
                2. accepted: BUYER pays TON to Portals. SELLER waits.
                3. paid / item_sent: SELLER sends item to Portals. BUYER waits.
                4. item_received: Portals delivers item to buyer & TON to seller.
                5. completed: done!
            */}
            <div className="mt-3 flex flex-col gap-2">
              {d.status === 'open' && me !== 'guest' && (<>
                <Note>Send this link to the {me === 'seller' ? 'buyer' : 'seller'}. The deal starts when they open it and tap Accept.</Note>
                {d.link && (
                  <button onClick={() => escCopy(d.link, 'link')} className="mk-press w-full h-11 px-3 rounded-[10px] bg-white/[0.05] border border-white/[0.06] flex items-center gap-2 text-left outline-none">
                    <span className="flex-1 truncate text-[12.5px] font-medium text-[#c3cbd6]">{d.link}</span>
                    <span className="text-[12px] font-bold text-[#3b9cf0] shrink-0">{escCopied === 'link' ? 'Copied ✓' : 'Copy'}</span>
                  </button>
                )}
                <Btn k="share" onClick={escShare}>Share Deal Link</Btn>
                <Btn k="cancel" kind="danger" onClick={() => escAct('cancel')}>Cancel Deal</Btn>
              </>)}

              {d.status === 'open' && me === 'guest' && (<>
                <Note>You're invited as the <b className="text-white">{d.creatorRole === 'seller' ? 'buyer' : 'seller'}</b>. {d.creatorRole === 'seller' ? <>After you accept, you pay <TI s={12} /> to Portals Escrow. Portals holds it while the seller sends the item, then delivers the item to you.</> : <>After you accept, the buyer pays <TI s={12} /> to Portals Escrow first. Once the payment is confirmed, you send the item to Portals and get your payout.</>}</Note>
                <Btn k="accept" onClick={escAccept}>{d.creatorRole === 'buyer' && !escWallet() ? 'Connect Wallet to Accept' : 'Accept Deal'}</Btn>
              </>)}

              {/* STEP 1: Deal Accepted -> Seller sends NFT/Gift first (one tap) */}
              {(d.status === 'paid' || d.status === 'item_sent') && me === 'seller' && (<>
                <div className="rounded-[12px] bg-[#1a2230] border border-white/[0.06] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[#8794a8]">{d.type === 'nft' ? 'NFT in this deal' : 'Gift in this deal'}</span>
                    <span className="text-[12.5px] font-bold text-white truncate max-w-[60%]">{d.type === 'nft' ? (d.title || 'TON NFT') : (d.giftSlug || d.title)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[#8794a8]">Status</span>
                    {!escItem ? (
                      <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[#8794a8]"><span className="w-3 h-3 rounded-full border-2 border-[#2481cc] border-t-transparent animate-spin"></span>Looking for it…</span>
                    ) : escItem.owned === 'yes' ? (
                      <span className="text-[12px] font-bold text-emerald-400">✓ Found in your {d.type === 'nft' ? 'wallet' : 'account'}</span>
                    ) : escItem.owned === 'escrow' ? (
                      <span className="text-[12px] font-bold text-emerald-400">✓ Already at Portals</span>
                    ) : escItem.owned === 'no' ? (
                      <span className="text-[12px] font-bold text-red-400">Not in your {d.type === 'nft' ? (escWallet() ? 'connected wallet' : 'wallet') : 'account'}</span>
                    ) : (
                      <span className="text-[12px] font-semibold text-[#8794a8]">Couldn't check</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[#8794a8]">Send to</span>
                    {d.type === 'nft' ? (
                      <span className="text-[12.5px] font-bold text-white">Portals Escrow wallet</span>
                    ) : (
                      <button onClick={() => d.adminUsername && escCopy(d.adminUsername, 'admin')} className="mk-press text-[12.5px] font-bold text-[#3b9cf0] outline-none">
                        {d.adminUsername ? <>@{d.adminUsername} {escCopied === 'admin' ? '✓' : ''}</> : 'Portals (not set)'}
                      </button>
                    )}
                  </div>
                </div>

                {escItem?.owned === 'no' && (
                  <div className="rounded-[10px] bg-red-500/10 border border-red-500/25 p-2.5 text-[12px] leading-[17px] font-medium text-red-300">
                    {d.type === 'nft'
                      ? (escWallet() ? 'This NFT is not in the connected wallet. Connect the wallet that holds it.' : 'Connect the wallet that holds this NFT.')
                      : <>This gift belongs to {escItem.ownerName ? <b>{escItem.ownerName}</b> : 'another account'}, not you.</>}
                  </div>
                )}

                {d.status === 'item_sent' ? (
                  <div className="rounded-[10px] bg-blue-500/10 border border-blue-400/20 p-2.5 text-center text-[12px] font-medium text-blue-300 flex items-center justify-center gap-2">
                    <span className="w-3 h-3 rounded-full border-2 border-blue-300 border-t-transparent animate-spin"></span>
                    Waiting for the item to reach Portals. This updates by itself.
                  </div>
                ) : (
                  <Note>{d.type === 'nft'
                    ? <>Tap <b className="text-white">Transfer NFT</b> and confirm in your wallet. It goes straight to Portals Escrow.</>
                    : <>Tap <b className="text-white">Transfer gift</b>. The chat with <b className="text-white">@{d.adminUsername || 'Portals'}</b> opens: tap <b className="text-white">🎁 Gift</b>, pick this gift from your collectibles and confirm.</>}
                  </Note>
                )}

                {d.type === 'nft' && escItem?.owned === 'no' && escWallet() ? null : (
                  <Btn k="transfer" onClick={escTransfer}>
                    {d.type === 'nft'
                      ? (!escWallet() ? 'Connect Wallet' : d.status === 'item_sent' ? 'Transfer NFT again' : 'Transfer NFT')
                      : (d.status === 'item_sent' ? 'Open gift again' : 'Transfer gift')}
                  </Btn>
                )}
              </>)}

              {/* STEP 1: Deal accepted -> Buyer pays TON to Portals Escrow first */}
              {d.status === 'accepted' && me === 'buyer' && (<>
                <Note>Pay <b className="text-white">{d.priceTon}<TI s={12} /></b> to Portals Escrow. Portals holds your <TI s={12} /> until the seller's item arrives, then delivers it to you. If the item never comes, you get a refund.</Note>
                {d._checking && <div className="flex items-center justify-center gap-2 text-[12.5px] font-semibold text-[#8794a8]"><span className="w-3.5 h-3.5 rounded-full border-2 border-[#2481cc] border-t-transparent animate-spin"></span>Checking payment on <TI s={12} />…</div>}
                <Btn k="pay" onClick={escPay}>{escWallet() ? <>Pay <TonIcon size={13} /> {d.priceTon}</> : 'Connect Wallet to Pay'}</Btn>
                <Btn k="cancel" kind="danger" onClick={() => escAct('cancel')}>Cancel Deal</Btn>
              </>)}

              {d.status === 'accepted' && me === 'seller' && (<>
                <Note>Waiting for the buyer to pay <b className="text-white">{d.priceTon}<TI s={12} /></b> to Portals Escrow. <b className="text-white">Don't send the item yet</b> — you'll be asked to send it once the payment is confirmed.</Note>
                <Btn k="cancel" kind="danger" onClick={() => escAct('cancel')}>Cancel Deal</Btn>
              </>)}

              {/* STEP 2: Paid -> seller sends the item (section above); buyer waits */}
              {(d.status === 'paid' || d.status === 'item_sent') && me === 'buyer' && (
                <Note>✅ Your payment is held by Portals Escrow. Waiting for the seller to send the item to Portals — this updates by itself.</Note>
              )}

              {/* STEP 3: Item at Portals -> Portals delivers the item and pays the seller */}
              {d.status === 'item_received' && me === 'buyer' && (
                <Note>🎉 The item arrived at Portals Escrow. Portals is delivering your {d.type === 'nft' ? 'NFT to your wallet' : 'gift to your Telegram account'}.</Note>
              )}

              {d.status === 'item_received' && me === 'seller' && (
                <Note>✅ Your item arrived at Portals Escrow. Your payout of <b className="text-white">{d.sellerGets}<TI s={12} /></b> is being sent to your wallet.</Note>
              )}

              {d.status === 'completed' && <Note>Deal complete 🎉 {me === 'buyer' ? 'The item was delivered to you.' : <>Your <TI s={12} /> payout was sent to your wallet.</>}</Note>}
              {d.status === 'disputed' && <Note>A dispute is open. Portals will contact both sides{d.adminUsername ? <> — or message <b className="text-white">@{d.adminUsername}</b></> : ''}.</Note>}
              {d.status === 'cancelled' && <Note>This deal was cancelled.</Note>}
              {d.status === 'refunded' && <Note>This deal was refunded to the buyer.</Note>}

              {['paid', 'item_sent', 'item_received'].includes(d.status) && me !== 'guest' && (
                <Btn k="dispute" kind="ghost" onClick={() => escAct('dispute')}>Open Dispute</Btn>
              )}
              {escErr && <div className="px-1 text-[12px] font-semibold text-[#f87171]">{escErr}</div>}
            </div>
          </>);
        })()}
      </main>}

      {page === 'market' && activeTab !== 'stars' && activeTab !== 'premium' && activeTab !== 'escrow' && <main key={activeTab} className={`mk-up px-3.5 ${activeTab === 'gifts' ? 'pt-4' : 'pt-5'} pb-3`}>
        {activeTab !== 'gifts' && (<>
        <h1 data-kit-slot="title" className="text-[22px] leading-[28px] font-extrabold tracking-tight text-center" style={{ textWrap: 'balance' }}>
          {currentCategory.title}
        </h1>
        {activeTab === 'numbers' ? (
          <>
            <p data-kit-slot="subtitle" className="mt-1.5 text-[14px] leading-[20px] text-[#8794a8] text-center font-medium">
              Trade IDs not tied to a SIM card which allow logging into <b className="text-white/90 font-bold">Telegram</b> with your blockchain account. These numbers only work on Telegram.{' '}
              <a href="https://fragment.com/about" onClick={e => { e.preventDefault(); openExternal('https://fragment.com/about'); }} className="text-[#3eb8f5] font-semibold whitespace-nowrap">Learn more ›</a>
            </p>
            <p className="mt-3 text-[14px] leading-[20px] text-[#8794a8] text-center font-medium">
              All <b className="text-white/90 font-bold">136,566</b> numbers sold out in <b className="text-white/90 font-bold">December 2022</b>. Now, you can only buy from an existing owner.
            </p>
          </>
        ) : (
          <>
            <p data-kit-slot="subtitle" className="mt-1.5 text-[14px] leading-[20px] text-[#8794a8] text-center font-medium">
              {currentCategory.subtitle}
            </p>
            <div className="mt-4 flex items-center gap-2.5 rounded-[12px] border border-[#1e293b] px-3.5 py-2.5 text-[13px] leading-[18px] text-[#8794a8]">
              <span className="relative flex h-2 w-2 shrink-0"><span className="rounded-full h-2 w-2 bg-emerald-400"></span></span>
              <span>{currentCategory.notice}</span>
            </div>
          </>
        )}
        </>)}

        {/* Search (+ Collections picker on Gifts) */}
        <div className={`${activeTab === 'gifts' ? 'mt-0' : 'mt-4'} flex items-center gap-2`}>
          <div className="flex-1 min-w-0 flex items-center gap-2.5 h-11 px-3.5 rounded-[12px] bg-white/[0.05] border border-white/[0.06] focus-within:border-[#2481cc] transition-colors">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><circle cx="11" cy="11" r="8"></circle><path d="M21 21l-4.35-4.35"></path></svg>
            {activeTab === 'numbers' && <span className="shrink-0 text-sm font-semibold text-white">+888</span>}
            <input
              type="text"
              placeholder={activeTab === 'gifts' ? 'Search name and attributes...' : activeTab === 'numbers' ? 'Enter a phone number...' : currentCategory.placeholder}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full min-w-0 bg-transparent text-sm text-white placeholder-[#8794a8] focus:outline-none font-medium"
            />
            {search && (
              <button onClick={() => setSearch('')} className="text-xs text-[#8794a8] hover:text-white px-1">✕</button>
            )}
          </div>
          {activeTab === 'gifts' && (
            <button onClick={() => setShowFilters(true)} className="mk-press shrink-0 h-11 px-3.5 rounded-[12px] bg-[#1a2230] border border-[#1e293b] flex items-center gap-2 text-[13.5px] font-bold text-white outline-none">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"><path d="M4 7h16M7 12h10M10 17h4"/></svg>
              <span>Filters</span>
              {filterCount > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#2481cc] text-[11px] leading-[18px] text-center font-bold">{filterCount}</span>}
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
            </button>
          )}
        </div>

        {/* Section title + filter / sort dropdowns (Fragment style) */}
        <div className="mt-4 flex items-center justify-between gap-2 select-none">
          {activeTab === 'gifts' && (giftCol || attrActive.length) ? (
            <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
              {giftCol && (
                <span className="mk-up shrink-0 h-9 pl-3 pr-1.5 rounded-full bg-[#1a2230] border border-[#1e293b] flex items-center gap-1.5 text-[13.5px] font-bold text-white max-w-[170px]">
                  <span className="truncate">{giftColName || giftCol}</span>
                  <button onClick={() => setGiftCol('')} aria-label="Clear collection" className="mk-press w-6 h-6 shrink-0 rounded-full bg-white/[0.1] flex items-center justify-center">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
                  </button>
                </span>
              )}
              {attrActive.map(k => (
                <span key={k} className="mk-up shrink-0 h-9 pl-3 pr-1.5 rounded-full bg-[#1a2230] border border-[#1e293b] flex items-center gap-1.5 text-[13px] font-bold text-white">
                  <span className="capitalize">{k}</span><span className="text-[#8794a8]">{giftAttr[k][0] === NONE ? 0 : giftAttr[k].length}</span>
                  <button onClick={() => setGiftAttr(a => ({ ...a, [k]: [] }))} aria-label={'Clear ' + k} className="mk-press w-6 h-6 shrink-0 rounded-full bg-white/[0.1] flex items-center justify-center">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
                  </button>
                </span>
              ))}
            </div>
          ) : (
          <h2 className="text-[19px] font-extrabold tracking-tight text-white truncate">{activeTab === 'gifts' ? 'Top Gifts' : activeTab === 'numbers' ? 'Auctions' : 'Listings'}</h2>
          )}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="relative">
              <button
                onClick={() => { setShowFilterMenu(!showFilterMenu); setShowSortMenu(false); }}
                className="h-9 px-3 rounded-[10px] bg-[#1a2230] text-[13px] font-bold text-white flex items-center gap-1.5 border border-[#1e293b] transition-colors outline-none"
              >
                <span>{activeTab === 'gifts'
                  ? (giftFilter === 'all' ? 'All gifts' : giftFilter === 'sale' ? 'For sale' : 'Black')
                  : (filterAuction === 'auctions' ? 'Auction' : 'All')}</span>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
              </button>
              {showFilterMenu && (
                <div className="mk-pop absolute right-0 top-11 z-30 w-44 bg-[#1e2836] border border-[#2a3646] rounded-[12px] overflow-hidden shadow-xl py-1">
                  {(activeTab === 'gifts'
                    ? [['all', 'All gifts'], ['sale', 'For sale'], ['black', 'Black backdrop']]
                    : [['auctions', 'Auction'], ['all', 'All']]).map(([k, label]) => {
                    const on = activeTab === 'gifts' ? giftFilter === k : filterAuction === k;
                    return (
                      <button key={k} onClick={() => { activeTab === 'gifts' ? setGiftFilter(k as any) : setFilterAuction(k as any); setShowFilterMenu(false); }} className="w-full flex items-center justify-between text-left px-3.5 py-2.5 text-[13.5px] text-white font-medium active:bg-white/[0.06]">
                        <span>{label}</span>
                        {on && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#3eb8f5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7"/></svg>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="relative">
              <button
                onClick={() => { setShowSortMenu(!showSortMenu); setShowFilterMenu(false); }}
                className={`h-9 px-3 rounded-[10px] text-[13px] font-bold text-white flex items-center gap-1.5 border transition-colors outline-none ${showSortMenu ? 'bg-[#2481cc] border-[#2481cc]' : 'bg-[#1a2230] border-[#1e293b]'}`}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M7 3v18M3 7l4-4 4 4M17 21V3M13 17l4 4 4-4"></path></svg>
                <span>Price</span>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke={showSortMenu ? '#fff' : '#8794a8'} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
              </button>
              {showSortMenu && (
                <div className="mk-pop absolute right-0 top-11 z-30 w-52 bg-[#1e2836] border border-[#2a3646] rounded-[12px] overflow-hidden shadow-xl py-1" style={{ transformOrigin: 'top right' }}>
                  {SORT_LABELS.map(([k, label]) => (
                    <button key={k} onClick={() => { setSortMode(k); setShowSortMenu(false); }} className="w-full flex items-center justify-between text-left px-3.5 py-2.5 text-[13.5px] text-white font-medium active:bg-white/[0.06]">
                      <span>{label}</span>
                      {sortMode === k && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#3eb8f5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7"/></svg>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
        {(showSortMenu || showFilterMenu) && <div className="fixed inset-0 z-20" onClick={() => { setShowSortMenu(false); setShowFilterMenu(false); }} />}

        {activeTab === 'gifts' ? (
          /* Fragment-style 3-column gift grid */
          giftData === null ? (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="rounded-[12px] bg-[#1a2230] border border-[#1e293b] overflow-hidden">
                  <div className="aspect-square bg-[#202a3a]"></div>
                  <div className="p-2"><div className="h-3 w-2/3 rounded bg-[#263243]"></div><div className="mt-2 h-6 rounded-[8px] bg-[#263243]"></div></div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="mt-3 py-10 text-center text-[#8794a8] text-xs font-semibold rounded-[12px] bg-[#1a2230] border border-[#1e293b]">No matching gifts found.</div>
          ) : (
            <>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {giftItems.map((item, index) => {
                const added = inCart(item.id);
                return (
                  <div
                    key={item.id}
                    style={{ animationDelay: `${Math.min(index % GIFT_PAGE, 12) * 25}ms`, contentVisibility: 'auto', containIntrinsicSize: '160px' } as any}
                    className="mk-up rounded-[12px] bg-[#1a2230] border border-[#1e293b] overflow-hidden flex flex-col"
                  >
                    <button
                      onClick={() => { setSelectedItem(item); setBidAmount(item.priceTon.toString()); }}
                      className="mk-press relative block w-full aspect-square bg-[#121820] outline-none border-0 p-0"
                    >
                      <img src={item.image} alt={item.name} onError={imgFallback(item.slug)} loading={index < 12 ? 'eager' : 'lazy'} decoding="async" draggable={false} className="w-full h-full object-cover" />
                      <span className="absolute left-1.5 bottom-1.5 px-1.5 py-[2px] rounded-md bg-black/45 text-[10px] font-bold text-white leading-none">
                        {item.subtext}
                      </span>
                    </button>
                    <div className="px-1.5 pt-1.5 pb-1.5">
                      <div className="text-[11px] font-bold text-white truncate leading-tight px-0.5">{item.name}</div>
                      <div className="mt-1.5 flex items-center gap-1">
                        <button
                          onClick={() => { setSelectedItem(item); setBidAmount(item.priceTon.toString()); }}
                          className="mk-press flex-1 min-w-0 h-7 rounded-[8px] bg-[#2481cc] hover:bg-[#1d6fa5] flex items-center justify-center gap-1 outline-none border-0"
                        >
                          <TonIcon size={13} />
                          <span className="text-[11.5px] font-extrabold text-white tracking-tight truncate">{item.priceTon.toLocaleString('en-US')}</span>
                        </button>
                        <button
                          onClick={() => toggleCart(item)}
                          aria-label={added ? 'Remove from cart' : 'Add to cart'}
                          className={`mk-press w-7 h-7 shrink-0 rounded-[8px] flex items-center justify-center outline-none border transition-colors ${
                            added ? 'bg-[#3eb8f5]/15 border-[#3eb8f5]/60 text-[#3eb8f5]' : 'bg-[#121820] border-[#1e293b] text-white hover:bg-[#202b3d]'
                          }`}
                        >
                          {added ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7"/></svg>
                          ) : (
                            <CartIcon size={14} />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {giftShown < giftTotal && (
              <div ref={giftSentinel} className="py-4 flex justify-center">
                <span className="w-5 h-5 rounded-full border-2 border-[#3eb8f5] border-t-transparent animate-spin" />
              </div>
            )}
            </>
          )
        ) : (
        /* Compact Table With Right Arrow & Whiter Headers */
        <div className="mt-3 rounded-[12px] bg-[#1a2230] overflow-hidden border border-[#1e293b]">
          <div className="flex justify-between items-center px-3.5 py-2 text-[12px] font-bold text-white border-b border-[#1e293b]">
            <span>{activeTab === 'numbers' ? 'Collectible Number' : 'Item / Name'}</span>
            <span className="pr-4">Minimum bid</span>
          </div>

          {items.length === 0 ? (
            <div className="py-10 text-center text-[#8794a8] text-xs font-semibold">No matching items found.</div>
          ) : (
            items.map((item, index) => (
              <div 
                key={item.id}
                onClick={() => {
                  setSelectedItem(item);
                  setBidAmount(item.priceTon.toString());
                }}
                style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
                className={`mk-up mk-press flex items-center justify-between px-3.5 py-2.5 hover:bg-[#202b3d] active:bg-[#242f3d] cursor-pointer select-none ${
                  index !== items.length - 1 ? 'border-b border-[#1e293b]' : ''
                }`}
              >
                {/* Left Column: Name & Link/Subtext */}
                <div className="flex flex-col pr-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[14px] font-extrabold text-white tracking-wide">{item.name}</span>
                    {item.badge && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-[#8794a8] leading-none">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-[#8794a8] mt-0.5 font-medium leading-none">
                    {item.subtext}
                  </span>
                </div>

                {/* Right Column: Exact Fragment TON Icon + Price & Remaining Time + Chevron */}
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right flex flex-col items-end">
                    <div className="text-[14px] font-extrabold text-white flex items-center justify-end gap-1.5 leading-tight">
                      <TonIcon size={18} />
                      <span className="tracking-tight">{item.priceTon.toLocaleString('en-US')}</span>
                    </div>
                    <div className={`text-[11px] mt-0.5 leading-none ${item.isUrgent ? 'text-amber-400 font-bold' : 'text-[#8794a8] font-medium'}`}>
                      {item.timeLeft}
                    </div>
                  </div>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#5c6878" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[#5c6878]">
                    <path d="M9 18l6-6-6-6"/>
                  </svg>
                </div>
              </div>
            ))
          )}
        </div>
        )}

      </main>}

      {/* Profile page */}
      {page === 'profile' && (
        <div className="mk-up px-3.5 pt-5 space-y-3.5">
          <div className="rounded-[18px] bg-[#1a2230] border border-[#1e293b] overflow-hidden">
            <div className="flex items-center gap-3 p-3.5">
              <SafePic src={tgUser?.photo_url} className="w-14 h-14 rounded-[14px] object-cover" fallback={<div className="w-14 h-14 rounded-[14px] bg-[#2481cc] flex items-center justify-center text-[22px] font-extrabold">{(tgUser?.first_name || 'U').charAt(0)}</div>} />
              <div className="flex-1 min-w-0">
                <div className="text-[18px] font-extrabold truncate">{tgUser?.username || tgUser?.first_name || 'Guest'}</div>
                <div className="text-[12px] text-[#8794a8] font-medium truncate">{activeAddress ? activeAddress.slice(0, 6) + '...' + activeAddress.slice(-4) : 'Wallet not connected'}</div>
              </div>
              <button onClick={() => setPage('gifts')} className="mk-press px-3 py-2 rounded-[12px] bg-[#121820] text-left">
                <div className="text-[11px] text-[#8794a8] font-bold">Inventory</div>
                <div className="text-[16px] font-extrabold">{cart.length} 🎁</div>
              </button>
            </div>
            <div className="grid grid-cols-3 border-t border-[#1e293b] px-3.5 py-3 text-[12px]">
              <div><div className="font-extrabold text-[14px]">0<TI s={12} /></div><div className="text-[#8794a8] font-medium">Inventory Cost</div></div>
              <div><div className="font-extrabold text-[14px]">0/0</div><div className="text-[#8794a8] font-medium">Bought/Sold</div></div>
              <div><div className="font-extrabold text-[14px]">0<TI s={12} /></div><div className="text-[#8794a8] font-medium">Total Volume</div></div>
            </div>
          </div>
          {activeAddress ? (
            <button onClick={handleDisconnect} className="mk-press w-full h-11 rounded-[12px] bg-red-500/10 border border-red-500/30 text-red-400 text-[13px] font-bold">Disconnect Wallet</button>
          ) : (
            <button onClick={handleWalletClick} className="mk-press w-full h-11 rounded-[12px] bg-[#2481cc] text-[14px] font-bold">Connect Wallet</button>
          )}
        </div>
      )}

      {/* My Gifts page (Portals style) */}
      {page === 'gifts' && <MyGiftsPage activeAddress={activeAddress} onConnect={handleWalletClick} tgUser={tgUser} />}

      {/* Event page */}
      {page === 'event' && (
        <div className="mk-up px-3.5 pt-5 text-center">
          <h1 className="text-[22px] font-extrabold tracking-tight">Events</h1>
          <div className="mt-10 text-[44px]">🏆</div>
          <div className="mt-2 text-[15px] font-bold">No active events</div>
          <div className="mt-1 text-[13px] text-[#8794a8]">New events and rewards will appear here.</div>
        </div>
      )}

      {/* Games page */}
      {page === 'games' && <GamesPage tgUser={tgUser} activeAddress={activeAddress} onConnect={handleWalletClick} payWithWallet={payWithWallet} />}

      {/* Splash / loading: NFT wall in the background, name in the middle, progress bar */}
      {booting && (
        <div className={`fixed inset-0 z-[100] bg-[#121820] overflow-hidden transition-opacity duration-400 ${splashOut ? 'opacity-0 pointer-events-none' : 'opacity-100'}`} style={{ touchAction: 'none' }}>
          <div className="absolute inset-[-8%] grid grid-cols-4 gap-2 rotate-[-8deg] opacity-45">
            {Array.from({ length: 28 }).map((_, i) => {
              const g = DATA.gifts.items[i % DATA.gifts.items.length];
              return <img key={i} src={g.image} alt="" draggable={false} onError={imgFallback(g.slug)} className="w-full aspect-square rounded-[14px] object-cover" />;
            })}
          </div>
          <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 50%, rgba(18,24,32,.92) 0%, rgba(18,24,32,.75) 45%, rgba(18,24,32,.55) 100%)' }}></div>
          <div className="relative h-full flex flex-col items-center justify-center px-10">
            <div className="flex items-center gap-2.5">
              <svg width="44" height="44" viewBox="0 0 24 24">
                <path d="M4 5h16L12 21z" fill="#2481cc"></path>
                <path d="M12 5v16M4 5l8 7 8-7" stroke="#fff" strokeWidth="1.5" fill="none" opacity=".8"></path>
              </svg>
              <span className="font-extrabold tracking-tight text-[32px] text-white">MRKT NFT</span>
            </div>
            <div className="mt-8 w-full max-w-[260px]">
              <div className="h-[10px] rounded-full bg-white/10 border border-white/20 overflow-hidden">
                <div className="h-full rounded-full bg-[#2481cc] transition-[width] duration-300 ease-out" style={{ width: `${loadPct}%` }}></div>
              </div>
              <div className="mt-2.5 flex justify-between text-[12px] font-semibold text-[#8794a8]">
                <span>Loading NFTs…</span>
                <span className="tabular-nums text-white">{loadPct}%</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Navigation */}
      <div className="fixed left-0 right-0 bottom-0 z-40 px-3 flex items-center gap-2.5" style={{ paddingBottom: `max(calc(env(safe-area-inset-bottom) + 2px), ${safeBottom + 2}px, 8px)`, ...(kbOpen && kbBase > 300 && kbBase <= window.innerHeight + 2 ? { top: kbBase, bottom: 'auto', transform: 'translateY(-100%)' } : {}) }}>
        <div className="flex-1 h-[66px] rounded-full bg-[#1c1f24] border-[1.5px] border-white/25 flex items-center justify-around px-1">
          {([
            ['market', 'Market', <path key="m" fillRule="evenodd" d="M6 21V9a6 6 0 0 1 12 0v12h-4.3v-3.6a1.7 1.7 0 0 0-3.4 0V21zM10.4 8.6a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0z" />],
            ['games', 'Games', <path key="gm" fillRule="evenodd" d="M7 6h10a5 5 0 0 1 5 5v2a4.5 4.5 0 0 1-8 2.8h-4A4.5 4.5 0 0 1 2 13v-2a5 5 0 0 1 5-5zM6.5 8.8h1.8v1.6h1.6v1.8H8.3v1.6H6.5v-1.6H4.9v-1.8h1.6zM14.6 10.4a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0-2.2 0zM16.8 12.9a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0-2.2 0z" />],
            ['gifts', 'My Gifts', <path key="g" d="M3 8.2h8.1V12H3zM12.9 8.2H21V12h-8.1zM4 13.4h7.1V21H5a1 1 0 0 1-1-1zM12.9 13.4H20V20a1 1 0 0 1-1 1h-6.1zM11 7.4C9.3 3.8 5.4 4.2 5.8 6.3c.3 1.2 2.2 1.3 5.2 1.3zM13 7.4c1.7-3.6 5.6-3.2 5.2-1.1-.3 1.2-2.2 1.3-5.2 1.3z" />],
            ['event', 'Event', <path key="e" fillRule="evenodd" d="M7 3h10v1.8h3.2V7a4 4 0 0 1-3.7 4A5 5 0 0 1 13 13.8V17h3.2v4H7.8v-4H11v-3.2A5 5 0 0 1 7.5 11 4 4 0 0 1 3.8 7V4.8H7zM5.6 6.6V7a2.2 2.2 0 0 0 1.4 2V6.6zM18.4 6.6H17V9a2.2 2.2 0 0 0 1.4-2z" />]
          ] as [typeof page, string, any][]).map(([id, label, icon]) => (
            <button key={id} onClick={() => { setPage(id); document.getElementById('mk-scroll')?.scrollTo(0, 0); }} className={`mk-press flex flex-col items-center gap-0.5 px-1.5 bg-transparent border-0 outline-none ${page === id ? 'text-white' : 'text-[#8a8f98]'}`}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">{icon}</svg>
              <span className="text-[11px] font-bold">{label}</span>
            </button>
          ))}
        </div>
        <button onClick={() => { setPage('profile'); document.getElementById('mk-scroll')?.scrollTo(0, 0); }} aria-label="Profile" className="mk-press w-[66px] h-[66px] shrink-0 rounded-full bg-[#1c1f24] border-[1.5px] border-white/25 flex items-center justify-center outline-none">
          <SafePic src={tgUser?.photo_url} className={`w-[52px] h-[52px] rounded-full object-cover border-2 ${page === 'profile' ? 'border-[#2481cc]' : 'border-[#2481cc]/60'}`} fallback={<div className={`w-[52px] h-[52px] rounded-full bg-[#2481cc] flex items-center justify-center text-[20px] font-extrabold border-2 ${page === 'profile' ? 'border-white' : 'border-transparent'}`}>{(tgUser?.first_name || 'U').charAt(0)}</div>} />
        </button>
      </div>

      {/* Connect Wallet Sheet (TON Connect style) */}
      {showWallets && (
        <div className={`fixed inset-0 z-[60] bg-black/60 flex items-end justify-center ${walletsClosing ? 'mk-fade-out' : 'mk-fade'}`} onClick={closeWalletPicker}>
          <div
            className={`w-full max-w-md bg-white rounded-t-[28px] overflow-hidden flex flex-col ${walletsClosing ? 'mk-sheet-out' : 'mk-sheet-in'}`}
            style={{ color: '#0f0f0f', maxHeight: '92vh' }}
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const tgw = walletList.find(w => w.appName === 'telegram-wallet');
              const gramw = walletList.find(w => w.appName !== 'telegram-wallet' && /gram wallet/i.test(w.name || ''));
              const others = walletList.filter(w => w.appName !== 'telegram-wallet' && w !== gramw);
              const top3 = others.slice(0, 3);
              const rest = others.slice(3);
              const RoundBtn = ({ onClick, label, children }: any) => (
                <button onClick={onClick} aria-label={label} className="mk-press shrink-0 w-10 h-10 rounded-full bg-[#f1f2f4] flex items-center justify-center text-[#7a828e] outline-none">{children}</button>
              );
              const CloseBtn = () => (
                <RoundBtn onClick={closeWalletPicker} label="Close">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>
                </RoundBtn>
              );
              const BackBtn = () => (
                <RoundBtn onClick={() => setWalletView('main')} label="Back">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7"></path></svg>
                </RoundBtn>
              );
              const Header = ({ left, title }: any) => (
                <div className="flex items-center gap-3 px-4 pt-4">
                  {left || <span className="w-10 h-10 shrink-0"></span>}
                  <div className="flex-1 text-center text-[19px] font-bold truncate">{title || ''}</div>
                  <CloseBtn />
                </div>
              );
              const Spinner = () => <span className="w-5 h-5 rounded-full border-2 border-black/15 border-t-[#0098ea] animate-spin"></span>;
              const Tile = ({ w }: { w: any }) => (
                <button onClick={() => connectTo(w)} className="mk-press flex flex-col items-center gap-2 bg-transparent border-0 outline-none min-w-0">
                  <span className="relative w-[62px] h-[62px]">
                    <img src={w.imageUrl} alt="" draggable={false} loading="eager" decoding="async" className="w-[62px] h-[62px] rounded-[16px] object-cover bg-[#f1f2f4] border border-black/[0.06]" />
                    {connectingTo === w.appName && (
                      <span className="absolute inset-0 rounded-[16px] bg-white/75 flex items-center justify-center"><Spinner /></span>
                    )}
                  </span>
                  <span className="w-full text-center text-[13px] font-medium truncate">{w.name}</span>
                </button>
              );

              let body: any;
              if (walletView === 'info') {
                const Item = ({ icon, title, text }: any) => (
                  <div className="flex flex-col items-center text-center px-2">
                    <div className="text-[#7a828e]">{icon}</div>
                    <div className="mt-3 text-[16px] font-semibold">{title}</div>
                    <div className="mt-1 text-[14px] leading-snug text-[#7a828e] font-medium">{text}</div>
                  </div>
                );
                body = (
                  <div key="info" className="mk-up">
                    <Header left={<BackBtn />} title="What is a wallet" />
                    <div className="px-5 pt-7 pb-6 flex flex-col gap-8 overflow-y-auto" style={{ maxHeight: '68vh', overscrollBehavior: 'contain' }}>
                      <Item title="Secure digital assets storage" text="A wallet protects and manages your digital assets including TON, tokens and collectables."
                        icon={<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="4" y="10.5" width="16" height="10.5" rx="2.5"></rect><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"></path><path d="M12 14.5v2"></path></svg>} />
                      <Item title="Control your Web3 identity" text="Manage your digital identity and access decentralized applications with ease. Maintain control over your data and engage securely in the blockchain ecosystem."
                        icon={<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="12" cy="12" r="9.5"></circle><circle cx="12" cy="9.5" r="3.2"></circle><path d="M5.8 19.2c1.4-2.4 3.6-3.7 6.2-3.7s4.8 1.3 6.2 3.7"></path></svg>} />
                      <Item title="Effortless crypto transactions" text="Easily send, receive, monitor your cryptocurrencies. Streamline your operations with decentralized applications."
                        icon={<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h15M15.5 4.5 19 8l-3.5 3.5"></path><path d="M20 16H5M8.5 12.5 5 16l3.5 3.5"></path></svg>} />
                      <div className="flex justify-center">
                        <button onClick={() => openExternal('https://ton.org/wallets')} className="mk-press h-[46px] px-6 rounded-full bg-[#e5f4fd] text-[#0098ea] text-[16px] font-semibold flex items-center gap-2 outline-none">
                          Get a Wallet
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="18" height="14" rx="3"></rect><path d="M16 13h2M3 9.5h13a2 2 0 0 0 2-2V6"></path></svg>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              } else if (walletView === 'qr') {
                body = (
                  <div key="qr" className="mk-up">
                    <Header left={<BackBtn />} title="Scan QR code" />
                    <div className="px-5 pt-2 pb-7 flex flex-col items-center">
                      <div className="text-[14px] text-[#7a828e] font-medium text-center">Scan with your mobile wallet to connect</div>
                      <div className="mt-5 relative w-[260px] h-[260px] rounded-[22px] bg-[#f1f2f4] p-3 flex items-center justify-center">
                        {qrImg ? (
                          <>
                            <img src={qrImg} alt="QR code" draggable={false} className="w-full h-full rounded-[12px]" style={{ imageRendering: 'pixelated' }} />
                            <span className="absolute w-[46px] h-[46px] rounded-full bg-[#0098ea] border-[4px] border-white flex items-center justify-center">
                              <svg width="20" height="20" viewBox="0 0 56 56" fill="none"><path d="M37.6 15.6H18.4c-3.5 0-5.7 3.8-4 6.9l11.9 20.6c.8 1.3 2.6 1.3 3.4 0l11.9-20.6c1.7-3.1-.5-6.9-4-6.9Zm-11.4 21.3-2.6-5-6.2-11.1c-.4-.7.1-1.6.9-1.6h7.9v17.7Zm12.4-16.1L32.4 32l-2.6 5V19.2h7.9c.9 0 1.3.9.9 1.6Z" fill="#fff"/></svg>
                            </span>
                          </>
                        ) : <Spinner />}
                      </div>
                      {qrLink && (
                        <button onClick={() => { try { navigator.clipboard.writeText(qrLink); setQrCopied(true); setTimeout(() => setQrCopied(false), 1500); } catch (_) {} }} className="mk-press mt-5 h-[42px] px-5 rounded-full bg-[#e5f4fd] text-[#0098ea] text-[15px] font-semibold outline-none">
                          {qrCopied ? 'Copied' : 'Copy link'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              } else if (walletView === 'all') {
                body = (
                  <div key="all" className="mk-up">
                    <Header left={<BackBtn />} title="All wallets" />
                    <div className="mt-4 px-4 pb-5 max-h-[60vh] overflow-y-auto" style={{ overscrollBehavior: 'contain' }}>
                      <div className="grid grid-cols-4 gap-x-2 gap-y-4">
                        {others.map(w => <Tile key={w.appName} w={w} />)}
                      </div>
                    </div>
                  </div>
                );
              } else {
                body = (
                  <div key="main" className="mk-up">
                    <Header left={
                      <RoundBtn onClick={openQr} label="QR code">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round"><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.8"></rect><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.8"></rect><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.8"></rect><path d="M14 14h2.5v2.5H14zM18.5 14h2v2h-2zM16.5 16.5h2v2h-2zM14 18.5h2v2h-2zM18.5 18.5h2v2h-2z" fill="currentColor" stroke="none"></path></svg>
                      </RoundBtn>
                    } />
                    <div className="px-5 pb-6">
                      <div className="mt-2 text-center text-[22px] font-bold tracking-[-0.01em]">Use your Telegram wallet</div>
                      <button
                        onClick={() => tgw && connectTo(tgw)}
                        disabled={!tgw}
                        className="mk-press mt-6 w-full h-[54px] rounded-full bg-[#0098ea] flex items-center justify-center gap-2.5 text-[17px] font-semibold text-white outline-none disabled:opacity-60"
                      >
                        {tgw && connectingTo === tgw.appName ? (
                          <span className="w-5 h-5 rounded-full border-2 border-white/35 border-t-white animate-spin"></span>
                        ) : (
                          <>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff"><path d="M21.4 4.3 2.9 11.4c-1.3.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.4.8.9.8.4 0 .6-.2.9-.4l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.4-1.5zM9.4 15.4l-.4 3.9-1.5-4.9 9.9-6.2-8 7.2z" /></svg>
                            Connect Telegram
                          </>
                        )}
                      </button>
                      {gramw && (
                        <button onClick={() => connectTo(gramw)} className="mk-press mx-auto mt-5 flex items-center gap-3 bg-transparent border-0 outline-none">
                          <span className="relative w-[30px] h-[30px]">
                            <img src={gramw.imageUrl} alt="" draggable={false} className="w-[30px] h-[30px] rounded-[8px] object-cover bg-[#f1f2f4]" />
                            {connectingTo === gramw.appName && <span className="absolute inset-0 rounded-[8px] bg-white/75 flex items-center justify-center"><span className="w-3.5 h-3.5 rounded-full border-2 border-black/15 border-t-[#0098ea] animate-spin"></span></span>}
                          </span>
                          <span className="text-[16px] font-medium">{gramw.name}</span>
                        </button>
                      )}
                      <div className="mt-7 text-center text-[15px] text-[#7a828e]">Or choose another app:</div>
                      <div className="mt-5 grid grid-cols-4 gap-x-2">
                        {walletList.length === 0 ? (
                          Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="flex flex-col items-center gap-2">
                              <div className="w-[62px] h-[62px] rounded-[16px] bg-[#f1f2f4] animate-pulse"></div>
                              <div className="w-12 h-2.5 rounded bg-[#f1f2f4] animate-pulse"></div>
                            </div>
                          ))
                        ) : (
                          <>
                            {top3.map(w => <Tile key={w.appName} w={w} />)}
                            <button onClick={() => setWalletView('all')} className="mk-press flex flex-col items-center gap-2 bg-transparent border-0 outline-none min-w-0">
                              <span className="w-[62px] h-[62px] rounded-[16px] bg-[#f1f2f4] grid grid-cols-2 gap-[4px] p-[8px]">
                                {rest.slice(0, 4).map(w => (
                                  <img key={w.appName} src={w.imageUrl} alt="" draggable={false} className="w-full h-full rounded-[6px] object-cover" />
                                ))}
                              </span>
                              <span className="w-full text-center text-[13px] font-medium leading-tight">View all<br />wallets</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <>
                  <div className="flex-1 min-h-0">{body}</div>
                  {/* Footer: TON Connect + ? */}
                  <div className="shrink-0 bg-[#eff1f4] flex items-center justify-between px-4 pt-2.5" style={{ paddingBottom: '12px' }}>
                    <div className="flex items-center gap-2">
                      <svg width="30" height="30" viewBox="0 0 56 56" fill="none"><circle cx="28" cy="28" r="28" fill="#0098EA"/><path d="M37.6 15.6H18.4c-3.5 0-5.7 3.8-4 6.9l11.9 20.6c.8 1.3 2.6 1.3 3.4 0l11.9-20.6c1.7-3.1-.5-6.9-4-6.9Zm-11.4 21.3-2.6-5-6.2-11.1c-.4-.7.1-1.6.9-1.6h7.9v17.7Zm12.4-16.1L32.4 32l-2.6 5V19.2h7.9c.9 0 1.3.9.9 1.6Z" fill="#fff"/></svg>
                      <span className="text-[19px] font-bold tracking-[-0.01em]">TON <span className="font-semibold">Connect</span></span>
                    </div>
                    <RoundBtn onClick={() => setWalletView(walletView === 'info' ? 'main' : 'info')} label="What is a wallet">
                      <span className="text-[18px] font-medium leading-none">?</span>
                    </RoundBtn>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Cart Sheet */}
      {showCart && (
        <div className={`fixed inset-0 z-50 bg-black/80 flex items-end justify-center ${cartClosing ? 'mk-fade-out' : 'mk-fade'}`} onClick={closeCart}>
          <div className={`w-full max-w-md max-h-[80vh] bg-[#1a2230] border-t border-[#1e293b] rounded-t-2xl p-5 flex flex-col gap-4 shadow-2xl ${cartClosing ? 'mk-sheet-out' : 'mk-sheet-in'}`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-extrabold tracking-wider text-[#8794a8]">Cart · {cart.length}</span>
              <div className="flex items-center gap-2">
                {cart.length > 0 && (
                  <button onClick={() => setCart([])} className="text-[11px] font-bold text-[#8794a8] hover:text-white px-2 h-7">Clear</button>
                )}
                <button onClick={closeCart} className="w-7 h-7 rounded-full bg-[#121820] flex items-center justify-center text-[#8794a8] hover:text-white font-bold">✕</button>
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="py-10 flex flex-col items-center gap-2 text-[#8794a8]">
                <CartIcon size={28} />
                <span className="text-xs font-semibold">Your cart is empty</span>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto -mx-1 px-1 space-y-2" style={{ overscrollBehavior: 'contain' }}>
                {cart.map(c => (
                  <div key={c.id} className="flex items-center gap-3 p-2 rounded-xl bg-[#121820] border border-[#1e293b]">
                    {c.image && <img src={c.image} alt={c.name} onError={imgFallback(c.slug)} className="w-11 h-11 rounded-lg object-cover shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <div className="text-[13px] font-extrabold text-white truncate">{c.name}</div>
                      <div className="text-[11px] text-[#8794a8] font-medium">{c.subtext}</div>
                    </div>
                    <div className="flex items-center gap-1 text-[13px] font-extrabold text-white shrink-0">
                      <TonIcon size={15} />
                      <span>{c.priceTon.toLocaleString('en-US')}</span>
                    </div>
                    <button onClick={() => toggleCart(c)} aria-label="Remove" className="w-7 h-7 rounded-full bg-[#1a2230] text-[#8794a8] hover:text-white flex items-center justify-center text-xs font-bold shrink-0">✕</button>
                  </div>
                ))}
              </div>
            )}

            {cart.length > 0 && (
              <>
                <div className="bg-[#121820] p-3 rounded-xl border border-[#1e293b] flex items-center justify-between">
                  <span className="text-xs text-[#8794a8] font-bold">Total</span>
                  <div className="flex items-center gap-1.5 text-base font-black text-white">
                    <TonIcon size={20} />
                    <span className="inline-flex items-center">{cartTotal.toLocaleString('en-US')}<TI s={14} /></span>
                  </div>
                </div>
                <button
                  disabled={isSubmitting}
                  onClick={handleCartCheckout}
                  className="w-full h-11 rounded-[10px] bg-[#2481cc] text-[14px] font-bold text-white hover:brightness-110 active:scale-98 transition-all border-0 outline-none flex items-center justify-center gap-2 shadow-lg shadow-[#2481cc]/30 disabled:opacity-60"
                >
                  {isSubmitting ? 'Confirming in Wallet...' : activeAddress ? `Buy ${cart.length} ${cart.length === 1 ? 'Gift' : 'Gifts'}` : 'Connect Wallet to Buy'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Hamburger Side Drawer / Modal */}
      {showSideMenu && (
        <div className={`fixed inset-0 z-50 bg-black/75 flex justify-end ${menuClosing ? 'mk-fade-out' : 'mk-fade'}`} onClick={closeSideMenu}>
          <div className={`w-[280px] h-full bg-[#161d28] border-l border-[#1e293b] p-5 flex flex-col justify-between shadow-2xl ${menuClosing ? 'mk-slide-out' : 'mk-slide-in'}`} style={{ paddingTop: Math.max(safeTop, 64) + 20 }} onClick={(e) => e.stopPropagation()}>
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-[#1e293b]">
                <span className="text-xs font-black uppercase tracking-wider text-[#8794a8]">Menu</span>
                <button 
                  onClick={closeSideMenu}
                  className="w-7 h-7 rounded-full bg-[#121820] flex items-center justify-center text-[#8794a8] hover:text-white font-bold"
                >
                  ✕
                </button>
              </div>

              {/* Connected Wallet Info */}
              <div className="p-3 rounded-xl bg-[#121820] border border-[#1e293b]">
                <div className="text-[11px] text-[#8794a8] font-bold uppercase tracking-wider">Connected Wallet</div>
                <div className="text-[13px] font-mono font-bold text-[#3eb8f5] mt-1 break-all">
                  {activeAddress || userFriendlyAddress}
                </div>
              </div>

              {/* Navigation / Actions slot for user specifications */}
              <div className="space-y-1 text-sm font-semibold text-[#8794a8]">
                <div className="p-2.5 rounded-lg hover:bg-white/[0.04] text-white/90 cursor-pointer flex items-center gap-2.5">
                  <span>💼</span> My Deals & Bids
                </div>
                <div className="p-2.5 rounded-lg hover:bg-white/[0.04] text-white/90 cursor-pointer flex items-center gap-2.5">
                  <span>💎</span> Asset Inventory
                </div>
                <div className="p-2.5 rounded-lg hover:bg-white/[0.04] text-white/90 cursor-pointer flex items-center gap-2.5">
                  <span>⚙️</span> Settings
                </div>
              </div>
            </div>

            <button 
              onClick={handleDisconnect}
              className="w-full h-10 rounded-[10px] bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold hover:bg-red-500/20 active:scale-98 transition-all"
            >
              Disconnect Wallet
            </button>
          </div>
        </div>
      )}

      {/* Filters sheet (Fragment style) */}
      {showFilters && (
        <div className={`fixed inset-0 z-50 bg-black/70 flex items-end justify-center ${filtersClosing ? 'mk-fade-out' : 'mk-fade'}`} onClick={closeFilters}>
          <div
            className={`w-full max-w-md max-h-[84vh] bg-[#121820] border-t border-[#1e293b] rounded-t-[22px] flex flex-col shadow-2xl ${filtersClosing ? 'mk-sheet-out' : 'mk-sheet-in'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 pt-5 pb-3">
              <span className="text-[20px] font-extrabold tracking-tight text-white">Filters</span>
              <button onClick={closeFilters} aria-label="Close" className="mk-press w-9 h-9 rounded-full bg-white/[0.08] flex items-center justify-center text-white">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 space-y-2" style={{ overscrollBehavior: 'contain', paddingBottom: `max(calc(env(safe-area-inset-bottom) + 20px), ${safeBottom + 20}px)` }}>
              <button onClick={() => setShowColSheet(true)} className="mk-press w-full h-[52px] px-3.5 rounded-[12px] bg-[#1a2230] flex items-center justify-between text-left outline-none">
                <span className="text-[15.5px] font-semibold text-white">Collection</span>
                <span className="flex items-center gap-2 text-[15px] text-[#8794a8] font-medium">
                  <span className="truncate max-w-[150px]">{giftCol ? (giftColName || giftCol) : giftCols.length}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6"/></svg>
                </span>
              </button>
              {(['model', 'backdrop', 'symbol'] as AttrKey[]).map(k => {
                const open = openAttr === k;
                const vals = attrValues[k];
                const qq = attrSearch.trim().toLowerCase();
                const shown = open ? vals.filter(([v]) => !qq || v.toLowerCase().includes(qq)).slice(0, 200) : [];
                const sel = giftAttr[k];
                return (
                  <div key={k} className="rounded-[12px] bg-[#1a2230] overflow-hidden">
                    <button onClick={() => { setOpenAttr(open ? '' : k); setAttrSearch(''); }} className="mk-press w-full h-[52px] px-3.5 flex items-center justify-between text-left outline-none">
                      <span className="text-[15.5px] font-semibold text-white capitalize">{k}</span>
                      <span className="flex items-center gap-2 text-[15px] text-[#8794a8] font-medium">
                        <span>{sel.length ? `${sel[0] === NONE ? 0 : sel.length}/${vals.length}` : vals.length}</span>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}><path d="M6 9l6 6 6-6"/></svg>
                      </span>
                    </button>
                    {open && (
                      <div className="mk-up px-3 pb-3">
                        <div className="flex items-center gap-2 h-9 px-3 rounded-[10px] bg-white/[0.05] border border-white/[0.06]">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="8"></circle><path d="M21 21l-4.35-4.35"></path></svg>
                          <input value={attrSearch} onChange={e => setAttrSearch(e.target.value)} placeholder={`Search ${k}s...`} className="w-full bg-transparent text-[13px] text-white placeholder-[#8794a8] focus:outline-none font-medium" />
                        </div>
                        <button onClick={() => setGiftAttr(a => ({ ...a, [k]: a[k].length ? [] : [NONE] }))} className="w-full flex items-center gap-3 py-2.5 text-left outline-none">
                          <Check on={!sel.length} />
                          <span className="text-[14px] font-semibold text-white">Select All</span>
                        </button>
                        {shown.map(([v, n]) => (
                          <button key={v} onClick={() => toggleAttr(k, v)} className="w-full flex items-center gap-3 py-2 text-left outline-none" style={{ contentVisibility: 'auto', containIntrinsicSize: '40px' } as any}>
                            <Check on={isChecked(k, v)} />
                            {k === 'backdrop' && (
                              <span className="w-7 h-7 shrink-0 rounded-full" style={{ background: GIFT_BD[v] ? `radial-gradient(circle, ${GIFT_BD[v][0]} 0%, ${GIFT_BD[v][1] || GIFT_BD[v][0]} 100%)` : '#3a4556' }}></span>
                            )}
                            <span className="flex-1 min-w-0 text-[14px] font-medium text-white truncate">{v}</span>
                            <span className="text-[13px] text-[#8794a8] font-medium">{n}</span>
                          </button>
                        ))}
                        {open && vals.length > shown.length && !qq && <div className="pt-1 text-[12px] text-[#8794a8]">Search to find more…</div>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Gift Detail Sheet (Fragment style) */}
      {showColSheet && (
        <div className={`fixed inset-0 z-[60] bg-black/70 flex items-end justify-center ${colClosing ? 'mk-fade-out' : 'mk-fade'}`} onClick={closeColSheet}>
          <div
            className={`w-full max-w-md h-[84vh] bg-[#121820] border-t border-[#1e293b] rounded-t-[22px] flex flex-col shadow-2xl ${colClosing ? 'mk-sheet-out' : 'mk-sheet-in'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 pt-5 pb-3">
              <span className="text-[20px] font-extrabold tracking-tight text-white">Select Collection</span>
              <button onClick={closeColSheet} aria-label="Close" className="mk-press w-9 h-9 rounded-full bg-white/[0.08] flex items-center justify-center text-white">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
              </button>
            </div>
            <div className="px-4 pb-2">
              <div className="flex items-center gap-2.5 h-10 px-3 rounded-[11px] bg-white/[0.05] border border-white/[0.06]">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="8"></circle><path d="M21 21l-4.35-4.35"></path></svg>
                <input value={colSearch} onChange={e => setColSearch(e.target.value)} placeholder="Search collections..." className="w-full bg-transparent text-[13.5px] text-white placeholder-[#8794a8] focus:outline-none font-medium" />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-4" style={{ overscrollBehavior: 'contain', paddingBottom: `max(calc(env(safe-area-inset-bottom) + 20px), ${safeBottom + 20}px)` }}>
              <div className="rounded-[12px] bg-[#1a2230] overflow-hidden">
                {[{ slug: '', name: 'All Collections', count: giftCols.reduce((n, c) => n + c.count, 0) } as GiftCol, ...giftCols]
                  .filter(c => !colSearch || c.name.toLowerCase().includes(colSearch.toLowerCase()))
                  .map((c, i) => (
                  <button
                    key={c.slug || 'all'}
                    onClick={() => { setGiftCol(c.slug); closeColSheet(); }}
                    className={`mk-press w-full flex items-center gap-3 px-3.5 py-2.5 text-left outline-none ${i ? 'border-t border-[#121820]' : ''}`}
                    style={{ contentVisibility: 'auto', containIntrinsicSize: '58px' } as any}
                  >
                    <span className="w-10 h-10 shrink-0 flex items-center justify-center">
                      {c.slug ? (
                        <img src={colThumb(c.slug)} alt="" loading="lazy" decoding="async" draggable={false}
                          onError={e => { const el = e.currentTarget; if (!el.dataset.fb) { el.dataset.fb = '1'; el.src = colThumbRemote(c.slug); } else el.style.visibility = 'hidden'; }}
                          className="w-10 h-10 object-contain" />
                      ) : (
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3eb8f5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
                      )}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-bold text-white truncate leading-tight">{c.name}</span>
                      <span className="block mt-0.5 text-[13px] text-[#8794a8] font-medium leading-tight">{c.count.toLocaleString('en-US').replace(/,/g, c.slug ? '' : ',')} items</span>
                    </span>
                    {giftCol === c.slug ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3eb8f5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7"/></svg>
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5c6878" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6"/></svg>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedItem && selectedItem.slug && (
        <div className={`fixed inset-0 z-50 bg-black/80 flex items-end justify-center ${modalClosing ? 'mk-fade-out' : 'mk-fade'}`} onClick={closeModal}>
          <div
            className={`w-full max-w-md max-h-[86vh] overflow-y-auto bg-[#121820] border-t border-[#1e293b] rounded-t-2xl px-4 pt-3.5 pb-5 space-y-3 shadow-2xl ${modalClosing ? 'mk-sheet-out' : 'mk-sheet-in'}`}
            style={{ overscrollBehavior: 'contain', paddingBottom: `max(calc(env(safe-area-inset-bottom) + 28px), ${safeBottom + 28}px)` }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5">
              <button onClick={closeModal} aria-label="Back" className="w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-white hover:bg-white/[0.06]">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
              </button>
              <div className="flex-1 min-w-0 flex items-center gap-2">
                <span className="text-[16px] font-extrabold text-white tracking-tight truncate">{selectedItem.name} {selectedItem.subtext}</span>
                <span className="shrink-0 px-1.5 py-[3px] rounded-md bg-emerald-500/15 text-emerald-400 text-[10.5px] font-bold leading-none">For sale</span>
              </div>
            </div>

            <GiftAnimation slug={selectedItem.slug} image={selectedItem.image} name={selectedItem.name} size={150} />

            {selectedItem.attrs && (
              <div className="rounded-[12px] bg-[#1a2230] border border-[#1e293b] overflow-hidden">
                {([
                  ['Model', selectedItem.attrs.model],
                  ['Backdrop', selectedItem.attrs.backdrop],
                  ['Symbol', selectedItem.attrs.symbol]
                ] as [string, [string, string] | undefined][]).filter(r => r[1]).map(([label, val]) => (
                  <div key={label} className="flex items-center px-3 py-[7px] border-b border-[#1e293b] text-[12px]">
                    <span className="w-[34%] shrink-0 text-[#8794a8] font-medium">{label}</span>
                    <span className="font-extrabold text-white truncate">{val![0]}</span>
                    {val![1] && <span className="ml-2 shrink-0 px-1 py-[2px] rounded bg-[#2481cc]/20 text-[#3eb8f5] text-[9.5px] font-bold leading-none">{val![1]}</span>}
                  </div>
                ))}
                {selectedItem.attrs.issued && (
                  <div className="flex items-center px-3 py-[7px] text-[12px]">
                    <span className="w-[34%] shrink-0 text-[#8794a8] font-medium">Issued</span>
                    <span className="font-extrabold text-white">{selectedItem.attrs.issued}</span>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-[12px] bg-[#1a2230] border border-[#1e293b] overflow-hidden">
              <div className="px-3 py-1.5 text-[11.5px] font-bold text-white/90 border-b border-[#1e293b]">Sell Price *</div>
              <div className="px-3 pt-2 pb-2.5">
                <div className="flex items-center gap-1.5 text-[14px] leading-none font-extrabold text-white">
                  <TonIcon size={15} />
                  <span>{selectedItem.priceTon.toLocaleString('en-US')}</span>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-[15px] text-[#8794a8] font-medium">* The owner of this asset is ready to sell it for this price without an auction.</p>
              </div>
            </div>

            <button
              disabled={isSubmitting}
              onClick={handlePlaceBid}
              className="w-full h-12 rounded-[12px] bg-[#2481cc] text-[15px] font-bold text-white hover:brightness-110 active:scale-98 transition-all border-0 outline-none flex items-center justify-center gap-1.5 shadow-lg shadow-[#2481cc]/30 disabled:opacity-60"
            >
              {isSubmitting ? (
                <span>Confirming in Wallet...</span>
              ) : activeAddress ? (
                <>
                  <span>Buy for</span>
                  <TonIcon size={17} />
                  <span>{selectedItem.priceTon.toLocaleString('en-US')}</span>
                </>
              ) : (
                <span>Connect Wallet to Buy</span>
              )}
            </button>

            <button
              onClick={() => toggleCart(selectedItem)}
              className="w-full h-11 rounded-[12px] bg-[#1a2230] border border-[#1e293b] text-[14px] font-bold text-white hover:bg-[#202b3d] active:scale-98 transition-all flex items-center justify-center gap-2"
            >
              <CartIcon size={17} />
              <span>{inCart(selectedItem.id) ? 'Remove from Cart' : 'Add to Cart'}</span>
            </button>

            {selectedItem.slug && (
              <div className="flex gap-2">
                <button onClick={() => copyGiftLink(selectedItem)} className="flex-1 h-10 rounded-[12px] bg-[#1a2230] border border-[#1e293b] text-[13px] font-bold text-white active:scale-98 transition-all flex items-center justify-center gap-1.5 outline-none">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>
                  <span>{giftLinkCopied ? 'Copied' : 'Copy link'}</span>
                </button>
                <button onClick={() => shareGiftLink(selectedItem)} className="flex-1 h-10 rounded-[12px] bg-[#1a2230] border border-[#1e293b] text-[13px] font-bold text-white active:scale-98 transition-all flex items-center justify-center gap-1.5 outline-none">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg>
                  <span>Share</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Item Bid Modal */}
      {selectedItem && !selectedItem.slug && (
        <div className={`fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4 ${modalClosing ? 'mk-fade-out' : 'mk-fade'}`} onClick={closeModal}>
          <div className={`w-full max-w-md bg-[#1a2230] border-t sm:border border-[#1e293b] rounded-t-2xl sm:rounded-2xl p-5 space-y-4 shadow-2xl ${modalClosing ? 'mk-sheet-out' : 'mk-sheet-in'}`} style={{ paddingBottom: `max(calc(env(safe-area-inset-bottom) + 28px), ${safeBottom + 28}px)` }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-extrabold tracking-wider text-[#8794a8]">Item Details</span>
              <button onClick={closeModal} className="w-7 h-7 rounded-full bg-[#121820] flex items-center justify-center text-[#8794a8] hover:text-white font-bold">✕</button>
            </div>

            {selectedItem.image && (
              <img src={selectedItem.image} alt={selectedItem.name} onError={imgFallback(selectedItem.slug)} className="w-32 h-32 mx-auto rounded-2xl object-cover border border-[#1e293b]" />
            )}

            <div className="text-center py-2 border-b border-[#1e293b]">
              <div className="text-xl font-black text-white">{selectedItem.name}</div>
              <div className="text-xs text-[#8794a8] mt-1 font-semibold">{selectedItem.subtext} • {selectedItem.timeLeft}</div>
            </div>

            <div className="bg-[#121820] p-3 rounded-xl border border-[#1e293b] flex items-center justify-between">
              <span className="text-xs text-[#8794a8] font-bold">Current Price / Minimum Bid:</span>
              <div className="flex items-center gap-1.5 text-base font-black text-white">
                <TonIcon size={22} />
                <span className="inline-flex items-center">{selectedItem.priceTon.toLocaleString('en-US')}<TI s={14} /></span>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#8794a8] mb-1.5 font-bold">Your Offer <TI s={11} /></label>
              <div className="relative flex items-center">
                <div className="absolute left-3">
                  <TonIcon size={18} />
                </div>
                <input
                  type="number"
                  placeholder={selectedItem.priceTon.toString()}
                  value={bidAmount}
                  onChange={e => setBidAmount(e.target.value)}
                  className="w-full bg-[#121820] border border-[#1e293b] rounded-xl py-2.5 pl-9 pr-3 text-sm font-bold text-white focus:outline-none focus:border-[#2481cc]"
                />
              </div>
            </div>

            <button
              disabled={isSubmitting}
              onClick={handlePlaceBid}
              className="w-full h-11 rounded-[10px] bg-[#2481cc] text-[14px] font-bold text-white hover:brightness-110 active:scale-98 transition-all border-0 outline-none flex items-center justify-center gap-2 shadow-lg shadow-[#2481cc]/30 disabled:opacity-60"
            >
              {isSubmitting ? (
                <span>Confirming in Wallet...</span>
              ) : activeAddress ? (
                <span className="inline-flex items-center">Place Bid / Buy with <TI s={14} /></span>
              ) : (
                <span>Connect Wallet to Buy</span>
              )}
            </button>

            {selectedItem.image && (
              <button
                onClick={() => toggleCart(selectedItem)}
                className="w-full h-10 rounded-[10px] bg-[#121820] border border-[#1e293b] text-[13px] font-bold text-white hover:bg-[#202b3d] active:scale-98 transition-all flex items-center justify-center gap-2"
              >
                <CartIcon size={16} />
                <span>{inCart(selectedItem.id) ? 'Remove from Cart' : 'Add to Cart'}</span>
              </button>
            )}
          </div>
        </div>
      )}

    </div>
  );
}

// If anything crashes, show a reload button instead of a blank white screen
class SafeBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err: any) { console.log('App error:', err); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div style={{ minHeight: '100vh', background: '#121820', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, fontFamily: 'sans-serif' }}>
        <div style={{ fontWeight: 700, fontSize: 17 }}>Something went wrong</div>
        <button onClick={() => window.location.reload()} style={{ background: '#0098ea', color: '#fff', border: 0, borderRadius: 10, padding: '10px 22px', fontWeight: 700 }}>Reload</button>
      </div>
    );
  }
}

const MANIFEST_URL = (typeof window !== 'undefined' ? window.location.origin : '') + '/tonconnect-manifest.json';

export default function App() {
  return (
    <SafeBoundary>
    <TonConnectUIProvider 
      manifestUrl={MANIFEST_URL}
      actionsConfiguration={{
        returnStrategy: 'none'
      }}
    >
      <MarketplaceContent />
    </TonConnectUIProvider>
    </SafeBoundary>
  );
}


// Telegram profile photo with a fallback to initials when the photo is missing or fails to load
function SafePic({ src, className, fallback }: { src?: string; className?: string; fallback: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  if (!src || failed) return <>{fallback}</>;
  return <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={className} />;
}

// ---- My Gifts (Portals-style): gifts the user deposited to Portals — Unlisted / Listed, Add (Telegram / Blockchain), Withdraw, Send, Sell ----
const PEPE_ITEM = 'data:image/webp;base64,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';

function GiftHeart({ size = 132 }: { size?: number }) {
  const spark = (x: string, y: string, d: string, sz: number) => (
    <svg className="mgh-sp" style={{ left: x, top: y, animationDelay: d }} width={sz} height={sz} viewBox="0 0 24 24" fill="#ffd0d0"><path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" /></svg>
  );
  return (
    <div className="relative" style={{ width: size * 1.4, height: size * 1.25 }}>
      <style>{`
        @keyframes mghBeat { 0%,100% { transform: scale(1) rotate(0) } 12% { transform: scale(1.12) rotate(-4deg) } 24% { transform: scale(.96) rotate(2deg) } 36% { transform: scale(1.07) rotate(-2deg) } 50% { transform: scale(1) rotate(0) } 75% { transform: translateY(-5px) rotate(1.5deg) } }
        @keyframes mghShine { 0%,55% { transform: translateX(-140%) skewX(-20deg) } 80%,100% { transform: translateX(160%) skewX(-20deg) } }
        @keyframes mghSp { 0%,100% { opacity: 0; transform: scale(.2) rotate(0) } 40% { opacity: 1; transform: scale(1) rotate(90deg) } 70% { opacity: 0; transform: scale(.4) rotate(160deg) } }
        @keyframes mghGlow { 0%,100% { opacity: .35; transform: scale(.9) } 50% { opacity: .6; transform: scale(1.08) } }
        .mgh-beat { animation: mghBeat 2.4s cubic-bezier(.4,0,.2,1) infinite; transform-origin: 50% 60%; }
        .mgh-sp { position: absolute; animation: mghSp 2.4s ease-in-out infinite; }
        .mgh-glow { animation: mghGlow 2.4s ease-in-out infinite; }
        .mgh-shine { animation: mghShine 2.4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .mgh-beat,.mgh-sp,.mgh-glow,.mgh-shine { animation: none !important; } }
      `}</style>
      <div className="mgh-glow absolute inset-[18%] rounded-full" style={{ background: 'radial-gradient(circle, rgba(255,60,70,.55), rgba(255,60,70,0) 70%)', filter: 'blur(8px)' }}></div>
      <div className="mgh-beat absolute inset-0 flex items-center justify-center">
        <div className="relative" style={{ width: size, height: size * 110 / 120 }}>
          <svg width={size} height={size * 110 / 120} viewBox="0 0 120 110" style={{ filter: 'drop-shadow(0 10px 18px rgba(220,30,40,.35))' }}>
            <defs>
              <radialGradient id="mgH" cx="38%" cy="30%" r="75%">
                <stop offset="0" stopColor="#ff7a7a" /><stop offset=".45" stopColor="#f0262e" /><stop offset="1" stopColor="#a50d16" />
              </radialGradient>
              <linearGradient id="mgS" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ffb3b3" /><stop offset="1" stopColor="#ff6b6b" />
              </linearGradient>
              <clipPath id="mgC"><path d="M60 104C30 84 6 64 6 37 6 19 19 6 36 6c11 0 19 6 24 14C65 12 73 6 84 6c17 0 30 13 30 31 0 27-24 47-54 67z" /></clipPath>
            </defs>
            <path d="M60 104C30 84 6 64 6 37 6 19 19 6 36 6c11 0 19 6 24 14C65 12 73 6 84 6c17 0 30 13 30 31 0 27-24 47-54 67z" fill="url(#mgH)" stroke="#8a0a12" strokeWidth="3" />
            <path d="M60 30l7 6 9-1 1 9 7 6-6 7 1 9-9 1-6 7-7-6-9 1-1-9-7-6 6-7-1-9 9-1z" fill="url(#mgS)" opacity=".75" />
            <path d="M60 41l3.6 7.3 8 1.2-5.8 5.6 1.4 8L60 59.3l-7.2 3.8 1.4-8-5.8-5.6 8-1.2z" fill="#e8222b" />
            <ellipse cx="34" cy="26" rx="14" ry="8" transform="rotate(-28 34 26)" fill="#fff" opacity=".55" />
            <ellipse cx="25" cy="42" rx="3.2" ry="5" fill="#fff" opacity=".4" />
            <g clipPath="url(#mgC)"><rect className="mgh-shine" x="20" y="-10" width="22" height="130" fill="#fff" opacity=".28" style={{ transformBox: 'fill-box' }} /></g>
          </svg>
        </div>
      </div>
      {spark('6%', '18%', '0s', 16)}
      {spark('84%', '10%', '.6s', 13)}
      {spark('88%', '64%', '1.2s', 17)}
      {spark('2%', '70%', '1.8s', 12)}
    </div>
  );
}

function MyGiftsPage({ activeAddress, onConnect, tgUser }: { activeAddress: string; onConnect: () => void; tgUser: any }) {
  const [gifts, setGifts] = useState<any[] | null>(null);
  const [cfg, setCfg] = useState<{ adminUsername: string; escrowWallet: string }>({ adminUsername: '', escrowWallet: OWNER_RECIPIENT_WALLET });
  const [tab, setTab] = useState<'unlisted' | 'listed'>('unlisted');
  const [q, setQ] = useState('');
  const [col, setCol] = useState('');
  const [big, setBig] = useState(false);
  const [toast, setToast] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [addClosing, setAddClosing] = useState(false);
  const [addMode, setAddMode] = useState<'telegram' | 'blockchain'>('telegram');
  const [tgLink, setTgLink] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [sel, setSel] = useState<any>(null);
  const [selClosing, setSelClosing] = useState(false);
  const [selMode, setSelMode] = useState<'' | 'sell' | 'withdraw' | 'send'>('');
  const [price, setPrice] = useState('');
  const [sendTo, setSendTo] = useState('');
  const pollRef = useRef<any>(null);

  const api = async (action: string, extra: any = {}) => {
    const initData = (window as any).Telegram?.WebApp?.initData || '';
    const r = await fetch('/api/deal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, initData, ...extra }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || 'Connection problem, try again');
    return j;
  };
  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(''), 2200); };
  const openTg = (url: string) => { const tg = (window as any).Telegram?.WebApp; if (tg?.openTelegramLink) tg.openTelegramLink(url); else window.open(url, '_blank'); };

  const load = async () => {
    try {
      const j = await api('gifts');
      setGifts(j.gifts || []);
      setCfg({ adminUsername: j.adminUsername || '', escrowWallet: j.escrowWallet || OWNER_RECIPIENT_WALLET });
    } catch (e: any) { setGifts([]); setErr(e.message); }
  };
  const check = async (quiet = false) => {
    try {
      const j = await api('giftCheck', { wallet: activeAddress });
      setGifts(j.gifts || []);
      if (j.added) flash(`${j.added} gift${j.added > 1 ? 's' : ''} added to Unlisted`);
      return j.added || 0;
    } catch (e: any) { if (!quiet) setErr(e.message); return 0; }
  };
  useEffect(() => { load(); return () => clearInterval(pollRef.current); }, []);
  // While a Telegram gift is on its way, check every 15s
  const hasPending = !!gifts?.some(g => g.status === 'pending');
  useEffect(() => {
    if (!hasPending) return;
    const t = setInterval(() => check(true), 15000);
    return () => clearInterval(t);
  }, [hasPending, activeAddress]);

  const all = gifts || [];
  const unlisted = all.filter(g => g.status !== 'listed');
  const listed = all.filter(g => g.status === 'listed');
  const cols = Array.from(new Set(all.map(g => g.collection || g.name).filter(Boolean))) as string[];
  const shown = (tab === 'listed' ? listed : unlisted).filter(g => {
    if (col && (g.collection || g.name) !== col) return false;
    const s = q.trim().toLowerCase();
    return !s || `${g.name} ${g.num || ''} ${g.collection || ''}`.toLowerCase().includes(s);
  });

  const openAdd = (m?: 'telegram' | 'blockchain') => { if (m) setAddMode(m); setErr(''); setShowAdd(true); };
  const [sheetTop, setSheetTop] = useState(28);
  const [vh, setVh] = useState<number>(() => (window as any).Telegram?.WebApp?.viewportStableHeight || window.innerHeight);
  useEffect(() => {
    const tg = (window as any).Telegram?.WebApp;
    const upd = () => {
      setVh(Math.min(window.innerHeight, tg?.viewportStableHeight || window.innerHeight));
      const ins = (tg?.safeAreaInset?.top || 0) + (tg?.contentSafeAreaInset?.top || 0);
      setSheetTop(ins > 0 ? ins + 22 : (tg?.isFullscreen ? 92 : 28));
    };
    upd(); window.addEventListener('resize', upd);
    try { ['viewportChanged', 'safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged'].forEach(e => tg?.onEvent?.(e, upd)); } catch (_) {}
    return () => { window.removeEventListener('resize', upd); try { ['viewportChanged', 'safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged'].forEach(e => tg?.offEvent?.(e, upd)); } catch (_) {} };
  }, []);
  const closeAdd = () => { setAddClosing(true); setTimeout(() => { setShowAdd(false); setAddClosing(false); setErr(''); }, 200); };
  const openSel = (g: any, m: '' | 'sell' | 'withdraw' | 'send' = '') => { setSel(g); setSelMode(m); setPrice(g.price ? String(g.price) : ''); setSendTo(''); setErr(''); };
  const closeSel = () => { setSelClosing(true); setTimeout(() => { setSel(null); setSelClosing(false); setSelMode(''); setErr(''); }, 200); };
  // Swipe down to close a sheet (works from the handle/header, or anywhere when its content is scrolled to the top)
  const useSheetDrag = (onClose: () => void, open: boolean) => {
    const [dy, setDy] = useState(0);
    const [drag, setDrag] = useState(false);
    const st = useRef<{ y: number; ok: boolean; d: number } | null>(null);
    useEffect(() => { if (open) { setDy(0); setDrag(false); } }, [open]);
    const bind = {
      onTouchStart: (e: React.TouchEvent) => {
        const sc = (e.target as HTMLElement).closest('[data-sheet-scroll]') as HTMLElement | null;
        const tag = (e.target as HTMLElement).tagName;
        st.current = { y: e.touches[0].clientY, ok: tag !== 'INPUT' && (!sc || sc.scrollTop <= 0), d: 0 };
      },
      onTouchMove: (e: React.TouchEvent) => {
        const c = st.current; if (!c || !c.ok) return;
        const d = e.touches[0].clientY - c.y;
        if (d <= 0 && !drag) { c.ok = false; return; }
        c.d = Math.max(0, d); setDrag(true); setDy(c.d);
      },
      onTouchEnd: () => {
        const c = st.current; st.current = null; setDrag(false);
        if (c && c.d > 110) onClose(); else setDy(0);
      }
    };
    const style = { translate: `0 ${dy}px`, transition: drag ? 'none' : 'translate .22s cubic-bezier(.22,1,.36,1)' } as React.CSSProperties;
    return { bind, style };
  };
  const addDrag = useSheetDrag(() => closeAdd(), showAdd);
  const selDrag = useSheetDrag(() => closeSel(), !!sel);
  const topAction = (m: 'sell' | 'withdraw' | 'send') => {
    const ready = all.filter(g => g.status === 'unlisted' || g.status === 'listed');
    if (!ready.length) { flash('Add a gift first'); openAdd(); return; }
    if (ready.length === 1) { openSel(ready[0], m); return; }
    flash('Tap a gift to choose it');
  };

  const addTelegram = async () => {
    if (!cfg.adminUsername) { setErr('Portals account is not set yet. Try again later.'); return; }
    setErr(''); setBusy('tg');
    try { const j = await api('giftAddReq', {}); if (j.gifts) setGifts(j.gifts); } catch (_) {}
    setBusy(''); setTab('unlisted');
    closeAdd();
    openTg('https://t.me/' + cfg.adminUsername);
  };
  const sentOnChain = async () => {
    if (!activeAddress) { onConnect(); return; }
    setErr(''); setBusy('chain');
    let n = await check();
    for (let i = 0; i < 5 && !n; i++) { await new Promise(r => setTimeout(r, 8000)); n = await check(true); }
    setBusy('');
    if (n) { setTab('unlisted'); closeAdd(); }
    else setErr('Not received yet. Transfers can take a minute — tap again soon.');
  };
  const doAction = async (kind: string) => {
    if (!sel) return;
    setErr(''); setBusy(kind);
    try {
      const j = await api('giftAction', { key: sel.key, kind, price, to: sendTo, wallet: activeAddress });
      setGifts(j.gifts || []);
      flash(kind === 'sell' ? 'Listed for sale' : kind === 'unlist' ? 'Removed from sale' : kind === 'cancel' ? 'Removed' : 'Request sent to Portals');
      if (kind === 'sell') setTab('listed'); if (kind === 'unlist') setTab('unlisted');
      closeSel();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  };

  const statusBadge = (g: any) => {
    const m: Record<string, [React.ReactNode, string]> = {
      pending: ['Waiting', 'bg-[#f5a524]/15 text-[#f5b84a]'], withdrawing: ['Withdrawing', 'bg-[#3b9cf0]/15 text-[#5cb0f5]'],
      sending: ['Sending', 'bg-[#3b9cf0]/15 text-[#5cb0f5]'], listed: [<span className="inline-flex items-center">{g.price}<TI s={10} /></span>, 'bg-white/10 text-white']
    };
    const v = m[g.status];
    return v ? <span className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10.5px] font-bold backdrop-blur ${v[1]}`}>{v[0]}</span> : null;
  };

  const Ico = ({ d, fill }: { d: string; fill?: boolean }) => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  );
  const Step = ({ color, icon, title, children }: any) => (
    <div className="flex gap-3 p-4 rounded-[20px] bg-[#2a2d33]">
      <span className="shrink-0 w-7 h-7 rounded-[9px] flex items-center justify-center text-white" style={{ background: color }}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[16px] font-bold text-white leading-tight">{title}</div>
        <div className="mt-1 text-[13.5px] text-[#9aa0a8] leading-snug">{children}</div>
      </div>
    </div>
  );
  const Warn = ({ red, title, children }: any) => (
    <div className={`flex gap-3 p-4 rounded-[20px] ${red ? 'bg-[#3d2a2c]' : 'bg-[#3a3424]'}`}>
      <span className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-[15px] font-black ${red ? 'bg-[#e5484d] text-white' : 'bg-[#f5a524] text-white'}`}>!</span>
      <div className="min-w-0 flex-1">
        <div className="text-[16px] font-bold text-white leading-tight">{title}</div>
        <div className="mt-1 text-[13.5px] text-[#a8a29a] leading-snug">{children}</div>
      </div>
    </div>
  );
  const plane = <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M21.5 3.5 2.8 10.7c-1 .4-1 1.8.1 2.1l4.6 1.4 1.8 5.6c.3.9 1.4 1.1 2 .4l2.6-2.6 4.6 3.4c.8.6 1.9.1 2.1-.9l3-15c.2-1.1-.9-2-2-1.6zM9.6 14.2l8.2-7.4-6.6 8.6-.3 3z" /></svg>;
  const link = <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></svg>;
  const tick = <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;

  return (
    <div className="mk-up px-3.5 pt-4 pb-4">
      <div className="flex items-baseline gap-4">
        <h1 className="text-[30px] font-extrabold tracking-tight text-white">My Gifts</h1>
      </div>

      {/* Unlisted / Listed */}
      <div className="mt-3 h-[40px] p-[4px] rounded-full bg-[#2a2d33] grid grid-cols-2">
        {([['unlisted', 'Unlisted', unlisted.length], ['listed', 'Listed', listed.length]] as const).map(([id, label, n]) => (
          <button key={id} onClick={() => setTab(id)} className={`mk-press rounded-full flex items-center justify-center gap-2 text-[15px] font-bold outline-none transition-colors ${tab === id ? 'bg-white text-black' : 'text-[#6b7078]'}`}>
            {label}
            <span className={`min-w-[21px] h-[21px] px-1.5 rounded-full text-[12px] font-bold flex items-center justify-center ${tab === id ? 'bg-[#6b7078] text-white' : 'bg-white/[0.06] text-[#6b7078]'}`}>{n}</span>
          </button>
        ))}
      </div>

      {/* Actions (Portals style) */}
      <div className="mt-2.5 rounded-[22px] bg-[#1f2023] border border-white/[0.07] grid grid-cols-4 pt-2 pb-1.5">
        {([
          ['Add', () => openAdd(), <svg key="a" width="21" height="21" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor" /><path d="M12 7.5v9M7.5 12h9" stroke="#1f2023" strokeWidth="2.4" strokeLinecap="round" /></svg>],
          ['Withdraw', () => topAction('withdraw'), <svg key="w" width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M12 22V8" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" /><path d="M12 1.8 18 9.2H6z" strokeLinejoin="round" stroke="currentColor" strokeWidth="1.2" /></svg>],
          ['Send', () => topAction('send'), <svg key="s" width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M11.5 6.2h9v6.6a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1z" /><path d="M15.4 6.2h1.2v7.6h-1.2z" fill="#1f2023" /><path d="M16 6c-.9-2.9-3.5-3.6-3.9-2.1-.3 1.2 1.3 2.1 3.9 2.1zM16 6c.9-2.9 3.5-3.6 3.9-2.1.3 1.2-1.3 2.1-3.9 2.1z" /><path d="M2 14.6c0-.6.5-1.1 1.1-1.1h2.3c.6 0 1.1.2 1.6.6l1.6 1.3h3.3a1.5 1.5 0 0 1 0 3H8.6v.4h4.6c.5 0 1-.2 1.4-.5l3.5-2.9c.7-.6 1.7-.5 2.2.2.5.6.4 1.5-.2 2.1l-4.4 4c-.6.5-1.3.8-2.1.8H3.1c-.6 0-1.1-.5-1.1-1.1z" /></svg>],
          ['Sell', () => topAction('sell'), <svg key="c" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M2.3 3.2h2.6l2.4 11h11l2-7.6H6" /><path d="M9.2 9.6h8.6l-.8 2.6H9.7z" fill="currentColor" stroke="none" /><circle cx="9" cy="19.5" r="1.7" fill="currentColor" stroke="none" /><circle cx="17" cy="19.5" r="1.7" fill="currentColor" stroke="none" /></svg>]
        ] as [string, () => void, any][]).map(([label, fn, icon]) => (
          <button key={label} onClick={fn} className="mk-press flex flex-col items-center gap-1 text-white bg-transparent border-0 outline-none">
            {icon}
            <span className="text-[14.5px] font-normal leading-[18px] tracking-[.01em]">{label}</span>
          </button>
        ))}
      </div>

      {/* Quick find */}
      <div className="mt-3 flex items-center gap-2">
        <div className="flex-1 h-[48px] rounded-full bg-[#1c1f24] border border-white/[0.06] flex items-center gap-2.5 px-4">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8a8f98" strokeWidth="2.4" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Quick find" className="flex-1 min-w-0 bg-transparent outline-none text-[16px] text-white placeholder:text-[#6b7078]" />
        </div>
        <button onClick={() => setBig(v => !v)} aria-label="Grid size" className="mk-press w-[48px] h-[48px] rounded-full bg-[#3a3d43] flex items-center justify-center text-white outline-none">
          {big
            ? <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="18" height="8" rx="3" /><rect x="3" y="13" width="18" height="8" rx="3" /></svg>
            : <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="2.5" /><rect x="13" y="3" width="8" height="8" rx="2.5" /><rect x="3" y="13" width="8" height="8" rx="2.5" /><rect x="13" y="13" width="8" height="8" rx="2.5" /></svg>}
        </button>
      </div>
      {cols.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
          {['', ...cols].map(c => (
            <button key={c || 'all'} onClick={() => setCol(c)} className={`mk-press shrink-0 h-[38px] px-4 rounded-full border text-[14px] font-bold outline-none ${col === c ? 'bg-white text-black border-white' : 'bg-transparent text-white border-white/15'}`}>{c || 'All'}</button>
          ))}
        </div>
      )}

      {/* List */}
      {gifts === null ? (
        <div className="mt-16 flex justify-center"><span className="w-7 h-7 rounded-full border-2 border-white/15 border-t-white animate-spin"></span></div>
      ) : shown.length === 0 ? (
        <div className="mt-3 flex flex-col items-center text-center">
          <GiftHeart size={104} />
          {tab === 'unlisted' && !q && !col ? (<>
            <div className="mt-2 text-[21px] font-bold text-white">Any Telegram gifts?</div>
            <div className="mt-1.5 text-[15.5px] text-[#8a8f98]">You can add them through Portals</div>
            <button onClick={() => openAdd()} className="mk-press mt-4 h-[46px] px-6 rounded-full bg-white text-black text-[16px] font-semibold outline-none">How do I add gifts?</button>
          </>) : (<>
            <div className="mt-6 text-[20px] font-bold text-white">{q || col ? 'Nothing found' : 'Nothing listed yet'}</div>
            <div className="mt-2 text-[15px] text-[#8a8f98]">{q || col ? 'Try another name' : 'Pick a gift in Unlisted and tap Sell'}</div>
          </>)}
        </div>
      ) : (
        <div className={`mt-4 grid gap-2.5 ${big ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {shown.map(g => (
            <button key={g.key} onClick={() => openSel(g)} className="mk-press text-left rounded-[18px] bg-[#1c1f24] border border-white/[0.06] overflow-hidden outline-none">
              <div className="relative">
                {g.image ? <img src={g.image} alt="" loading="lazy" className={`w-full ${big ? 'aspect-[16/10]' : 'aspect-square'} object-cover bg-[#2a2d33]`} /> : <div className={`w-full ${big ? 'aspect-[16/10]' : 'aspect-square'} bg-[#2a2d33] flex items-center justify-center text-[40px]`}>🎁</div>}
                {statusBadge(g)}
              </div>
              <div className="px-3 py-2.5">
                <div className="text-[14.5px] font-bold text-white truncate">{g.name}</div>
                <div className="text-[12.5px] text-[#8a8f98] font-medium truncate">{g.num ? '#' + g.num : g.collection || (g.type === 'nft' ? 'TON NFT' : 'Telegram Gift')}</div>
              </div>
            </button>
          ))}
        </div>
      )}
      {err && !showAdd && !sel && <div className="mt-4 text-center text-[13px] text-[#ff6b6b] font-medium">{err}</div>}

      {/* Add gift sheet: Telegram / Blockchain (Portals style) */}
      {showAdd && createPortal(
        <div className={`fixed inset-0 z-[1000] bg-black/60 flex items-end justify-center ${addClosing ? 'mk-fade-out' : 'mk-fade'}`} style={{ height: vh, top: 'auto', bottom: 0 }} onClick={closeAdd}>
          <div onClick={e => e.stopPropagation()} className={`relative w-full max-w-md bg-[#1c1f24] rounded-t-[30px] border-t border-white/10 overflow-hidden flex flex-col ${addClosing ? 'mk-sheet-out' : 'mk-sheet-in'}`} style={{ height: Math.max(420, vh - sheetTop), ...addDrag.style }} {...addDrag.bind}>
            <div className="absolute top-2 left-1/2 -translate-x-1/2 w-10 h-1 rounded-full bg-white/50 z-10"></div>
            <div data-sheet-scroll className="flex-1 min-h-0 overflow-y-auto px-2.5 pt-3.5" style={{ overscrollBehavior: 'contain' }}>
              {/* Blue header with Item › Portals card */}
              <div className="relative h-[176px] rounded-[30px] overflow-hidden" style={{ background: 'linear-gradient(180deg,#2b8ff8 0%,#5aaefc 60%,#7cc6ff 100%)' }}>
                {([['8%', '50%', 26, 1], ['92%', '50%', 26, 1], ['18%', '18%', 18, .75], ['80%', '14%', 18, .75], ['16%', '80%', 24, .5], ['82%', '84%', 24, .5]] as const).map(([x, y, sz, o], i) => (
                  <svg key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y, opacity: o }} width={sz} height={sz} viewBox="0 0 24 24" fill="#fff"><path d="M12 2.5c.7 4.6 2.9 6.8 9.5 9.5-6.6 2.7-8.8 4.9-9.5 9.5-.7-4.6-2.9-6.8-9.5-9.5 6.6-2.7 8.8-4.9 9.5-9.5z" /></svg>
                ))}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div key={addMode} className="mk-pop-c bg-white rounded-[24px] px-6 py-3.5 flex items-center gap-4 shadow-[0_6px_20px_rgba(0,40,120,.18)]">
                    <div className="flex flex-col items-center w-[84px]">
                      {addMode === 'telegram'
                        ? <img src={PEPE_ITEM} alt="Item" draggable={false} className="w-[70px] h-[70px] rounded-full object-cover" />
                        : <div className="w-[70px] h-[70px] rounded-full flex items-center justify-center text-white" style={{ background: 'linear-gradient(180deg,#2b8ff8,#1677e6)' }}><svg width="36" height="36" viewBox="0 0 24 24" fill="currentColor"><path d="M4 7a3 3 0 0 1 3-3h10a2 2 0 0 1 2 2v1H7a1 1 0 0 0 0 2h12a2 2 0 0 1 2 2v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zm12.5 8a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" /></svg></div>}
                      <div className="mt-2 text-[15px] font-semibold text-[#6b7078]">{addMode === 'telegram' ? 'Item' : 'Wallet'}</div>
                    </div>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#b5bac2" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="-mt-6"><path d="M9 5l7 7-7 7" /></svg>
                    <div className="flex flex-col items-center w-[84px]">
                      <img src={PORTALS_LOGO} alt="Portals MRKT" draggable={false} className="w-[70px] h-[70px] rounded-full object-cover bg-[#0a1230]" />
                      <div className="mt-2 text-[15px] font-semibold text-[#6b7078] flex items-center gap-1 whitespace-nowrap">Portals<VerifiedTick size={15} /></div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-1.5 pt-3.5 pb-28">
              <div className="h-[50px] p-[4px] rounded-full bg-[#2a2d33] grid grid-cols-2">
                {([['telegram', 'Telegram', plane], ['blockchain', 'Blockchain', link]] as const).map(([id, label, ic]) => (
                  <button key={id} onClick={() => { setAddMode(id); setErr(''); }} className={`mk-press rounded-full flex items-center justify-center gap-2 text-[16px] font-bold outline-none ${addMode === id ? 'bg-white text-black' : 'text-[#8a8f98]'}`}>{ic}{label}</button>
                ))}
              </div>

              {addMode === 'telegram' ? (
                <div key="tg" className="mk-up mt-4 space-y-3">
                  <Step color="#2aa3f0" icon={plane} title="Open the chat below">
                    Username of Portals {cfg.adminUsername ? <button onClick={() => openTg('https://t.me/' + cfg.adminUsername)} className="text-[#3b9cf0] font-semibold outline-none">@{cfg.adminUsername}</button> : null}
                  </Step>
                  <Step color="#a259e6" icon={<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M3 8h8v4H3zM13 8h8v4h-8zM4 13.5h7V21H5a1 1 0 0 1-1-1zM13 13.5h7V20a1 1 0 0 1-1 1h-6zM11 7.4C9.3 3.8 5.4 4.2 5.8 6.3c.3 1.2 2.2 1.3 5.2 1.3zM13 7.4c1.7-3.6 5.6-3.2 5.2-1.1-.3 1.2-2.2 1.3-5.2 1.3z" /></svg>} title="Send your gift to Portals">
                    Quantity unlimited
                  </Step>
                  <Step color="#2fbf5b" icon={tick} title="The gift will appear in Unlisted">
                    Processing time takes no more than 2 minutes
                  </Step>
                  <Warn red title="Beware of scams">Ignore any links or instructions sent via private messages.</Warn>
                  <Warn title="Gifts from channels won't count">Please send gifts only from your personal account</Warn>
                </div>
              ) : (
                <div key="chain" className="mk-up mt-4 space-y-3">
                  <Step color="#2aa3f0" icon={<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="8" y="8" width="13" height="13" rx="3" /><path d="M5 16H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v1" fill="none" stroke="currentColor" strokeWidth="2.2" /></svg>} title="Copy the Portals address">
                    <button onClick={() => { try { navigator.clipboard?.writeText(cfg.escrowWallet); } catch (_) {} setCopied(true); setTimeout(() => setCopied(false), 1400); }} className="mk-press mt-2.5 w-full flex items-center gap-3 p-3.5 rounded-[16px] bg-[#1c1f24] text-left outline-none">
                      <span className="flex-1 min-w-0 font-mono text-[14px] text-white break-all leading-relaxed">{cfg.escrowWallet}</span>
                      <span className="shrink-0 text-[#3b9cf0]">{copied ? tick : <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="8" y="8" width="13" height="13" rx="3" /><path d="M5 16H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v1" fill="none" stroke="currentColor" strokeWidth="2.2" /></svg>}</span>
                    </button>
                  </Step>
                  <Step color="#a259e6" icon={<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M4 6a3 3 0 0 1 3-3h11v4h1a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zm12 8.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" /></svg>} title="Send the gift NFT to it">
                    From Tonkeeper, MyTonWallet or any other TON wallet
                  </Step>
                  <Step color="#2fbf5b" icon={tick} title="Confirm your wallet">
                    {activeAddress
                      ? <>Sent from <span className="text-white font-semibold">{activeAddress.slice(0, 6)}…{activeAddress.slice(-4)}</span>. Tap the button below — the gift will appear in Unlisted</>
                      : <>Connect the wallet you send from, then tap the button below. <button onClick={onConnect} className="text-[#3b9cf0] font-semibold outline-none">Connect wallet</button></>}
                  </Step>
                  <Warn title="Send only from your own wallet">A gift from an exchange or marketplace won't be credited automatically: contact support.</Warn>
                </div>
              )}

              {err && <div className="mt-3 text-center text-[13px] text-[#ff6b6b] font-medium">{err}</div>}
              </div>
            </div>
            {/* Pinned button */}
            <div className="absolute left-0 right-0 bottom-0 px-4 pt-6" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))', background: 'linear-gradient(180deg,rgba(28,31,36,0),#1c1f24 38%)' }}>
              <button disabled={!!busy} onClick={addMode === 'telegram' ? addTelegram : sentOnChain} className="mk-press w-full h-[54px] rounded-full bg-white text-black text-[18px] font-semibold flex items-center justify-center gap-2 outline-none disabled:opacity-70">
                {busy && <span className="w-5 h-5 rounded-full border-2 border-black/15 border-t-black animate-spin"></span>}
                {addMode === 'telegram' ? 'Add gift' : busy ? 'Checking…' : "I've sent it"}
              </button>
            </div>
          </div>
        </div>
      , document.body)}

      {/* Gift sheet: Sell / Withdraw / Send */}
      {sel && (() => {
        const g = all.find(x => x.key === sel.key) || sel;
        const ready = g.status === 'unlisted' || g.status === 'listed';
        const fee = Math.round((Number(price) || 0) * 0.03 * 100) / 100;
        return (
          createPortal(
          <div className={`fixed inset-0 z-[1000] bg-black/60 flex items-end justify-center ${selClosing ? 'mk-fade-out' : 'mk-fade'}`} onClick={closeSel}>
            <div onClick={e => e.stopPropagation()} className={`w-full max-w-md bg-[#1c1f24] rounded-t-[32px] border-t border-white/10 px-4 pt-3 pb-6 ${selClosing ? 'mk-sheet-out' : 'mk-sheet-in'}`} style={selDrag.style} {...selDrag.bind}>
              <div className="mx-auto w-10 h-1 rounded-full bg-white/20"></div>
              <div className="mt-4 flex items-center gap-3.5">
                {g.image ? <img src={g.image} alt="" className="w-[72px] h-[72px] rounded-[18px] object-cover bg-[#2a2d33]" /> : <div className="w-[72px] h-[72px] rounded-[18px] bg-[#2a2d33] flex items-center justify-center text-[32px]">🎁</div>}
                <div className="min-w-0 flex-1">
                  <div className="text-[19px] font-extrabold text-white truncate">{g.name}</div>
                  <div className="text-[13.5px] text-[#8a8f98] font-medium truncate">{g.num ? '#' + g.num + ' · ' : ''}{g.type === 'nft' ? 'TON NFT' : 'Telegram Gift'}</div>
                  <div className="mt-1 text-[13px] font-bold" style={{ color: ready ? '#4cd17a' : '#f5b84a' }}>
                    {g.status === 'pending' ? 'Waiting for the gift to arrive' : g.status === 'withdrawing' ? 'Withdraw in progress' : g.status === 'sending' ? `Sending to ${g.to}` : g.status === 'listed' ? <>Listed · {g.price}<TI s={11} /></> : 'In Portals · Unlisted'}
                  </div>
                </div>
              </div>

              {g.status === 'pending' && (
                <div className="mt-5 space-y-2.5">
                  <div className="text-[13.5px] text-[#9aa0a8] leading-snug">Send this gift to {cfg.adminUsername ? <b className="text-white">@{cfg.adminUsername}</b> : 'Portals'}. It moves to Unlisted by itself once it arrives.</div>
                  {cfg.adminUsername && <button onClick={() => openTg('https://t.me/' + cfg.adminUsername)} className="mk-press w-full h-[52px] rounded-full bg-white text-black text-[16px] font-semibold outline-none">Open chat</button>}
                  <button disabled={!!busy} onClick={() => check()} className="mk-press w-full h-[48px] rounded-full bg-[#2a2d33] text-white text-[15px] font-semibold outline-none">Check now</button>
                  <button disabled={!!busy} onClick={() => doAction('cancel')} className="mk-press w-full h-[44px] text-[#ff6b6b] text-[14px] font-semibold outline-none">Remove</button>
                </div>
              )}

              {ready && selMode === '' && (
                <div className="mt-5 grid grid-cols-3 gap-2">
                  {([['sell', g.status === 'listed' ? 'Change price' : 'Sell'], ['withdraw', 'Withdraw'], ['send', 'Send']] as const).map(([m, l]) => (
                    <button key={m} onClick={() => { setSelMode(m); setErr(''); }} className={`mk-press h-[50px] rounded-full text-[15px] font-semibold outline-none ${m === 'sell' ? 'bg-white text-black' : 'bg-[#2a2d33] text-white'}`}>{l}</button>
                  ))}
                  {g.status === 'listed' && <button disabled={!!busy} onClick={() => doAction('unlist')} className="mk-press col-span-3 h-[44px] text-[#ff6b6b] text-[14px] font-semibold outline-none">Remove from sale</button>}
                </div>
              )}

              {ready && selMode === 'sell' && (
                <div className="mt-5">
                  <div className="h-[54px] rounded-[16px] bg-[#2a2d33] flex items-center px-4 gap-2">
                    <input value={price} onChange={e => setPrice(e.target.value.replace(',', '.').replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="Price" className="flex-1 min-w-0 bg-transparent outline-none text-[18px] font-bold text-white placeholder:text-[#6b7078]" />
                    <TonIcon size={16} />
                  </div>
                  <div className="mt-2 flex justify-between text-[13px] text-[#8a8f98] font-medium px-1">
                    <span>Portals fee 3%</span><span>You get <b className="text-white">{Math.max(0, Math.round(((Number(price) || 0) - fee) * 100) / 100)}<TI s={12} /></b></span>
                  </div>
                </div>
              )}
              {ready && selMode === 'withdraw' && (
                <div className="mt-5 text-[14px] text-[#9aa0a8] leading-snug">
                  {g.type === 'nft'
                    ? (activeAddress ? <>Portals sends it back to <b className="text-white">{activeAddress.slice(0, 6)}…{activeAddress.slice(-4)}</b>.</> : <>Connect your wallet to withdraw. <button onClick={onConnect} className="text-[#3b9cf0] font-semibold outline-none">Connect wallet</button></>)
                    : (tgUser?.username ? <>Portals sends it back to <b className="text-white">@{tgUser.username}</b>.</> : <>Set a Telegram username to receive the gift back.</>)}
                </div>
              )}
              {ready && selMode === 'send' && (
                <div className="mt-5">
                  <input value={sendTo} onChange={e => setSendTo(e.target.value.trim())} placeholder={g.type === 'nft' ? 'TON wallet address' : '@username'} className="w-full h-[54px] rounded-[16px] bg-[#2a2d33] px-4 text-[16px] text-white placeholder:text-[#6b7078] outline-none" />
                  <div className="mt-2 px-1 text-[13px] text-[#8a8f98]">Portals sends this {g.type === 'nft' ? 'NFT' : 'gift'} to them.</div>
                </div>
              )}
              {ready && selMode !== '' && (
                <div className="mt-4 grid grid-cols-[1fr_2fr] gap-2">
                  <button onClick={() => { setSelMode(''); setErr(''); }} className="mk-press h-[52px] rounded-full bg-[#2a2d33] text-white text-[15px] font-semibold outline-none">Back</button>
                  <button disabled={!!busy} onClick={() => doAction(selMode)} className="mk-press h-[52px] rounded-full bg-white text-black text-[16px] font-semibold flex items-center justify-center gap-2 outline-none disabled:opacity-70">
                    {busy && <span className="w-5 h-5 rounded-full border-2 border-black/15 border-t-black animate-spin"></span>}
                    {selMode === 'sell' ? 'List for sale' : selMode === 'withdraw' ? 'Withdraw' : 'Send'}
                  </button>
                </div>
              )}
              {err && <div className="mt-3 text-center text-[13px] text-[#ff6b6b] font-medium">{err}</div>}
            </div>
          </div>
          , document.body)
        );
      })()}

      {toast && <div className="fixed left-1/2 -translate-x-1/2 bottom-[110px] z-[70] px-4 py-2.5 rounded-full bg-white text-black text-[14px] font-semibold shadow-lg mk-fade">{toast}</div>}
    </div>
  );
}

// ================= Games hub (Portals-style) + Crash + 10 server-side games =================
const CRASH_GROWTH = 0.00006; // must match api/crash.js
const CRASH_MAX = 127; // must match api/crash.js
const CRASH_MIN_BET = 0.01; // must match api/crash.js
// Load test: only these Telegram user IDs see the button. Simulated players live only in that phone's app — nothing goes to the server, other players never see them.
const LOAD_TEST_IDS = [8410951796];
const SIM_FIRST = ['Alex','Max','Leo','Mia','Emma','Noah','Liam','Sofia','Daniel','Arman','Sara','Reza','Ali','Nika','Omid','Dima','Ivan','Olga','Kate','Lucas','Mateo','Yuki','Kenji','Ahmed','Omar','Lina','Zara','Ethan','Adam','Elif','Mehmet','Anna','Pavel','Artem','Milan','Hugo','Nina','Tara','Kian','Sam'];
const SIM_LAST = ['', '', '', ' K.', ' M.', ' R.', ' S.', ' T.', ' 💎', ' ✨', '_ton', '777', '.eth', ' 🐸', ' V.', ' A.'];
const simName = () => SIM_FIRST[Math.floor(Math.random() * SIM_FIRST.length)] + SIM_LAST[Math.floor(Math.random() * SIM_LAST.length)];
// Profile pictures for the simulated players: drawn on the phone (no downloads, no cost)
const SIM_AV_BG = [['#ff9a8b','#ff6a88'],['#a1c4fd','#5b8def'],['#84fab0','#2bb673'],['#fbc2eb','#a66bff'],['#fddb92','#f5a623'],['#89f7fe','#2e9cf0'],['#f6d365','#fda085'],['#c2e9fb','#6a8dff'],['#d4fc79','#61c26b'],['#ffecd2','#fc9f7c'],['#e0c3fc','#8e6bff'],['#43e97b','#1fb5a3'],['#30cfd0','#33508a'],['#ff758c','#c2185b'],['#5ee7df','#5b7cfa'],['#434343','#1a1a1a']];
const SIM_AV_EMO = ['🐸','🐱','🦊','🐼','🐻','🐯','🐵','🐶','🐰','🐨','🦁','🐧','🐙','🦄','🐲','👽','🤖','😎','🥷','🧑‍🚀','💎','🔥','🍀','⚡️','🌙','🎩','👑','🐳','🦋','🍕'];
const simAv = () => { const r = Math.random(); return { g: Math.floor(Math.random() * SIM_AV_BG.length), e: r < 0.62 ? SIM_AV_EMO[Math.floor(Math.random() * SIM_AV_EMO.length)] : '' }; };
const SimPic = ({ b, s }: { b: any; s: number }) => {
  const [c1, c2] = SIM_AV_BG[(b.av?.g || 0) % SIM_AV_BG.length];
  return <div className="rounded-full shrink-0 flex items-center justify-center overflow-hidden" style={{ width: s, height: s, background: `linear-gradient(135deg, ${c1}, ${c2})`, fontSize: b.av?.e ? s * 0.58 : s * 0.46, lineHeight: 1 }}>
    {b.av?.e ? <span>{b.av.e}</span> : <span className="font-extrabold text-white" style={{ textShadow: '0 1px 2px rgba(0,0,0,.25)' }}>{(b.name || 'P').charAt(0)}</span>}
  </div>;
};
const CRASH_LIST_MAX = 100; // rows drawn in the players list (biggest bets first); the header still shows the full count

// moving night sky behind the Crash plane
const hillY = (x: number, sd: number) => Math.sin(x * 0.011 + sd) * 0.5 + Math.sin(x * 0.027 + sd * 2.3) * 0.3 + Math.sin(x * 0.061 + sd * 5.1) * 0.2;
const wrap = (v: number, n: number) => ((v % n) + n) % n;
let skyCache: { W: number; H: number; c: HTMLCanvasElement } | null = null;
function drawCrashSky(g: CanvasRenderingContext2D, W: number, H: number, off: number) {
  // the still part of the sky is painted once and reused every frame (much less work per frame)
  if (!skyCache || skyCache.W !== W || skyCache.H !== H) {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W)); c.height = Math.max(1, Math.round(H));
    const s = c.getContext('2d')!;
    const sky = s.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0a1330'); sky.addColorStop(0.6, '#152a5e'); sky.addColorStop(1, '#24407e');
    s.fillStyle = sky; s.fillRect(0, 0, W, H);
    const glow = s.createRadialGradient(W * 0.82, H * 0.95, 0, W * 0.82, H * 0.95, H * 0.9); glow.addColorStop(0, 'rgba(120,180,255,.22)'); glow.addColorStop(1, 'rgba(120,180,255,0)');
    s.fillStyle = glow; s.fillRect(0, 0, W, H);
    skyCache = { W, H, c };
  }
  g.drawImage(skyCache.c, 0, 0, W, H);
  for (let i = 0; i < 38; i++) {
    const x = wrap(i * 97.3 - off * 0.05, W), y = (i * 53.7) % (H * 0.6);
    g.fillStyle = `rgba(255,255,255,${0.25 + ((i * 7) % 5) / 8})`; g.fillRect(x, y, i % 4 ? 1.2 : 2, i % 4 ? 1.2 : 2);
  }
  const layer = (color: string, base: number, amp: number, speed: number, sd: number) => {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W + 12; x += 12) g.lineTo(x, base - amp * (0.5 + 0.5 * hillY(x + off * speed, sd)));
    g.lineTo(W, H); g.closePath(); g.fill();
  };
  layer('#1d3168', H * 0.72, H * 0.2, 0.12, 1.7);
  for (let i = 0; i < 6; i++) {
    const cx = wrap(i * 173 - off * 0.55, W + 180) - 90, cy = 26 + ((i * 47) % (H * 0.45));
    g.fillStyle = 'rgba(200,220,255,.07)';
    [[0, 0, 22], [22, 4, 16], [-20, 5, 15], [8, -10, 15]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(cx + dx, cy + dy, r, 0, Math.PI * 2); g.fill(); });
  }
  layer('#15264f', H * 0.86, H * 0.1, 0.35, 4.2);
  g.save(); g.setLineDash([3, 9]); g.lineDashOffset = off * 0.8; g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1.5;
  [0.3, 0.58].forEach(k => { g.beginPath(); g.moveTo(0, H * k); g.lineTo(W, H * k); g.stroke(); }); g.restore();
  layer('#0e1a3d', H - 4, 9, 0.9, 7.7);
}

const postApi = (url: string) => async (action: string, extra: any = {}) => {
  const initData = (window as any).Telegram?.WebApp?.initData || '';
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, initData, ...extra }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || 'Connection problem, try again');
  return j;
};
const crashApi = postApi('/api/crash');
const gamesApi = postApi('/api/games');
const fmtX = (m: number) => (m >= 100 ? m.toFixed(0) : m.toFixed(2)) + 'x';
const crashColor = (m: number) => (m < 1.5 ? '#ff5b5b' : m < 2 ? '#f5a623' : m < 10 ? '#3ddc84' : '#ffd23f');
const haptic = (t: 'light' | 'medium' | 'heavy' | 'success' | 'error') => {
  const h = (window as any).Telegram?.WebApp?.HapticFeedback;
  try { if (t === 'success' || t === 'error') h?.notificationOccurred(t); else h?.impactOccurred(t); } catch (_) {}
};
const WHEEL_SEGS = [0, 1.5, 0, 1.2, 0, 2, 0, 1.5, 0, 3, 0, 1.2, 0, 1.5, 0, 4.6, 0, 1.2, 0, 1.5]; // must match api/games.js
const PLINKO_MULTS = [22, 5, 2, 1.4, 0.6, 0.3, 0.6, 1.4, 2, 5, 22];
const PLAYER_COLORS = ['#3d8bff', '#ff5b8a', '#ffd23f', '#3ddc84', '#b06bff', '#ff8a3d', '#2ee6d6', '#ff5b5b', '#9fd356', '#f7a1ff'];

// ---- Sound: made in the browser with Web Audio (no files to load) ----
const sfx = (() => {
  let ac: AudioContext | null = null;
  let eng: any = null;
  const isOn = () => { try { return localStorage.getItem('mrkt_sound') !== 'off'; } catch { return true; } };
  const ctx = () => {
    if (!ac) { const A = (window as any).AudioContext || (window as any).webkitAudioContext; if (!A) return null; ac = new A(); }
    if (ac!.state === 'suspended') ac!.resume();
    return ac;
  };
  const tone = (freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, slideTo?: number, delay = 0) => {
    if (!isOn()) return; const a = ctx(); if (!a) return;
    const t = a.currentTime + delay; const o = a.createOscillator(); const g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  };
  const noiseBuf = (a: AudioContext, secs: number) => {
    const b = a.createBuffer(1, Math.floor(a.sampleRate * secs), a.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b;
  };
  const noise = (dur: number, vol: number, from: number, to: number) => {
    if (!isOn()) return; const a = ctx(); if (!a) return;
    const t = a.currentTime; const s = a.createBufferSource(); s.buffer = noiseBuf(a, dur);
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = a.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(a.destination); s.start(t); s.stop(t + dur);
  };
  const engineStop = () => {
    if (!eng) return; const a = ac!; const t = a.currentTime;
    try { eng.g.gain.cancelScheduledValues(t); eng.g.gain.setTargetAtTime(0.0001, t, 0.06); eng.parts.forEach((p: any) => p.stop(t + 0.4)); } catch (_) {}
    eng = null;
  };
  // buffer with its own volume curve: env(t) in 0..1
  const shapedNoise = (a: AudioContext, secs: number, env: (t: number) => number, brown = false) => {
    const n = Math.floor(a.sampleRate * secs); const b = a.createBuffer(2, n, a.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let last = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1; let v = w;
        if (brown) { last = (last + 0.02 * w) / 1.02; v = last * 3.5; }
        d[i] = v * env(i / a.sampleRate);
      }
    }
    return b;
  };
  let verb: ConvolverNode | null = null;
  const reverb = (a: AudioContext) => {
    if (verb) return verb; verb = a.createConvolver();
    verb.buffer = shapedNoise(a, 2.8, t => Math.pow(1 - t / 2.8, 3)); verb.connect(a.destination); return verb;
  };
  return {
    isOn, unlock: () => { ctx(); },
    setOn: (v: boolean) => { try { localStorage.setItem('mrkt_sound', v ? 'on' : 'off'); } catch (_) {} if (!v) engineStop(); },
    click: () => tone(700, 0.05, 'triangle', 0.06),
    tick: () => tone(1500, 0.03, 'sine', 0.05),
    coin: () => { tone(988, 0.09, 'square', 0.06); tone(1319, 0.3, 'square', 0.06, undefined, 0.08); },
    win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.09, undefined, i * 0.09)); },
    lose: () => { tone(330, 0.18, 'sawtooth', 0.06, 220); tone(220, 0.35, 'sawtooth', 0.06, 110, 0.16); },
    spin: () => tone(1800 + Math.random() * 300, 0.025, 'square', 0.03),
    dice: () => { for (let i = 0; i < 5; i++) tone(300 + Math.random() * 400, 0.04, 'square', 0.04, undefined, i * 0.06); },
    flip: () => noise(0.5, 0.12, 6000, 800),
    // deep, heavy explosion: low boom + sub-bass thump + long rumble + room echo (no crackle)
    boom: () => {
      if (!isOn()) return; const a = ctx(); if (!a) return; const t = a.currentTime;
      const comp = a.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.4;
      const out = a.createGain(); out.gain.value = 0.95; comp.connect(out).connect(a.destination);
      const wet = a.createGain(); wet.gain.value = 0.32; out.connect(wet).connect(reverb(a));
      const body = a.createBufferSource(); body.buffer = shapedNoise(a, 2.6, x => (x < 0.008 ? x / 0.008 : Math.exp(-(x - 0.008) * 2.4)));
      const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8; lp.frequency.setValueAtTime(1100, t); lp.frequency.exponentialRampToValueAtTime(90, t + 1.6);
      const bg = a.createGain(); bg.gain.value = 1.1; body.connect(lp).connect(bg).connect(comp); body.start(t);
      const o = a.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(72, t); o.frequency.exponentialRampToValueAtTime(26, t + 1.0);
      const og = a.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(1.0, t + 0.012); og.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
      o.connect(og).connect(comp); o.start(t); o.stop(t + 1.4);
      const rum = a.createBufferSource(); rum.buffer = shapedNoise(a, 3.6, x => (x < 0.05 ? x / 0.05 : Math.exp(-(x - 0.05) * 1.1)), true);
      const rl = a.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 220;
      const rg = a.createGain(); rg.gain.value = 0.9; rum.connect(rl).connect(rg).connect(comp); rum.start(t + 0.02);
    },
    // piston propeller plane: low engine note chopped by the propeller, plus wind that grows with speed
    engineStart: () => {
      if (!isOn() || eng) return; const a = ctx(); if (!a) return;
      const comp = a.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4; comp.connect(a.destination);
      const g = a.createGain(); g.gain.value = 0.0001; g.connect(comp);
      const chop = a.createGain(); chop.gain.value = 0.7; chop.connect(g);
      const lfo = a.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 22;
      const depth = a.createGain(); depth.gain.value = 0.3; lfo.connect(depth).connect(chop.gain);
      const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.9; f.connect(chop);
      const o1 = a.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 110;
      const o2 = a.createOscillator(); o2.type = 'square'; o2.frequency.value = 220.7;
      const o3 = a.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = 331;
      const o2g = a.createGain(); o2g.gain.value = 0.35; const o3g = a.createGain(); o3g.gain.value = 0.18;
      o1.connect(f); o2.connect(o2g).connect(f); o3.connect(o3g).connect(f);
      const n = a.createBufferSource(); n.buffer = noiseBuf(a, 2); n.loop = true;
      const nf = a.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 700; nf.Q.value = 1.4;
      const ng = a.createGain(); ng.gain.value = 0.25; n.connect(nf).connect(ng).connect(f);
      const w = a.createBufferSource(); w.buffer = noiseBuf(a, 2); w.loop = true;
      const wf = a.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 2500; wf.Q.value = 0.6;
      const wg = a.createGain(); wg.gain.value = 0.03; w.connect(wf).connect(wg).connect(g);
      o1.start(); o2.start(); o3.start(); n.start(); w.start(); lfo.start();
      g.gain.setTargetAtTime(0.2, a.currentTime, 0.2);
      eng = { g, f, o1, o2, o3, lfo, wg, parts: [o1, o2, o3, n, w, lfo] };
    },
    engineSet: (m: number) => {
      if (!eng) return; const t = ac!.currentTime; const k = Math.log2(Math.max(1, m));
      eng.o1.frequency.setTargetAtTime(110 + k * 22, t, 0.2); eng.o2.frequency.setTargetAtTime(220.7 + k * 44, t, 0.2); eng.o3.frequency.setTargetAtTime(331 + k * 66, t, 0.2);
      eng.lfo.frequency.setTargetAtTime(22 + k * 5, t, 0.2); eng.f.frequency.setTargetAtTime(1500 + k * 300, t, 0.2);
      eng.wg.gain.setTargetAtTime(Math.min(0.1, 0.03 + k * 0.012), t, 0.3);
    },
    engineStop,
  };
})();

// ---- Portals propeller plane with Pepe pilot (vector, used by the Crash game) ----
// viewBox 240x140, nose (propeller) at x=228 y=74
const JET_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140">
<defs>
<linearGradient id="fu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd0ff"/><stop offset=".45" stop-color="#2f86f0"/><stop offset="1" stop-color="#0d3c9c"/></linearGradient>
<linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fb4ff"/><stop offset="1" stop-color="#1450b8"/></linearGradient>
<linearGradient id="tl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4aa6ff"/><stop offset="1" stop-color="#1a55c0"/></linearGradient>
</defs>
<ellipse cx="46" cy="80" rx="28" ry="7" fill="#1a4fb0" stroke="#0b2a66" stroke-width="2"/>
<path d="M38 70 L26 26 Q28 19 37 22 L76 64 Z" fill="url(#tl)" stroke="#0b2a66" stroke-width="2.2" stroke-linejoin="round"/>
<path d="M30 38 L39 26 L47 35 L34 47 Z" fill="#ffffff" opacity=".9"/>
<path d="M34 74 C44 52 96 46 156 46 C196 46 214 58 218 74 C214 92 192 102 156 102 C98 102 46 96 34 74 Z" fill="url(#fu)" stroke="#0b2a66" stroke-width="2.5"/>
<path d="M62 60 C92 51 150 49 188 55" stroke="#ffffff" stroke-opacity=".45" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="M48 90 C100 101 170 101 212 87" stroke="#ffffff" stroke-width="4.5" fill="none" opacity=".9"/>
<g fill="#cfe6ff" opacity=".7">${[70, 84, 98, 172, 186, 200].map(x => `<circle cx="${x}" cy="66" r="1.6"/>`).join('')}</g>
<ellipse cx="132" cy="50" rx="21" ry="6" fill="#071a3d"/>
<path d="M118 51 Q117 37 131 36 Q146 36 147 51 Z" fill="#6b4a2b" stroke="#3b2814" stroke-width="1.2"/>
<path d="M121 41 Q104 36 94 44 Q105 45 118 47 Z" fill="#ffffff" stroke="#c9d6ea" stroke-width="1"/>
<path d="M120 40 Q132 46 144 40 L145 45 Q132 51 119 45 Z" fill="#ffffff" stroke="#c9d6ea" stroke-width="1"/>
<ellipse cx="133" cy="27" rx="16" ry="12.5" fill="#5aa83c" stroke="#2f6b1e" stroke-width="1.6"/>
<path d="M117 21 Q117 5 132 4 Q148 4 150 15 Q134 10 117 21 Z" fill="#7a5230" stroke="#3b2814" stroke-width="1.2"/>
<ellipse cx="120" cy="28" rx="4" ry="6.5" fill="#7a5230" stroke="#3b2814" stroke-width="1"/>
<circle cx="128" cy="8.5" r="3.6" fill="#a8dcff" stroke="#2b1d10" stroke-width="1.6"/><circle cx="139" cy="7.5" r="3.6" fill="#a8dcff" stroke="#2b1d10" stroke-width="1.6"/>
<circle cx="130" cy="19" r="7" fill="#5aa83c" stroke="#2f6b1e" stroke-width="1.4"/><circle cx="142.5" cy="19.5" r="7" fill="#5aa83c" stroke="#2f6b1e" stroke-width="1.4"/>
<ellipse cx="130.5" cy="20" rx="5.2" ry="4.6" fill="#ffffff"/><ellipse cx="143" cy="20.5" rx="5.2" ry="4.6" fill="#ffffff"/>
<circle cx="132.5" cy="21" r="2.2" fill="#111111"/><circle cx="145" cy="21.5" r="2.2" fill="#111111"/>
<path d="M125 19.5 A5.5 5.5 0 0 1 136 19.5 Z" fill="#5aa83c" stroke="#2f6b1e" stroke-width="1.2"/>
<path d="M137.5 20 A5.5 5.5 0 0 1 148.5 20 Z" fill="#5aa83c" stroke="#2f6b1e" stroke-width="1.2"/>
<path d="M128 32.5 Q139 29 149 30.5 Q147 36.5 138 36.5 Q131 36.5 128 32.5 Z" fill="#b5523f" stroke="#6e2a20" stroke-width="1.2"/>
<path d="M129 33 Q139 33.2 148 31.2" stroke="#6e2a20" stroke-width="1.1" fill="none"/>
<path d="M111 50 A21 6 0 0 0 153 50" stroke="#e8f2ff" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M156 49 L163 34 Q167 31 170 35 L172 49 Z" fill="#bfe6ff" fill-opacity=".55" stroke="#e3f3ff" stroke-width="1.5"/>
<text x="80" y="76" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="18" fill="#ffffff" stroke="#0b2a66" stroke-width="1" paint-order="stroke" text-anchor="middle">Portals</text>
<path d="M96 82 C112 76 170 76 188 84 C184 97 150 105 106 101 C91 99 87 88 96 82 Z" fill="url(#wg)" stroke="#0b2a66" stroke-width="2.2"/>
<path d="M166 80 L160 101 M175 81 L170 100" stroke="#ffffff" stroke-width="3" opacity=".9"/>
<path d="M104 86 C130 82 160 82 182 86" stroke="#ffffff" stroke-opacity=".35" stroke-width="3" fill="none"/>
<ellipse cx="213" cy="74" rx="7" ry="22" fill="#0d2f73" stroke="#071d4a" stroke-width="2"/>
<ellipse cx="228" cy="74" rx="3.5" ry="27" fill="#e6f0ff" opacity=".22"/>
<path d="M217 65 Q235 74 217 83 Z" fill="#ffffff" stroke="#9fb0c8" stroke-width="1.2"/>
</svg>`;
let jetImg: HTMLImageElement | null = null;
const getJet = () => { if (!jetImg && typeof Image !== 'undefined') { jetImg = new Image(); jetImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(JET_SVG); } return jetImg; };

// ---- Card artwork (vector, drawn in code) ----
function GameArt({ id }: { id: string }) {
  const S = (p: any) => <svg viewBox={id === 'crash' ? '0 0 400 180' : '0 0 200 200'} className="absolute inset-0 w-full h-full" preserveAspectRatio="xMidYMid slice">{p.children}</svg>;
  switch (id) {
    case 'crash': return <S>
      <defs><linearGradient id="ga-cr" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" stopOpacity=".95" /></linearGradient></defs>
      {[[40, 30], [120, 18], [300, 150], [360, 60], [210, 40]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 2 ? 1.6 : 2.4} fill="#fff" opacity=".7" />)}
      <path d="M150 175 C 240 168, 300 120, 340 50 L 400 50 L 400 180 L 150 180 Z" fill="#fff" opacity=".1" />
      <path d="M150 175 C 240 168, 300 120, 340 50" stroke="url(#ga-cr)" strokeWidth="7" fill="none" strokeLinecap="round" />
      <image href={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(JET_SVG)} x="282" y="0" width="114" height="66" transform="rotate(-24 339 33)" />
    </S>;
    case 'arena': return <S>
      <circle cx="132" cy="80" r="56" fill="#0b3fa8" opacity=".5" />
      {[['#ffd23f', 0, 120], ['#ff5b5b', 120, 210], ['#3ddc84', 210, 290], ['#ff8bd8', 290, 360]].map(([c, a, b]: any, i) => {
        const R = 50, cx = 132, cy = 80, p = (d: number) => [cx + R * Math.cos((d - 90) * Math.PI / 180), cy + R * Math.sin((d - 90) * Math.PI / 180)];
        const [x1, y1] = p(a), [x2, y2] = p(b);
        return <path key={i} d={`M${cx} ${cy} L${x1} ${y1} A${R} ${R} 0 ${b - a > 180 ? 1 : 0} 1 ${x2} ${y2} Z`} fill={c} stroke="#1b4fd1" strokeWidth="2" />;
      })}
      <circle cx="132" cy="80" r="20" fill="#1b4fd1" stroke="#fff" strokeWidth="3" /><path d="M132 22 l-8 -12 h16 z" fill="#fff" />
      <path d="M124 72 l16 16 M140 72 l-16 16" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </S>;
    case 'snakes': return <S>
      {[0, 1, 2].map(r => [0, 1, 2, 3].map(c => <rect key={`${r}${c}`} x={10 + c * 48} y={92 + r * 30} width="42" height="24" rx="8" fill="#0f4a2e" opacity=".7" />))}
      <g transform="rotate(-14 62 62)"><rect x="34" y="34" width="56" height="56" rx="12" fill="#fff" /><g fill="#222">{[[48, 48], [76, 48], [62, 62], [48, 76], [76, 76]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" />)}</g></g>
      <path d="M150 120 C 120 120, 120 92, 145 90 C 175 88, 178 60, 150 56 C 132 54, 132 40, 148 36" stroke="#5ac85a" strokeWidth="16" fill="none" strokeLinecap="round" />
      <path d="M150 120 C 120 120, 120 92, 145 90 C 175 88, 178 60, 150 56 C 132 54, 132 40, 148 36" stroke="#2f8f3a" strokeWidth="16" fill="none" strokeLinecap="round" strokeDasharray="4 10" opacity=".5" />
      <circle cx="152" cy="34" r="12" fill="#5ac85a" /><circle cx="156" cy="30" r="3" fill="#111" /><path d="M163 38 l10 3 m-10 -1 l9 6" stroke="#ff4d6d" strokeWidth="2" strokeLinecap="round" />
    </S>;
    case 'trading': return <S>
      {[30, 70, 110, 150].map(y => <line key={y} x1="0" x2="200" y1={y} y2={y} stroke="#fff" opacity=".06" />)}
      {[[20, 120, 16, '#3ddc84'], [50, 104, 22, '#3ddc84'], [80, 110, 12, '#ff5b5b'], [110, 82, 28, '#3ddc84'], [140, 62, 26, '#3ddc84'], [170, 34, 30, '#3ddc84']].map(([x, y, h, c]: any, i) =>
        <g key={i}><line x1={x + 9} x2={x + 9} y1={y - 8} y2={y + h + 8} stroke={c} strokeWidth="3" /><rect x={x} y={y} width="18" height={h} rx="3" fill={c} /></g>)}
      <path d="M20 128 L60 112 L90 116 L120 92 L150 72 L180 44" stroke="#c8ffd9" strokeWidth="3" fill="none" opacity=".8" />
    </S>;
    case 'wheel': return <S>
      <g transform="translate(110 78)">{Array.from({ length: 10 }).map((_, i) => <path key={i} d={`M0 0 L${62 * Math.cos(i * 0.628)} ${62 * Math.sin(i * 0.628)} A62 62 0 0 1 ${62 * Math.cos((i + 1) * 0.628)} ${62 * Math.sin((i + 1) * 0.628)} Z`} fill={i % 2 ? '#0f6d72' : ['#3ddc84', '#ffd23f', '#3d8bff', '#ff5b8a', '#b06bff'][(i / 2) % 5]} />)}
        <circle r="62" fill="none" stroke="#fff" strokeWidth="5" /><circle r="12" fill="#fff" /></g>
      <path d="M40 66 L72 78 L40 90 Z" fill="#fff" />
    </S>;
    case 'mines': return <S>
      <circle cx="78" cy="90" r="40" fill="#20263a" /><circle cx="66" cy="78" r="12" fill="#fff" opacity=".18" />
      <path d="M100 60 q 14 -18 30 -10" stroke="#c9a46a" strokeWidth="5" fill="none" /><circle cx="132" cy="50" r="7" fill="#ffd23f" /><circle cx="132" cy="50" r="13" fill="#ffd23f" opacity=".3" />
      <g transform="translate(118 64)"><path d="M0 18 L18 0 H52 L70 18 L35 62 Z" fill="#7fd3ff" stroke="#fff" strokeWidth="2" /><path d="M0 18 H70 M18 0 L28 18 L35 62 M52 0 L42 18 L35 62" stroke="#fff" strokeWidth="1.5" opacity=".7" fill="none" /></g>
    </S>;
    case 'escape': return <S>
      {Array.from({ length: 5 }).map((_, r) => Array.from({ length: r + 3 }).map((__, c) => <circle key={`${r}${c}`} cx={100 + (c - (r + 2) / 2) * 26} cy={28 + r * 24} r="4" fill="#fff" opacity=".75" />))}
      <circle cx="113" cy="70" r="11" fill="#ff5bd8" /><circle cx="109" cy="66" r="3" fill="#fff" opacity=".7" />
      <path d="M113 70 Q 100 48 92 22" stroke="#ff9cf0" strokeWidth="3" fill="none" strokeDasharray="3 5" />
      {[['#ff5b5b', 26], ['#ffd23f', 60], ['#3ddc84', 94], ['#ffd23f', 128], ['#ff5b5b', 162]].map(([c, x]: any) => <rect key={x} x={x - 14} y="150" width="28" height="12" rx="4" fill={c} opacity=".85" />)}
    </S>;
    case 'ladder': return <S>
      {[0, 1, 2].map(r => [0, 1, 2].map(c => {
        const st = (r === 2 && c === 0) || (r === 1 && c === 1) ? 'ok' : (r === 1 && c === 2) ? 'bad' : '';
        return <g key={`${r}${c}`}><rect x={26 + c * 52} y={18 + r * 50} width="44" height="40" rx="10" fill={st === 'ok' ? '#3ddc84' : st === 'bad' ? '#ff4d6d' : '#2a2370'} />
          {st === 'ok' && <path d={`M${38 + c * 52} ${38 + r * 50} l7 7 l14 -14`} stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" />}
          {st === 'bad' && <path d={`M${40 + c * 52} ${30 + r * 50} l16 16 m0 -16 l-16 16`} stroke="#fff" strokeWidth="4" strokeLinecap="round" />}</g>;
      }))}
    </S>;
    case 'coinflip': return <S>
      <ellipse cx="100" cy="150" rx="46" ry="8" fill="#000" opacity=".25" />
      <circle cx="100" cy="80" r="52" fill="#d99a1e" /><circle cx="100" cy="76" r="52" fill="#ffc83d" /><circle cx="100" cy="76" r="40" fill="none" stroke="#e0a526" strokeWidth="4" />
      <path d="M82 62 h36 l-18 32 z M100 62 v32" stroke="#a8700f" strokeWidth="4" fill="none" strokeLinejoin="round" />
      <path d="M62 54 a 46 46 0 0 1 30 -26" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".6" fill="none" />
    </S>;
    case 'blocks': return <S>
      {[[26, 70, '#ff8a3d'], [76, 46, '#b06bff'], [126, 70, '#3ddc84']].map(([x, y, c]: any, i) => <g key={i}>
        <rect x={x} y={y} width="50" height="50" rx="8" fill={c} /><rect x={x} y={y} width="50" height="14" rx="6" fill="#fff" opacity=".25" />
        <rect x={x + 21} y={y} width="8" height="50" fill="#fff" opacity=".5" /><text x={x + 25} y={y + 40} fontSize="22" fontWeight="900" fill="#fff" textAnchor="middle">?</text></g>)}
    </S>;
    case 'race': return <S>
      {[40, 72, 104].map((y, i) => <g key={y}><rect x="0" y={y} width="200" height="24" rx="12" fill="#fff" opacity=".08" /><circle cx={[150, 110, 80][i]} cy={y + 12} r="10" fill={['#ffd23f', '#3d8bff', '#ff5b8a'][i]} />
        <path d={`M${[150, 110, 80][i] - 16} ${y + 12} h-${[40, 30, 22][i]}`} stroke="#fff" strokeWidth="3" opacity=".35" strokeLinecap="round" /></g>)}
      <g>{Array.from({ length: 8 }).map((_, i) => <rect key={i} x={i % 2 ? 182 : 174} y={36 + i * 12} width="8" height="12" fill={i % 2 ? '#fff' : '#111'} />)}</g>
    </S>;
  }
  return null;
}

type GameCard = { id: string; title: string; tag: 'Solo' | 'PvP'; isNew?: boolean; bg: string; wide?: boolean };
const GAME_CARDS: GameCard[] = [
  { id: 'crash', title: 'Crash', tag: 'Solo', isNew: true, wide: true, bg: 'linear-gradient(135deg,#ff3d6e 0%,#7a2cff 55%,#1b1f4a 100%)' },
  { id: 'arena', title: 'Arena', tag: 'PvP', bg: 'linear-gradient(150deg,#2f8cff,#1b4fd1)' },
  { id: 'race', title: 'Race', tag: 'PvP', bg: 'linear-gradient(160deg,#9a45e8,#3d1470)' },
  { id: 'snakes', title: 'Snakes', tag: 'Solo', isNew: true, bg: 'linear-gradient(160deg,#1f7a4d,#0c3322)' },
  { id: 'trading', title: 'Trading', tag: 'Solo', isNew: true, bg: 'linear-gradient(160deg,#17694a,#0a2b20)' },
  { id: 'wheel', title: 'Wheel', tag: 'Solo', bg: 'linear-gradient(160deg,#16a37f,#0d5f8a)' },
  { id: 'mines', title: 'Mines', tag: 'Solo', isNew: true, bg: 'linear-gradient(160deg,#3d63e0,#1f2c75)' },
  { id: 'escape', title: 'Escape', tag: 'Solo', bg: 'linear-gradient(160deg,#5a2bd9,#120a3d)' },
  { id: 'ladder', title: 'Ladder', tag: 'Solo', bg: 'linear-gradient(160deg,#3b2a8a,#140c38)' },
  { id: 'coinflip', title: 'Coinflip', tag: 'Solo', bg: 'linear-gradient(160deg,#2b7bff,#0f2f75)' },
  { id: 'blocks', title: 'Blocks', tag: 'Solo', bg: 'linear-gradient(160deg,#4aa3ff,#1c4fb8)' },
];

type GameCtx = { balance: number | null; setBalance: (n: number) => void; openWallet: () => void; me: any; sound: boolean; toggleSound: () => void; onBack: () => void };

function GamesPage({ tgUser, activeAddress, onConnect, payWithWallet }: { tgUser: any; activeAddress: string; onConnect: () => void; payWithWallet: (tx: any) => Promise<any> }) {
  const [open, setOpen] = useState<string>('');
  const [balance, setBalance] = useState<number | null>(null);
  const [wallet, setWallet] = useState(false);
  const [sound, setSound] = useState(sfx.isOn());
  useEffect(() => { gamesApi('balance').then(j => setBalance(j.balance)).catch(() => {}); }, []);
  useEffect(() => { document.getElementById('mk-scroll')?.scrollTo(0, 0); if (!open) sfx.engineStop(); }, [open]);
  const ctx: GameCtx = {
    balance, setBalance, me: tgUser, sound,
    openWallet: () => setWallet(true),
    toggleSound: () => { const v = !sound; sfx.setOn(v); setSound(v); if (v) sfx.click(); },
    onBack: () => { sfx.click(); setOpen(''); },
  };
  const view = (() => {
    switch (open) {
      case 'crash': return <CrashGame ctx={ctx} />;
      case 'coinflip': return <CoinflipGame ctx={ctx} />;
      case 'trading': return <TradingGame ctx={ctx} />;
      case 'wheel': return <WheelGame ctx={ctx} />;
      case 'blocks': return <BlocksGame ctx={ctx} />;
      case 'escape': return <EscapeGame ctx={ctx} />;
      case 'mines': return <MinesGame ctx={ctx} />;
      case 'ladder': return <LadderGame ctx={ctx} />;
      case 'snakes': return <SnakesGame ctx={ctx} />;
      case 'arena': return <PotGame ctx={ctx} room="arena" />;
      case 'race': return <PotGame ctx={ctx} room="race" />;
    }
    return null;
  })();
  return (
    <>
      {view || (
        <div className="mk-up px-3.5 pt-4 pb-4">
          <div className="flex items-center gap-2 mb-3">
            <h1 className="text-[22px] font-extrabold tracking-tight flex-1">Games</h1>
            <SoundBtn ctx={ctx} />
            <BalancePill ctx={ctx} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {GAME_CARDS.map((g, i) => (
              <button key={g.id} onClick={() => { sfx.unlock(); sfx.click(); haptic('light'); setOpen(g.id); }}
                className={`mk-press mk-up relative overflow-hidden rounded-[26px] text-left border-0 outline-none ${g.wide ? 'col-span-2 h-[160px]' : 'aspect-square'}`}
                style={{ background: g.bg, animationDelay: `${i * 35}ms` }}>
                <GameArt id={g.id} />
                <div className="absolute left-2.5 top-2.5 right-2.5 flex gap-1 flex-nowrap overflow-hidden">
                  {g.isNew && <span className="shrink-0 whitespace-nowrap h-[22px] px-2 rounded-full bg-[#ff5a1f] text-white text-[11px] font-extrabold flex items-center gap-0.5">🔥 NEW</span>}
                  <span className="shrink-0 whitespace-nowrap h-[22px] px-2 rounded-full bg-black/30 text-white text-[11px] font-extrabold flex items-center">{g.tag === 'PvP' ? '⚔ PvP' : 'Solo'}</span>
                </div>
                <div className={`absolute left-3.5 bottom-2.5 font-black text-white tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,.5)] ${g.wide ? 'text-[38px]' : 'text-[28px]'}`}>{g.title}</div>
              </button>
            ))}
          </div>
        </div>
      )}
      {wallet && <WalletSheet ctx={ctx} activeAddress={activeAddress} onConnect={onConnect} payWithWallet={payWithWallet} onClose={() => setWallet(false)} />}
    </>
  );
}

function SoundBtn({ ctx }: { ctx: GameCtx }) {
  return <button onClick={ctx.toggleSound} aria-label="Sound" className="mk-press w-[38px] h-[38px] rounded-full bg-[#1c1f24] border border-white/15 flex items-center justify-center text-white outline-none">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />{ctx.sound ? <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}</svg>
  </button>;
}
function BalancePill({ ctx }: { ctx: GameCtx }) {
  return <button onClick={() => { sfx.click(); ctx.openWallet(); }} className="mk-press h-[38px] pl-3 pr-1.5 rounded-full bg-[#1c1f24] border border-white/15 flex items-center gap-1.5 text-white outline-none">
    <TonIcon size={16} /><span className="text-[15px] font-extrabold tabular-nums">{ctx.balance === null ? '…' : fmtTon(ctx.balance)}</span>
    <span className="w-[26px] h-[26px] rounded-full bg-[#2481cc] flex items-center justify-center text-[18px] font-bold leading-none">+</span>
  </button>;
}
function GameShell({ ctx, title, children }: { ctx: GameCtx; title: string; children: React.ReactNode }) {
  return (
    <div className="mk-up px-3.5 pt-3 pb-4">
      <div className="flex items-center gap-2">
        <button onClick={ctx.onBack} aria-label="Back" className="mk-press w-[38px] h-[38px] rounded-full bg-[#1c1f24] border border-white/15 flex items-center justify-center text-white outline-none">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <h1 className="text-[21px] font-extrabold tracking-tight flex-1 truncate">{title}</h1>
        <SoundBtn ctx={ctx} />
        <BalancePill ctx={ctx} />
      </div>
      {children}
      {title !== 'Crash' && <LiveBets ctx={ctx} game={title} />}
    </div>
  );
}
// Live bets list for the other games: simulated players (100–799), only on the owner's phone like in Crash; nothing goes to the server
const LIVE_LIST_MAX = 40;
function LiveBets({ ctx, game }: { ctx: GameCtx; game: string }) {
  const on = LOAD_TEST_IDS.includes(Number(ctx.me?.id));
  const [rows, setRows] = useState<any[]>([]);
  const [count, setCount] = useState(0);
  const [total, setTotal] = useState(0);
  useEffect(() => {
    if (!on) return;
    let seq = 0;
    const one = () => {
      const u = Math.random();
      const amount = Math.max(0.01, Math.round((u < 0.6 ? 0.01 + Math.random() * 0.5 : u < 0.92 ? 0.5 + Math.random() * 3 : 3 + Math.random() * 6) * 100) / 100);
      const mult = Math.random() < 0.47 ? 0 : Math.round((game === 'Coinflip' ? 1.96 : 1.1 + -Math.log(1 - Math.random() * 0.95) * 1.2) * 100) / 100;
      return { uid: 'lv' + (seq++), name: simName(), av: simAv(), amount, mult, win: Math.round(amount * mult * 100) / 100, sim: true };
    };
    let n = 100 + Math.floor(Math.random() * 700);
    let list = Array.from({ length: LIVE_LIST_MAX }, one);
    let sum = Math.round(n * (0.7 + Math.random() * 0.6) * 100) / 100;
    const push = () => { setRows(list.slice()); setCount(n); setTotal(Math.round(sum * 100) / 100); };
    push();
    const t = setInterval(() => {
      if (document.hidden) return;
      const k = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < k; i++) { const b = one(); list = [b, ...list].slice(0, LIVE_LIST_MAX); sum += b.amount; }
      n = Math.min(799, Math.max(100, n + Math.floor(Math.random() * 9) - 4));
      push();
    }, 1400);
    return () => clearInterval(t);
  }, [on, game]);
  if (!on) return null;
  return <>
    <div className="mt-4 flex items-center text-[13.5px] font-extrabold">Live bets <span className="ml-1 text-[#8794a8]">{count}</span><span className="ml-1.5 text-[11.5px] font-bold text-[#c3cbd6] inline-flex items-center">{total}<TI s={11} /></span></div>
    <div className="mt-2 rounded-[16px] bg-[#1a2230] overflow-hidden">
      {rows.map(b => <div key={b.uid} className="flex items-center gap-2 px-3 py-[7px] border-b border-white/5 last:border-0">
        <SimPic b={b} s={24} />
        <div className="flex-1 min-w-0 text-[12.5px] font-bold truncate">{b.name}</div>
        <div className="text-[12px] font-bold tabular-nums text-[#c3cbd6] flex items-center">{b.amount}<TI s={11} /></div>
        <div className="w-[70px] text-right text-[12px] font-extrabold tabular-nums" style={{ color: b.win > 0 ? '#3ddc84' : '#ff8a8a' }}>{b.win > 0 ? `+${b.win.toFixed(2)}` : 'lost'}</div>
      </div>)}
      {count > rows.length && <div className="py-2.5 text-center text-[12px] font-bold text-[#8794a8]">+{count - rows.length} more players</div>}
    </div>
  </>;
}
const fieldCls = 'w-full h-[46px] rounded-[12px] bg-[#1a2230] border border-white/10 px-3 text-[16px] font-bold text-white outline-none focus:border-[#2481cc] disabled:opacity-60';
function BetInput({ ctx, amount, setAmount, disabled, label = <span className="inline-flex items-center">Bet<TI s={11} /></span> }: { ctx: GameCtx; amount: string; setAmount: (s: string) => void; disabled?: boolean; label?: React.ReactNode }) {
  const set = (v: number) => setAmount(String(Math.max(0.01, Math.round(v * 100) / 100)));
  return <div>
    <div className="text-[12px] font-bold text-[#8794a8] mb-1">{label}</div>
    <div className="flex gap-1.5">
      <input disabled={disabled} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} className={fieldCls} />
      {[['½', () => set(Number(amount) / 2)], ['2x', () => set(Number(amount) * 2)], ['Max', () => set(Math.min(10, ctx.balance || 0))]].map(([l, f]: any) => (
        <button key={l} disabled={disabled} onClick={() => { sfx.click(); f(); }} className="mk-press shrink-0 w-[48px] h-[46px] rounded-[12px] bg-[#1a2230] text-[13px] font-extrabold text-[#c3cbd6] border-0 disabled:opacity-50">{l}</button>
      ))}
    </div>
  </div>;
}
const BigBtn = ({ onClick, disabled, children, color = '#2481cc', text = '#fff' }: any) => (
  <button disabled={disabled} onClick={() => { sfx.unlock(); onClick(); }} className="mk-press w-full h-[54px] rounded-[16px] text-[17px] font-extrabold border-0 disabled:opacity-60" style={{ background: color, color: text }}>{children}</button>
);
function ResultBar({ res }: { res: { win: number; mult: number; amount?: number } | null }) {
  if (!res) return null;
  const won = res.win > 0;
  return <div className={`mk-pop mt-3 rounded-[14px] px-3.5 py-2.5 text-center text-[15px] font-extrabold ${won ? 'bg-[#3ddc84]/15 border border-[#3ddc84]/40 text-[#3ddc84]' : 'bg-[#ff5b5b]/12 border border-[#ff5b5b]/40 text-[#ff8a8a]'}`}>
    {won ? <>You won {res.win.toFixed(2)}<TI s={14} /> ({fmtX(res.mult)})</> : 'No luck this time'}
  </div>;
}
const ErrLine = ({ err }: { err: string }) => err ? <div className="mt-2 text-center text-[13px] font-semibold text-[#ff8a8a]">{err}</div> : null;
const FairIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ filter: 'drop-shadow(0 1px 1.5px rgba(36,129,204,.45))' }}>
    <defs>
      <linearGradient id="mkShO" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fd3ff" /><stop offset="1" stopColor="#1769b8" /></linearGradient>
      <linearGradient id="mkShI" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5fb8ff" /><stop offset=".55" stopColor="#2f8fe6" /><stop offset="1" stopColor="#1f6fc4" /></linearGradient>
      <linearGradient id="mkShG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
    </defs>
    <path d="M12 1.6c2.6 1.5 5.3 2.3 8.2 2.5.3 0 .5.3.5.6v6.6c0 5.3-3.5 9.6-8.4 11.1a1 1 0 0 1-.6 0C6.8 20.9 3.3 16.6 3.3 11.3V4.7c0-.3.2-.6.5-.6 2.9-.2 5.6-1 8.2-2.5Z" fill="url(#mkShO)" />
    <path d="M12 3.5c2.2 1.2 4.5 1.9 6.9 2.1v5.7c0 4.4-2.8 8-6.9 9.4-4.1-1.4-6.9-5-6.9-9.4V5.6c2.4-.2 4.7-.9 6.9-2.1Z" fill="url(#mkShI)" />
    <path d="M12 3.5c-2.2 1.2-4.5 1.9-6.9 2.1v4.3c2.3.6 4.6.2 6.9-1.3V3.5Z" fill="url(#mkShG)" />
    <path d="M12 3.5v17.2c4.1-1.4 6.9-5 6.9-9.4V5.6c-2.4-.2-4.7-.9-6.9-2.1Z" fill="#0b3f7a" fillOpacity=".16" />
  </svg>
);
const FairNote = () => <div className="mt-4 text-center text-[11.5px] leading-[16px] text-[#6f7c90] flex items-center justify-center gap-1"><FairIcon size={13} /> Results are made on the Portals server, never on your phone.</div>;
const finish = (ctx: GameCtx, j: any, setRes: any, amount?: number) => {
  if (typeof j.balance === 'number') ctx.setBalance(j.balance);
  setRes({ win: j.win || 0, mult: j.mult || 0, amount });
  if (j.win > 0) { sfx.win(); haptic('success'); } else { sfx.lose(); haptic('error'); }
};

// ---- Deposit / withdraw (shared balance for all games, via api/crash.js) ----
function WalletSheet({ ctx, activeAddress, onConnect, payWithWallet, onClose }: { ctx: GameCtx; activeAddress: string; onConnect: () => void; payWithWallet: (tx: any) => Promise<any>; onClose: () => void }) {
  const [tab, setTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [depAmount, setDepAmount] = useState('1');
  const [depCode, setDepCode] = useState('');
  const [msg, setMsg] = useState<React.ReactNode>('');
  const [wd, setWd] = useState('');
  const [busy, setBusy] = useState(false);
  const startDeposit = async () => {
    if (!activeAddress) { onConnect(); return; }
    const ton = Number(depAmount);
    if (!(ton >= 0.01)) { setMsg('Minimum deposit 0.01'); return; }
    setBusy(true); setMsg('');
    try {
      const j = await crashApi('depositStart');
      setDepCode(j.code);
      await payWithWallet({ validUntil: Math.floor(Date.now() / 1000) + 600, network: '-239', messages: [{ address: j.wallet, amount: BigInt(Math.round(ton * 1e9)).toString(), payload: commentPayload(j.code) }] } as any);
      setMsg('Sent! Waiting for the blockchain…');
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 4000));
        const c = await crashApi('depositCheck', { code: j.code });
        if (c.found) { ctx.setBalance(c.balance); setMsg(<>✅ {c.ton}<TI s={12} /> added to your balance</>); sfx.coin(); haptic('success'); setDepCode(''); return; }
      }
      setMsg('Not seen yet. Tap "Check again" in a minute.');
    } catch (e: any) { setMsg(e.message || 'Cancelled'); } finally { setBusy(false); }
  };
  const checkDeposit = async () => {
    if (!depCode) return; setBusy(true);
    try { const c = await crashApi('depositCheck', { code: depCode }); if (c.found) { ctx.setBalance(c.balance); setMsg(<>✅ {c.ton}<TI s={12} /> added</>); setDepCode(''); sfx.coin(); } else setMsg('Not seen yet, try again shortly.'); }
    catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const withdraw = async () => {
    if (!activeAddress) { onConnect(); return; }
    setBusy(true); setMsg('');
    try { const j = await crashApi('withdraw', { amount: Number(wd), wallet: activeAddress }); ctx.setBalance(j.balance); setMsg(<>✅ Request {j.id} sent. <TI s={12} /> arrives after Portals approves it.</>); setWd(''); }
    catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/60 flex items-end justify-center mk-fade" onClick={() => !busy && onClose()}>
      <div className="mk-sheet-in w-full max-w-md bg-[#121820] rounded-t-[26px] border-t border-white/10 px-4 pt-4 pb-8" onClick={e => e.stopPropagation()}>
        <div className="mx-auto w-10 h-1.5 rounded-full bg-white/20 mb-3"></div>
        <div className="flex gap-1.5 p-1 rounded-[12px] bg-[#1a2230] mb-4">
          {(['deposit', 'withdraw'] as const).map(s => <button key={s} onClick={() => { setTab(s); setMsg(''); }} className={`flex-1 h-[36px] rounded-[9px] text-[14px] font-extrabold border-0 ${tab === s ? 'bg-[#2481cc] text-white' : 'bg-transparent text-[#8794a8]'}`}>{s === 'deposit' ? 'Deposit' : 'Withdraw'}</button>)}
        </div>
        {tab === 'deposit' ? (<>
          <div className="text-[13px] text-[#8794a8] mb-2">Send <TI s={12} /> from your wallet. It's added to your games balance once the blockchain confirms it.</div>
          <input inputMode="decimal" value={depAmount} onChange={e => setDepAmount(e.target.value.replace(/[^0-9.]/g, ''))} className={fieldCls} />
          <div className="mt-3"><BigBtn disabled={busy} onClick={startDeposit}>{activeAddress ? <>Deposit {depAmount || 0}<TI s={16} /></> : 'Connect wallet'}</BigBtn></div>
          {depCode && !busy && <button onClick={checkDeposit} className="mk-press mt-2 w-full h-[44px] rounded-[14px] bg-[#1a2230] text-[#8fc4ff] text-[14px] font-bold border-0">Check again</button>}
        </>) : (<>
          <div className="text-[13px] text-[#8794a8] mb-2">Balance: <b className="text-white">{fmtTon(ctx.balance || 0)}<TI s={12} /></b>. Sent to your connected wallet after Portals approves it.</div>
          <input inputMode="decimal" placeholder="Amount" value={wd} onChange={e => setWd(e.target.value.replace(/[^0-9.]/g, ''))} className={fieldCls} />
          <div className="mt-3"><BigBtn disabled={busy} onClick={withdraw}>{activeAddress ? 'Request withdrawal' : 'Connect wallet'}</BigBtn></div>
        </>)}
        {msg && <div className="mt-3 text-center text-[13px] font-semibold text-[#c3cbd6]">{msg}</div>}
      </div>
    </div>, document.body);
}

// ================= Crash =================
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; kind: 'fire' | 'spark' | 'smoke' | 'ring' | 'debris' | 'puff'; rot?: number; vr?: number };
function CrashGame({ ctx }: { ctx: GameCtx }) {
  const [round, setRound] = useState<any>(null);
  const [bets, setBets] = useState<any[]>([]);
  const [hist, setHist] = useState<any[]>([]);
  const [amount, setAmount] = useState('1');
  const [auto, setAuto] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [mult, setMult] = useState(1);
  const [fair, setFair] = useState(false);
  const [win, setWin] = useState<{ mult: number; win: number } | null>(null);
  const offset = useRef(0);
  const roundRef = useRef<any>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const parts = useRef<Particle[]>([]);
  const seenRun = useRef(0);
  const lastPing = useRef(0);
  const [online, setOnline] = useState(0);
  const secsEl = useRef<HTMLDivElement>(null);
  const barEl = useRef<HTMLDivElement>(null);
  const shownPhase = useRef('');
  const [, force] = useState(0);
  const offTarget = useRef<number | null>(null);
  const runT = useRef({ id: 0, t: 0 });
  const lastSet = useRef(0);
  const lastMult = useRef(1);
  const multEl = useRef<HTMLDivElement>(null);
  const boomed = useRef(0);
  const lastJet = useRef({ x: 0, y: 0 });
  const lastAng = useRef(0);
  const lastTick = useRef(0);
  const bgOff = useRef(0);
  const lastPuff = useRef(0);
  const myId = ctx.me?.id;
  const myBet = bets.find(b => b.uid === myId);

  // ---- Load test (owner only, local simulation) ----
  const canLoadTest = LOAD_TEST_IDS.includes(Number(myId));
  const loadTest = canLoadTest;
  const [simBets, setSimBets] = useState<any[]>([]); // only the biggest joined bets (top rows)
  const [simCount, setSimCount] = useState(0);
  const [simTotal, setSimTotal] = useState(0);
  const sim = useRef<{ id: number; all: any[] }>({ id: 0, all: [] });
  useEffect(() => {
    if (!loadTest) { setSimBets([]); setSimCount(0); setSimTotal(0); sim.current = { id: 0, all: [] }; return; }
    const make = (n: number) => Array.from({ length: n }, (_, i) => {
      const u = Math.random();
      const amount = Math.max(CRASH_MIN_BET, Math.round((u < 0.55 ? 0.01 + Math.random() * 0.5 : u < 0.9 ? 0.5 + Math.random() * 3 : 3 + Math.random() * 7) * 100) / 100);
      const target = Math.random() < 0.15 ? 999 : Math.round((1.05 + -Math.log(1 - Math.random() * 0.97) * 1.6) * 100) / 100;
      return { uid: 'sim' + i, name: simName(), photo: '', av: simAv(), amount, target, joinAt: Math.random(), cashed: false, win: 0, sim: true };
    }).sort((a, b) => b.amount - a.amount); // sorted once, biggest first
    let lastSig = '';
    const t = setInterval(() => {
      if (document.hidden) return;
      const r = roundRef.current; if (!r) return;
      const now = Date.now() + offset.current;
      if (sim.current.id !== r.id) sim.current = { id: r.id, all: make(1000 + Math.floor(Math.random() * 1001)) };
      const all = sim.current.all;
      let m = 1;
      if (r.phase === 'crashed') m = r.crash;
      else if (now >= r.betEnd) m = Math.min(CRASH_MAX, Math.exp(CRASH_GROWTH * (now - r.betEnd)));
      const betProg = r.phase === 'betting' && now < r.betEnd ? Math.max(0, 1 - (r.betEnd - now) / 7000) : 1;
      let count = 0, total = 0, cashedN = 0; const top: any[] = [];
      for (const b of all) {
        if (b.joinAt > betProg) continue;
        if (!b.cashed && b.target <= m && (r.phase !== 'crashed' || b.target < r.crash)) { b.cashed = true; b.win = Math.round(b.amount * b.target * 100) / 100; }
        count++; total += b.amount; if (b.cashed) cashedN++;
        if (top.length < CRASH_LIST_MAX) top.push(b);
      }
      const sig = r.id + ':' + r.phase + ':' + count + ':' + cashedN;
      if (sig === lastSig) return; // nothing new = no redraw
      lastSig = sig;
      setSimBets(top.map(b => ({ ...b }))); setSimCount(count); setSimTotal(Math.round(total * 100) / 100);
    }, 400);
    return () => clearInterval(t);
  }, [loadTest]);
  const allCount = bets.length + (loadTest ? simCount : 0);
  const listBets = React.useMemo(() => {
    const all = loadTest ? [...bets, ...simBets] : bets;
    if (all.length <= CRASH_LIST_MAX && allCount <= CRASH_LIST_MAX) return all;
    const mine = all.find(b => b.uid === myId);
    return [...(mine ? [mine] : []), ...all.filter(b => b.uid !== myId).sort((a, b) => b.amount - a.amount).slice(0, CRASH_LIST_MAX - (mine ? 1 : 0))];
  }, [bets, simBets, loadTest, myId, allCount]);
  const allTotal = Math.round((bets.reduce((a, b) => a + Number(b.amount || 0), 0) + (loadTest ? simTotal : 0)) * 100) / 100;
  const serverNow = () => Date.now() + offset.current;
  const apply = (j: any) => {
    const cur = roundRef.current;
    if (j.round && cur && (j.round.id < cur.id || (j.round.id === cur.id && cur.phase === 'crashed' && j.round.phase !== 'crashed'))) return; // older answer arrived late
    if (j.round) { roundRef.current = j.round; setRound(j.round); }
    if (j.bets) setBets(j.bets);
    if (j.hist) setHist(j.hist);
    if (typeof j.balance === 'number') ctx.setBalance(j.balance);
  };

  // clock sync: keep the answer with the shortest round trip (most accurate), never change it mid-flight
  const clockSamples = useRef<{ rtt: number; off: number }[]>([]);
  const addClock = (j: any, t0: number, t1: number) => {
    if (!j?.now) return;
    const rtt = t1 - t0; const off = j.now + rtt / 2 - t1;
    const L = clockSamples.current; L.push({ rtt, off }); if (L.length > 10) L.shift();
    const best = L.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    if (offTarget.current === null) offset.current = best.off;
    offTarget.current = best.off;
  };
  const isFlying = () => { const r = roundRef.current; return !!r && r.phase !== 'crashed' && Date.now() + offset.current >= r.betEnd; };

  useEffect(() => {
    let alive = true; let t: any; let extra: any;
    // a second, staggered "waiting" request during the flight, so one is always parked on the server when the plane crashes
    const watch = async () => {
      if (!alive) return;
      if (isFlying()) { crashApi('state', { wait: true, waitMs: 6000 }).then(j => { if (alive) apply(j); }).catch(() => {}); extra = setTimeout(watch, 3000); }
      else extra = setTimeout(watch, 250);
    };
    extra = setTimeout(watch, 250);
    let startedWatchFor = 0;
    const load = async (first = false) => {
      let wait = 1500;
      try {
        const prev = roundRef.current;
        const ping = Date.now() - lastPing.current > 5000; if (ping) lastPing.current = Date.now();
        const flying = isFlying();
        if (flying && prev && startedWatchFor !== prev.id) { startedWatchFor = prev.id; clearTimeout(extra); extra = setTimeout(watch, 3000); }
        const t0 = Date.now();
        const j = await crashApi('state', { withHist: first || !prev || prev.phase === 'crashed', withBal: first || (prev && prev.phase !== 'crashed'), wait: flying, waitMs: 6000, ping });
        const t1 = Date.now();
        if (!alive) return;
        if (!flying && !isFlying()) addClock(j, t0, t1);
        apply(j); setErr('');
        if (typeof j.online === 'number') setOnline(j.online);
        const r = roundRef.current || j.round; const now = Date.now() + offset.current;
        if (r.phase === 'betting') wait = Math.min(1500, Math.max(0, r.betEnd - now + 30));
        else if (r.phase === 'running') wait = 0;
        else if (!j.bets) wait = 300; // crash answer came alone: fetch final bets right after
        else wait = Math.max(300, (r.nextAt || now + 2000) - now + 150);
      } catch (e: any) { if (alive) setErr(e.message); wait = 3000; }
      if (alive) t = setTimeout(() => load(), wait);
    };
    load(true);
    return () => { alive = false; clearTimeout(t); clearTimeout(extra); sfx.engineStop(); };
  }, []);

  const explode = (x: number, y: number) => {
    const P = parts.current;
    P.push({ x, y, vx: 0, vy: 0, life: 0, max: 0.6, r: 8, kind: 'ring' });
    for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 120; P.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: 0.5 + Math.random() * 0.5, r: 10 + Math.random() * 18, kind: 'fire' }); }
    for (let i = 0; i < 40; i++) { const a = Math.random() * Math.PI * 2, s = 150 + Math.random() * 320; P.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0, max: 0.6 + Math.random() * 0.8, r: 1.5 + Math.random() * 2, kind: 'spark' }); }
    for (let i = 0; i < 10; i++) { const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * 160; P.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80, life: 0, max: 1.4 + Math.random(), r: 3 + Math.random() * 5, kind: 'debris', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14 }); }
    for (let i = 0; i < 18; i++) { const a = Math.random() * Math.PI * 2, s = 10 + Math.random() * 50; P.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 25, life: -Math.random() * 0.2, max: 1.6 + Math.random() * 1.2, r: 12 + Math.random() * 14, kind: 'smoke' }); }
    const el = boxRef.current;
    if (el) { el.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-7px,5px)' }, { transform: 'translate(6px,-6px)' }, { transform: 'translate(-4px,3px)' }, { transform: 'translate(2px,-2px)' }, { transform: 'translate(0,0)' }], { duration: 450, easing: 'ease-out' }); }
  };

  useEffect(() => {
    let raf = 0; let lastT = performance.now();
    const draw = (nowPerf: number) => {
      if (document.hidden) { lastT = nowPerf; raf = requestAnimationFrame(draw); return; }
      const dt = Math.min(0.05, (nowPerf - lastT) / 1000); lastT = nowPerf;
      const r0 = roundRef.current;
      // glide toward the newest server clock instead of jumping
      if (offTarget.current !== null && !(r0 && r0.phase !== 'crashed' && Date.now() + offset.current >= r0.betEnd)) offset.current += (offTarget.current - offset.current) * Math.min(1, dt * 2);
      const r = roundRef.current; const c = canvasRef.current;
      if (r && c) {
        const now = serverNow();
        let m = 1, t = 0;
        const crashed = r.phase === 'crashed';
        if (crashed) { m = r.crash; t = Math.log(Math.max(1, r.crash)) / CRASH_GROWTH; if (runT.current.id === r.id && runT.current.t > t) t = runT.current.t; }
        else if (now >= r.betEnd) { t = now - r.betEnd; if (runT.current.id === r.id && t < runT.current.t) t = runT.current.t; runT.current = { id: r.id, t }; m = Math.min(CRASH_MAX, Math.floor(Math.exp(CRASH_GROWTH * t) * 100) / 100); seenRun.current = r.id; }
        else if (r.betEnd - now < 3200 && Math.floor((r.betEnd - now) / 1000) !== lastTick.current) { lastTick.current = Math.floor((r.betEnd - now) / 1000); sfx.tick(); }
        if (multEl.current) multEl.current.textContent = fmtX(m);
        const ph = crashed ? 'c' + r.id : now >= r.betEnd ? 'r' + r.id : 'b' + r.id;
        if (ph !== shownPhase.current) { shownPhase.current = ph; force(x => x + 1); }
        if (!crashed && now < r.betEnd) {
          const left = Math.max(0, (r.betEnd - now) / 1000);
          if (secsEl.current) secsEl.current.textContent = left.toFixed(1) + 's';
          if (barEl.current) barEl.current.style.width = Math.min(100, (left / 7) * 100) + '%';
        }
        if (m !== lastMult.current && (crashed || m === 1 || nowPerf - lastSet.current > 120)) { lastSet.current = nowPerf; lastMult.current = m; setMult(m); }
        if (!crashed && now >= r.betEnd) { sfx.engineStart(); sfx.engineSet(m); } else sfx.engineStop();
        const dpr = Math.min(1.5, window.devicePixelRatio || 1); const W = c.clientWidth, H = c.clientHeight;
        if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; }
        const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
        const running = !crashed && now >= r.betEnd;
        const speed = running ? 45 + 55 * Math.log2(Math.max(1, m)) : crashed ? 6 : 14;
        bgOff.current += speed * dt;
        drawCrashSky(g, W, H, bgOff.current);
        let drawPlane: null | (() => void) = null;
        if (t > 0) {
          const maxT = Math.max(8000, t * 1.25);
          const X = (tt: number) => 10 + (tt / maxT) * (W - 20 - 70);
          // curve rises quickly at first, then levels out, so the plane never points steeply up
          const D = (mm: number) => 1 - 1 / Math.max(1, mm); const dTop = Math.max(D(2), D(m) / 0.85);
          const Y = (mm: number) => H - 12 - (D(mm) / dTop) * (H - 75);
          const col = crashed ? '#ff5b5b' : '#3ddc84';
          const steps = 70;
          const trace = () => { g.beginPath(); g.moveTo(X(0), Y(1)); for (let i = 1; i <= steps; i++) { const tt = (t * i) / steps; g.lineTo(X(tt), Y(Math.exp(CRASH_GROWTH * tt))); } };
          trace(); const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, col + '55'); grad.addColorStop(1, col + '00');
          g.lineTo(X(t), H); g.lineTo(X(0), H); g.closePath(); g.fillStyle = grad; g.fill();
          trace(); g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = 10; g.globalAlpha = 0.18; g.stroke(); g.globalAlpha = 1; g.lineWidth = 4; g.stroke();
          const jx = X(t), jy = Y(Math.exp(CRASH_GROWTH * t));
          lastJet.current = { x: jx, y: jy };
          if (crashed && boomed.current !== r.id && seenRun.current === r.id) { boomed.current = r.id; const a = lastAng.current; explode(jx + Math.cos(a) * 36, jy + Math.sin(a) * 36); sfx.engineStop(); sfx.boom(); haptic('heavy'); }
          if (crashed && seenRun.current !== r.id) boomed.current = r.id;
          if (!crashed) {
            const t2 = Math.max(0, t - 150); const want = Math.max(-0.42, Math.min(0, Math.atan2(jy - Y(Math.exp(CRASH_GROWTH * t2)), jx - X(t2)))); const ang = lastAng.current + (want - lastAng.current) * Math.min(1, dt * 8); lastAng.current = ang;
            if (nowPerf - lastPuff.current > 65) {
              lastPuff.current = nowPerf;
              const bx = jx - Math.cos(ang) * 3, by = jy - Math.sin(ang) * 3;
              parts.current.push({ x: bx, y: by, vx: -25 - Math.random() * 20 - speed * 0.4, vy: (Math.random() - 0.5) * 12, life: 0, max: 0.8 + Math.random() * 0.5, r: 3.5 + Math.random() * 3, kind: 'puff' });
            }
            drawPlane = () => {
              g.save(); g.translate(jx, jy); g.rotate(ang);
              // smaller plane, its tail sits exactly on the end of the line
              const img = getJet(); if (img && img.complete) g.drawImage(img, -12, -29.6, 96, 56);
              const pa = nowPerf * 0.07, PX = 79, PY = 0;
              for (const o of [0, Math.PI]) { const sn = Math.cos(pa + o); g.fillStyle = '#1e2a40'; g.beginPath(); g.ellipse(PX - 1, PY + sn * 7, 1.6, Math.abs(sn) * 7 + 0.5, 0, 0, Math.PI * 2); g.fill(); }
              g.restore();
            };
          }
        }
        // explosion particles
        const P = parts.current;
        for (let i = P.length - 1; i >= 0; i--) {
          const p = P[i]; p.life += dt; if (p.life > p.max) { P.splice(i, 1); continue; } if (p.life < 0) continue;
          const k = p.life / p.max;
          if (p.kind === 'ring') { g.strokeStyle = `rgba(255,220,160,${1 - k})`; g.lineWidth = 4 * (1 - k) + 1; g.beginPath(); g.arc(p.x, p.y, 10 + k * 110, 0, Math.PI * 2); g.stroke(); continue; }
          p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.kind === 'spark' || p.kind === 'debris') { p.vy += 380 * dt; p.vx *= 0.99; }
          else if (p.kind !== 'puff') { p.vx *= 0.92; p.vy *= 0.92; if (p.kind === 'smoke') p.vy -= 12 * dt; }
          if (p.kind === 'puff') {
            const rr = p.r * (1 + k * 1.8); g.fillStyle = `rgba(235,242,255,${0.55 * (1 - k)})`; g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2); g.fill();
          } else if (p.kind === 'fire') {
            const rr = p.r * (0.6 + k * 1.2); const fg = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
            fg.addColorStop(0, `rgba(255,255,210,${1 - k})`); fg.addColorStop(0.35, `rgba(255,170,40,${0.9 * (1 - k)})`); fg.addColorStop(1, 'rgba(200,40,0,0)');
            g.fillStyle = fg; g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2); g.fill();
          } else if (p.kind === 'spark') {
            g.strokeStyle = `rgba(255,${200 - k * 120},80,${1 - k})`; g.lineWidth = p.r; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); g.stroke();
          } else if (p.kind === 'debris') {
            p.rot! += p.vr! * dt; g.save(); g.translate(p.x, p.y); g.rotate(p.rot!); g.fillStyle = `rgba(${k < 0.3 ? '255,180,90' : '90,100,120'},${1 - k})`; g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); g.restore();
          } else {
            const rr = p.r * (1 + k * 2.2); g.fillStyle = `rgba(70,70,80,${0.45 * (1 - k)})`; g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2); g.fill();
          }
        }
        if (drawPlane) (drawPlane as () => void)();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const localPhase = (() => { if (!round) return 'loading'; if (round.phase === 'betting' && serverNow() >= round.betEnd) return 'running'; return round.phase; })();
  const playerRows = React.useMemo(() => listBets.map(b => (
          <div key={b.uid} className="flex items-center gap-2 px-3 py-[7px] border-b border-white/5 last:border-0">
            {b.sim ? <SimPic b={b} s={24} /> : <SafePic src={b.photo} className="w-[24px] h-[24px] rounded-full object-cover" fallback={<div className="w-[24px] h-[24px] rounded-full bg-[#2481cc] flex items-center justify-center text-[11px] font-extrabold">{(b.name || 'P').charAt(0)}</div>} />}
            <div className="flex-1 min-w-0 text-[12.5px] font-bold truncate">{b.uid === myId ? 'You' : b.name}</div>
            <div className="text-[12px] font-bold tabular-nums text-[#c3cbd6] flex items-center">{b.amount}<TI s={11} /></div>
            <div className="w-[70px] text-right text-[12px] font-extrabold tabular-nums" style={{ color: b.cashed ? '#3ddc84' : localPhase === 'crashed' ? '#ff8a8a' : '#8794a8' }}>{b.cashed ? `+${b.win.toFixed(2)}` : localPhase === 'crashed' ? 'lost' : '—'}</div>
          </div>
        )), [listBets, localPhase, myId]);
  const autoHit = myBet && !myBet.cashed && myBet.auto && localPhase === 'running' && mult >= myBet.auto;
  const cashedAt = myBet?.cashed || (autoHit ? myBet.auto : 0);
  const autoSounded = useRef(0);
  useEffect(() => { if (autoHit && round && autoSounded.current !== round.id) { autoSounded.current = round.id; sfx.coin(); haptic('success'); } }, [autoHit]);

  const placeBet = async () => {
    setErr(''); setBusy(true);
    try { const j = await crashApi('bet', { amount: Number(amount), auto: Number(auto) || 0 }); ctx.setBalance(j.balance); sfx.click(); haptic('medium'); apply(await crashApi('state')); }
    catch (e: any) { setErr(e.message); haptic('error'); } finally { setBusy(false); }
  };
  const cashOut = async () => {
    setErr(''); setBusy(true);
    try { const j = await crashApi('cashout'); ctx.setBalance(j.balance); setWin({ mult: j.mult, win: j.win }); sfx.coin(); haptic('success'); setTimeout(() => setWin(null), 2500); apply(await crashApi('state')); }
    catch (e: any) { setErr(e.message); haptic('error'); } finally { setBusy(false); }
  };

  const secs = round && localPhase === 'betting' ? Math.max(0, (round.betEnd - serverNow()) / 1000) : 0;
  const bigColor = localPhase === 'crashed' ? '#ff5b5b' : cashedAt ? '#3ddc84' : '#fff';
  let btn: React.ReactNode;
  if (localPhase === 'betting' && !myBet) btn = <BigBtn disabled={busy} onClick={placeBet}>Bet {amount || 0}<TI s={16} /></BigBtn>;
  else if (localPhase === 'betting' && myBet) btn = <div className="w-full h-[54px] rounded-[16px] bg-[#1a2230] border border-[#2481cc]/40 text-[#8fc4ff] text-[15px] font-bold flex items-center justify-center">Bet placed · {myBet.amount}<TI s={13} />{myBet.auto ? ` · auto ${fmtX(myBet.auto)}` : ''}</div>;
  else if (localPhase === 'running' && myBet && !cashedAt) btn = <BigBtn disabled={busy} onClick={cashOut} color="#3ddc84" text="#06210f">Cash out {(myBet.amount * mult).toFixed(2)}<TI s={16} /></BigBtn>;
  else if (myBet && cashedAt) btn = <div className="w-full h-[54px] rounded-[16px] bg-[#3ddc84]/15 border border-[#3ddc84]/40 text-[#3ddc84] text-[15px] font-extrabold flex items-center justify-center">Won {(myBet.amount * cashedAt).toFixed(2)}<TI s={13} /> at {fmtX(cashedAt)}</div>;
  else if (localPhase === 'crashed' && myBet) btn = <div className="w-full h-[54px] rounded-[16px] bg-[#ff5b5b]/12 border border-[#ff5b5b]/40 text-[#ff8a8a] text-[15px] font-extrabold flex items-center justify-center">Lost {myBet.amount}<TI s={13} /></div>;
  else btn = <div className="w-full h-[54px] rounded-[16px] bg-[#1a2230] text-[#8794a8] text-[15px] font-bold flex items-center justify-center">Wait for the next round…</div>;

  return (
    <GameShell ctx={ctx} title="Crash">
      <div className="mt-2 flex gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
        {hist.map(h => <button key={h.id} onClick={() => setFair(true)} className="shrink-0 h-[28px] px-2.5 rounded-full bg-[#1a2230] text-[12.5px] font-extrabold tabular-nums border-0" style={{ color: crashColor(h.crash) }}>{fmtX(h.crash)}</button>)}
      </div>
      <div ref={boxRef} className="mt-2 relative h-[265px] rounded-[22px] overflow-hidden border border-white/10" style={{ background: 'radial-gradient(circle at 30% 20%,#23305a 0%,#121820 70%)' }}>
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          {localPhase === 'betting' ? (<>
            <div className="text-[14px] font-bold text-[#8794a8]">Next round in</div>
            <div ref={secsEl} className="text-[46px] font-black tabular-nums text-white">{secs.toFixed(1)}s</div>
            <div className="mt-1 w-[160px] h-[6px] rounded-full bg-white/10 overflow-hidden"><div ref={barEl} className="h-full bg-[#2481cc]" style={{ width: `${Math.min(100, (secs / 7) * 100)}%` }}></div></div>
          </>) : localPhase === 'loading' ? <div className="text-[15px] font-bold text-[#8794a8]">Loading…</div> : (<>
            <div className="text-[56px] font-black tabular-nums leading-none drop-shadow-[0_3px_12px_rgba(0,0,0,.5)]" style={{ color: bigColor }} ref={multEl}>{fmtX(mult)}</div>
            {localPhase === 'crashed' && <div className="mt-2 text-[15px] font-extrabold text-[#ff8a8a]">Crashed!</div>}
          </>)}
        </div>
        {win && <div className="mk-pop absolute left-1/2 -translate-x-1/2 top-3 px-4 py-2 rounded-full bg-[#3ddc84] text-[#06210f] text-[14px] font-extrabold">+{win.win.toFixed(2)}<TI s={13} /> · {fmtX(win.mult)}</div>}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <div className="text-[11.5px] font-bold text-[#8794a8] mb-1 flex items-center">Bet<TI s={11} /></div>
          <div className="flex gap-1">
            <input disabled={!!myBet && localPhase === 'betting'} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} className={fieldCls + ' !h-[40px] !px-2.5 min-w-0'} />
            {[['½', 0.5], ['2x', 2]].map(([l, k]: any) => <button key={l} disabled={!!myBet && localPhase === 'betting'} onClick={() => { sfx.click(); setAmount(String(Math.max(CRASH_MIN_BET, Math.round(Number(amount || 0) * k * 100) / 100))); }} className="mk-press shrink-0 w-[36px] h-[40px] rounded-[11px] bg-[#1a2230] text-[12.5px] font-extrabold text-[#c3cbd6] border-0 disabled:opacity-50">{l}</button>)}
          </div>
        </div>
        <div>
          <div className="text-[11.5px] font-bold text-[#8794a8] mb-1">Auto cash out (x)</div>
          <div className="flex gap-1">
            <input inputMode="decimal" placeholder="Off" value={auto} onChange={e => setAuto(e.target.value.replace(/[^0-9.]/g, ''))} className={fieldCls + ' !h-[40px] !px-2.5 min-w-0'} />
            {['2', '5'].map(v => <button key={v} onClick={() => { sfx.click(); setAuto(v); }} className="mk-press shrink-0 w-[36px] h-[40px] rounded-[11px] bg-[#1a2230] text-[12.5px] font-extrabold text-[#c3cbd6] border-0">{v}x</button>)}
          </div>
        </div>
      </div>
      <div className="mt-2.5 [&>*]:!h-[48px]">{btn}</div>
      <ErrLine err={err} />
      <div className="mt-3 flex items-center justify-between gap-2 whitespace-nowrap">
        <div className="min-w-0 flex items-center text-[13.5px] font-extrabold">Players <span className="ml-1 text-[#8794a8]">{allCount}</span>{allCount > 0 && <span className="ml-1.5 text-[11.5px] font-bold text-[#c3cbd6]">{allTotal}<TI s={11} /></span>}{online > 0 && <span className="ml-1.5 text-[11px] font-bold text-[#3ddc84]">● {online}</span>}</div>
        <button onClick={() => setFair(true)} className="mk-press shrink-0 h-[26px] px-2 rounded-full bg-[#1a2230] text-[11px] font-bold text-[#8fc4ff] border-0 inline-flex items-center gap-1 whitespace-nowrap"><FairIcon size={13} /> Provably fair</button>
      </div>
      <div className="mt-2 rounded-[16px] bg-[#1a2230] overflow-hidden">
        {allCount === 0 && <div className="py-6 text-center text-[13px] text-[#8794a8]">No bets yet this round</div>}
        {playerRows}
        {allCount > listBets.length && <div className="py-2.5 text-center text-[12px] font-bold text-[#8794a8]">+{allCount - listBets.length} more players</div>}
      </div>
      {fair && createPortal(
        <div className="fixed inset-0 z-[70] bg-black/60 flex items-end justify-center mk-fade" onClick={() => setFair(false)}>
          <div className="mk-sheet-in w-full max-w-md bg-[#121820] rounded-t-[26px] border-t border-white/10 px-4 pt-4 pb-8 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="mx-auto w-10 h-1.5 rounded-full bg-white/20 mb-3"></div>
            <div className="text-[18px] font-extrabold mb-1 flex items-center gap-1.5"><FairIcon size={20} /> Provably fair</div>
            <div className="text-[13px] leading-[19px] text-[#8794a8]">Each round's crash point is made on the Portals server from a secret random key before betting opens. You see the key's fingerprint (SHA-256) during the round and the key itself after the crash, so you can check nothing changed.</div>
            {round && <div className="mt-3 rounded-[12px] bg-[#1a2230] px-3 py-2.5"><div className="text-[11px] font-bold text-[#8794a8]">Current round #{round.id} fingerprint</div><div className="text-[11px] font-mono break-all text-[#c3cbd6]">{round.hash}</div></div>}
            <div className="mt-3 space-y-2">
              {hist.slice(0, 10).map(h => (
                <div key={h.id} className="rounded-[12px] bg-[#1a2230] px-3 py-2.5">
                  <div className="flex justify-between text-[13px] font-extrabold"><span>#{h.id}</span><span style={{ color: crashColor(h.crash) }}>{fmtX(h.crash)}</span></div>
                  <div className="mt-1 text-[10.5px] font-mono break-all text-[#8794a8]">key: {h.seed}</div>
                </div>
              ))}
            </div>
          </div>
        </div>, document.body)}
    </GameShell>
  );
}

// ================= Coinflip =================
function CoinflipGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [side, setSide] = useState<'heads' | 'tails'>('heads');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null);
  const [rot, setRot] = useState(0);
  const play = async () => {
    setErr(''); setRes(null); setBusy(true);
    try {
      const j = await gamesApi('play', { game: 'coinflip', amount: Number(amount), side });
      sfx.flip(); const target = j.side === 'heads' ? 0 : 180; const base = Math.ceil(rot / 360) * 360 + 360 * 5;
      setRot(base + target);
      setTimeout(() => { finish(ctx, j, setRes); setBusy(false); }, 1700);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  const Face = ({ back }: { back?: boolean }) => (
    <div className="absolute inset-0 rounded-full flex items-center justify-center" style={{ backfaceVisibility: 'hidden', transform: back ? 'rotateY(180deg)' : undefined, background: back ? 'radial-gradient(circle at 35% 30%,#d6e4ff,#5b7fd6)' : 'radial-gradient(circle at 35% 30%,#ffe08a,#e0a526)', boxShadow: 'inset 0 0 0 8px rgba(255,255,255,.25), 0 10px 30px rgba(0,0,0,.4)' }}>
      {back ? <span className="text-[28px] font-black text-white">Portals</span> : <TonIcon size={84} />}
    </div>
  );
  return <GameShell ctx={ctx} title="Coinflip">
    <div className="mt-6 flex justify-center" style={{ perspective: 800 }}>
      <div className="relative w-[170px] h-[170px]" style={{ transformStyle: 'preserve-3d', transform: `rotateY(${rot}deg)`, transition: 'transform 1.6s cubic-bezier(.2,.8,.2,1)' }}><Face /><Face back /></div>
    </div>
    <div className="mt-6 grid grid-cols-2 gap-2">
      {(['heads', 'tails'] as const).map(s => <button key={s} disabled={busy} onClick={() => { sfx.click(); setSide(s); }} className={`mk-press h-[48px] rounded-[14px] text-[15px] font-extrabold border-2 ${side === s ? 'border-[#2481cc] bg-[#1a2230] text-white' : 'border-transparent bg-[#1a2230] text-[#8794a8]'}`}>{s === 'heads' ? <TonIcon size={15} /> : 'Portals'} · 1.94x</button>)}
    </div>
    <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
    <div className="mt-3"><BigBtn disabled={busy} onClick={play}>{busy ? 'Flipping…' : <>Flip for {amount || 0}<TI s={16} /></>}</BigBtn></div>
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Trading =================
function TradingGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null);
  const [path, setPath] = useState<number[]>([100]); const [shown, setShown] = useState(1);
  const play = async (dir: 'up' | 'down') => {
    setErr(''); setRes(null); setBusy(true);
    try {
      const j = await gamesApi('play', { game: 'trading', amount: Number(amount), dir });
      setPath(j.candle.path); setShown(1);
      let i = 1; const iv = setInterval(() => { i++; setShown(i); sfx.tick(); if (i >= j.candle.path.length) { clearInterval(iv); finish(ctx, j, setRes); setBusy(false); } }, 160);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  const pts = path.slice(0, shown); const min = Math.min(94, ...path), max = Math.max(106, ...path);
  const X = (i: number) => 10 + (i / Math.max(12, path.length - 1)) * 300; const Y = (v: number) => 190 - ((v - min) / (max - min)) * 170;
  const last = pts[pts.length - 1]; const up = last >= 100;
  return <GameShell ctx={ctx} title="Trading">
    <div className="mt-3 rounded-[22px] overflow-hidden border border-white/10 bg-[#0d1f18]">
      <svg viewBox="0 0 320 200" className="w-full h-[220px]">
        {[40, 80, 120, 160].map(y => <line key={y} x1="0" x2="320" y1={y} y2={y} stroke="#fff" opacity=".06" />)}
        <line x1="0" x2="320" y1={Y(100)} y2={Y(100)} stroke="#fff" strokeDasharray="4 4" opacity=".35" />
        <polyline points={pts.map((v, i) => `${X(i)},${Y(v)}`).join(' ')} fill="none" stroke={up ? '#3ddc84' : '#ff5b5b'} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={X(pts.length - 1)} cy={Y(last)} r="6" fill={up ? '#3ddc84' : '#ff5b5b'} />
      </svg>
    </div>
    <div className="mt-2 text-center text-[13px] font-bold text-[#8794a8]">Will the price close above or below the start?</div>
    <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
    <div className="mt-3 grid grid-cols-2 gap-2">
      <BigBtn disabled={busy} onClick={() => play('up')} color="#3ddc84" text="#06210f">▲ Up · 1.94x</BigBtn>
      <BigBtn disabled={busy} onClick={() => play('down')} color="#ff5b5b">▼ Down · 1.94x</BigBtn>
    </div>
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Wheel =================
function WheelGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null);
  const [rot, setRot] = useState(0); const n = WHEEL_SEGS.length; const seg = 360 / n;
  const colorOf = (m: number) => m === 0 ? '#2a3346' : m < 1.5 ? '#3d8bff' : m < 2 ? '#3ddc84' : m < 3 ? '#ffd23f' : m < 4 ? '#ff8a3d' : '#ff5b8a';
  const play = async () => {
    setErr(''); setRes(null); setBusy(true);
    try {
      const j = await gamesApi('play', { game: 'wheel', amount: Number(amount) });
      const target = 360 - (j.index * seg + seg / 2); const base = Math.ceil(rot / 360) * 360 + 360 * 6;
      setRot(base + target);
      let k = 0; const iv = setInterval(() => { k++; sfx.spin(); if (k > 30) clearInterval(iv); }, 60 + k * 3);
      setTimeout(() => { finish(ctx, j, setRes); setBusy(false); }, 4200);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return <GameShell ctx={ctx} title="Wheel">
    <div className="mt-4 relative mx-auto w-[280px] h-[280px]">
      <svg viewBox="-110 -110 220 220" className="w-full h-full" style={{ transform: `rotate(${rot}deg)`, transition: 'transform 4s cubic-bezier(.15,.85,.2,1)' }}>
        {WHEEL_SEGS.map((m, i) => { const a1 = (i * seg - 90) * Math.PI / 180, a2 = ((i + 1) * seg - 90) * Math.PI / 180, am = (a1 + a2) / 2;
          return <g key={i}><path d={`M0 0 L${100 * Math.cos(a1)} ${100 * Math.sin(a1)} A100 100 0 0 1 ${100 * Math.cos(a2)} ${100 * Math.sin(a2)} Z`} fill={colorOf(m)} stroke="#121820" strokeWidth="1.5" />
            <text x={72 * Math.cos(am)} y={72 * Math.sin(am)} fontSize="9" fontWeight="900" fill="#fff" textAnchor="middle" dominantBaseline="middle" transform={`rotate(${i * seg + seg / 2} ${72 * Math.cos(am)} ${72 * Math.sin(am)})`}>{m ? m + 'x' : '0'}</text></g>; })}
        <circle r="100" fill="none" stroke="#fff" strokeWidth="4" /><circle r="16" fill="#121820" stroke="#fff" strokeWidth="3" />
      </svg>
      <div className="absolute left-1/2 -translate-x-1/2 -top-1 w-0 h-0" style={{ borderLeft: '12px solid transparent', borderRight: '12px solid transparent', borderTop: '22px solid #fff', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,.5))' }}></div>
    </div>
    <div className="mt-4"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
    <div className="mt-3"><BigBtn disabled={busy} onClick={play}>{busy ? 'Spinning…' : <>Spin for {amount || 0}<TI s={16} /></>}</BigBtn></div>
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Blocks =================
function BlocksGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null);
  const [boxes, setBoxes] = useState<number[] | null>(null); const [pick, setPick] = useState(-1);
  const play = async (i: number) => {
    if (busy) return; setErr(''); setRes(null); setBoxes(null); setPick(i); setBusy(true); sfx.click();
    try { const j = await gamesApi('play', { game: 'blocks', amount: Number(amount), pick: i }); setTimeout(() => { setBoxes(j.boxes); finish(ctx, j, setRes); setBusy(false); }, 500); }
    catch (e: any) { setErr(e.message); setBusy(false); setPick(-1); }
  };
  const cols = ['#ff8a3d', '#b06bff', '#3ddc84'];
  return <GameShell ctx={ctx} title="Blocks">
    <div className="mt-6 text-center text-[13px] font-bold text-[#8794a8]">Pick a box: one has 2.4x, one 0.5x, one is empty</div>
    <div className="mt-4 grid grid-cols-3 gap-3">
      {[0, 1, 2].map(i => { const open = boxes !== null; const m = open ? boxes![i] : null;
        return <button key={i} onClick={() => play(i)} disabled={busy} className={`mk-press aspect-square rounded-[20px] border-[3px] flex flex-col items-center justify-center text-white font-black ${pick === i ? 'border-white' : 'border-transparent'} ${busy && pick === i && !open ? 'animate-pulse' : ''}`}
          style={{ background: open ? (m! >= 2 ? '#3ddc84' : m! > 0 ? '#3d8bff' : '#2a3346') : cols[i], transition: 'background .3s' }}>
          <span className="text-[34px]">{open ? (m! >= 2 ? '💎' : m! > 0 ? '🪙' : '💨') : '?'}</span>
          {open && <span className="text-[15px]">{m}x</span>}
        </button>; })}
    </div>
    <div className="mt-5"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Escape (plinko) =================
function EscapeGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null);
  const [ball, setBall] = useState<{ x: number; y: number } | null>(null); const [bucket, setBucket] = useState(-1);
  const ROWS = 10, W = 320, gap = 27, top = 24;
  const pegX = (r: number, c: number) => W / 2 + (c - r / 2) * gap; const pegY = (r: number) => top + r * 24;
  const play = async () => {
    setErr(''); setRes(null); setBucket(-1); setBusy(true);
    try {
      const j = await gamesApi('play', { game: 'escape', amount: Number(amount) });
      let r = 0, c = 0; setBall({ x: W / 2, y: 6 });
      const step = () => {
        if (r === ROWS) { setBucket(j.bucket); setBall({ x: pegX(ROWS, c), y: pegY(ROWS) + 4 }); finish(ctx, j, setRes); setBusy(false); return; }
        c += j.path[r]; r++; setBall({ x: pegX(r, c) , y: pegY(r) - 10 }); sfx.tick(); setTimeout(step, 150);
      };
      setTimeout(step, 150);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return <GameShell ctx={ctx} title="Escape">
    <div className="mt-3 rounded-[22px] overflow-hidden border border-white/10" style={{ background: 'radial-gradient(circle at 50% 0%,#3b1d8a,#120a3d)' }}>
      <svg viewBox={`0 0 ${W} 300`} className="w-full">
        {Array.from({ length: ROWS }).map((_, r) => Array.from({ length: r + 1 }).map((__, c) => <circle key={`${r}-${c}`} cx={pegX(r, c) } cy={pegY(r) + 4} r="3.5" fill="#fff" opacity=".7" />))}
        {PLINKO_MULTS.map((m, i) => <g key={i}><rect x={pegX(ROWS, i) - 13} y={pegY(ROWS) + 2} width="26" height="20" rx="5" fill={m >= 5 ? '#ff5b5b' : m >= 1.4 ? '#ffd23f' : '#3ddc84'} opacity={bucket === i ? 1 : 0.75} stroke={bucket === i ? '#fff' : 'none'} strokeWidth="2" />
          <text x={pegX(ROWS, i)} y={pegY(ROWS) + 15} fontSize="8.5" fontWeight="900" textAnchor="middle" fill="#1a1030">{m}</text></g>)}
        {ball && <circle cx={ball.x} cy={ball.y} r="8" fill="#ff5bd8" stroke="#fff" strokeWidth="2" style={{ transition: 'cx .15s ease-in, cy .15s ease-in' }} />}
      </svg>
    </div>
    <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
    <div className="mt-3"><BigBtn disabled={busy} onClick={play}>{busy ? 'Dropping…' : <>Drop for {amount || 0}<TI s={16} /></>}</BigBtn></div>
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ---- shared hook for step games (mines / ladder / snakes) ----
function useStepGame(ctx: GameCtx, game: string) {
  const [sess, setSess] = useState<any>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null); const [end, setEnd] = useState<any>(null);
  useEffect(() => { gamesApi('session', { game }).then(j => { setSess(j.session); ctx.setBalance(j.balance); }).catch(() => {}); }, []);
  const call = async (action: string, extra: any = {}) => {
    setErr(''); setBusy(true);
    try {
      const j = await gamesApi(action, { game, ...extra });
      if (action === 'start') { setRes(null); setEnd(null); }
      if (j.done) { setSess(null); setEnd(j); finish(ctx, j, setRes); }
      else { if (j.session) setSess(j.session); if (typeof j.balance === 'number') ctx.setBalance(j.balance); }
      return j;
    } catch (e: any) { setErr(e.message); haptic('error'); return null; } finally { setBusy(false); }
  };
  return { sess, busy, err, res, end, call, setEnd };
}

// ================= Mines =================
function MinesGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [mines, setMines] = useState(3);
  const { sess, busy, err, res, end, call } = useStepGame(ctx, 'mines');
  const opened: number[] = sess?.opened || end?.opened || [];
  const bombs: number[] = end?.reveal || [];
  const tap = async (i: number) => { if (!sess || busy || opened.includes(i)) return; const j = await call('move', { tile: i }); if (j && !j.done) { sfx.coin(); haptic('light'); } if (j?.done && !j.won) sfx.boom(); };
  return <GameShell ctx={ctx} title="Mines">
    {sess && <div className="mt-3 flex justify-between text-[13px] font-bold"><span className="text-[#8794a8]">Now <b className="text-[#3ddc84]">{fmtX(sess.mult)}</b></span><span className="text-[#8794a8]">Next <b className="text-white">{fmtX(sess.next)}</b></span></div>}
    <div className="mt-3 grid grid-cols-5 gap-2 p-2.5 rounded-[20px] bg-[#1a2230]">
      {Array.from({ length: 25 }).map((_, i) => { const isOpen = opened.includes(i), isBomb = bombs.includes(i), hit = end?.hit === i;
        return <button key={i} onClick={() => tap(i)} className="mk-press aspect-square rounded-[12px] border-0 flex items-center justify-center text-[24px]"
          style={{ background: hit ? '#ff4d6d' : isOpen ? '#3ddc84' : isBomb ? '#3a2030' : sess ? '#2a3a5c' : '#232c3d', transition: 'background .2s' }}>
          {isOpen ? '💎' : isBomb ? '💣' : ''}</button>; })}
    </div>
    {!sess ? (<>
      <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
      <div className="mt-2.5 text-[12px] font-bold text-[#8794a8] mb-1">Mines</div>
      <div className="flex gap-1.5">{[1, 3, 5, 10, 24].map(m => <button key={m} onClick={() => { sfx.click(); setMines(m); }} className={`mk-press flex-1 h-[40px] rounded-[12px] text-[14px] font-extrabold border-2 ${mines === m ? 'border-[#2481cc] bg-[#1a2230] text-white' : 'border-transparent bg-[#1a2230] text-[#8794a8]'}`}>{m}</button>)}</div>
      <div className="mt-3"><BigBtn disabled={busy} onClick={() => call('start', { amount: Number(amount), mines })}>Start · {amount || 0}<TI s={16} /></BigBtn></div>
    </>) : (
      <div className="mt-3"><BigBtn disabled={busy || !sess.opened.length} onClick={() => call('cashout')} color="#3ddc84" text="#06210f">{sess.opened.length ? <>Cash out {(sess.amount * sess.mult).toFixed(2)}<TI s={16} /></> : 'Open a tile'}</BigBtn></div>
    )}
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Ladder =================
function LadderGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1');
  const { sess, busy, err, res, end, call } = useStepGame(ctx, 'ladder');
  const ROWS = 8; const row = sess?.row ?? (end ? (end.picks?.length ?? 0) : -1);
  const picks: number[] = sess?.picks || end?.picks || []; const bad: number[] = end?.reveal || [];
  const mult = (k: number) => Math.floor(0.97 * Math.pow(1.5, k) * 100) / 100;
  const tap = async (r: number, c: number) => { if (!sess || busy || r !== sess.row) return; const j = await call('move', { col: c }); if (j && !j.done) { sfx.coin(); haptic('light'); } };
  return <GameShell ctx={ctx} title="Ladder">
    <div className="mt-3 flex flex-col-reverse gap-1.5 p-2.5 rounded-[20px] bg-[#1a1440]">
      {Array.from({ length: ROWS }).map((_, r) => (
        <div key={r} className="flex items-center gap-1.5">
          <div className="w-[52px] text-[12px] font-extrabold tabular-nums text-[#8f86d6]">{fmtX(mult(r + 1))}</div>
          {[0, 1, 2].map(c => { const picked = picks[r] === c, isBad = bad.length && bad[r] === c, hit = end && !end.won && end.row === r && end.col === c, active = sess && r === sess.row;
            return <button key={c} onClick={() => tap(r, c)} className="mk-press flex-1 h-[38px] rounded-[10px] border-0 text-[18px] text-white font-black"
              style={{ background: hit ? '#ff4d6d' : picked ? '#3ddc84' : isBad ? '#4a2440' : active ? '#4a3bb8' : '#2a2370', boxShadow: active ? '0 0 0 2px #8f86ff inset' : undefined }}>
              {hit || isBad ? '✕' : picked ? '✓' : ''}</button>; })}
        </div>))}
    </div>
    {!sess ? (<>
      <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
      <div className="mt-3"><BigBtn disabled={busy} onClick={() => call('start', { amount: Number(amount) })}>Start · {amount || 0}<TI s={16} /></BigBtn></div>
    </>) : (
      <div className="mt-3"><BigBtn disabled={busy || !sess.row} onClick={() => call('cashout')} color="#3ddc84" text="#06210f">{sess.row ? <>Cash out {(sess.amount * sess.mult).toFixed(2)}<TI s={16} /></> : 'Pick a tile in the bottom row'}</BigBtn></div>
    )}
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Snakes (dice) =================
function SnakesGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [die, setDie] = useState(6); const [rolling, setRolling] = useState(false);
  const { sess, busy, err, res, end, call } = useStepGame(ctx, 'snakes');
  const steps = sess?.steps ?? (end ? (end.rolls?.length || 1) - 1 : 0);
  const roll = async () => {
    setRolling(true); sfx.dice();
    const iv = setInterval(() => setDie(1 + Math.floor(Math.random() * 6)), 70);
    const j = await call('move');
    setTimeout(() => { clearInterval(iv); setRolling(false); if (j) { setDie(j.die); if (!j.done) { sfx.coin(); haptic('light'); } } }, 600);
  };
  const pips: Record<number, number[][]> = { 1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[28, 28], [50, 50], [72, 72]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]], 5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]], 6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]] };
  return <GameShell ctx={ctx} title="Snakes">
    <div className="mt-3 rounded-[22px] p-3 bg-[#0f3d29]">
      <div className="grid grid-cols-6 gap-1.5">
        {Array.from({ length: 18 }).map((_, i) => <div key={i} className="aspect-square rounded-[9px] flex items-center justify-center text-[16px]" style={{ background: i < steps ? '#3ddc84' : '#185c3c' }}>
          {end && !end.won && i === steps ? '🐍' : i === steps - 1 && sess ? '🟢' : ''}</div>)}
      </div>
      <div className="mt-4 flex justify-center">
        <svg viewBox="0 0 100 100" className={`w-[96px] h-[96px] ${rolling ? 'animate-spin' : ''}`} style={{ animationDuration: '.5s' }}>
          <rect x="4" y="4" width="92" height="92" rx="18" fill={end && !end.won ? '#ff4d6d' : '#fff'} />
          {pips[die].map(([x, y], k) => <circle key={k} cx={x} cy={y} r="8" fill={end && !end.won ? '#fff' : '#1b1b1b'} />)}
        </svg>
      </div>
      <div className="mt-2 text-center text-[12.5px] font-bold text-[#9fd8b8]">Roll 2–6 to climb, a 1 is a snake bite 🐍</div>
    </div>
    {sess && <div className="mt-3 flex justify-between text-[13px] font-bold"><span className="text-[#8794a8]">Now <b className="text-[#3ddc84]">{fmtX(sess.mult)}</b></span><span className="text-[#8794a8]">Next <b className="text-white">{fmtX(sess.next)}</b></span></div>}
    {!sess ? (<>
      <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
      <div className="mt-3"><BigBtn disabled={busy} onClick={() => call('start', { amount: Number(amount) })}>Start · {amount || 0}<TI s={16} /></BigBtn></div>
    </>) : (
      <div className="mt-3 grid grid-cols-2 gap-2">
        <BigBtn disabled={busy || rolling} onClick={roll}>🎲 Roll</BigBtn>
        <BigBtn disabled={busy || rolling || !sess.steps} onClick={() => call('cashout')} color="#3ddc84" text="#06210f">{sess.steps ? `Take ${(sess.amount * sess.mult).toFixed(2)}` : 'Roll first'}</BigBtn>
      </div>
    )}
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Arena / Race (PvP pot) =================
function PotGame({ ctx, room }: { ctx: GameCtx; room: 'arena' | 'race' }) {
  const [round, setRound] = useState<any>(null); const [hist, setHist] = useState<any[]>([]);
  const [amount, setAmount] = useState('1'); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [, force] = useState(0); const offset = useRef(0); const ref = useRef<any>(null); const doneSeen = useRef(0);
  const myId = ctx.me?.id;
  const apply = (j: any) => {
    if (j.round) { offset.current = j.round.now - Date.now(); ref.current = j.round; setRound(j.round);
      if (j.round.phase === 'done' && doneSeen.current !== j.round.id) { doneSeen.current = j.round.id; setTimeout(() => { if (j.round.winner === myId) { sfx.win(); haptic('success'); } else if (j.round.players.some((p: any) => p.uid === myId)) sfx.lose(); }, room === 'arena' ? 4600 : 5200); } }
    if (j.hist) setHist(j.hist); if (typeof j.balance === 'number') ctx.setBalance(j.balance);
  };
  useEffect(() => {
    let alive = true, t: any;
    const load = async (first = false) => {
      let wait = 3000;
      try {
        const prev = ref.current;
        const j = await gamesApi('potState', { game: room, withHist: first || (prev && prev.phase === 'done'), withBal: first || (prev && prev.phase === 'done') });
        if (!alive) return; apply(j); setErr('');
        const r = j.round, now = r.now;
        wait = r.phase === 'waiting' ? 3000 : r.phase === 'open' ? Math.max(300, Math.min(2000, r.endAt - now + 150)) : Math.max(500, r.nextAt - now + 200);
      } catch (e: any) { if (alive) setErr(e.message); }
      if (alive) t = setTimeout(() => load(), wait);
    };
    load(true);
    const tk = setInterval(() => force(x => x + 1), 250);
    return () => { alive = false; clearTimeout(t); clearInterval(tk); };
  }, []);
  const join = async () => {
    setErr(''); setBusy(true);
    try { const j = await gamesApi('potJoin', { game: room, amount: Number(amount) }); apply(j); sfx.coin(); haptic('medium'); }
    catch (e: any) { setErr(e.message); haptic('error'); } finally { setBusy(false); }
  };
  const players: any[] = round?.players || []; const total = round?.total || 0;
  const color = (i: number) => PLAYER_COLORS[i % PLAYER_COLORS.length];
  const left = round?.phase === 'open' ? Math.max(0, (round.endAt - (Date.now() + offset.current)) / 1000) : 0;
  const mine = players.find(p => p.uid === myId);
  const winnerIdx = round?.phase === 'done' ? players.findIndex(p => p.uid === round.winner) : -1;
  const spinDeg = round?.phase === 'done' ? 360 * 6 + (360 - (round.ticket / total) * 360) : 0;

  const header = round?.phase === 'done'
    ? <div className="text-[15px] font-extrabold text-[#ffd23f]">{winnerIdx >= 0 ? <>{players[winnerIdx].uid === myId ? 'You' : players[winnerIdx].name} won {round.prize}<TI s={14} /></> : ''}</div>
    : round?.phase === 'open' ? <div className="text-[15px] font-extrabold text-white">Starts in <span className="tabular-nums">{left.toFixed(0)}s</span></div>
    : <div className="text-[14px] font-bold text-[#8794a8]">Waiting for players — the timer starts with the first bet</div>;

  let a = 0;
  return <GameShell ctx={ctx} title={room === 'arena' ? 'Arena' : 'Race'}>
    <div className="mt-3 rounded-[22px] p-3 border border-white/10" style={{ background: room === 'arena' ? 'radial-gradient(circle at 50% 30%,#1f5cff,#0d1c4a)' : 'radial-gradient(circle at 50% 30%,#6b2bd9,#1d0c3d)' }}>
      <div className="text-center mb-2">{header}</div>
      {room === 'arena' ? (
        <div className="relative mx-auto w-[230px] h-[230px]">
          <svg viewBox="-110 -110 220 220" className="w-full h-full" style={{ transform: `rotate(${round?.phase === 'done' ? spinDeg : 0}deg)`, transition: round?.phase === 'done' ? 'transform 4.5s cubic-bezier(.15,.85,.2,1)' : 'none' }}>
            {players.length === 0 && <circle r="100" fill="#ffffff14" />}
            {players.length === 1 && <circle r="100" fill={color(0)} />}
            {players.length > 1 && players.map((p, i) => { const s = (p.amount / total) * 360, a1 = (a - 90) * Math.PI / 180, a2 = (a + s - 90) * Math.PI / 180; a += s;
              return <path key={p.uid} d={`M0 0 L${100 * Math.cos(a1)} ${100 * Math.sin(a1)} A100 100 0 ${s > 180 ? 1 : 0} 1 ${100 * Math.cos(a2)} ${100 * Math.sin(a2)} Z`} fill={color(i)} stroke="#0d1c4a" strokeWidth="2" />; })}
            <circle r="54" fill="#0d1c4a" />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <div className="text-[12px] font-bold text-[#8fb4ff]">Pot</div>
            <div className="text-[24px] font-black tabular-nums">{fmtTon(total)}</div>
            <TonIcon size={14} />
          </div>
          <div className="absolute left-1/2 -translate-x-1/2 -top-1 w-0 h-0" style={{ borderLeft: '11px solid transparent', borderRight: '11px solid transparent', borderTop: '20px solid #fff' }}></div>
        </div>
      ) : (
        <div className="space-y-2 py-1">
          {players.length === 0 && <div className="py-10 text-center text-[13px] text-[#b8a6e6]">No racers yet</div>}
          {players.map((p, i) => {
            const done = round?.phase === 'done'; const isW = p.uid === round?.winner;
            const seedish = ((p.uid * 9301 + round.id * 49297) % 233280) / 233280; const pos = done ? (isW ? 100 : 62 + seedish * 30) : 0;
            return <div key={p.uid} className="relative h-[40px] rounded-full bg-white/8 overflow-hidden" style={{ background: 'rgba(255,255,255,.07)' }}>
              <div className="absolute right-0 top-0 bottom-0 w-[8px]" style={{ background: 'repeating-linear-gradient(0deg,#fff 0 6px,#111 6px 12px)' }}></div>
              <div className="absolute top-1/2 -translate-y-1/2 flex items-center gap-1.5" style={{ left: `calc(${pos}% * 0.86)`, transition: done ? `left ${isW ? 4.8 : 5.2}s cubic-bezier(.35,.1,.25,1)` : 'none' }}>
                <SafePic src={p.photo} className="w-[32px] h-[32px] rounded-full object-cover border-2" fallback={<div className="w-[32px] h-[32px] rounded-full flex items-center justify-center text-[13px] font-extrabold border-2 border-white" style={{ background: color(i) }}>{(p.name || 'P').charAt(0)}</div>} />
              </div>
              <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-extrabold text-white/70">{((p.amount / total) * 100).toFixed(0)}%</div>
            </div>;
          })}
        </div>
      )}
    </div>
    <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy || round?.phase === 'done'} label={mine ? <span className="inline-flex items-center">Add more (you have {mine.amount}<TI s={11} /> in)</span> : <span className="inline-flex items-center">Your bet<TI s={11} /></span>} /></div>
    <div className="mt-3"><BigBtn disabled={busy || round?.phase === 'done' || (round?.phase === 'open' && left < 2)} onClick={join}>{round?.phase === 'done' ? 'Next round soon…' : mine ? <>Add {amount || 0}<TI s={16} /></> : <>Join with {amount || 0}<TI s={16} /></>}</BigBtn></div>
    <ErrLine err={err} />
    <div className="mt-2 text-center text-[12px] text-[#8794a8]">Your chance = your share of the pot. Winner takes the pot minus 5%. Needs 2+ players, otherwise bets are refunded.</div>
    <div className="mt-4 text-[15px] font-extrabold">Players <span className="text-[#8794a8]">{players.length}</span></div>
    <div className="mt-2 rounded-[16px] bg-[#1a2230] overflow-hidden">
      {players.length === 0 && <div className="py-6 text-center text-[13px] text-[#8794a8]">Be the first to join</div>}
      {players.map((p, i) => <div key={p.uid} className="flex items-center gap-2.5 px-3 py-2.5 border-b border-white/5 last:border-0">
        <span className="w-[10px] h-[10px] rounded-full shrink-0" style={{ background: color(i) }}></span>
        <SafePic src={p.photo} className="w-[30px] h-[30px] rounded-full object-cover" fallback={<div className="w-[30px] h-[30px] rounded-full bg-[#2481cc] flex items-center justify-center text-[13px] font-extrabold">{(p.name || 'P').charAt(0)}</div>} />
        <div className="flex-1 min-w-0 text-[14px] font-bold truncate">{p.uid === myId ? 'You' : p.name}{round?.phase === 'done' && p.uid === round.winner ? ' 👑' : ''}</div>
        <div className="text-[13px] font-bold tabular-nums text-[#c3cbd6]">{p.amount}<TI s={12} /></div>
        <div className="w-[44px] text-right text-[12px] font-extrabold text-[#8794a8]">{((p.amount / total) * 100).toFixed(0)}%</div>
      </div>)}
    </div>
    {hist.length > 0 && <>
      <div className="mt-4 text-[15px] font-extrabold">Last winners</div>
      <div className="mt-2 rounded-[16px] bg-[#1a2230] overflow-hidden">
        {hist.slice(0, 6).map(h => <div key={h.id} className="flex items-center justify-between px-3 py-2 border-b border-white/5 last:border-0 text-[13px]">
          <span className="font-bold truncate">#{h.id} {h.winner}</span><span className="font-extrabold text-[#ffd23f] tabular-nums">{h.prize}<TI s={12} /> · {(h.chance * 100).toFixed(0)}%</span></div>)}
      </div>
    </>}
    <FairNote />
  </GameShell>;
}
