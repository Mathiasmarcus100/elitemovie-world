import React, { useEffect, useMemo, useState } from 'react';
import { Trophy, Radio, RefreshCw, Search } from 'lucide-react';
import { fetchFootballMatches, FootballMatch, SportsChannelSummary, TvChannel } from '../lib/live-api';
import { LiveStreamModal } from '../components/player/LiveStreamModal';

export const Football: React.FC = () => {
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [sportsChannels, setSportsChannels] = useState<SportsChannelSummary[]>([]);
  const [liveCount, setLiveCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'live' | 'upcoming' | 'finished'>('all');
  const [league, setLeague] = useState('All');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<FootballMatch | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<TvChannel | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string>('');

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const feed = await fetchFootballMatches();
      setMatches(feed.matches);
      setSportsChannels(feed.sportsChannels || []);
      setLiveCount(feed.liveCount);
      setUpdatedAt(feed.updatedAt);
    } catch (err) {
      if (!silent) setError(err instanceof Error ? err.message : 'Failed to load football matches');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load(true);
    }, 60000);
    const onFocus = () => {
      if (!document.hidden) void load(true);
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const leagues = useMemo(() => {
    const set = new Set<string>();
    matches.forEach((m) => {
      if (m.league) set.add(m.league);
    });
    return ['All', ...Array.from(set)];
  }, [matches]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return matches.filter((m) => {
      if (filter === 'live' && !m.isLive) return false;
      if (filter === 'upcoming' && m.status !== 'upcoming') return false;
      if (filter === 'finished' && m.status !== 'finished') return false;
      if (league !== 'All' && m.league !== league) return false;
      if (!q) return true;
      return (
        m.homeTeam.toLowerCase().includes(q) ||
        m.awayTeam.toLowerCase().includes(q) ||
        m.league.toLowerCase().includes(q) ||
        (m.channelName || '').toLowerCase().includes(q)
      );
    });
  }, [matches, filter, league, query]);

  return (
    <div className="w-[95%] lg:w-[88%] mx-auto py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-800 pb-4">
        <div className="flex items-center space-x-2.5">
          <span className="w-1.5 h-6 bg-green-500 rounded-full inline-block" />
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              Live Football &amp; Fixtures ({filtered.length})
              {liveCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-green-600 text-white text-[10px] font-bold uppercase">
                  {liveCount} Live
                </span>
              )}
            </h1>
            <p className="text-xs text-gray-400">
              Live scores, fixtures &amp; football sports channels
              {updatedAt ? ` • Updated ${new Date(updatedAt).toLocaleTimeString()}` : ''}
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
              placeholder="Search team or league..."
              className="w-full bg-[#060817] text-white text-xs pl-8 pr-3 py-2 rounded border border-gray-700 focus:outline-none focus:border-green-500"
            />
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="p-2 rounded bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white border border-gray-800"
            title="Refresh matches"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'live', 'upcoming', 'finished'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold capitalize transition-colors ${
              filter === f
                ? 'bg-green-600 text-white'
                : 'bg-[#060817] text-gray-300 border border-gray-800 hover:border-green-500/50'
            }`}
          >
            {f === 'live' ? `Live Now (${liveCount})` : f}
          </button>
        ))}

        {leagues.length > 1 && (
          <select
            value={league}
            onChange={(e) => setLeague(e.target.value)}
            className="bg-[#060817] text-gray-200 text-xs px-3 py-1.5 rounded-full border border-gray-800 focus:outline-none focus:border-green-500"
          >
            {leagues.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        )}
      </div>

      {sportsChannels.length > 0 && (
        <div className="p-3.5 rounded-lg bg-[#060817] border border-gray-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-rose-500 animate-pulse" />
              Live Football &amp; Sports Channels
            </span>
            <span className="text-[11px] text-gray-400">Tap any channel to watch live</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {sportsChannels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() =>
                  setSelectedChannel({
                    id: ch.id,
                    name: ch.name,
                    category: ch.category || 'Sports',
                    streamurl: ch.streamurl,
                    playingurl: ch.streamurl,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-green-600/15 hover:bg-green-600/30 border border-green-500/40 text-xs font-bold text-green-300 transition-colors"
              >
                <Radio className="w-2.5 h-2.5 text-rose-400" />
                {ch.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded bg-red-900/30 border border-red-500/40 text-xs text-red-300">
          ⚠ {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="h-44 rounded-lg bg-white/5 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center bg-[#060817] rounded-lg border border-gray-800 text-xs text-gray-400">
          No football matches matched your filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelected(m)}
              className="group text-left rounded-lg overflow-hidden border border-gray-800 hover:border-green-500/70 bg-gradient-to-br from-emerald-950/60 via-[#060817] to-[#010318] p-4 transition-all duration-300 hover:-translate-y-1 shadow-lg flex flex-col justify-between min-h-[180px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 truncate">
                  {m.league}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold uppercase shrink-0 ${
                    m.isLive ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-300'
                  }`}
                >
                  {m.isLive && <Radio className="w-2.5 h-2.5 animate-pulse" />}
                  {m.status === 'upcoming' && m.kickoff
                    ? new Date(m.kickoff).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : m.statusLabel}
                </span>
              </div>

              <div className="my-3 flex items-center justify-between gap-2">
                <div className="flex flex-col items-center text-center w-[38%]">
                  {m.homeLogo ? (
                    <img src={m.homeLogo} alt={m.homeTeam} loading="lazy" className="w-11 h-11 object-contain mb-1.5" />
                  ) : (
                    <Trophy className="w-8 h-8 text-amber-400 mb-1.5" />
                  )}
                  <span className="text-xs font-bold text-white line-clamp-2 leading-tight">
                    {m.homeTeam}
                  </span>
                </div>

                <div className="text-center shrink-0">
                  {m.scoreAvailable ? (
                    <div className="text-xl font-black text-green-400 tracking-wider">
                      {m.homeScore ?? 0} - {m.awayScore ?? 0}
                    </div>
                  ) : (
                    <div className="text-xs font-black text-gray-400 uppercase">VS</div>
                  )}
                </div>

                <div className="flex flex-col items-center text-center w-[38%]">
                  {m.awayLogo ? (
                    <img src={m.awayLogo} alt={m.awayTeam} loading="lazy" className="w-11 h-11 object-contain mb-1.5" />
                  ) : (
                    <Trophy className="w-8 h-8 text-amber-400 mb-1.5" />
                  )}
                  <span className="text-xs font-bold text-white line-clamp-2 leading-tight">
                    {m.awayTeam}
                  </span>
                </div>
              </div>

              {m.summary && (
                <p className="text-[11px] text-gray-400 line-clamp-2 mb-2">{m.summary}</p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5 text-[11px] text-gray-400">
                <span className="truncate">
                  {m.hasDirectStream || m.embedurl
                    ? m.channelName || 'Live Stream'
                    : m.venue || (m.isLive ? 'Live Score Only' : 'Fixture')}
                </span>
                <span
                  className={`font-bold shrink-0 group-hover:underline ${
                    m.hasDirectStream || m.embedurl ? 'text-green-400' : 'text-gray-400'
                  }`}
                >
                  {m.hasDirectStream || m.embedurl ? 'Watch Live →' : 'Score & Info →'}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      <LiveStreamModal
        target={
          selectedChannel
            ? { kind: 'tv', channel: selectedChannel }
            : selected
              ? { kind: 'football', match: selected }
              : null
        }
        sportsChannels={sportsChannels}
        onSelectChannel={(ch) => {
          setSelected(null);
          setSelectedChannel(ch);
        }}
        onClose={() => {
          setSelected(null);
          setSelectedChannel(null);
        }}
      />
    </div>
  );
};
