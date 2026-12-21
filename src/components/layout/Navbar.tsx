import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { GENRES_LIST, VJ_LIST } from '../../lib/movie-api-mappers';
import { Bell } from 'lucide-react';
import { usePaymentModal } from '../payment/PaymentModal';

export const Navbar: React.FC = () => {
  const [openDropdown, setOpenDropdown] = useState<'genre' | 'vj' | 'account' | 'notifications' | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchInput, setShowSearchInput] = useState(false);
  const { user, logout, notifications, unreadCount, markNotificationRead, markAllNotificationsRead } = useAuth();
  const { openPaymentModal } = usePaymentModal();
  const navigate = useNavigate();
  const navRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
        setShowSearchInput(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (showSearchInput && searchInputRef.current) searchInputRef.current.focus();
  }, [showSearchInput]);

  const toggleDropdown = (label: typeof openDropdown) => {
    setOpenDropdown(openDropdown === label ? null : label);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setShowSearchInput(false);
      setMobileMenuOpen(false);
      setSearchQuery('');
    }
  };

  return (
    <header className="w-full bg-[#010318]/95 sticky top-0 z-50 backdrop-blur-md border-b border-gray-900" ref={navRef}>
      <nav
        id="universal-nav"
        className="w-[95%] lg:w-[88%] mx-auto flex flex-col lg:flex-row justify-between items-center py-3"
      >
        {/* Brand */}
        <div className="flex items-center justify-between w-full lg:w-auto">
          <Link to="/" className="flex items-center space-x-2 py-1">
            <div className="flex items-center space-x-1.5">
              <img
                src="/brand/logo-128.png"
                alt="EliteWatch UG logo"
                className="w-9 h-9 rounded-[10px] object-cover shrink-0"
                loading="eager"
              />
              <span className="text-2xl font-black tracking-tight text-white">
                ELITE<span className="text-green-500">WATCH</span>
              </span>
              <span className="text-[10px] uppercase font-bold tracking-widest px-1.5 py-0.5 rounded bg-green-500/20 text-green-400 border border-green-500/30">
                UG
              </span>
            </div>
          </Link>

          {/* Mobile icons */}
          <div className="flex items-center space-x-1 lg:hidden">
            {user && (
              <Link to="/search" className="p-1.5 text-gray-200 hover:text-green-500">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="size-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                </svg>
              </Link>
            )}
            {user && (
              <button onClick={() => toggleDropdown('notifications')} className="relative p-1.5 text-gray-200 hover:text-green-500">
                <Bell className="size-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-red-500 text-[9px] font-bold text-white flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
            )}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-gray-200 hover:text-green-500 focus:outline-none"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="size-6">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
              </svg>
            </button>
          </div>
        </div>

        {/* Desktop Nav */}
        <div className="hidden lg:flex flex-row items-center">
          <ul className="flex items-center text-xs font-bold nav-list">
            {user && (
              <>
            {/* Home */}
            <li className="py-2 px-1">
              <Link to="/" className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors">
                Home
              </Link>
            </li>

            {/* Latest Movies */}
            <li className="py-2 px-1">
              <Link to="/movies" className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors">
                Latest Movies
              </Link>
            </li>

            {/* Series */}
            <li className="py-2 px-1">
              <Link to="/movies?type=series" className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors">
                Series
              </Link>
            </li>

            {/* TV Channels */}
            <li className="py-2 px-1">
              <Link to="/tv-channels" className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors">
                TV Channels
              </Link>
            </li>

            {/* Football */}
            <li className="py-2 px-1">
              <Link to="/football" className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors">
                Football
              </Link>
            </li>

            {/* Genre Dropdown */}
            <li className="py-2 px-1 relative">
              <button
                type="button"
                onClick={() => toggleDropdown('genre')}
                className="inline-flex items-center px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors"
              >
                <span>Genre</span>
                <svg className={`ml-1.5 h-3 w-3 transition-transform ${openDropdown === 'genre' ? 'rotate-180' : ''}`} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {openDropdown === 'genre' && (
                <div className="origin-top-left absolute left-0 mt-2 min-w-72 rounded-md shadow-2xl bg-[#010318] border border-gray-400/30 z-50 max-h-96 overflow-y-auto p-2">
                  <div className="grid grid-cols-2 gap-1">
                    {GENRES_LIST.filter(g => g !== 'All').map(g => (
                      <Link
                        key={g}
                        to={`/movies?genre=${encodeURIComponent(g)}`}
                        onClick={() => setOpenDropdown(null)}
                        className="block px-3 py-2 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded"
                      >
                        {g}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </li>

            {/* VJ Dropdown */}
            <li className="py-2 px-1 relative">
              <button
                type="button"
                onClick={() => toggleDropdown('vj')}
                className="inline-flex items-center px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors"
              >
                <span>Vj</span>
                <svg className={`ml-1.5 h-3 w-3 transition-transform ${openDropdown === 'vj' ? 'rotate-180' : ''}`} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {openDropdown === 'vj' && (
                <div className="origin-top-left absolute left-0 mt-2 min-w-56 rounded-md shadow-2xl bg-[#010318] border border-gray-400/30 z-50 max-h-80 overflow-y-auto p-2">
                  <div className="grid grid-cols-2 gap-1">
                    {VJ_LIST.filter(v => v !== 'All VJs').map(vj => (
                      <Link
                        key={vj}
                        to={`/movies?vj=${encodeURIComponent(vj)}`}
                        onClick={() => setOpenDropdown(null)}
                        className="block px-3 py-2 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded"
                      >
                        {vj}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </li>

            {/* Watchlist */}
            <li className="py-2 px-1">
              <Link to="/my-list" className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors">
                Watchlist
              </Link>
            </li>

            {/* Watch History */}
            <li className="py-2 px-1">
              <Link to="/history" className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors">
                Watch History
              </Link>
            </li>

            {/* Account Settings */}
            <li className="py-2 px-1">
              <Link to="/profile" className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors">
                Account Settings
              </Link>
            </li>


              </>
            )}

            {/* My Account Dropdown */}
            <li className="py-2 px-1 relative">
              <button
                type="button"
                onClick={() => toggleDropdown('account')}
                className="inline-flex items-center px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors"
              >
                {user ? (
                  <span className="flex items-center gap-1.5">
                    <span className="w-6 h-6 rounded-full bg-green-600 flex items-center justify-center text-[10px] font-black text-white uppercase">
                      {(user.username || 'U').charAt(0)}
                    </span>
                    {user.username}
                  </span>
                ) : (
                  <span>Account</span>
                )}
                <svg className={`ml-1.5 h-3 w-3 transition-transform ${openDropdown === 'account' ? 'rotate-180' : ''}`} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {openDropdown === 'account' && (
                <div className="origin-top-right absolute right-0 mt-2 min-w-56 rounded-md shadow-2xl bg-[#010318] border border-gray-400/30 z-50 p-2">
                  {user ? (
                    <div className="flex flex-col space-y-0.5">
                      <div className="px-3 py-2 border-b border-white/5 mb-1">
                        <p className="text-xs font-bold text-white">{user.full_name}</p>
                        <p className="text-[10px] text-gray-400">@{user.username}</p>
                      </div>
                      <Link to="/profile" onClick={() => setOpenDropdown(null)} className="block px-3 py-2 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded">
                        ⚙ Account Settings
                      </Link>
                      <Link to="/profile?tab=password" onClick={() => setOpenDropdown(null)} className="block px-3 py-2 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded">
                        🔑 Change Password
                      </Link>
                      <Link to="/history" onClick={() => setOpenDropdown(null)} className="block px-3 py-2 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded">
                        📺 Watch History
                      </Link>
                      <Link to="/my-list" onClick={() => setOpenDropdown(null)} className="block px-3 py-2 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded">
                        🔖 Watchlist
                      </Link>
                      <button
                        type="button"
                        onClick={() => { setOpenDropdown(null); openPaymentModal(); }}
                        className="w-full text-left block px-3 py-2 text-xs text-amber-400 hover:text-amber-300 hover:bg-white/5 rounded"
                      >
                        👑 VIP Subscription
                      </button>
                      {user.role === 'admin' && (
                        <Link to="/admin" onClick={() => setOpenDropdown(null)} className="block px-3 py-2 text-xs text-rose-400 hover:text-rose-300 hover:bg-white/5 rounded">
                          🛡 Admin Panel
                        </Link>
                      )}
                      <button
                        onClick={() => { logout(); setOpenDropdown(null); }}
                        className="w-full text-left px-3 py-2 text-xs text-red-400 hover:text-red-300 hover:bg-white/5 rounded mt-1 border-t border-white/5 pt-2"
                      >
                        ↩ Logout
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col space-y-1">
                      <Link to="/login" onClick={() => setOpenDropdown(null)} className="block px-3 py-2 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded">
                        Sign In
                      </Link>
                      <Link to="/register" onClick={() => setOpenDropdown(null)} className="block px-3 py-2 text-xs text-green-400 hover:text-green-300 hover:bg-white/5 rounded font-bold">
                        Create Account
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </li>
          </ul>

          {/* Right: Notification + Search */}
          <ul className="flex items-center ml-3 space-x-1">
            {/* Notification Bell */}
            {user && (
              <li className="relative">
                <button
                  onClick={() => toggleDropdown('notifications')}
                  className="relative hover:text-green-500 inline-block p-1.5 transition-colors"
                  title="Notifications"
                >
                  <Bell className="size-5" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-red-500 text-[9px] font-bold text-white flex items-center justify-center">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {openDropdown === 'notifications' && (
                  <div className="origin-top-right absolute right-0 mt-2 w-80 rounded-md shadow-2xl bg-[#010318] border border-gray-400/30 z-50 max-h-96 overflow-y-auto">
                    <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">Notifications</span>
                      <div className="flex items-center gap-2">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllNotificationsRead}
                            className="text-[10px] font-semibold text-green-400 hover:text-green-300"
                          >
                            Mark all read
                          </button>
                        )}
                        <span className="text-[10px] text-gray-400">{notifications.length}</span>
                      </div>
                    </div>
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-xs text-gray-500">No notifications yet.</div>
                    ) : (
                      notifications.map(n => (
                        <div
                          key={n.id}
                          onClick={() => !n.read && markNotificationRead(n.id)}
                          className={`p-3 border-b border-white/5 cursor-pointer hover:bg-white/5 transition-colors ${n.read ? '' : 'bg-green-500/10'}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-white">{n.title}</p>
                            {!n.read && <span className="w-2 h-2 rounded-full bg-green-400 shrink-0" />}
                          </div>
                          <p className="text-[11px] text-gray-400 mt-0.5">{n.message}</p>
                          <p className="text-[10px] text-gray-600 mt-1">{new Date(n.created_at).toLocaleString()}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </li>
            )}

            {/* Search */}
            {user && (
            <li className="relative flex items-center">
              {showSearchInput ? (
                <form onSubmit={handleSearchSubmit} className="flex items-center">
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search movies, VJs..."
                    className="w-48 sm:w-64 bg-[#0a0d24] text-white text-xs px-3 py-1.5 rounded-l border border-green-500 focus:outline-none"
                  />
                  <button type="submit" className="bg-green-500 hover:bg-green-600 text-white px-3 py-1.5 rounded-r text-xs font-bold transition-colors">
                    Go
                  </button>
                  <button type="button" onClick={() => setShowSearchInput(false)} className="ml-1 text-gray-400 hover:text-white text-xs px-1">
                    ✕
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSearchInput(true)}
                  title="Search Movies"
                  className="hover:text-green-500 inline-block p-1.5 transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="size-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                  </svg>
                </button>
              )}
            </li>
            )}
          </ul>
        </div>

        {/* Notifications panel (mobile) */}
        {openDropdown === 'notifications' && (
          <div className="w-full lg:hidden mt-2 rounded-md border border-gray-800 bg-[#010318] max-h-64 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-4 text-center text-xs text-gray-500">No notifications.</div>
            ) : (
              notifications.map(n => (
                <div key={n.id} className={`p-3 border-b border-white/5 ${n.read ? '' : 'bg-green-500/5'}`}>
                  <p className="text-xs font-bold text-white">{n.title}</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">{n.message}</p>
                </div>
              ))
            )}
          </div>
        )}

        {/* Mobile Menu */}
        {mobileMenuOpen && (
          <div className="w-full lg:hidden pt-4 pb-2 border-t border-gray-800 mt-3 space-y-2 text-sm font-bold">
            {user && (
              <>
                <form onSubmit={handleSearchSubmit} className="flex">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search movies, VJs..."
                    className="flex-1 bg-[#0a0d24] text-white text-xs px-3 py-2 rounded-l border border-gray-700 focus:border-green-500 focus:outline-none"
                  />
                  <button type="submit" className="bg-green-500 px-4 py-2 text-white text-xs font-bold rounded-r">
                    Search
                  </button>
                </form>

                <Link to="/movies" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded hover:text-green-500">Latest Movies</Link>
                <Link to="/movies?type=series" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded hover:text-green-500">Series</Link>
                <Link to="/movies?genre=Action" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded hover:text-green-500">Genre</Link>
                <Link to="/my-list" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded hover:text-green-500">Watchlist</Link>
              </>
            )}
            <button
              type="button"
              onClick={() => { setMobileMenuOpen(false); openPaymentModal(); }}
              className="w-full text-left block px-3 py-2 rounded text-amber-400"
            >
              👑 VIP Subscription
            </button>
            {user ? (
              <>
                <Link to="/profile" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded hover:text-green-500">⚙ Account Settings</Link>
                <Link to="/history" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded hover:text-green-500">📺 Watch History</Link>
                {user.role === 'admin' && (
                  <Link to="/admin" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded text-rose-400">🛡 Admin Panel</Link>
                )}
                <button onClick={() => { logout(); setMobileMenuOpen(false); }} className="w-full text-left px-3 py-2 rounded text-red-400">
                  ↩ Logout
                </button>
              </>
            ) : (
              <>
                <Link to="/login" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded hover:text-green-500">Sign In</Link>
                <Link to="/register" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded text-green-400 font-bold">Create Account</Link>
              </>
            )}
          </div>
        )}
      </nav>
    </header>
  );
};
