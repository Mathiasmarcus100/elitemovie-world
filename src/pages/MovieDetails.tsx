import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Download, Lock } from 'lucide-react';
import { movieApi } from '../lib/movie-api';
import { Movie } from '../lib/movie-api-types';
import { VideoPlayer } from '../components/player/VideoPlayer';
import { useAuth } from '../lib/auth';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { usePaymentModal } from '../components/payment/PaymentModal';
import { startMovieDownload, DownloadQuality } from '../lib/download';
import { DownloadQualityModal } from '../components/movie/DownloadQualityModal';

export const MovieDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user, hasActiveAccess } = useAuth();
  const { openPaymentModal } = usePaymentModal();
  const [movie, setMovie] = useState<Movie | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [inMyList, setInMyList] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState('');
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [initialProgress, setInitialProgress] = useState(0);
  const lastSavedTimeRef = useRef(-15);

  useEffect(() => {
    async function load() {
      if (!id) return;
      setLoading(true);
      try {
        const res = await movieApi.getMovieDetails(id);
        setMovie(res.data);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

  useEffect(() => {
    if (movie) {
      const saved = localStorage.getItem('em_mylist');
      if (saved) {
        const set = new Set(JSON.parse(saved));
        setInMyList(set.has(movie.external_movie_id));
      }
      try {
        const hist = JSON.parse(localStorage.getItem('em_history') || '[]') as Array<{
          external_movie_id: string;
          progress_seconds?: number;
          completed?: boolean;
        }>;
        const found = hist.find(h => h.external_movie_id === movie.external_movie_id);
        setInitialProgress(found && !found.completed && (found.progress_seconds || 0) > 5 ? (found.progress_seconds || 0) : 0);
      } catch {
        setInitialProgress(0);
      }
    }
  }, [movie]);

  const toggleMyList = async () => {
    if (!movie) return;
    let set: Set<string> = new Set();
    try {
      const saved = localStorage.getItem('em_mylist');
      if (saved) set = new Set(JSON.parse(saved));
    } catch { /* ignore */ }
    const adding = !set.has(movie.external_movie_id);
    if (adding) {
      set.add(movie.external_movie_id);
      setInMyList(true);
    } else {
      set.delete(movie.external_movie_id);
      setInMyList(false);
    }
    localStorage.setItem('em_mylist', JSON.stringify(Array.from(set)));

    if (user && isSupabaseConfigured()) {
      try {
        if (adding) {
          await supabase.from('my_list').upsert(
            { user_id: user.id, external_movie_id: movie.external_movie_id },
            { onConflict: 'user_id,external_movie_id' }
          );
        } else {
          await supabase.from('my_list').delete().match({ user_id: user.id, external_movie_id: movie.external_movie_id });
        }
      } catch { /* local watchlist already updated */ }
    }
  };

  const handleDownload = async () => {
    if (!movie?.stream_url) {
      setDownloadMsg('Download link is not available for this title.');
      return;
    }
    if (!hasActiveAccess) {
      openPaymentModal();
      return;
    }
    setShowDownloadModal(true);
  };

  const handleConfirmDownload = async (quality: DownloadQuality) => {
    setShowDownloadModal(false);
    if (!movie?.stream_url) return;

    setDownloadMsg(`Preparing ${quality === 'original' ? '' : `${quality.toUpperCase()} `}download…`);
    try {
      await startMovieDownload(movie.stream_url, movie.title, {
        quality,
        externalMetadata: movie.external_metadata,
      });
    } catch (err) {
      setDownloadMsg(`⚠ ${err instanceof Error ? err.message : 'Download failed — please try again or use Stream instead.'}`);
      return;
    }
    setDownloadMsg('Download started — check your downloads folder/notifications.');

    const dlItem = {
      id: `dl-${Date.now()}`,
      user_id: user?.id || 'guest',
      external_movie_id: movie.external_movie_id,
      title: movie.title,
      poster_url: movie.poster_url,
      file_size: quality !== 'original' ? quality.toUpperCase() : ((movie.external_metadata?.size as string) || 'HD'),
      downloaded_at: new Date().toISOString(),
    };

    try {
      const saved = JSON.parse(localStorage.getItem('ew_downloads') || '[]');
      const filtered = saved.filter((d: { external_movie_id: string }) => d.external_movie_id !== movie.external_movie_id);
      filtered.unshift(dlItem);
      localStorage.setItem('ew_downloads', JSON.stringify(filtered.slice(0, 50)));
    } catch { /* ignore */ }

    if (user && isSupabaseConfigured()) {
      await supabase.from('download_history').insert({
        user_id: user.id,
        external_movie_id: movie.external_movie_id,
        title: movie.title,
        poster_url: movie.poster_url,
        file_size: dlItem.file_size,
      });
    }

    setDownloadMsg('✓ Download started! Check your phone Download Manager / Downloads folder.');
  };

  const handleProgress = (progressSeconds: number, durationSeconds: number) => {
    if (!movie) return;
    const historyItem = {
      external_movie_id: movie.external_movie_id,
      title: movie.title,
      poster_url: movie.poster_url,
      progress_seconds: progressSeconds,
      duration_seconds: durationSeconds,
      completed: durationSeconds > 0 && progressSeconds >= durationSeconds * 0.9,
      last_watched_at: new Date().toISOString(),
    };
    const saved = localStorage.getItem('em_history');
    const list = saved ? JSON.parse(saved) : [];
    const filtered = list.filter((item: { external_movie_id: string }) => item.external_movie_id !== movie.external_movie_id);
    filtered.unshift(historyItem);
    localStorage.setItem('em_history', JSON.stringify(filtered.slice(0, 30)));

    // Throttle remote writes: save at most every ~15s of playback.
    if (user && isSupabaseConfigured() && Math.abs(progressSeconds - lastSavedTimeRef.current) >= 15) {
      lastSavedTimeRef.current = progressSeconds;
      supabase.from('watch_history').upsert(
        {
          user_id: user.id,
          external_movie_id: movie.external_movie_id,
          progress_seconds: progressSeconds,
          duration_seconds: durationSeconds,
          completed: historyItem.completed,
          last_watched_at: historyItem.last_watched_at,
        },
        { onConflict: 'user_id,external_movie_id' }
      ).then(() => {});
    }
  };

  if (loading) {
    return (
      <div className="w-[95%] lg:w-[85%] mx-auto py-16 text-center animate-pulse">
        <div className="h-64 bg-gray-800 rounded mb-6" />
        <div className="h-6 bg-gray-800 w-1/3 mx-auto rounded" />
      </div>
    );
  }

  if (!movie) {
    return (
      <div className="w-[95%] lg:w-[85%] mx-auto py-16 text-center">
        <h2 className="text-xl font-bold text-white">Movie Not Found</h2>
        <Link to="/movies" className="inline-block mt-4 px-4 py-2 bg-green-500 text-white font-bold rounded">
          Browse Catalog
        </Link>
      </div>
    );
  }

  return (
    <div className="w-[95%] lg:w-[85%] mx-auto py-8 space-y-8">
      {!hasActiveAccess && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-sm bg-amber-500/10 border border-amber-500/40">
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-amber-500 shrink-0" />
            <p className="text-xs text-amber-300 font-semibold">
              🔒 Stream &amp; download are locked — get a VIP subscription or ask the admin to grant you free access.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openPaymentModal()}
            className="px-3.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs transition-colors shrink-0"
          >
            Pay / Get VIP
          </button>
        </div>
      )}
      
      {/* Player Section or Backdrop */}
      {isPlaying ? (
        <div className="space-y-4">
          <VideoPlayer
            streamUrl={movie.stream_url}
            poster={movie.backdrop_url}
            title={movie.title}
            vjName={movie.vj_name}
            externalMetadata={movie.external_metadata}
            onProgress={handleProgress}
            initialProgressSeconds={initialProgress}
          />
          <div className="flex justify-end">
            <button
              onClick={() => setIsPlaying(false)}
              className="text-xs text-gray-400 hover:text-white px-3 py-1.5 rounded bg-[#060817] border border-gray-700"
            >
              Close Video Player
            </button>
          </div>
        </div>
      ) : (
        <div className="relative rounded-sm overflow-hidden min-h-[380px] flex items-end p-6 sm:p-10 border border-gray-800 bg-[#060817]">
          <img
            src={movie.backdrop_url || movie.poster_url}
            alt={movie.title}
            className="absolute inset-0 w-full h-full object-cover filter brightness-[0.35]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#010318] via-[#010318]/60 to-transparent" />

          <div className="relative z-10 flex flex-col md:flex-row items-start md:items-end gap-6 w-full">
            <img
              src={movie.poster_url}
              alt={movie.title}
              className="w-36 sm:w-48 rounded shadow-2xl border border-gray-700 shrink-0"
            />

            <div className="space-y-3 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {movie.vj_name && (
                  <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-green-600 text-white uppercase">
                    {movie.vj_name}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded text-xs font-bold bg-black/80 text-yellow-400 border border-white/10">
                  ★ {movie.rating.toFixed(1)}
                </span>
                <span className="text-xs text-gray-300 font-medium">
                  {movie.release_year}
                </span>
                <span className="text-xs text-gray-300 font-medium">
                  • {movie.duration_minutes}m
                </span>
              </div>

              <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
                {movie.title}
              </h1>

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {!hasActiveAccess && (
                  <p className="w-full text-xs text-amber-400 font-semibold">
                    🔒 No active plan — streaming & downloads are locked.
                    <Link to="/subscription" className="underline text-amber-300 ml-1">Get VIP</Link>
                    <span className="text-neutral-400"> or ask the admin for free access.</span>
                  </p>
                )}
                <button
                  onClick={() => {
                    handleProgress(initialProgress || 1, (movie.duration_minutes || 90) * 60);
                    setIsPlaying(true);
                  }}
                  disabled={!hasActiveAccess}
                  className={`px-6 py-2.5 rounded text-white font-bold text-sm shadow transition-colors ${hasActiveAccess ? 'bg-green-500 hover:bg-green-600' : 'bg-gray-600 cursor-not-allowed opacity-60'}`}
                >
                  Stream / Play Video
                </button>

                <button
                  onClick={toggleMyList}
                  className="px-4 py-2.5 rounded bg-white/10 hover:bg-white/20 text-white text-sm font-semibold border border-gray-700 transition-colors"
                >
                  {inMyList ? '✓ In Watchlist' : '+ Add to Watchlist'}
                </button>

                {movie.stream_url && (
                  <button
                    onClick={handleDownload}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold shadow transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download to Device</span>
                  </button>
                )}
              </div>
              {downloadMsg && (
                <p className="text-xs text-green-400 font-semibold pt-1">{downloadMsg}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Details info */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center space-x-2">
            <span className="w-1.5 h-4 bg-green-500 rounded-full inline-block" />
            <span>Storyline &amp; Translation Details</span>
          </h2>
          <p className="text-gray-300 text-sm leading-relaxed">
            {movie.description}
          </p>

          <div className="pt-2">
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Category / Genres</h3>
            <div className="flex flex-wrap gap-2">
              {movie.genre.map((g) => (
                <span
                  key={g}
                  className="px-3 py-1 rounded bg-[#060817] text-gray-300 border border-gray-800 text-xs font-semibold"
                >
                  {g}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* EliteWatch Info */}
        <div className="p-5 rounded bg-[#060817] border border-gray-800 space-y-3 h-fit text-xs">
          <h3 className="font-bold text-white uppercase tracking-wider border-b border-gray-800 pb-2">
            EliteWatch Info
          </h3>
          <div className="flex justify-between py-1 border-b border-gray-800/60">
            <span className="text-gray-400">Catalog ID</span>
            <span className="font-mono text-gray-200">{movie.external_movie_id}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-gray-800/60">
            <span className="text-gray-400">Stream Status</span>
            <span className="text-green-400 font-bold">HD Stream Ready</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-gray-400">Veejay Narrator</span>
            <span className="text-white font-semibold">{movie.vj_name || 'N/A'}</span>
          </div>
        </div>
      </div>

      {movie.stream_url && (
        <DownloadQualityModal
          open={showDownloadModal}
          title={movie.title}
          streamUrl={movie.stream_url}
          externalMetadata={movie.external_metadata}
          onClose={() => setShowDownloadModal(false)}
          onConfirm={handleConfirmDownload}
        />
      )}
    </div>
  );
};
