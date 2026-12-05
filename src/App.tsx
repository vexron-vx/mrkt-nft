import React, { useState, useEffect } from 'react';

interface Item {
  id: string;
  name: string;
  subtext: string;
  badge?: string;
  priceTon: number;
  timeLeft: string;
  isUrgent?: boolean;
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
      { id: 'g1', name: 'Spicy Lollipop #412', subtext: 'NFT Collectible', badge: 'Limited', priceTon: 95, timeLeft: 'Instant Sale' },
      { id: 'g2', name: 'Magic Potion #105', subtext: 'NFT Collectible', badge: 'Rare', priceTon: 120, timeLeft: '2 days left' },
      { id: 'g3', name: 'Starry Crown #088', subtext: 'NFT Collectible', badge: 'Mythic', priceTon: 340, timeLeft: '14 hours left', isUrgent: true },
      { id: 'g4', name: 'Golden Rose #777', subtext: 'NFT Collectible', badge: 'Legendary', priceTon: 890, timeLeft: '5 days left' }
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

export default function App() {
  const [activeTab, setActiveTab] = useState<'numbers' | 'gifts' | 'stars' | 'premium' | 'escrow'>('numbers');
  const [search, setSearch] = useState('');
  const [wallet, setWallet] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [filterAuction, setFilterAuction] = useState<'all' | 'auctions' | 'direct'>('all');
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [bidAmount, setBidAmount] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp) {
      const tg = (window as any).Telegram.WebApp;
      tg.ready();
      tg.expand();
      tg.headerColor = '#121820';
      tg.backgroundColor = '#121820';
    }
  }, []);

  const currentCategory = DATA[activeTab] || DATA.numbers;

  let items = currentCategory.items.filter(item => {
    if (search && !item.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  if (sortAsc) {
    items = [...items].sort((a, b) => a.priceTon - b.priceTon);
  } else {
    items = [...items].sort((a, b) => b.priceTon - a.priceTon);
  }

  return (
    <div 
      dir="ltr"
      className="min-h-screen flex flex-col bg-[#121820] text-white antialiased select-none pb-12 outline-none"
      style={{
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
      {/* Header */}
      <div data-kit-shell-part="header" className="sticky top-0 z-30 bg-[#121820] border-b border-[#1e293b] outline-none">
        <div className="flex items-center justify-between px-3.5 h-14">
          <div data-kit-slot="brand" className="flex items-center gap-2">
            <svg width="24" height="24" viewBox="0 0 24 24" className="shrink-0">
              <path d="M4 5h16L12 21z" fill="#2481cc"></path>
              <path d="M12 5v16M4 5l8 7 8-7" stroke="#fff" strokeWidth="1.5" fill="none" opacity=".8"></path>
            </svg>
            <span className="font-extrabold tracking-tight text-[18px]">MRKT NFT</span>
          </div>

          <button 
            onClick={() => setWallet(wallet ? null : 'UQBx...9aF1')}
            className="h-9 px-4 rounded-full bg-[#2481cc] hover:bg-[#1d6fa5] text-[13px] font-bold text-white transition-all active:scale-95 outline-none border-0"
          >
            {wallet ? wallet : 'Connect Wallet'}
          </button>
        </div>

        {/* Scrolling Tabs */}
        <div className="flex gap-5 px-3.5 overflow-x-auto whitespace-nowrap outline-none border-0 select-none">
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
                <span className="absolute left-0 right-0 bottom-0 h-[3px] rounded-t bg-[#3eb8f5]"></span>
              )}
            </button>
          ))}
        </div>
      </div>

      <main className="px-3.5 pt-5 pb-8">
        <h1 data-kit-slot="title" className="text-[22px] leading-[28px] font-extrabold tracking-tight text-center" style={{ textWrap: 'balance' }}>
          {currentCategory.title}
        </h1>
        
        <p data-kit-slot="subtitle" className="mt-1.5 text-[14px] leading-[20px] text-[#8794a8] text-center font-medium">
          {currentCategory.subtitle}
        </p>

        {/* Notice Badge */}
        <div className="mt-4 flex items-center gap-2.5 rounded-[12px] border border-[#1e293b] px-3.5 py-2.5 text-[13px] leading-[18px] text-[#8794a8]">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inset-0 rounded-full bg-emerald-400/40 scale-[2] animate-ping"></span>
            <span className="rounded-full h-2 w-2 bg-emerald-400"></span>
          </span>
          <span>{currentCategory.notice}</span>
        </div>

        {/* Live Search With Full SVG */}
        <div className="mt-3.5 flex items-center gap-2.5 h-11 px-3.5 rounded-[12px] bg-white/[0.05] border border-white/[0.06] focus-within:border-[#2481cc] transition-colors">
          <svg 
            width="18" 
            height="18" 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="#8794a8" 
            strokeWidth="2.2" 
            strokeLinecap="round" 
            strokeLinejoin="round" 
            className="shrink-0"
          >
            <circle cx="11" cy="11" r="8"></circle>
            <path d="M21 21l-4.35-4.35"></path>
          </svg>
          <input
            type="text"
            placeholder={currentCategory.placeholder}
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full bg-transparent text-sm text-white placeholder-[#8794a8] focus:outline-none font-medium"
          />
          {search && (
            <button onClick={() => setSearch('')} className="text-xs text-[#8794a8] hover:text-white px-1">
              ✕
            </button>
          )}
        </div>

        {/* Filters and Sorting Row */}
        <div className="mt-3.5 flex items-center justify-between gap-2 select-none">
          <div className="relative">
            <button
              onClick={() => setShowFilterMenu(!showFilterMenu)}
              className="h-9 px-3.5 rounded-[10px] bg-[#1a2230] text-[13px] font-bold text-white flex items-center gap-1.5 border border-[#1e293b] hover:bg-[#202b3d] transition-colors outline-none"
            >
              <span>{filterAuction === 'all' ? 'All' : filterAuction === 'auctions' ? 'Auctions' : 'Direct'}</span>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#8794a8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 9l6 6 6-6"/>
              </svg>
            </button>

            {showFilterMenu && (
              <div className="absolute left-0 top-11 z-20 w-36 bg-[#1a2230] border border-[#1e293b] rounded-xl overflow-hidden shadow-xl py-1 text-xs">
                <button onClick={() => { setFilterAuction('all'); setShowFilterMenu(false); }} className="w-full text-left px-3 py-2 text-white font-medium hover:bg-[#2481cc]/20">All Listings</button>
                <button onClick={() => { setFilterAuction('auctions'); setShowFilterMenu(false); }} className="w-full text-left px-3 py-2 text-white font-medium hover:bg-[#2481cc]/20">Auctions Only</button>
                <button onClick={() => { setFilterAuction('direct'); setShowFilterMenu(false); }} className="w-full text-left px-3 py-2 text-white font-medium hover:bg-[#2481cc]/20">Direct Sale</button>
              </div>
            )}
          </div>

          <button 
            onClick={() => setSortAsc(!sortAsc)}
            className="h-9 px-3.5 rounded-[10px] bg-[#1a2230] text-[13px] font-bold text-white flex items-center gap-1.5 border border-[#1e293b] hover:bg-[#202b3d] transition-colors outline-none"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
              <path d="M7 3v18M3 7l4-4 4 4M17 21V3M13 17l4 4 4-4"></path>
            </svg>
            <span>{sortAsc ? 'Price: Low' : 'Price: High'}</span>
          </button>
        </div>

        {/* Compact Table With Right Arrow & Whiter Headers */}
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
                onClick={() => setSelectedItem(item)}
                className={`flex items-center justify-between px-3.5 py-2.5 hover:bg-[#202b3d] active:bg-[#242f3d] transition-colors cursor-pointer select-none ${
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

                {/* Right Column: Price & Remaining Time + Chevron */}
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right flex flex-col items-end">
                    <div className="text-[14px] font-extrabold text-white flex items-center justify-end gap-1 leading-tight">
                      <span className="text-[12px]">💎</span>
                      <span className="tracking-tight">{item.priceTon.toLocaleString('en-US')} TON</span>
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

      </main>

      {/* Item Bid Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-[#1a2230] border-t sm:border border-[#1e293b] rounded-t-2xl sm:rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-extrabold tracking-wider text-[#8794a8]">Item Details</span>
              <button onClick={() => setSelectedItem(null)} className="w-7 h-7 rounded-full bg-[#121820] flex items-center justify-center text-[#8794a8] hover:text-white font-bold">✕</button>
            </div>

            <div className="text-center py-2 border-b border-[#1e293b]">
              <div className="text-xl font-black text-white">{selectedItem.name}</div>
              <div className="text-xs text-[#8794a8] mt-1 font-semibold">{selectedItem.subtext} • {selectedItem.timeLeft}</div>
            </div>

            <div className="bg-[#121820] p-3 rounded-xl border border-[#1e293b] flex items-center justify-between">
              <span className="text-xs text-[#8794a8] font-bold">Minimum Bid:</span>
              <span className="text-base font-black text-[#3eb8f5]">💎 {selectedItem.priceTon.toLocaleString('en-US')} TON</span>
            </div>

            <div>
              <label className="block text-xs text-[#8794a8] mb-1.5 font-bold">Your Offer (TON)</label>
              <input
                type="number"
                placeholder={selectedItem.priceTon.toString()}
                value={bidAmount}
                onChange={e => setBidAmount(e.target.value)}
                className="w-full bg-[#121820] border border-[#1e293b] rounded-xl py-2.5 px-3 text-sm font-bold text-white focus:outline-none focus:border-[#2481cc]"
              />
            </div>

            <button
              onClick={() => {
                alert(`Offer submitted for ${selectedItem.name}!`);
                setSelectedItem(null);
                setBidAmount('');
              }}
              className="w-full h-11 rounded-[10px] bg-[#2481cc] text-[14px] font-bold text-white hover:brightness-110 active:scale-98 transition-all border-0 outline-none"
            >
              Place Bid Now
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
