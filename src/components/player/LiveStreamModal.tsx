import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { X, Lock, Radio, Tv, Trophy, AlertCircle } from 'lucide-react';
import { TvChannel, FootballMatch } from '../../lib/live-api';
import { useAuth } from '../../lib/auth';
import { usePaymentModal } from '../payment/PaymentModal';

type LiveTarget =
  | { kind: 'tv'; channel: TvChannel }
  | { kind: 'football'; match: FootballMatch };

export const LiveStreamModal: React.FC<{
  target: LiveTarget | null;
  onClose: () => void;
}> = ({ target, onClose }) => {
  const { hasActiveAccess, user } = useAuth();
  const { openPaymentModal } = usePaymentModal();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [selectedStreamIdx, setSelectedStreamIdx] = useState(0);
  const [streamError, setStreamError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedStreamIdx(0);
    setStreamError(null);
  }, [target]);

  const activeFootballStream =
    target?.kind === 'football'
      ? target.match.streams?.[selectedStreamIdx] || null
      : null;

  const hlsUrl =
    target?.kind === 'tv'
      ? target.channel.streamurl || target.channel.playingurl || ''
      : activeFootballStream?.kind === 'hls'
        ? activeFootballStream.streamurl || activeFootballStream.playerurl || ''
        : target?.kind === 'football' && target.match.streamkind === 'hls'
          ? target.match.streamurl || target.match.playerurl || ''
          : '';

  const useEmbed =
    target?.kind === 'football' &&
    Boolean(target.match.embedurl) &&
    (!hlsUrl || activeFootballStream?.kind === 'dash');

  useEffect(() => {
    if (!target || !hasActiveAccess || useEmbed || !hlsUrl) return;
    const video = videoRef.current;
    if (!video) return;

    setStreamError(null);
    let hls: Hls | null = null;

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = hlsUrl;
      video.play().catch(() => {});
    } else if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: true });
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          setStreamError('Live stream is temporarily unavailable or blocked on your network.');
        }
      });
    } else {
      video.src = hlsUrl;
      video.play().catch(() => {});
    }

    return () => {
      if (hls) {
        hls.destroy();
      }
      video.removeAttribute('src');
      video.load();
    };
  }, [target, hasActiveAccess, useEmbed, hlsUrl]);

  if (!target) return null;

  const title =
    target.kind === 'tv' ? target.channel.name : target.match.headline;
  const subtitle =
    target.kind === 'tv'
      ? `${target.channel.category} • ${target.channel.currentShow || target.channel.vj || 'Live Broadcast'}`
      : `${target.match.league} • ${target.match.statusLabel}`;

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
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Player Area */}
        <div className="relative aspect-video bg-black flex items-center justify-center">
          {!hasActiveAccess ? (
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
          ) : useEmbed && target.kind === 'football' && target.match.embedurl ? (
            <iframe
              src={target.match.embedurl}
              title={title}
              allow="autoplay; fullscreen; encrypted-media"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : hlsUrl ? (
            <>
              <video
                ref={videoRef}
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain bg-black"
              />
              {streamError && (
                <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <AlertCircle className="w-9 h-9 text-rose-400" />
                  <p className="text-xs text-gray-200 max-w-sm">{streamError}</p>
                  {target.kind === 'football' && target.match.embedurl && (
                    <a
                      href={target.match.embedurl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2 rounded bg-green-600 hover:bg-green-500 text-white text-xs font-bold"
                    >
                      Open Stream Player
                    </a>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="p-6 text-center space-y-2">
              <AlertCircle className="w-9 h-9 text-amber-400 mx-auto" />
              <p className="text-xs text-gray-300">
                {target.kind === 'football'
                  ? 'Match stream will go live closer to kickoff.'
                  : 'Stream link is currently unavailable for this channel.'}
              </p>
            </div>
          )}
        </div>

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
