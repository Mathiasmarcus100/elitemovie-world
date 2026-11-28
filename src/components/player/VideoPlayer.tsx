import React, { useRef, useState, useEffect } from 'react';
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
  ShieldAlert
} from 'lucide-react';

interface VideoPlayerProps {
  streamUrl?: string;
  poster?: string;
  title: string;
  vjName?: string | null;
  onProgress?: (progressSeconds: number, durationSeconds: number) => void;
  initialProgressSeconds?: number;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  streamUrl,
  poster,
  title,
  vjName,
  onProgress,
  initialProgressSeconds = 0,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [hasError, setHasError] = useState(false);

  // If no stream URL is authorized or available
  const isAuthorizedStream = !!streamUrl;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (initialProgressSeconds > 0) {
      video.currentTime = initialProgressSeconds;
    }

    const handleLoadedMetadata = () => {
      setDuration(video.duration);
    };

    const handleTimeUpdate = () => {
      setCurrentTime(video.currentTime);
      if (onProgress) {
        onProgress(Math.floor(video.currentTime), Math.floor(video.duration || 0));
      }
    };

    const handleEnded = () => {
      setIsPlaying(false);
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('ended', handleEnded);

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('ended', handleEnded);
    };
  }, [streamUrl, initialProgressSeconds, onProgress]);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => setHasError(true));
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!videoRef.current) return;
    const seekTime = Number(e.target.value);
    videoRef.current.currentTime = seekTime;
    setCurrentTime(seekTime);
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!videoRef.current) return;
    const newVol = Number(e.target.value);
    videoRef.current.volume = newVol;
    setVolume(newVol);
    setIsMuted(newVol === 0);
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().then(() => setIsFullscreen(true));
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false));
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  if (!isAuthorizedStream) {
    return (
      <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-neutral-900 border border-white/10 flex flex-col items-center justify-center p-8 text-center">
        {poster && (
          <img
            src={poster}
            alt={title}
            className="absolute inset-0 w-full h-full object-cover opacity-20 filter blur-sm"
          />
        )}
        <div className="relative z-10 max-w-md space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-bold text-white">Playback License Notice</h3>
          <p className="text-xs text-neutral-300 leading-relaxed">
            UG SHACKS API provides movie metadata and catalog indexing. Direct video playback requires an authorized Ugandan streaming content provider license.
          </p>
          <div className="p-3 rounded-lg bg-white/5 border border-white/10 text-xs text-neutral-400">
            Status: <span className="text-amber-400 font-medium">Metadata Ready • Awaiting Licensed Stream Provider</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={() => setShowControls(true)}
      onMouseLeave={() => isPlaying && setShowControls(false)}
      className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black group select-none shadow-2xl"
    >
      <video
        ref={videoRef}
        src={streamUrl}
        poster={poster}
        className="w-full h-full object-contain cursor-pointer"
        onClick={togglePlay}
        onError={() => setHasError(true)}
      />

      {/* Top Overlay Badge */}
      <div className={`absolute top-4 left-4 flex items-center space-x-2 transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0'}`}>
        <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-rose-600/90 text-white shadow">
          {vjName || 'ElitePlayer'}
        </span>
        <span className="text-xs font-semibold text-white/90 drop-shadow">
          {title}
        </span>
      </div>

      {/* Error state */}
      {hasError && (
        <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center p-6 text-center">
          <AlertCircle className="w-10 h-10 text-rose-500 mb-2" />
          <h4 className="text-base font-bold text-white">Playback Stream Error</h4>
          <p className="text-xs text-neutral-400 mt-1 max-w-xs">
            Could not load media stream from the provider. Please verify network access or licensed stream URL.
          </p>
        </div>
      )}

      {/* Controls Bar */}
      <div
        className={`absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-4 sm:p-6 transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Timeline seeker */}
        <div className="flex items-center space-x-3 mb-3">
          <span className="text-[11px] font-mono text-neutral-300">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={duration || 100}
            value={currentTime}
            onChange={handleSeek}
            className="w-full h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer accent-rose-600 hover:h-2 transition-all"
          />
          <span className="text-[11px] font-mono text-neutral-400">
            {formatTime(duration)}
          </span>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={togglePlay}
              className="p-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white transition-colors"
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white ml-0.5" />}
            </button>

            <button
              onClick={() => {
                if (videoRef.current) videoRef.current.currentTime -= 10;
              }}
              className="p-1.5 text-neutral-300 hover:text-white transition-colors"
              title="Rewind 10s"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              onClick={() => {
                if (videoRef.current) videoRef.current.currentTime += 10;
              }}
              className="p-1.5 text-neutral-300 hover:text-white transition-colors"
              title="Fast forward 10s"
            >
              <RotateCw className="w-4 h-4" />
            </button>

            {/* Volume controls */}
            <div className="flex items-center space-x-2">
              <button
                onClick={toggleMute}
                className="text-neutral-300 hover:text-white"
              >
                {isMuted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                className="w-16 sm:w-20 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-rose-500"
              />
            </div>
          </div>

          <button
            onClick={toggleFullscreen}
            className="p-2 text-neutral-300 hover:text-white transition-colors"
          >
            {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
          </button>
        </div>
      </div>
    </div>
  );
};
