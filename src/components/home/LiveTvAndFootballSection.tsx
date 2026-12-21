import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Tv, Trophy, Radio, Play } from 'lucide-react';
import {
  fetchTvChannels,
  fetchFootballMatches,
  TvChannel,
  FootballMatch,
} from '../../lib/live-api';
import { LiveStreamModal } from '../player/LiveStreamModal';

function ChannelCoverCard({
  channel,
  onSelect,
}: {
  channel: TvChannel;
  onSelect: (ch: TvChannel) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={() => onSelect(channel)}
      className="group relative text-left rounded-lg overflow-hidden border border-gray-800 hover:border-green-500/70 bg-[#060817] transition-all duration-300 hover:-translate-y-1 shadow-lg"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-slate-900 via-[#0a192f] to-[#010318]">
        {channel.thumbnail && !imgFailed ? (
          <img
            src={channel.thumbnail}
            alt={channel.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 brightness-75 group-hover:brightness-90"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center opacity-40">
            <Tv className="w-12 h-12 text-rose-400" />
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#010318] via-[#010318]/45 to-transparent" />

        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider uppercase bg-rose-600 text-white">
            <Radio className="w-2.5 h-2.5 animate-pulse" />
            {channel.resolution || 'LIVE HD'}
          </span>
          {channel.viewers && (
            <span className="px-2 py-0.5 rounded bg-black/60 text-[10px] font-semibold text-gray-200">
              {channel.viewers}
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
            {channel.name}
          </h3>
          <p className="text-[11px] text-gray-300 truncate mt-0.5">
            {channel.currentShow || channel.category}
          </p>
        </div>
      </div>
    </button>
  );
}

function MatchCoverCard({
  match,
  onSelect,
}: {
  match: FootballMatch;
  onSelect: (m: FootballMatch) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(match)}
      className="group relative text-left rounded-lg overflow-hidden border border-gray-800 hover:border-green-500/70 bg-gradient-to-br from-emerald-950/70 via-[#060817] to-[#010318] p-4 transition-all duration-300 hover:-translate-y-1 shadow-lg flex flex-col justify-between min-h-[170px]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 truncate">
          {match.league}
        </span>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold uppercase shrink-0 ${
            match.isLive ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-300'
          }`}
        >
          {match.isLive && <Radio className="w-2.5 h-2.5 animate-pulse" />}
          {match.statusLabel}
        </span>
      </div>

      {/* Teams & Score */}
      <div className="my-3 flex items-center justify-between gap-2">
        <div className="flex flex-col items-center text-center w-[38%]">
          {match.homeLogo ? (
            <img
              src={match.homeLogo}
              alt={match.homeTeam}
              loading="lazy"
              className="w-10 h-10 object-contain mb-1.5"
            />
          ) : (
            <Trophy className="w-8 h-8 text-amber-400 mb-1.5" />
          )}
          <span className="text-xs font-bold text-white line-clamp-2 leading-tight">
            {match.homeTeam}
          </span>
        </div>

        <div className="text-center shrink-0">
          {match.scoreAvailable ? (
            <div className="text-lg font-black text-green-400 tracking-wider">
              {match.homeScore ?? 0} - {match.awayScore ?? 0}
            </div>
          ) : (
            <div className="text-xs font-black text-gray-400 uppercase">VS</div>
          )}
        </div>

        <div className="flex flex-col items-center text-center w-[38%]">
          {match.awayLogo ? (
            <img
              src={match.awayLogo}
              alt={match.awayTeam}
              loading="lazy"
              className="w-10 h-10 object-contain mb-1.5"
            />
          ) : (
            <Trophy className="w-8 h-8 text-amber-400 mb-1.5" />
          )}
          <span className="text-xs font-bold text-white line-clamp-2 leading-tight">
            {match.awayTeam}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5 text-[11px] text-gray-400">
        <span className="truncate">{match.channelName || match.venue || 'Match Feed'}</span>
        <span className="text-green-400 font-bold shrink-0 group-hover:underline">
          {match.hasDirectStream || match.embedurl ? 'Watch →' : 'Info →'}
        </span>
      </div>
    </button>
  );
}

export const LiveTvAndFootballSection: React.FC = () => {
  const [channels, setChannels] = useState<TvChannel[]>([]);
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<
    | { kind: 'tv'; channel: TvChannel }
    | { kind: 'football'; match: FootballMatch }
    | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [chRes, fbRes] = await Promise.allSettled([
          fetchTvChannels(),
          fetchFootballMatches(),
        ]);
        if (cancelled) return;
        if (chRes.status === 'fulfilled') setChannels(chRes.value);
        if (fbRes.status === 'fulfilled') setMatches(fbRes.value.matches);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const topChannels = channels.slice(0, 8);
  const topMatches = [
    ...matches.filter((m) => m.isLive),
    ...matches.filter((m) => !m.isLive),
  ].slice(0, 8);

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
                {channels.length > 0 && (
                  <span className="text-xs font-bold text-gray-400">({channels.length})</span>
                )}
              </h2>
              <p className="text-xs text-gray-400">
                Live Ugandan &amp; international TV stations streaming directly from the API
              </p>
            </div>
          </div>
          <Link
            to="/tv-channels"
            className="text-xs font-bold text-green-400 hover:text-green-300 transition-colors shrink-0"
          >
            All Channels →
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="aspect-video rounded-lg bg-white/5 animate-pulse" />
            ))}
          </div>
        ) : topChannels.length === 0 ? (
          <div className="p-6 rounded-lg bg-[#060817] border border-gray-800 text-xs text-gray-400">
            TV channels are currently unavailable.{' '}
            <Link to="/tv-channels" className="text-green-400 underline">
              Try Live TV page
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {topChannels.map((ch) => (
              <ChannelCoverCard
                key={ch.id}
                channel={ch}
                onSelect={(c) => setTarget({ kind: 'tv', channel: c })}
              />
            ))}
          </div>
        )}
      </div>

      {/* Live Football & Sports */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-1.5 h-6 bg-green-500 rounded-full inline-block" />
            <div>
              <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-400" />
                Live Football &amp; Fixtures
                {matches.length > 0 && (
                  <span className="text-xs font-bold text-gray-400">({matches.length})</span>
                )}
              </h2>
              <p className="text-xs text-gray-400">
                Live scores, match streams &amp; upcoming fixtures from the Football API
              </p>
            </div>
          </div>
          <Link
            to="/football"
            className="text-xs font-bold text-green-400 hover:text-green-300 transition-colors shrink-0"
          >
            All Matches →
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-44 rounded-lg bg-white/5 animate-pulse" />
            ))}
          </div>
        ) : topMatches.length === 0 ? (
          <div className="p-6 rounded-lg bg-[#060817] border border-gray-800 text-xs text-gray-400">
            No football matches returned right now.{' '}
            <Link to="/football" className="text-green-400 underline">
              Open Football page
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {topMatches.map((m) => (
              <MatchCoverCard
                key={m.id}
                match={m}
                onSelect={(match) => setTarget({ kind: 'football', match })}
              />
            ))}
          </div>
        )}
      </div>

      <LiveStreamModal target={target} onClose={() => setTarget(null)} />
    </section>
  );
};
