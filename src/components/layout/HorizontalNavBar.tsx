import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Radio, Trophy, Settings } from 'lucide-react';

export const HorizontalNavBar: React.FC = () => {
  const { pathname } = useLocation();

  const navItems = [
    { to: '/', label: 'Home', icon: Home, active: pathname === '/' },
    { to: '/tv-channels', label: 'TV Channels', icon: Radio, active: pathname === '/tv-channels' },
    { to: '/football', label: 'Football', icon: Trophy, active: pathname === '/football' },
    { to: '/profile', label: 'Account Settings', icon: Settings, active: pathname === '/profile' },
  ];

  return (
    <nav
      aria-label="Bottom horizontal navigation"
      className="fixed bottom-0 left-0 right-0 z-50 bg-[#010318]/95 backdrop-blur-md border-t border-gray-800 shadow-[0_-4px_20px_rgba(0,0,0,0.6)] print:hidden"
    >
      <div className="w-full max-w-4xl mx-auto px-2 py-1.5 grid grid-cols-4 gap-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 px-2 py-2 rounded-lg text-[10px] sm:text-xs font-bold transition-colors border ${
                item.active
                  ? 'bg-green-500/15 text-green-400 border-green-500/40'
                  : 'text-gray-300 border-transparent hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
