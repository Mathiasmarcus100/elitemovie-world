import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { GENRES_LIST, VJ_LIST } from '../../lib/movie-api-mappers';

export const Navbar: React.FC = () => {
  const [openDropdown, setOpenDropdown] = useState<'genre' | 'vj' | 'account' | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchInput, setShowSearchInput] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const navRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Close dropdown on outside click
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
    if (showSearchInput && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [showSearchInput]);

  const toggleDropdown = (label: 'genre' | 'vj' | 'account') => {
    setOpenDropdown(openDropdown === label ? null : label);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setShowSearchInput(false);
      setMobileMenuOpen(false);
    }
  };

  return (
    <header className="w-full bg-[#010318]/95 sticky top-0 z-50 backdrop-blur-md border-b border-gray-900" ref={navRef}>
      <nav
        id="universal-nav"
        className="w-[95%] lg:w-[85%] mx-auto flex flex-col lg:flex-row justify-between items-center py-3"
        style={{ textShadow: '2px 2px 4px rgba(0, 0, 0, 0.6)' }}
      >
        {/* Brand / Logo */}
        <div className="flex items-center justify-between w-full lg:w-auto">
          <Link to="/" className="flex items-center space-x-2 py-1">
            <div className="flex items-center space-x-1.5">
              <span className="text-2xl font-black tracking-tight text-white">
                ELITE<span className="text-green-500">WATCH</span>
              </span>
              <span className="text-[10px] uppercase font-bold tracking-widest px-1.5 py-0.5 rounded bg-green-500/20 text-green-400 border border-green-500/30">
                UG
              </span>
            </div>
          </Link>

          {/* Mobile search & hamburger */}
          <div className="flex items-center space-x-2 lg:hidden">
            <Link
              to="/search"
              className="p-1.5 text-gray-200 hover:text-green-500"
              aria-label="Search"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="size-6">
                <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
              </svg>
            </Link>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-gray-200 hover:text-green-500 focus:outline-none"
              aria-label="Toggle Navigation"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
                className="size-7"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
              </svg>
            </button>
          </div>
        </div>

        {/* Desktop Nav Links */}
        <div className="hidden lg:flex flex-row items-center">
          <ul className="flex items-center text-xs font-bold nav-list">
            <li className="py-2 px-1">
              <Link
                to="/movies"
                className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors"
              >
                Latest movies
              </Link>
            </li>

            <li className="py-2 px-1">
              <Link
                to="/movies?type=series"
                className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors"
              >
                Series
              </Link>
            </li>

            {/* Genre Dropdown */}
            <li className="py-2 px-1 relative">
              <button
                type="button"
                onClick={() => toggleDropdown('genre')}
                className="inline-flex items-center justify-center rounded-md px-3 py-2 hover:text-green-500 text-nowrap transition-colors"
              >
                <span>Genre</span>
                <svg
                  className={`-mr-1 ml-1.5 h-3.5 w-3.5 transition-transform ${openDropdown === 'genre' ? 'rotate-180' : ''}`}
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {openDropdown === 'genre' && (
                <div className="origin-top-right absolute right-0 mt-2 min-w-80 rounded-md shadow-2xl bg-[#010318] backdrop-blur-md border border-gray-400/30 z-50 max-h-96 overflow-y-auto p-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    {GENRES_LIST.filter(g => g !== 'All').map((g) => (
                      <Link
                        key={g}
                        to={`/movies?genre=${encodeURIComponent(g)}`}
                        onClick={() => setOpenDropdown(null)}
                        className="block px-3 py-1.5 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded"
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
                className="inline-flex items-center justify-center rounded-md px-3 py-2 hover:text-green-500 text-nowrap transition-colors"
              >
                <span>Vj</span>
                <svg
                  className={`-mr-1 ml-1.5 h-3.5 w-3.5 transition-transform ${openDropdown === 'vj' ? 'rotate-180' : ''}`}
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {openDropdown === 'vj' && (
                <div className="origin-top-right absolute right-0 mt-2 min-w-80 rounded-md shadow-2xl bg-[#010318] backdrop-blur-md border border-gray-400/30 z-50 max-h-96 overflow-y-auto p-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    {VJ_LIST.filter(v => v !== 'All VJs').map((vj) => (
                      <Link
                        key={vj}
                        to={`/movies?vj=${encodeURIComponent(vj)}`}
                        onClick={() => setOpenDropdown(null)}
                        className="block px-3 py-1.5 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded"
                      >
                        {vj}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </li>

            <li className="py-2 px-1">
              <Link
                to="/my-list"
                className="inline-block px-3 py-2 rounded-md hover:text-green-500 text-nowrap transition-colors"
              >
                Watchlist
              </Link>
            </li>

            {/* My Account Dropdown */}
            <li className="py-2 px-1 relative">
              <button
                type="button"
                onClick={() => toggleDropdown('account')}
                className="inline-flex items-center justify-center rounded-md px-3 py-2 hover:text-green-500 text-nowrap transition-colors"
              >
                <span>My account</span>
                <svg
                  className={`-mr-1 ml-1.5 h-3.5 w-3.5 transition-transform ${openDropdown === 'account' ? 'rotate-180' : ''}`}
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {openDropdown === 'account' && (
                <div className="origin-top-right absolute right-0 mt-2 min-w-60 rounded-md shadow-2xl bg-[#010318] backdrop-blur-md border border-gray-400/30 z-50 p-2">
                  {user ? (
                    <div className="flex flex-col space-y-1">
                      <Link
                        to="/profile"
                        onClick={() => setOpenDropdown(null)}
                        className="block px-3 py-2 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded"
                      >
                        My Settings ({user.username})
                      </Link>
                      <Link
                        to="/subscription"
                        onClick={() => setOpenDropdown(null)}
                        className="block px-3 py-2 text-xs text-amber-400 hover:text-amber-300 hover:bg-white/5 rounded"
                      >
                        VIP Subscription (UGX)
                      </Link>
                      <button
                        onClick={() => {
                          logout();
                          setOpenDropdown(null);
                        }}
                        className="w-full text-left px-3 py-2 text-xs text-red-400 hover:text-red-300 hover:bg-white/5 rounded"
                      >
                        Logout
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col space-y-1">
                      <Link
                        to="/login"
                        onClick={() => setOpenDropdown(null)}
                        className="block px-3 py-2 text-xs text-gray-300 hover:text-green-400 hover:bg-white/5 rounded"
                      >
                        Log In
                      </Link>
                      <Link
                        to="/register"
                        onClick={() => setOpenDropdown(null)}
                        className="block px-3 py-2 text-xs text-green-400 hover:text-green-300 hover:bg-white/5 rounded font-bold"
                      >
                        Sign Up
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </li>
          </ul>

          {/* Right Icon Actions: Notifications & Expandable Search Bar */}
          <ul className="flex items-center text-sm ml-3 space-x-2">
            <li>
              <Link
                to="/history"
                title="Watch History & Notifications"
                className="hover:text-green-500 inline-block p-1.5 transition-colors"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth="1.5"
                  stroke="currentColor"
                  className="size-5"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0M3.124 7.5A8.969 8.969 0 0 1 5.292 3m13.416 0a8.969 8.969 0 0 1 2.168 4.5"
                  />
                </svg>
              </Link>
            </li>

            {/* Live Interactive Search Icon / Bar */}
            <li className="relative flex items-center">
              {showSearchInput ? (
                <form onSubmit={handleSearchSubmit} className="flex items-center">
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search movies, VJs..."
                    className="w-48 sm:w-64 bg-[#0a0d24] text-white text-xs px-3 py-1.5 rounded-l border border-green-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="bg-green-500 hover:bg-green-600 text-white px-3 py-1.5 rounded-r text-xs font-bold transition-colors"
                  >
                    Go
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSearchInput(false)}
                    className="ml-1 text-gray-400 hover:text-white text-xs px-1"
                  >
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
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth="1.5"
                    stroke="currentColor"
                    className="size-5"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"
                    />
                  </svg>
                </button>
              )}
            </li>
          </ul>
        </div>

        {/* Mobile Dropdown Menu with Search input */}
        {mobileMenuOpen && (
          <div className="w-full lg:hidden pt-4 pb-2 border-t border-gray-800 mt-3 space-y-3 text-sm font-bold">
            <form onSubmit={handleSearchSubmit} className="flex">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search movies, VJs..."
                className="flex-1 bg-[#0a0d24] text-white text-xs px-3 py-2 rounded-l border border-gray-700 focus:border-green-500 focus:outline-none"
              />
              <button
                type="submit"
                className="bg-green-500 px-4 py-2 text-white text-xs font-bold rounded-r"
              >
                Search
              </button>
            </form>

            <Link
              to="/movies"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded hover:text-green-500"
            >
              Latest movies
            </Link>
            <Link
              to="/categories"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded hover:text-green-500"
            >
              Genres & VJs
            </Link>
            <Link
              to="/my-list"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded hover:text-green-500"
            >
              Watchlist
            </Link>
            <Link
              to="/subscription"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded text-green-400"
            >
              VIP Subscription (UGX)
            </Link>
          </div>
        )}
      </nav>
    </header>
  );
};
