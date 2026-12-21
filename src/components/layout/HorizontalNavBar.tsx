import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Home,
  Film,
  Tv,
  Bookmark,
  History,
  Settings,
  Crown,
  ShieldCheck,
  Search,
  Trophy,
  Radio,
} from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { usePaymentModal } from '../payment/PaymentModal';

export const HorizontalNavBar: React.FC = () => {
  const { pathname, search } = useLocation();
  const { user, isAdmin } = useAuth();
  const { openPaymentModal } = usePaymentModal();

  const isSeries = pathname === '/movies' && search.includes('type=series');
  const isMovies = pathname === '/movies' && !isSeries;

  const navItems = [
    { to: '/', label: 'Home', icon: Home, active: pathname === '/' },
    ...(user
      ? [
          { to: '/movies', label: 'Movies', icon: Film, active: isMovies },
          { to: '/movies?type=series', label: 'Series', icon: Tv, active: isSeries },
          { to: '/tv-channels', label: 'TV Channels', icon: Radio, active: pathname === '/tv-channels' },
          { to: '/football', label: 'Football', icon: Trophy, active: pathname === '/football' },
          { to: '/search', label: 'Search', icon: Search, active: pathname === '/search' },
          { to: '/my-list', label: 'Watchlist', icon: Bookmark, active: pathname === '/my-list' },
          { to: '/history', label: 'Watch History', icon: History, active: pathname === '/history' },
          { to: '/profile', label: 'Account Settings', icon: Settings, active: pathname === '/profile' },
        ]
      : [
          { to: '/login', label: 'Sign In', icon: Settings, active: pathname === '/login' },
        ]),
  ];

  return (
    <nav
      aria-label="Quick horizontal navigation"
      className="fixed bottom-0 inset-x-0 z-40 bg-[#010318]/95 backdrop-blur-md border-t border-gray-800/90 print:hidden"
    >
      <div className="w-full max-w-6xl mx-auto px-2 py-1.5 flex items-center justify-start sm:justify-center gap-1 overflow-x-auto no-scrollbar">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors shrink-0 border ${
                item.active
                  ? 'bg-green-500/15 text-green-400 border-green-500/40'
                  : 'text-gray-300 border-transparent hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => openPaymentModal()}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors shrink-0 border border-amber-500/30 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20"
        >
          <Crown className="w-4 h-4 shrink-0" />
          <span>VIP</span>
        </button>

        {isAdmin && (
          <Link
            to="/admin"
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors shrink-0 border ${
              pathname === '/admin'
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                : 'text-rose-400 border-rose-500/20 hover:bg-rose-500/10'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Admin</span>
          </Link>
        )}
      </div>
    </nav>
  );
};
