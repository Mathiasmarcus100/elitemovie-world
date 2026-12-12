import React from 'react';
import { Link } from 'react-router-dom';
import { Movie } from '../../lib/movie-api-types';
import { startMovieDownload } from '../../lib/download';
import { Lock } from 'lucide-react';
import { useAuth } from '../../lib/auth';

interface MovieCardProps {
  movie: Movie;
  inMyList?: boolean;
  onToggleMyList?: (movie: Movie) => void;
}

function getYear(movie: Movie): string {
  if (movie.timestamp && movie.timestamp.length >= 4) {
    const y = parseInt(movie.timestamp.substring(0, 4), 10);
    if (!isNaN(y) && y >= 2000) return String(y);
  }
  if (movie.release_year && movie.release_year >= 2000) return String(movie.release_year);
  return '';
}

async function handleDownload(movie: Movie, hasAccess: boolean) {
  if (!hasAccess) {
    alert('🔒 Download is locked — get VIP or ask the admin for free access.');
    return;
  }
  const streamUrl = movie.stream_url;
  if (!streamUrl) {
    alert('No download link available for this movie yet.');
    return;
  }

  try {
    await startMovieDownload(streamUrl, movie.title);
  } catch (err) {
    alert(err instanceof Error ? err.message : 'Download failed — the file could not be fetched. Please try again.');
    return;
  }

  try {
    const history = JSON.parse(localStorage.getItem('ew_downloads') || '[]');
    const item = {
      id: 'dl-' + Date.now(),
      external_movie_id: movie.external_movie_id,
      title: movie.title,
      poster_url: movie.poster_url,
      downloaded_at: new Date().toISOString(),
    };
    const filtered = history.filter((h: { external_movie_id: string }) => h.external_movie_id !== movie.external_movie_id);
    filtered.unshift(item);
    localStorage.setItem('ew_downloads', JSON.stringify(filtered.slice(0, 50)));
  } catch { /* ignore */ }
}

export const MovieCard: React.FC<MovieCardProps> = ({
  movie,
  inMyList = false,
  onToggleMyList,
}) => {
  const { hasActiveAccess, loading } = useAuth();
  const locked = !loading && !hasActiveAccess;
  const year = getYear(movie);

  return (
    <div className="group relative flex flex-col rounded-sm overflow-hidden bg-[#0a0d24] border border-gray-800/80 hover:border-green-500/70 transition-all duration-300 shadow-md">

      {/* Poster Image */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#060817]">
        <img
          src={movie.poster_url}
          alt={movie.title}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          onError={(e) => {
            (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?q=80&w=600&auto=format&fit=crop';
          }}
        />

        <div className="absolute inset-0 bg-gradient-to-t from-[#010318] via-transparent to-transparent opacity-80" />

        {/* VJ Badge */}
        <div className="absolute top-2 left-2 flex flex-col gap-1">
          {movie.vj_name && (
            <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wide bg-green-600 text-white shadow-md uppercase">
              {movie.vj_name}
            </span>
          )}
        </div>

        {/* Rating */}
        <div className="absolute top-2 right-2 bg-black/70 px-1.5 py-0.5 rounded text-[10px] font-bold text-yellow-400 border border-white/10">
          ★ {movie.rating.toFixed(1)}
        </div>

        {/* Play overlay */}
        {locked ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-[1px] pointer-events-none">
            <div className="flex flex-col items-center gap-2">
              <Lock className="w-10 h-10 text-gray-400" />
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider px-2 py-1 rounded bg-white/10 border border-white/20">Locked</span>
            </div>
          </div>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/50 backdrop-blur-[1px]">
            <Link
              to={`/movie/${movie.external_movie_id}`}
              className="p-3 rounded-full bg-green-500 hover:bg-green-400 text-white flex items-center justify-center shadow-lg transform scale-90 group-hover:scale-100 transition-all"
              title="Watch Details"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="size-6 ml-0.5">
                <path fillRule="evenodd" d="M4.5 5.653c0-1.427 1.529-2.33 2.779-1.643l11.54 6.347c1.295.712 1.295 2.573 0 3.286L7.28 19.99c-1.25.687-2.779-.217-2.779-1.643V5.653Z" clipRule="evenodd" />
              </svg>
            </Link>
          </div>
        )}

        {/* Bottom action row: Watchlist + Download */}
        <div className="absolute bottom-2 inset-x-2 flex justify-between items-center opacity-0 group-hover:opacity-100 transition-opacity">
          {onToggleMyList && (
            <button
              onClick={e => { e.preventDefault(); onToggleMyList(movie); }}
              className="px-2 py-1 rounded bg-black/80 hover:bg-green-600 text-white text-[10px] font-bold transition-colors"
              title={inMyList ? 'Remove from Watchlist' : 'Add to Watchlist'}
            >
              {inMyList ? '✓ List' : '+ List'}
            </button>
          )}
          <button
            onClick={e => { e.preventDefault(); handleDownload(movie, hasActiveAccess); }}
            className="px-2 py-1 rounded bg-black/80 hover:bg-blue-600 text-white text-[10px] font-bold transition-colors ml-auto"
            title="Download"
          >
            ⬇ Save
          </button>
        </div>
      </div>

      {/* Info */}
      <div className="p-2.5 flex flex-col justify-between flex-1">
        <Link
          to={`/movie/${movie.external_movie_id}`}
          className="text-xs font-bold text-gray-200 group-hover:text-green-400 line-clamp-1 transition-colors"
        >
          {movie.title}
        </Link>
        <div className="flex items-center justify-between text-[11px] text-gray-400 mt-1">
          <span>{year}</span>
          <span className="text-[10px] text-gray-500 uppercase truncate ml-1">{movie.genre[0] || 'Action'}</span>
        </div>
      </div>
    </div>
  );
};
