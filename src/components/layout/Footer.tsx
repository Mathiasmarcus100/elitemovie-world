import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

const DEFAULT_PRICES = { daily: 1000, weekly: 7000, monthly: 30000 };

export const Footer: React.FC = () => {
  const [prices, setPrices] = useState(DEFAULT_PRICES);

  useEffect(() => {
    const load = () => {
      try {
        const cached = localStorage.getItem('ew_plan_prices');
        if (cached) setPrices({ ...DEFAULT_PRICES, ...JSON.parse(cached) });
      } catch { /* ignore */ }
      fetch('/api/free-plan', { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (json?.planPrices) setPrices({ ...DEFAULT_PRICES, ...json.planPrices });
        })
        .catch(() => { /* ignore */ });
    };
    load();
    window.addEventListener('ew-plan-settings-updated', load);
    return () => window.removeEventListener('ew-plan-settings-updated', load);
  }, []);
  return (
    <footer className="bg-[#010318] p-8 pb-24 text-gray-500 text-sm mt-auto border-t border-gray-900 print:hidden">
      <div className="w-[95%] lg:w-[88%] mx-auto grid sm:grid-cols-2 md:grid-cols-4 gap-6 gap-y-8">

        {/* Brand */}
        <div>
          <Link to="/" className="flex items-center gap-2 text-xl font-black text-white mb-3">
            <img
              src="/brand/logo-128.png"
              alt="EliteWatch UG logo"
              className="w-9 h-9 rounded-[10px] object-cover shrink-0"
              loading="lazy"
            />
            <span>
              ELITE<span className="text-green-500">WATCH</span>
              <span className="ml-2 text-[10px] font-bold tracking-widest px-1.5 py-0.5 rounded bg-green-500/20 text-green-400 border border-green-500/30 align-middle">
                UG
              </span>
            </span>
          </Link>
          <p className="text-xs text-gray-400 leading-relaxed mb-3">
            Katandika Butandisi — Twolekede Ekyatuleese | Ekiseera Kyoona Woona Wooli.
            Watch translated Movies & TV Shows online.
          </p>
          <p className="text-xs">{new Date().getFullYear()} &copy; EliteWatch UG. All Rights Reserved.</p>
        </div>

        {/* FAQ */}
        <article>
          <p className="text-white font-bold pb-4">QUICK LINKS</p>
          <ul className="flex flex-col gap-y-2.5 text-xs">
            {[
              { to: '/movies', label: 'Latest Movies' },
              { to: '/movies?type=series', label: 'TV Series' },
              { to: '/categories', label: 'All Genres' },
              { to: '/subscription', label: 'VIP Subscription' },
              { to: '/my-list', label: 'My Watchlist' },
              { to: '/history', label: 'Watch History' },
            ].map(item => (
              <li key={item.to} className="flex gap-x-1.5 items-center">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="size-3 text-green-500 shrink-0">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                </svg>
                <Link to={item.to} className="hover:text-green-400">{item.label}</Link>
              </li>
            ))}
          </ul>
        </article>

        {/* Contacts */}
        <article>
          <p className="text-white font-bold pb-4">CONTACT US</p>
          <ul className="flex flex-col gap-y-3 text-xs">
            <li className="flex items-start gap-x-2">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" className="size-4 shrink-0 mt-0.5">
                <path d="M2.5 3A1.5 1.5 0 0 0 1 4.5v.793c.026.009.051.02.076.032L7.674 8.51c.206.1.446.1.652 0l6.598-3.185A.755.755 0 0 1 15 5.293V4.5A1.5 1.5 0 0 0 13.5 3h-11Z" />
                <path d="M15 6.954 8.978 9.86a2.25 2.25 0 0 1-1.956 0L1 6.954V11.5A1.5 1.5 0 0 0 2.5 13h11a1.5 1.5 0 0 0 1.5-1.5V6.954Z" />
              </svg>
              <a href="mailto:info@elitewatch.ug" className="hover:text-green-400">info@elitewatch.ug</a>
            </li>
            <li className="flex items-start gap-x-2">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="size-4 shrink-0 mt-0.5 text-green-500">
                <path fillRule="evenodd" d="M2 3.5A1.5 1.5 0 0 1 3.5 2h1.148a1.5 1.5 0 0 1 1.465 1.175l.716 3.223a1.5 1.5 0 0 1-1.052 1.767l-.933.267c-.41.117-.643.555-.48.95a11.542 11.542 0 0 0 6.254 6.254c.395.163.833-.07.95-.48l.267-.933a1.5 1.5 0 0 1 1.767-1.052l3.223.716A1.5 1.5 0 0 1 18 15.352V16.5a1.5 1.5 0 0 1-1.5 1.5H15c-1.149 0-2.263-.15-3.326-.43A13.022 13.022 0 0 1 2.43 8.326 13.019 13.019 0 0 1 2 5V3.5Z" clipRule="evenodd" />
              </svg>
              <div>
                <a
                  href="https://wa.me/+256741793565"
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-green-400 text-green-300 font-semibold"
                >
                  WhatsApp: 0741793565
                </a>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Having problems? Chat with us on WhatsApp
                </p>
              </div>
            </li>
          </ul>
        </article>

        {/* Payment */}
        <article>
          <p className="text-white font-bold pb-4">VIP SUBSCRIPTION</p>
          <div className="text-xs space-y-3">
            <p className="text-green-400 font-bold">UGX (Uganda Shillings)</p>
            <div className="space-y-1.5 text-gray-400">
              <p>🗓 Daily — UGX {Number(prices.daily).toLocaleString()}</p>
              <p>📅 Weekly — UGX {Number(prices.weekly).toLocaleString()}</p>
              <p>📆 Monthly — UGX {Number(prices.monthly).toLocaleString()}</p>
            </div>
            <p className="text-[11px] text-gray-500 leading-relaxed">
              Pay securely using MTN Mobile Money or Airtel Money.
            </p>
            <Link
              to="/subscription"
              className="inline-block px-4 py-1.5 bg-green-600 hover:bg-green-500 text-white font-bold rounded text-[11px] transition-colors"
            >
              Subscribe Now →
            </Link>
          </div>
        </article>
      </div>
    </footer>
  );
};
