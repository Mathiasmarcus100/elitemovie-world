import React, { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  X,
  Lock,
  Radio,
  Tv,
  Trophy,
  AlertCircle,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Settings,
} from 'lucide-react';
import { TvChannel, FootballMatch } from '../../lib/live-api';
import { useAuth } from '../../lib/auth';
import { usePaymentModal } from '../payment/PaymentModal';

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 5];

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
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [selectedStreamIdx, setSelectedStreamIdx] = useState(0);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [rotated, setRotated] = useState(false);
  const [nativeLandscapeLocked, setNativeLandscapeLocked] = useState(false);
  const [showControls, setShowControls] = useState(true);

  const resetHideTimer = useCallback(() => {
    setShowControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (isPlaying) {
      hideTimer.current = setTimeout(() => setShowControls(false), 5000);
    }
  }, [isPlaying]);

  useEffect(() => {
    setSelectedStreamIdx(0);
    setStreamError(null);
    setPlaybackRate(1);
    setShowSpeedMenu(false);
    setRotated(false);
    setNativeLandscapeLocked(false);
  }, [target]);

  useEffect(() => {
    if (isPlaying) {
      hideTimer.current = setTimeout(() => setShowControls(false), 5000);
    } else {
      setShowControls(true);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    }
    return () => { if (hideTimer.current) clearTimeout(hideTimer.current); };
  }, [isPlaying]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('ew-player-fullscreen', { detail: { active: isFullscreen || rotated } }));
    return () => {
      window.dispatchEvent(new CustomEvent('ew-player-fullscreen', { detail: { active: false } }));
    };
  }, [isFullscreen, rotated]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRotated(false);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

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
    setIsBuffering(true);
    let hls: Hls | null = null;

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = hlsUrl;
      video.playbackRate = playbackRate;
      video.play().catch(() => setIsBuffering(false));
    } else if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: true });
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.playbackRate = playbackRate;
        video.play().catch(() => setIsBuffering(false));
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          setIsBuffering(false);
          setStreamError('Live stream is temporarily unavailable or blocked on your network.');
        }
      });
    } else {
      video.src = hlsUrl;
      video.playbackRate = playbackRate;
      video.play().catch(() => setIsBuffering(false));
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
        <div className={rotated ? 'fixed inset-0 z-[60] bg-black flex items-center justify-center overflow-hidden' : ''}>
        <div
          ref={playerContainerRef}
          onMouseMove={resetHideTimer}
          onTouchStart={resetHideTimer}
          onClick={() => { if (!showControls) resetHideTimer(); }}
          className={`relative bg-black flex items-center justify-center overflow-hidden group select-none ${rotated ? 'shrink-0' : 'aspect-video w-full'}`}
          style={
            rotated
              ? { width: '100vh', height: '100vw', transform: 'rotate(90deg)' }
              : { height: isFullscreen ? '100%' : undefined }
          }
        >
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
                autoPlay
                playsInline
                onClick={() => {
                  const v = videoRef.current;
                  if (!v) return;
                  if (v.paused) v.play().catch(() => {});
                  else v.pause();
                  resetHideTimer();
                }}
                onPlay={() => { setIsPlaying(true); setIsBuffering(false); }}
                onPause={() => setIsPlaying(false)}
                onWaiting={() => setIsBuffering(true)}
                onCanPlay={() => setIsBuffering(false)}
                onVolumeChange={() => {
                  if (videoRef.current) {
                    setVolume(videoRef.current.volume);
                    setIsMuted(videoRef.current.muted);
                  }
                }}
                className="w-full h-full object-contain bg-black cursor-pointer"
              />

              {isBuffering && !streamError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10 bg-black/30">
                  <div className="w-12 h-12 rounded-full border-4 border-white/20 border-t-green-500 animate-spin" />
                  <p className="mt-3 text-xs text-white/80 font-medium">Loading live stream…</p>
                </div>
              )}

              {/* Top overlay inside player (visible in fullscreen & rotated mode) */}
              <div
                className={`absolute top-0 left-0 right-0 p-3 flex items-center space-x-2 bg-gradient-to-b from-black/80 to-transparent transition-opacity duration-500 pointer-events-none z-10 ${showControls ? 'opacity-100' : 'opacity-0'}`}
              >
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600/90 text-white uppercase shrink-0">
                  <Radio className="w-2.5 h-2.5 animate-pulse" />
                  LIVE
                </span>
                <span className="text-xs font-semibold text-white/90 drop-shadow truncate">{title}</span>
              </div>

              {/* Centre Play button when paused */}
              {!streamError && !isPlaying && !isBuffering && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                  <button
                    type="button"
                    onClick={() => {
                      const v = videoRef.current;
                      if (!v) return;
                      v.play().catch(() => {});
                      resetHideTimer();
                    }}
                    className="pointer-events-auto w-14 h-14 rounded-full bg-green-600/90 hover:bg-green-500 text-white flex items-center justify-center shadow-2xl transition-transform hover:scale-105"
                    aria-label="Play stream"
                  >
                    <Play className="w-7 h-7 fill-white ml-1" />
                  </button>
                </div>
              )}

              {showSpeedMenu && (
                <div className="absolute bottom-20 right-4 bg-black/95 border border-white/20 rounded-lg overflow-hidden z-30 shadow-xl">
                  <div className="px-3 py-1.5 text-[10px] text-gray-400 border-b border-white/10 font-bold">PLAYBACK SPEED</div>
                  {SPEED_OPTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setPlaybackRate(s);
                        if (videoRef.current) videoRef.current.playbackRate = s;
                        setShowSpeedMenu(false);
                        resetHideTimer();
                      }}
                      className={`w-full text-left px-4 py-1.5 text-xs transition-colors ${playbackRate === s ? 'bg-green-600 text-white font-bold' : 'text-gray-200 hover:bg-white/10'}`}
                    >
                      {s === 1 ? 'Normal (1×)' : `${s}×`}
                    </button>
                  ))}
                </div>
              )}

              {/* Controls Bar matching movie VideoPlayer */}
              <div
                className={`absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-3 sm:p-4 transition-opacity duration-500 z-10 ${showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
              >
                {/* Live status bar */}
                <div className="flex items-center space-x-2 mb-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-400 uppercase shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                    LIVE
                  </span>
                  <div className="flex-1 h-1.5 bg-white/15 rounded-full overflow-hidden">
                    <div className="h-full w-full bg-green-500/80 rounded-full" />
                  </div>
                  <span className="text-[10px] font-mono text-neutral-400 shrink-0">{subtitle}</span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const v = videoRef.current;
                        if (!v) return;
                        if (v.paused) v.play().catch(() => {});
                        else v.pause();
                        resetHideTimer();
                      }}
                      className="p-2 rounded-full bg-green-600 hover:bg-green-500 text-white transition-colors"
                    >
                      {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const v = videoRef.current;
                          if (!v) return;
                          v.muted = !v.muted;
                          setIsMuted(v.muted);
                          resetHideTimer();
                        }}
                        className="text-neutral-300 hover:text-white transition-colors p-1"
                      >
                        {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={isMuted ? 0 : volume}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setVolume(val);
                          if (videoRef.current) {
                            videoRef.current.volume = val;
                            videoRef.current.muted = val === 0;
                          }
                          setIsMuted(val === 0);
                          resetHideTimer();
                        }}
                        className="w-16 sm:w-20 h-1 bg-white/20 rounded-full appearance-none cursor-pointer accent-green-500"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSpeedMenu((m) => !m)}
                      className="p-1.5 text-neutral-300 hover:text-white transition-colors flex items-center gap-1 text-[10px] font-bold"
                      title="Playback Speed"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{playbackRate}×</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const nextRotated = !(rotated || nativeLandscapeLocked);
                        if ('screen' in window && 'orientation' in window.screen) {
                          try {
                            const so = (window.screen as unknown as { orientation: { lock?: (o: string) => Promise<void>; unlock?: () => void } }).orientation;
                            if (nextRotated && so.lock) {
                              if (!document.fullscreenElement && playerContainerRef.current?.requestFullscreen) {
                                await playerContainerRef.current.requestFullscreen();
                              }
                              await so.lock('landscape');
                              setNativeLandscapeLocked(true);
                              setRotated(false);
                              resetHideTimer();
                              return;
                            } else if (!nextRotated && so.unlock) {
                              so.unlock();
                              setNativeLandscapeLocked(false);
                              if (document.fullscreenElement && document.exitFullscreen) {
                                await document.exitFullscreen().catch(() => {});
                              }
                            }
                          } catch { /* fallback to CSS rotation */ }
                        }
                        setNativeLandscapeLocked(false);
                        setRotated(nextRotated);
                        resetHideTimer();
                      }}
                      className="p-1.5 text-neutral-300 hover:text-white transition-colors"
                      title="Rotate Screen"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const container = playerContainerRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> }) | null;
                        const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
                        const doc = document as Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };
                        if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
                          if (container?.requestFullscreen) await container.requestFullscreen().catch(() => {});
                          else if (container?.webkitRequestFullscreen) await container.webkitRequestFullscreen().catch(() => {});
                          else if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
                        } else {
                          if (doc.exitFullscreen) await doc.exitFullscreen().catch(() => {});
                          else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen().catch(() => {});
                        }
                      }}
                      className="p-1.5 text-neutral-300 hover:text-white transition-colors"
                      title="Fullscreen"
                    >
                      {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
              {streamError && (
                <div className="absolute inset-0 z-20 bg-black/90 flex flex-col items-center justify-center p-6 text-center space-y-3">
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
