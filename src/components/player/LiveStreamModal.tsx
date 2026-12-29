import React, { useEffect, useState } from 'react';
import { X, Lock, Radio, Tv, Trophy, AlertCircle } from 'lucide-react';
import { TvChannel, FootballMatch, SportsChannelSummary } from '../../lib/live-api';
import { useAuth } from '../../lib/auth';
import { usePaymentModal } from '../payment/PaymentModal';
import { VideoPlayer } from './VideoPlayer';

type LiveTarget =
  | { kind: 'tv'; channel: TvChannel }
  | { kind: 'football'; match: FootballMatch };

export const LiveStreamModal: React.FC<{
  target: LiveTarget | null;
  sportsChannels?: SportsChannelSummary[];
  onSelectChannel?: (ch: TvChannel) => void;
  onClose: () => void;
}> = ({ target, sportsChannels = [], onSelectChannel, onClose }) => {
  const { hasActiveAccess, user } = useAuth();
  const { openPaymentModal } = usePaymentModal();
  const [selectedStreamIdx, setSelectedStreamIdx] = useState(0);

  useEffect(() => {
    setSelectedStreamIdx(0);
  }, [target]);

  if (!target) return null;

  const activeFootballStream =
    target.kind === 'football'
      ? target.match.streams?.[selectedStreamIdx] || null
      : null;

  const isDirectMediaUrl = (url: string) =>
    Boolean(url) &&
    (/\.(m3u8|mp4|webm|ogg)(\?|$)/i.test(url) || /\/stream\//i.test(url));

  const candidateUrl =
    target.kind === 'tv'
      ? target.channel.streamurl || target.channel.playingurl || ''
      : activeFootballStream?.streamurl ||
        activeFootballStream?.playerurl ||
        target.match.streamurl ||
        target.match.playerurl ||
        '';

  const hlsUrl =
    target.kind === 'tv'
      ? candidateUrl
      : activeFootballStream?.kind === 'hls' ||
          target.match.streamkind === 'hls' ||
          isDirectMediaUrl(candidateUrl)
        ? candidateUrl
        : '';

  const fallbackEmbedUrl =
    target.kind === 'football'
      ? target.match.embedurl ||
        (!isDirectMediaUrl(candidateUrl) ? candidateUrl : undefined) ||
        activeFootballStream?.playerurl
      : undefined;

  const useEmbed =
    target.kind === 'football' &&
    Boolean(fallbackEmbedUrl) &&
    (!hlsUrl || activeFootballStream?.kind === 'dash' || activeFootballStream?.kind === 'embed');

  const title =
    target.kind === 'tv' ? target.channel.name : target.match.headline;
  const subtitle =
    target.kind === 'tv'
      ? `${target.channel.category} • ${target.channel.currentShow || target.channel.vj || 'Live Broadcast'}`
      : `${target.match.league} • ${target.match.statusLabel}`;
  const poster =
    target.kind === 'tv' ? target.channel.thumbnail : undefined;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-xl bg-[#060817] border border-gray-800 overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800">
          <div className="flex items-center gap-2.5 min-w-0">
            {target.kind === 'tv' ? (
              <Tv className="w-5 h-5 text-rose-400 shrink-0" />
            ) : (
              <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
            )}
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-white truncate flex items-center gap-2">
                {title}
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600 text-[10px] font-bold uppercase text-white shrink-0">
                  <Radio className="w-2.5 h-2.5 animate-pulse" />
                  LIVE
                </span>
              </h3>
              <p className="text-[11px] text-gray-400 truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white"
            aria-label="Close player"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Player Area — uses the exact same VideoPlayer as Movies */}
        {!hasActiveAccess ? (
          <div className="aspect-video w-full bg-black flex items-center justify-center">
            <div className="p-6 text-center max-w-md space-y-4">
              <Lock className="w-10 h-10 text-amber-400 mx-auto" />
              <h4 className="text-base font-bold text-white">VIP Access Required</h4>
              <p className="text-xs text-gray-400">
                {user
                  ? 'Activate a Daily, Weekly, or Monthly VIP plan to watch Live TV & Football.'
                  : 'Sign in and activate VIP access to watch Live TV & Football.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openPaymentModal();
                }}
                className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs transition-colors"
              >
                Unlock VIP Access
              </button>
            </div>
          </div>
        ) : useEmbed && target.kind === 'football' && fallbackEmbedUrl ? (
          <div className="aspect-video w-full bg-black">
            <iframe
              src={fallbackEmbedUrl}
              title={title}
              allow="autoplay; fullscreen; encrypted-media"
              allowFullScreen
              className="w-full h-full border-0"
            />
          </div>
        ) : hlsUrl ? (
          <VideoPlayer
            key={`${target.kind}-${target.kind === 'tv' ? target.channel.id : target.match.id}-${selectedStreamIdx}`}
            streamUrl={hlsUrl}
            poster={poster}
            title={title}
            isLive
            subtitle={subtitle}
            fallbackEmbedUrl={fallbackEmbedUrl}
          />
        ) : (
          <div className="aspect-video w-full bg-black flex items-center justify-center p-4">
            <div className="p-4 sm:p-6 text-center space-y-3 max-w-lg">
              {target.kind === 'football' ? (
                <>
                  <div className="flex items-center justify-center gap-4 text-white font-black text-base sm:text-lg">
                    <span>{target.match.homeTeam}</span>
                    <span className="px-2.5 py-1 rounded bg-green-600/20 border border-green-500/40 text-green-400">
                      {target.match.scoreAvailable
                        ? `${target.match.homeScore ?? 0} - ${target.match.awayScore ?? 0}`
                        : 'VS'}
                    </span>
                    <span>{target.match.awayTeam}</span>
                  </div>
                  <p className="text-xs text-amber-300 font-semibold flex items-center justify-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {target.match.isLive
                      ? 'No dedicated video stream is available for this specific match (live score updates only).'
                      : 'Match stream will go live closer to kickoff if broadcast.'}
                  </p>
                  {sportsChannels.length > 0 && onSelectChannel && (
                    <div className="pt-2 space-y-2">
                      <p className="text-[11px] text-gray-400">
                        Try a live sports TV channel instead:
                      </p>
                      <div className="flex flex-wrap justify-center gap-1.5">
                        {sportsChannels.map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() =>
                              onSelectChannel({
                                id: ch.id,
                                name: ch.name,
                                category: ch.category || 'Sports',
                                streamurl: ch.streamurl,
                                playingurl: ch.streamurl,
                              })
                            }
                            className="px-2.5 py-1 rounded-full bg-green-600/15 hover:bg-green-600/30 border border-green-500/40 text-[11px] font-bold text-green-300 transition-colors"
                          >
                            {ch.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <AlertCircle className="w-9 h-9 text-amber-400 mx-auto" />
                  <p className="text-xs text-gray-300">
                    Stream link is currently unavailable for this channel.
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {/* Stream switcher for Football matches with multiple feeds */}
        {target.kind === 'football' &&
          hasActiveAccess &&
          Array.isArray(target.match.streams) &&
          target.match.streams.length > 0 && (
            <div className="px-4 py-3 border-t border-gray-800 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-gray-400 mr-1">Feeds:</span>
              {target.match.streams.map((s, idx) => (
                <button
                  key={`${s.name}-${idx}`}
                  type="button"
                  onClick={() => setSelectedStreamIdx(idx)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                    selectedStreamIdx === idx
                      ? 'bg-green-600 text-white'
                      : 'bg-white/5 text-gray-300 hover:bg-white/10'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
      </div>
    </div>
  );
};
