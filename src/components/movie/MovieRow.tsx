import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Movie } from '../../lib/movie-api-types';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface MovieRowProps {
  title: string;
  subtitle?: string;
  movies: Movie[];
  loading?: boolean;
  viewAllLink?: string;
  onLoadMore?: () => void;
  hasMore?: boolean;
}

export const MovieRow: React.FC<MovieRowProps> = ({
  title,
  subtitle,
  movies,
  loading = false,
  viewAllLink,
  onLoadMore,
  hasMore = false,
}) => {
  const rowRef = useRef<HTMLDivElement>(null);

  const handleScroll = () => {
    if (!rowRef.current || !hasMore || !onLoadMore) return;
    const { scrollLeft, clientWidth, scrollWidth } = rowRef.current;
    if (scrollLeft + clientWidth >= scrollWidth - 320) {
      onLoadMore();
    }
  };

  const scroll = (direction: 'left' | 'right') => {
    if (!rowRef.current) return;
    const amount = rowRef.current.clientWidth * 0.75;
    rowRef.current.scrollBy({ left: direction === 'left' ? -amount : amount, behavior: 'smooth' });
    if (direction === 'right' && hasMore && onLoadMore) {
      const { scrollLeft, clientWidth, scrollWidth } = rowRef.current;
      if (scrollLeft + clientWidth + amount >= scrollWidth - 320) {
        onLoadMore();
      }
    }
  };

  if (loading) {
    return (
      <div className="py-4">
        <div className="h-5 w-44 bg-gray-800 rounded animate-pulse mb-3" />
        <div className="flex gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="shrink-0 w-32 aspect-[2/3] bg-gray-800/60 rounded animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (movies.length === 0) return null;

  return (
    <section className="py-2">
      {/* Header */}
      <div className="flex items-center justify-between mb-3 px-1">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-5 bg-green-500 rounded-full inline-block" />
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white tracking-wide">{title}</h2>
            {subtitle && <p className="text-[11px] text-gray-500">{subtitle}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {viewAllLink && (
            <Link
              to={viewAllLink}
              onClick={e => e.stopPropagation()}
              className="relative z-10 text-sm sm:text-base font-bold text-green-400 hover:text-green-300 hover:underline px-3 py-1.5 mr-1 rounded-full border border-green-500/40 bg-green-500/10 hover:bg-green-500/25 transition-colors cursor-pointer"
            >
              See all →
            </Link>
          )}
          {/* Scroll controls — desktop only */}
          <button
            onClick={() => scroll('left')}
            className="hidden sm:flex p-1 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
            aria-label="Scroll left"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => scroll('right')}
            className="hidden sm:flex p-1 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
            aria-label="Scroll right"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Horizontal scroll row */}
      <div
        ref={rowRef}
        onScroll={handleScroll}
        className="flex gap-3 overflow-x-auto pb-3 scroll-smooth scrollbar-hide"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {movies.map(movie => (
          <Link
            key={movie.id}
            to={`/movie/${movie.external_movie_id}`}
            className="shrink-0 w-32 sm:w-36 group"
          >
            <div className="relative aspect-[2/3] rounded overflow-hidden bg-gray-900 shadow-md">
              <img
                src={movie.poster_url}
                alt={movie.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                loading="lazy"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?q=80&w=600&auto=format&fit=crop';
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
              {/* Play button overlay */}
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <div className="w-10 h-10 rounded-full bg-green-500/90 flex items-center justify-center">
                  <svg className="w-5 h-5 text-white ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </div>
              </div>
              {/* VJ badge */}
              {movie.vj_name && (
                <div className="absolute top-1 left-1">
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-green-600/90 text-white">
                    {movie.vj_name.replace('VJ ', '')}
                  </span>
                </div>
              )}
              {/* Rating */}
              <div className="absolute top-1 right-1">
                <span className="px-1 py-0.5 rounded text-[9px] font-bold bg-black/80 text-yellow-400">
                  ★{movie.rating.toFixed(1)}
                </span>
              </div>
            </div>
            <div className="mt-1.5 px-0.5">
              <p className="text-xs font-semibold text-gray-200 truncate">{movie.title}</p>
              <p className="text-[10px] text-gray-500">{movie.release_year}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
};
