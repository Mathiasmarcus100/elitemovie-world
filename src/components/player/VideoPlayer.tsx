import React, { useRef, useState, useEffect, useCallback } from 'react';
import Hls from 'hls.js';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCcw,
  RotateCw,
  AlertCircle,
  ShieldAlert,
  Settings,
  Download,
  Radio,
} from 'lucide-react';
import { startMovieDownload, DownloadQuality } from '../../lib/download';
import { DownloadQualityModal } from '../movie/DownloadQualityModal';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';

interface VideoPlayerProps {
  streamUrl?: string;
  poster?: string;
  title: string;
  vjName?: string | null;
  isLive?: boolean;
  subtitle?: string;
  fallbackEmbedUrl?: string;
  externalMetadata?: Record<string, unknown>;
  onProgress?: (progressSeconds: number, durationSeconds: number) => void;
  initialProgressSeconds?: number;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 5];

type PicturePreset = 'auto' | '2160p' | '1440p' | '1080p' | '720p' | '480p' | 'custom';

interface CustomPictureSettings {
  brightness: number;
  contrast: number;
  saturate: number;
}

const DEFAULT_CUSTOM_PICTURE: CustomPictureSettings = {
  brightness: 104,
  contrast: 108,
  saturate: 112,
};

const PICTURE_PRESETS: Array<{ id: PicturePreset; label: string; short: string; filter: string }> = [
  { id: 'auto', label: 'Auto (Original)', short: 'HD', filter: 'none' },
  { id: '2160p', label: '2160p 4K (Ultra)', short: '4K', filter: 'contrast(1.14) saturate(1.15) brightness(1.04)' },
  { id: '1440p', label: '1440p QHD (Crisp)', short: '1440p', filter: 'contrast(1.10) saturate(1.12) brightness(1.03)' },
  { id: '1080p', label: '1080p FHD (Enhanced)', short: '1080p', filter: 'contrast(1.06) saturate(1.08) brightness(1.02)' },
  { id: '720p', label: '720p HD', short: '720p', filter: 'contrast(1.02) saturate(1.03)' },
  { id: '480p', label: '480p SD', short: '480p', filter: 'none' },
];

interface HlsQualityLevel {
  index: number;
  height: number;
  bitrate: number;
  label: string;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  streamUrl,
  poster,
  title,
  vjName,
  isLive = false,
  subtitle,
  fallbackEmbedUrl,
  externalMetadata,
  onProgress,
  initialProgressSeconds = 0,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [hlsLevels, setHlsLevels] = useState<HlsQualityLevel[]>([]);
  const [selectedHlsLevel, setSelectedHlsLevel] = useState<number>(-1);
  const [picturePreset, setPicturePreset] = useState<PicturePreset>(() => {
    try {
      const saved = localStorage.getItem('ew_picture_preset') as PicturePreset | null;
      return saved || '1080p';
    } catch {
      return '1080p';
    }
  });
  const [customPicture, setCustomPicture] = useState<CustomPictureSettings>(() => {
    try {
      const raw = localStorage.getItem('ew_custom_picture');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.brightness === 'number' && typeof parsed?.contrast === 'number' && typeof parsed?.saturate === 'number') {
          return parsed;
        }
      }
    } catch { /* ignore */ }
    return DEFAULT_CUSTOM_PICTURE;
  });
  const hlsRef = useRef<Hls | null>(null);
  const [rotated, setRotated] = useState(false);
  const [nativeLandscapeLocked, setNativeLandscapeLocked] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [activeSrc, setActiveSrc] = useState<string | undefined>(streamUrl);
  const [useFallbackEmbed, setUseFallbackEmbed] = useState(false);
  const triedFallbackRef = useRef(false);
  const triedProxyRef = useRef(false);
  const stallTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appliedInitialProgress = useRef(false);
  const initialProgressRef = useRef(initialProgressSeconds);
  initialProgressRef.current = initialProgressSeconds;
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;

  const isAuthorizedStream = !!streamUrl;

  const resetHideTimer = useCallback(() => {
    setShowControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (isPlaying) {
      hideTimer.current = setTimeout(() => setShowControls(false), 5000);
    }
  }, [isPlaying]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('ew-player-fullscreen', { detail: { active: isFullscreen || rotated } }));
    return () => {
      window.dispatchEvent(new CustomEvent('ew-player-fullscreen', { detail: { active: false } }));
    };
  }, [isFullscreen, rotated]);

  useEffect(() => {
    return () => { if (hideTimer.current) clearTimeout(hideTimer.current); };
  }, []);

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
    setActiveSrc(streamUrl);
    setUseFallbackEmbed(false);
    triedFallbackRef.current = false;
    triedProxyRef.current = false;
  }, [streamUrl, fallbackEmbedUrl]);

  const isHlsStream = Boolean(
    activeSrc &&
    (/\.m3u8(\?|$)/i.test(activeSrc) || (isLive && !/\.(mp4|webm|ogg|mpd)(\?|$)/i.test(activeSrc)))
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeSrc || !isHlsStream || useFallbackEmbed) return;

    let hls: Hls | null = null;
    let networkRetries = 0;
    let mediaRetries = 0;
    hlsRef.current = null;
    setHlsLevels([]);
    setSelectedHlsLevel(-1);
    setIsBuffering(true);
    setHasError(false);
    setErrorDetail(null);

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = activeSrc;
      video.playbackRate = playbackRateRef.current;
      video.play().catch(() => setIsBuffering(false));
    } else if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startLevel: -1,
        manifestLoadingTimeOut: 15000,
        levelLoadingTimeOut: 15000,
        fragLoadingTimeOut: 20000,
        manifestLoadingMaxRetry: 3,
        levelLoadingMaxRetry: 3,
        fragLoadingMaxRetry: 4,
      });
      hlsRef.current = hls;
      hls.loadSource(activeSrc);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        const levels: HlsQualityLevel[] = (data?.levels || [])
          .map((lvl, idx) => ({
            index: idx,
            height: Number(lvl.height || 0),
            bitrate: Number(lvl.bitrate || 0),
            label: lvl.height ? `${lvl.height}p${lvl.height >= 1080 ? ' FHD' : lvl.height >= 720 ? ' HD' : ''}` : `${Math.round((lvl.bitrate || 0) / 1000)} kbps`,
          }))
          .sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);
        setHlsLevels(levels);
        video.playbackRate = playbackRateRef.current;
        video.play().catch(() => setIsBuffering(false));
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
          networkRetries += 1;
          hls?.startLoad();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
          mediaRetries += 1;
          hls?.recoverMediaError();
          return;
        }
        if (fallbackEmbedUrl) {
          setIsBuffering(false);
          setHasError(false);
          setUseFallbackEmbed(true);
          return;
        }
        setIsBuffering(false);
        const status = Number(data?.response?.code || 0);
        setErrorDetail(
          status === 502 || status === 503
            ? 'Live channel is temporarily offline on the upstream server (502). Try another channel or retry shortly.'
            : 'Live stream is temporarily unavailable or blocked on your network.'
        );
        setHasError(true);
      });
    } else {
      video.src = activeSrc;
      video.playbackRate = playbackRateRef.current;
      video.play().catch(() => setIsBuffering(false));
    }

    return () => {
      if (hls) hls.destroy();
      hlsRef.current = null;
      video.removeAttribute('src');
      video.load();
    };
  }, [activeSrc, isHlsStream, useFallbackEmbed, fallbackEmbedUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setHasError(false);
    setErrorDetail(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setBufferedPct(0);
    appliedInitialProgress.current = false;

    const handleLoadedMetadata = () => {
      if (Number.isFinite(video.duration)) setDuration(video.duration);
      video.playbackRate = playbackRateRef.current;
      const resumeAt = initialProgressRef.current;
      if (resumeAt > 0 && !appliedInitialProgress.current) {
        appliedInitialProgress.current = true;
        if (!Number.isFinite(video.duration) || resumeAt < video.duration - 2) {
          video.currentTime = resumeAt;
        }
      }
    };
    const handleDurationChange = () => {
      if (Number.isFinite(video.duration)) setDuration(video.duration);
    };
    const handleVolumeChangeEv = () => { setVolume(video.volume); setIsMuted(video.muted); };
    const handleTimeUpdate = () => {
      setCurrentTime(video.currentTime);
      if (onProgressRef.current) onProgressRef.current(Math.floor(video.currentTime), Math.floor(video.duration || 0));
    };
    const handleEnded = () => { setIsPlaying(false); setIsBuffering(false); };
    // Buffering visibility: show spinner on waiting/stalled, hide once the
    // player has enough ahead. Also track buffered % for the timeline hint.
    const handleWaiting = () => { setIsBuffering(true); if (stallTimer.current) clearTimeout(stallTimer.current); };
    const handleStalled = () => { setIsBuffering(true); };
    const handleCanPlay = () => {
      setIsBuffering(false);
      if (stallTimer.current) clearTimeout(stallTimer.current);
    };
    const handlePlaying = () => {
      setIsPlaying(true);
      setIsBuffering(false);
      setHasError(false);
    };
    const handleProgress = () => {
      try {
        const v = videoRef.current;
        if (v && v.duration > 0 && v.buffered.length > 0) {
          const end = v.buffered.end(v.buffered.length - 1);
          setBufferedPct(Math.min(100, Math.round((end / v.duration) * 100)));
        }
      } catch { /* ignore */ }
    };
    const handleFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRotated(false);
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('durationchange', handleDurationChange);
    video.addEventListener('volumechange', handleVolumeChangeEv);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('ended', handleEnded);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('stalled', handleStalled);
    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('progress', handleProgress);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('durationchange', handleDurationChange);
      video.removeEventListener('volumechange', handleVolumeChangeEv);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('ended', handleEnded);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('stalled', handleStalled);
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('progress', handleProgress);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeSrc]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) {
      video.pause();
      setIsPlaying(false);
    } else {
      setHasError(false);
      video.play()
        .then(() => setIsPlaying(true))
        .catch(err => {
          if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') {
            setHasError(true);
          }
        });
    }
    resetHideTimer();
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!videoRef.current) return;
    const t = Number(e.target.value);
    videoRef.current.currentTime = t;
    setCurrentTime(t);
    resetHideTimer();
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
    // Sync volume state: when unmuted, keep the volume; when muted, volume is 0
    if (!video.muted && video.volume === 0) {
      video.volume = 1;
      setVolume(1);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const v = Number(e.target.value);
    video.volume = v;
    video.muted = v === 0;
    setVolume(v);
    setIsMuted(video.muted);
  };

  const toggleFullscreen = async () => {
    const container = containerRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> }) | null;
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    const doc = document as Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };

    if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
      if (container?.requestFullscreen) {
        try {
          await container.requestFullscreen();
          return;
        } catch { /* fallback below */ }
      }
      if (container?.webkitRequestFullscreen) {
        try {
          await container.webkitRequestFullscreen();
          return;
        } catch { /* fallback below */ }
      }
      if (video?.webkitEnterFullscreen) {
        try {
          video.webkitEnterFullscreen();
          return;
        } catch { /* ignore */ }
      }
    } else {
      try {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } catch { /* ignore */ }
    }
  };

  const handleRotate = async () => {
    const nextRotated = !(rotated || nativeLandscapeLocked);
    if ('screen' in window && 'orientation' in window.screen) {
      try {
        const so = (window.screen as unknown as { orientation: { lock?: (o: string) => Promise<void>; unlock?: () => void } }).orientation;
        if (nextRotated && so.lock) {
          if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
            await containerRef.current.requestFullscreen();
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
      } catch {
        // Fallback to CSS rotated fullscreen overlay when orientation lock is unsupported
      }
    }
    setNativeLandscapeLocked(false);
    setRotated(nextRotated);
    resetHideTimer();
  };

  const changeSpeed = (speed: number) => {
    setPlaybackRate(speed);
    if (videoRef.current) videoRef.current.playbackRate = speed;
    setShowSpeedMenu(false);
    resetHideTimer();
  };

  const selectPicturePreset = (preset: PicturePreset) => {
    setPicturePreset(preset);
    try { localStorage.setItem('ew_picture_preset', preset); } catch { /* ignore */ }
    if (preset !== 'custom') setShowQualityMenu(false);
    resetHideTimer();
  };

  const updateCustomPicture = (patch: Partial<CustomPictureSettings>) => {
    setCustomPicture((prev) => {
      const next = { ...prev, ...patch };
      try { localStorage.setItem('ew_custom_picture', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    setPicturePreset('custom');
    try { localStorage.setItem('ew_picture_preset', 'custom'); } catch { /* ignore */ }
  };

  const selectHlsLevel = (levelIdx: number) => {
    setSelectedHlsLevel(levelIdx);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIdx;
    }
    setShowQualityMenu(false);
    resetHideTimer();
  };

  const videoFilter =
    picturePreset === 'custom'
      ? `brightness(${customPicture.brightness / 100}) contrast(${customPicture.contrast / 100}) saturate(${customPicture.saturate / 100})`
      : PICTURE_PRESETS.find((p) => p.id === picturePreset)?.filter || 'none';

  const activeQualityBadge =
    hlsLevels.length > 1 && selectedHlsLevel !== -1
      ? `${hlsLevels.find((l) => l.index === selectedHlsLevel)?.height || ''}p`
      : picturePreset === 'custom'
        ? 'Custom'
        : PICTURE_PRESETS.find((p) => p.id === picturePreset)?.short || 'HD';

  const handleDownload = () => {
    if (!streamUrl) return;
    setShowDownloadModal(true);
  };

  const handleConfirmDownload = async (quality: DownloadQuality) => {
    setShowDownloadModal(false);
    if (!streamUrl) return;
    setDownloadNotice(null);
    try {
      await startMovieDownload(streamUrl, title, { quality, externalMetadata });
      setDownloadNotice('Download started — check your downloads.');
      setTimeout(() => setDownloadNotice(null), 4000);
    } catch (err) {
      setDownloadNotice(err instanceof Error ? err.message : 'Download failed. Please try again.');
      setTimeout(() => setDownloadNotice(null), 5000);
    }
  };

  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    return h > 0
      ? `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`
      : `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  if (useFallbackEmbed && fallbackEmbedUrl) {
    return (
      <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-white/10">
        <iframe
          src={fallbackEmbedUrl}
          title={title}
          allow="autoplay; fullscreen; encrypted-media"
          allowFullScreen
          className="w-full h-full border-0"
        />
      </div>
    );
  }

  if (!isAuthorizedStream) {
    return (
      <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-neutral-900 border border-white/10 flex flex-col items-center justify-center p-8 text-center">
        {poster && (
          <img src={poster} alt={title} className="absolute inset-0 w-full h-full object-cover opacity-20 filter blur-sm" />
        )}
        <div className="relative z-10 max-w-md space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-bold text-white">Stream Not Available</h3>
          <p className="text-xs text-neutral-300 leading-relaxed">
            Stream link not available yet for this title. Check back soon or contact support.
          </p>
          <div className="p-3 rounded-lg bg-white/5 border border-white/10 text-xs text-neutral-400">
            Status: <span className="text-amber-400 font-medium">Coming Soon • Video Stream Unavailable</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={rotated ? 'fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden' : ''}>
      <div
        ref={containerRef}
        onMouseMove={resetHideTimer}
        onTouchStart={resetHideTimer}
        onClick={() => { if (!showControls) resetHideTimer(); }}
        className={`relative overflow-hidden bg-black group select-none shadow-2xl ${rotated ? 'shrink-0' : 'w-full'}`}
        style={
          rotated
            ? { width: '100vh', height: '100vw', transform: 'rotate(90deg)', borderRadius: '0px' }
            : { aspectRatio: isFullscreen ? undefined : '16/9', height: isFullscreen ? '100%' : undefined, borderRadius: isFullscreen ? '0px' : '12px' }
        }
      >
      <video
        ref={videoRef}
        src={isHlsStream ? undefined : activeSrc}
        poster={poster}
        autoPlay
        preload="auto"
        className="w-full h-full object-contain cursor-pointer"
        style={{ filter: videoFilter }}
        onClick={togglePlay}
        onPlay={() => { setIsPlaying(true); setHasError(false); }}
        onPause={() => setIsPlaying(false)}
        onError={async () => {
          if (isHlsStream) return;
          // 1. If /stream/<id> fails (e.g. upstream returned HTML/502), try /download/<id> once
          if (activeSrc && /\/stream\//i.test(activeSrc) && !triedFallbackRef.current) {
            triedFallbackRef.current = true;
            setActiveSrc(activeSrc.replace(/\/stream\//i, '/download/'));
            setIsBuffering(true);
            return;
          }
          // 2. If direct upstream fails (e.g. ISP blocks upstream host without VPN),
          //    route via /api/download proxy using a signed ticket.
          let upstreamStatus = 0;
          if (streamUrl && /^https?:\/\//i.test(streamUrl) && !triedProxyRef.current && isSupabaseConfigured()) {
            triedProxyRef.current = true;
            try {
              const { data: sess } = await supabase.auth.getSession();
              const token = sess?.session?.access_token;
              if (token) {
                const headRes = await fetch(
                  `/api/download?url=${encodeURIComponent(streamUrl)}&filename=${encodeURIComponent(`${title}.mp4`)}`,
                  { method: 'HEAD', headers: { Authorization: `Bearer ${token}` } }
                );
                upstreamStatus = headRes.status;
                const ticket = headRes.headers.get('X-Download-Ticket');
                if (headRes.ok && ticket) {
                  setActiveSrc(`/api/download?ticket=${encodeURIComponent(ticket)}`);
                  setIsBuffering(true);
                  return;
                }
              }
            } catch { /* fall through to error state */ }
          }
          if (fallbackEmbedUrl) {
            setIsBuffering(false);
            setHasError(false);
            setUseFallbackEmbed(true);
            return;
          }
          const mediaErr = videoRef.current?.error;
          const codeMsg =
            upstreamStatus === 502 || upstreamStatus === 503
              ? 'Upstream media server is temporarily unavailable for this title (502). Please try again later.'
              : mediaErr?.code === 2
                ? 'Network error while loading video.'
                : mediaErr?.code === 3
                  ? 'Video decoding failed (unsupported codec).'
                  : mediaErr?.code === 4
                    ? 'Video format or stream source is unavailable.'
                    : 'Could not load this stream.';
          setErrorDetail(codeMsg);
          setIsBuffering(false);
          setHasError(true);
        }}
        playsInline
      />

      {/* Buffering indicator — streams are single large MP4s from a slow
          origin, so buffering is expected; show it instead of a frozen frame. */}
      {isBuffering && (isPlaying || isHlsStream) && !hasError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10 bg-black/30">
          <div className="w-12 h-12 rounded-full border-4 border-white/20 border-t-green-500 animate-spin" />
          <p className="mt-3 text-xs text-white/80 font-medium">
            {isLive ? 'Loading live stream…' : `Buffering${bufferedPct > 0 ? ` — ${bufferedPct}% loaded` : '…'}`}
          </p>
        </div>
      )}

      {/* Top overlay: title + VJ/LIVE badge */}
      <div
        className={`absolute top-0 left-0 right-0 p-3 flex items-center space-x-2 bg-gradient-to-b from-black/80 to-transparent transition-opacity duration-500 pointer-events-none ${showControls ? 'opacity-100' : 'opacity-0'}`}
      >
        {isLive ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600/90 text-white uppercase shrink-0">
            <Radio className="w-2.5 h-2.5 animate-pulse" />
            LIVE
          </span>
        ) : vjName ? (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-green-600/90 text-white">
            {vjName}
          </span>
        ) : null}
        <span className="text-xs font-semibold text-white/90 drop-shadow truncate">{title}</span>
      </div>

      {/* Error State */}
      {hasError && (
        <div className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center p-6 text-center z-20">
          <AlertCircle className="w-10 h-10 text-rose-500 mb-2" />
          <h4 className="text-base font-bold text-white">Playback Error</h4>
          <p className="text-xs text-neutral-400 mt-1 max-w-xs">
            {errorDetail || 'Could not load this stream.'} Try retrying or contact support on WhatsApp: 0741793565
          </p>
          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              onClick={() => {
                setHasError(false);
                setErrorDetail(null);
                setIsBuffering(true);
                appliedInitialProgress.current = false;
                if (videoRef.current) {
                  videoRef.current.load();
                  videoRef.current.play().catch(() => setIsBuffering(false));
                }
              }}
              className="px-4 py-1.5 rounded bg-green-600 hover:bg-green-500 text-white text-xs font-bold"
            >
              Retry Playback
            </button>
            {fallbackEmbedUrl && (
              <a
                href={fallbackEmbedUrl}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-1.5 rounded bg-white/10 hover:bg-white/20 text-white text-xs font-bold"
              >
                Open Stream Player
              </a>
            )}
          </div>
        </div>
      )}

      {downloadNotice && (
        <div className="absolute top-12 right-3 z-30 max-w-xs rounded-lg bg-black/90 border border-white/15 px-3 py-2 text-[11px] text-white shadow-lg">
          {downloadNotice}
        </div>
      )}
      {streamUrl && !isLive && (
        <DownloadQualityModal
          open={showDownloadModal}
          title={title}
          streamUrl={streamUrl}
          externalMetadata={externalMetadata}
          onClose={() => setShowDownloadModal(false)}
          onConfirm={handleConfirmDownload}
        />
      )}

      {/* Centre Play button when paused */}
      {!hasError && !isPlaying && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
          <button
            type="button"
            onClick={togglePlay}
            className="pointer-events-auto w-14 h-14 rounded-full bg-green-600/90 hover:bg-green-500 text-white flex items-center justify-center shadow-2xl transition-transform hover:scale-105"
            aria-label="Play video"
          >
            <Play className="w-7 h-7 fill-white ml-1" />
          </button>
        </div>
      )}

      {/* Quality & Picture menu popup */}
      {showQualityMenu && (
        <div className="absolute bottom-20 right-4 w-56 max-h-72 overflow-y-auto bg-black/95 border border-white/20 rounded-lg z-30 shadow-xl">
          {hlsLevels.length > 1 && (
            <div>
              <div className="px-3 py-1.5 text-[10px] text-gray-400 border-b border-white/10 font-bold">
                STREAM RESOLUTION
              </div>
              <button
                type="button"
                onClick={() => selectHlsLevel(-1)}
                className={`w-full text-left px-3.5 py-1.5 text-xs transition-colors ${selectedHlsLevel === -1 ? 'bg-green-600 text-white font-bold' : 'text-gray-200 hover:bg-white/10'}`}
              >
                Auto (Best Available)
              </button>
              {hlsLevels.map((lvl) => (
                <button
                  key={lvl.index}
                  type="button"
                  onClick={() => selectHlsLevel(lvl.index)}
                  className={`w-full text-left px-3.5 py-1.5 text-xs transition-colors ${selectedHlsLevel === lvl.index ? 'bg-green-600 text-white font-bold' : 'text-gray-200 hover:bg-white/10'}`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          )}

          <div className="px-3 py-1.5 text-[10px] text-gray-400 border-y border-white/10 font-bold">
            PICTURE QUALITY
          </div>
          {PICTURE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPicturePreset(p.id)}
              className={`w-full text-left px-3.5 py-1.5 text-xs transition-colors ${picturePreset === p.id ? 'bg-green-600 text-white font-bold' : 'text-gray-200 hover:bg-white/10'}`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => selectPicturePreset('custom')}
            className={`w-full text-left px-3.5 py-1.5 text-xs border-t border-white/10 transition-colors ${picturePreset === 'custom' ? 'bg-green-600 text-white font-bold' : 'text-gray-200 hover:bg-white/10'}`}
          >
            Custom Picture…
          </button>

          {picturePreset === 'custom' && (
            <div className="p-3 border-t border-white/10 space-y-2 text-[11px] text-gray-200">
              <div>
                <div className="flex justify-between mb-0.5">
                  <span>Brightness</span>
                  <span className="font-mono">{customPicture.brightness}%</span>
                </div>
                <input
                  type="range"
                  min={75}
                  max={135}
                  value={customPicture.brightness}
                  onChange={(e) => updateCustomPicture({ brightness: Number(e.target.value) })}
                  className="w-full h-1 bg-white/20 rounded-full appearance-none cursor-pointer accent-green-500"
                />
              </div>
              <div>
                <div className="flex justify-between mb-0.5">
                  <span>Contrast / Sharpness</span>
                  <span className="font-mono">{customPicture.contrast}%</span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={140}
                  value={customPicture.contrast}
                  onChange={(e) => updateCustomPicture({ contrast: Number(e.target.value) })}
                  className="w-full h-1 bg-white/20 rounded-full appearance-none cursor-pointer accent-green-500"
                />
              </div>
              <div>
                <div className="flex justify-between mb-0.5">
                  <span>Color</span>
                  <span className="font-mono">{customPicture.saturate}%</span>
                </div>
                <input
                  type="range"
                  min={75}
                  max={150}
                  value={customPicture.saturate}
                  onChange={(e) => updateCustomPicture({ saturate: Number(e.target.value) })}
                  className="w-full h-1 bg-white/20 rounded-full appearance-none cursor-pointer accent-green-500"
                />
              </div>
              <button
                type="button"
                onClick={() => updateCustomPicture(DEFAULT_CUSTOM_PICTURE)}
                className="w-full py-1 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white"
              >
                Reset Custom
              </button>
            </div>
          )}
        </div>
      )}

      {/* Speed menu popup */}
      {showSpeedMenu && (
        <div className="absolute bottom-20 right-4 bg-black/95 border border-white/20 rounded-lg overflow-hidden z-30 shadow-xl">
          <div className="px-3 py-1.5 text-[10px] text-gray-400 border-b border-white/10 font-bold">PLAYBACK SPEED</div>
          {SPEED_OPTIONS.map(s => (
            <button
              key={s}
              onClick={() => changeSpeed(s)}
              className={`w-full text-left px-4 py-1.5 text-xs transition-colors ${playbackRate === s ? 'bg-green-600 text-white font-bold' : 'text-gray-200 hover:bg-white/10'}`}
            >
              {s === 1 ? 'Normal (1×)' : `${s}×`}
            </button>
          ))}
        </div>
      )}

      {/* Controls Bar */}
      <div
        className={`absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-3 sm:p-4 transition-opacity duration-500 z-10 ${showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      >
        {/* Timeline or Live Status */}
        {isLive ? (
          <div className="flex items-center space-x-2 mb-2">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-400 uppercase shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
              LIVE
            </span>
            <div className="flex-1 h-1.5 bg-white/15 rounded-full overflow-hidden">
              <div className="h-full w-full bg-green-500/80 rounded-full" />
            </div>
            {subtitle && (
              <span className="text-[10px] font-mono text-neutral-400 truncate max-w-[55%]">{subtitle}</span>
            )}
          </div>
        ) : (
          <div className="flex items-center space-x-2 mb-2">
            <span className="text-[11px] font-mono text-neutral-300 shrink-0">{formatTime(currentTime)}</span>
            <div className="relative flex-1 flex items-center">
              {/* Buffered-ahead bar (lighter track under the seek thumb) */}
              <div className="absolute inset-x-0 h-1.5 bg-white/10 rounded-full overflow-hidden pointer-events-none">
                <div className="h-full bg-white/25 transition-all" style={{ width: `${bufferedPct}%` }} />
              </div>
              <input
                type="range"
                min={0}
                max={duration || 100}
                value={currentTime}
                onChange={handleSeek}
                className="relative w-full h-1.5 bg-transparent rounded-full appearance-none cursor-pointer accent-green-500 hover:h-2.5 transition-all"
              />
            </div>
            <span className="text-[11px] font-mono text-neutral-400 shrink-0">{formatTime(duration)}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-1">
          {/* Left group */}
          <div className="flex items-center gap-1 sm:gap-2">
            {/* Play/Pause */}
            <button
              onClick={togglePlay}
              className="p-2 rounded-full bg-green-600 hover:bg-green-500 text-white transition-colors"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
            </button>

            {/* Rewind 10s (movies only) */}
            {!isLive && (
              <button
                onClick={() => {
                  if (videoRef.current) {
                    videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
                  }
                  resetHideTimer();
                }}
                className="p-1.5 text-neutral-300 hover:text-white transition-colors"
                title="Rewind 10s"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}

            {/* Forward 10s (movies only) */}
            {!isLive && (
              <button
                onClick={() => {
                  if (videoRef.current) {
                    const maxT = Number.isFinite(videoRef.current.duration) ? videoRef.current.duration : Infinity;
                    videoRef.current.currentTime = Math.min(maxT, videoRef.current.currentTime + 10);
                  }
                  resetHideTimer();
                }}
                className="p-1.5 text-neutral-300 hover:text-white transition-colors"
                title="Forward 10s"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            )}

            {/* Volume */}
            <div className="flex items-center gap-1.5">
              <button onClick={toggleMute} className="text-neutral-300 hover:text-white transition-colors p-1">
                {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                className="w-14 sm:w-20 h-1 bg-white/20 rounded-full appearance-none cursor-pointer accent-green-500"
              />
            </div>
          </div>

          {/* Right group */}
          <div className="flex items-center gap-1 sm:gap-2">
            {/* Quality / Picture */}
            <button
              type="button"
              onClick={() => {
                setShowQualityMenu((q) => !q);
                setShowSpeedMenu(false);
              }}
              className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white transition-colors text-[10px] font-extrabold tracking-wide"
              title="Picture Quality"
            >
              {activeQualityBadge}
            </button>

            {/* Speed */}
            <button
              onClick={() => {
                setShowSpeedMenu(m => !m);
                setShowQualityMenu(false);
              }}
              className="p-1.5 text-neutral-300 hover:text-white transition-colors flex items-center gap-1 text-[10px] font-bold"
              title="Playback Speed"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{playbackRate}×</span>
            </button>

            {/* Rotate (mobile) */}
            <button
              onClick={handleRotate}
              className="p-1.5 text-neutral-300 hover:text-white transition-colors"
              title="Rotate Screen"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
              </svg>
            </button>

            {/* Download (movies only) */}
            {!isLive && (
              <button
                onClick={handleDownload}
                className="p-1.5 text-neutral-300 hover:text-white transition-colors"
                title="Download"
              >
                <Download className="w-4 h-4" />
              </button>
            )}

            {/* Fullscreen */}
            <button
              onClick={toggleFullscreen}
              className="p-1.5 text-neutral-300 hover:text-white transition-colors"
              title="Fullscreen"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
    </div>
  );
};
