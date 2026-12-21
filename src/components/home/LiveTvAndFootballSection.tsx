import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Tv, Trophy, Radio, Play, X } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { usePaymentModal } from '../payment/PaymentModal';

interface ShowcaseCard {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  coverUrl: string;
  gradient: string;
  queryLink: string;
  category: 'tv' | 'football';
}

const TV_CHANNELS: ShowcaseCard[] = [
  {
    id: 'tv-pearl-magic',
    title: 'Pearl Magic Prime',
    subtitle: 'Ugandan Drama, Movies & Entertainment',
    badge: 'LIVE HD',
    coverUrl: 'https://images.unsplash.com/photo-1522869635100-9f4c5e86aa37?q=80&w=800&auto=format&fit=crop',
    gradient: 'from-emerald-900 via-[#0a192f] to-[#010318]',
    queryLink: '/movies?genre=Drama',
    category: 'tv',
  },
  {
    id: 'tv-nbs-sport',
    title: 'NBS Sport',
    subtitle: '24/7 Local & International Sports Coverage',
    badge: 'LIVE HD',
    coverUrl: 'https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?q=80&w=800&auto=format&fit=crop',
    gradient: 'from-blue-900 via-[#0a192f] to-[#010318]',
    queryLink: '/movies?genre=Action',
    category: 'tv',
  },
  {
    id: 'tv-bukedde',
    title: 'Bukedde TV 1',
    subtitle: 'Luganda News, Talk Shows & Translated Cinema',
    badge: 'LIVE',
    coverUrl: 'https://images.unsplash.com/photo-1586899028174-e7098604235b?q=80&w=800&auto=format&fit=crop',
    gradient: 'from-amber-900 via-[#1a120b] to-[#010318]',
    queryLink: '/movies?vj=VJ+Junior',
    category: 'tv',
  },
  {
    id: 'tv-ntv-ug',
    title: 'NTV Uganda',
    subtitle: 'Prime News, Series & Weekend Blockbusters',
    badge: 'LIVE HD',
    coverUrl: 'https://images.unsplash.com/photo-1593784991095-a205069470b6?q=80&w=800&auto=format&fit=crop',
    gradient: 'from-indigo-900 via-[#0f172a] to-[#010318]',
    queryLink: '/movies?type=series',
    category: 'tv',
  },
];

const FOOTBALL_CHANNELS: ShowcaseCard[] = [
  {
    id: 'fb-epl',
    title: 'Premier League Live',
    subtitle: 'English Top Flight • Matchday Live & Highlights',
    badge: 'FOOTBALL',
    coverUrl: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?q=80&w=800&auto=format&fit=crop',
    gradient: 'from-purple-900 via-[#1e1b4b] to-[#010318]',
    queryLink: '/movies?q=football',
    category: 'football',
  },
  {
    id: 'fb-ucl',
    title: 'UEFA Champions League',
    subtitle: 'European Nights • Knockout & Group Stage',
    badge: 'LIVE MATCH',
    coverUrl: 'https://images.unsplash.com/photo-1522778119026-d647f0596c20?q=80&w=800&auto=format&fit=crop',
    gradient: 'from-sky-900 via-[#0c1e35] to-[#010318]',
    queryLink: '/movies?q=champions',
    category: 'football',
  },
  {
    id: 'fb-laliga',
    title: 'LaLiga & Serie A',
    subtitle: 'El Clasico, Derby Action & Full Replays',
    badge: 'HD STREAM',
    coverUrl: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?q=80&w=800&auto=format&fit=crop',
    gradient: 'from-rose-900 via-[#2a0a18] to-[#010318]',
    queryLink: '/movies?genre=Action',
    category: 'football',
  },
  {
    id: 'fb-afcon',
    title: 'CAF & Uganda Cranes',
    subtitle: 'African Football, Qualifiers & Local Derbies',
    badge: 'AFRICA',
    coverUrl: 'https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d?q=80&w=800&auto=format&fit=crop',
    gradient: 'from-green-900 via-[#06281e] to-[#010318]',
    queryLink: '/movies?q=soccer',
    category: 'football',
  },
];

function CoverCard({
  item,
  onSelect,
}: {
  item: ShowcaseCard;
  onSelect: (card: ShowcaseCard) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="group relative text-left rounded-lg overflow-hidden border border-gray-800 hover:border-green-500/70 bg-[#060817] transition-all duration-300 hover:-translate-y-1 shadow-lg"
    >
      <div className={`relative aspect-video w-full overflow-hidden bg-gradient-to-br ${item.gradient}`}>
        {!imgFailed ? (
          <img
            src={item.coverUrl}
            alt={item.title}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 brightness-75 group-hover:brightness-90"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center opacity-40">
            {item.category === 'tv' ? (
              <Tv className="w-12 h-12 text-green-400" />
            ) : (
              <Trophy className="w-12 h-12 text-amber-400" />
            )}
          </div>
        )}

        {/* Gradient overlay for readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#010318] via-[#010318]/40 to-transparent" />

        {/* Top badge */}
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider uppercase ${
              item.category === 'tv'
                ? 'bg-rose-600 text-white'
                : 'bg-green-600 text-white'
            }`}
          >
            <Radio className="w-2.5 h-2.5 animate-pulse" />
            {item.badge}
          </span>
        </div>

        {/* Play overlay */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <span className="w-11 h-11 rounded-full bg-green-500/90 text-white flex items-center justify-center shadow-xl">
            <Play className="w-5 h-5 fill-white ml-0.5" />
          </span>
        </div>

        {/* Bottom title inside cover */}
        <div className="absolute bottom-2.5 left-3 right-3">
          <h3 className="text-sm font-black text-white truncate group-hover:text-green-400 transition-colors">
            {item.title}
          </h3>
          <p className="text-[11px] text-gray-300 truncate mt-0.5">{item.subtitle}</p>
        </div>
      </div>
    </button>
  );
}

export const LiveTvAndFootballSection: React.FC = () => {
  const [selected, setSelected] = useState<ShowcaseCard | null>(null);
  const { hasActiveAccess } = useAuth();
  const { openPaymentModal } = usePaymentModal();

  return (
    <section className="w-[95%] lg:w-[88%] mx-auto pt-4 pb-12 space-y-10 border-t border-gray-900">
      {/* Live TV Channels */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-1.5 h-6 bg-rose-500 rounded-full inline-block" />
            <div>
              <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
                <Tv className="w-5 h-5 text-rose-400" />
                Live TV Channels
              </h2>
              <p className="text-xs text-gray-400">
                Ugandan &amp; international TV stations — news, drama, and live entertainment
              </p>
            </div>
          </div>
          <Link
            to="/categories"
            className="text-xs font-bold text-green-400 hover:text-green-300 transition-colors shrink-0"
          >
            All Channels →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {TV_CHANNELS.map((ch) => (
            <CoverCard key={ch.id} item={ch} onSelect={setSelected} />
          ))}
        </div>
      </div>

      {/* Live Football & Sports */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-1.5 h-6 bg-green-500 rounded-full inline-block" />
            <div>
              <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-400" />
                Live Football &amp; Sports
              </h2>
              <p className="text-xs text-gray-400">
                Premier League, Champions League, LaLiga &amp; Uganda Cranes matchday coverage
              </p>
            </div>
          </div>
          <Link
            to="/movies?q=football"
            className="text-xs font-bold text-green-400 hover:text-green-300 transition-colors shrink-0"
          >
            Explore Sports →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {FOOTBALL_CHANNELS.map((fb) => (
            <CoverCard key={fb.id} item={fb} onSelect={setSelected} />
          ))}
        </div>
      </div>

      {/* Channel / Match Quick Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-[#060817] border border-gray-800 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`relative h-44 bg-gradient-to-br ${selected.gradient}`}>
              <img
                src={selected.coverUrl}
                alt={selected.title}
                className="w-full h-full object-cover brightness-75"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#060817] via-transparent to-transparent" />
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="absolute top-3 right-3 p-1.5 rounded-full bg-black/60 text-gray-200 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-green-600 text-white text-[10px] font-bold uppercase">
                {selected.badge}
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <h3 className="text-lg font-black text-white">{selected.title}</h3>
                <p className="text-xs text-gray-400 mt-1">{selected.subtitle}</p>
              </div>

              {!hasActiveAccess ? (
                <div className="p-3 rounded bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                  VIP subscription is required for full live stream access.
                </div>
              ) : (
                <div className="p-3 rounded bg-green-500/10 border border-green-500/30 text-xs text-green-300">
                  ✓ Your VIP / Free access is active. Browse related titles or live streams below.
                </div>
              )}

              <div className="flex items-center gap-2">
                <Link
                  to={selected.queryLink}
                  onClick={() => setSelected(null)}
                  className="flex-1 text-center py-2.5 rounded bg-green-600 hover:bg-green-500 text-white text-xs font-bold transition-colors"
                >
                  Browse Related Content
                </Link>
                {!hasActiveAccess && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(null);
                      openPaymentModal();
                    }}
                    className="px-4 py-2.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-colors"
                  >
                    Get VIP
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
