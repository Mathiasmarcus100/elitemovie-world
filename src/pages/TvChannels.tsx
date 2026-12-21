import React, { useEffect, useMemo, useState } from 'react';
import { Tv, Radio, Play, Search, RefreshCw } from 'lucide-react';
import { fetchTvChannels, TvChannel } from '../lib/live-api';
import { LiveStreamModal } from '../components/player/LiveStreamModal';

export const TvChannels: React.FC = () => {
  const [channels, setChannels] = useState<TvChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<TvChannel | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchTvChannels();
      setChannels(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load TV channels');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    channels.forEach((c) => {
      if (c.category) set.add(c.category);
    });
    return ['All', ...Array.from(set)];
  }, [channels]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return channels.filter((c) => {
      if (category !== 'All' && c.category !== category) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q) ||
        (c.currentShow || '').toLowerCase().includes(q) ||
        (c.vj || '').toLowerCase().includes(q)
      );
    });
  }, [channels, category, query]);

  return (
    <div className="w-[95%] lg:w-[88%] mx-auto py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-800 pb-4">
        <div className="flex items-center space-x-2.5">
          <span className="w-1.5 h-6 bg-rose-500 rounded-full inline-block" />
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
              <Tv className="w-5 h-5 text-rose-400" />
              Live TV Channels ({filtered.length})
            </h1>
            <p className="text-xs text-gray-400">
              Live channels fetched directly from the UG Mov API
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search channels, shows..."
              className="w-full bg-[#060817] text-white text-xs pl-8 pr-3 py-2 rounded border border-gray-700 focus:outline-none focus:border-green-500"
            />
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="p-2 rounded bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white border border-gray-800"
            title="Refresh channels"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Category Filter */}
      {categories.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                category === cat
                  ? 'bg-green-600 text-white'
                  : 'bg-[#060817] text-gray-300 border border-gray-800 hover:border-green-500/50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="p-4 rounded bg-red-900/30 border border-red-500/40 text-xs text-red-300">
          ⚠ {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="aspect-video rounded-lg bg-white/5 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center bg-[#060817] rounded-lg border border-gray-800 text-xs text-gray-400">
          No TV channels matched your filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filtered.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setSelected(ch)}
              className="group relative text-left rounded-lg overflow-hidden border border-gray-800 hover:border-green-500/70 bg-[#060817] transition-all duration-300 hover:-translate-y-1 shadow-lg"
            >
              <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-slate-900 via-[#0a192f] to-[#010318]">
                {ch.thumbnail ? (
                  <img
                    src={ch.thumbnail}
                    alt={ch.name}
                    loading="lazy"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 brightness-75 group-hover:brightness-90"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center opacity-40">
                    <Tv className="w-12 h-12 text-rose-400" />
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-[#010318] via-[#010318]/45 to-transparent" />

                <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-rose-600 text-white">
                    <Radio className="w-2.5 h-2.5 animate-pulse" />
                    {ch.resolution || 'LIVE'}
                  </span>
                  {ch.viewers && (
                    <span className="px-2 py-0.5 rounded bg-black/60 text-[10px] font-semibold text-gray-200">
                      {ch.viewers}
                    </span>
                  )}
                </div>

                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="w-11 h-11 rounded-full bg-green-500/90 text-white flex items-center justify-center shadow-xl">
                    <Play className="w-5 h-5 fill-white ml-0.5" />
                  </span>
                </div>

                <div className="absolute bottom-2.5 left-3 right-3">
                  <h3 className="text-sm font-black text-white truncate group-hover:text-green-400 transition-colors">
                    {ch.name}
                  </h3>
                  <p className="text-[11px] text-gray-300 truncate mt-0.5">
                    {ch.currentShow || ch.category}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      <LiveStreamModal
        target={selected ? { kind: 'tv', channel: selected } : null}
        onClose={() => setSelected(null)}
      />
    </div>
  );
};
