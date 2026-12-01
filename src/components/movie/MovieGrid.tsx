import React from 'react';
import { MovieCard } from './MovieCard';
import { Movie } from '../../lib/movie-api-types';

interface MovieGridProps {
  title?: string;
  subtitle?: string;
  movies: Movie[];
  loading?: boolean;
  emptyMessage?: string;
  myListIds?: Set<string>;
  onToggleMyList?: (movie: Movie) => void;
  totalFetched?: number;
}

export const MovieGrid: React.FC<MovieGridProps> = ({
  title,
  subtitle,
  movies,
  loading = false,
  emptyMessage = 'No movies available in this category.',
  myListIds = new Set(),
  onToggleMyList,
  totalFetched,
}) => {
  if (loading) {
    return (
      <div className="py-4">
        {title && <div className="h-6 w-44 bg-gray-800 rounded animate-pulse mb-4" />}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] bg-gray-800/50 rounded animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section className="py-2">
      {title && (
        <div className="flex items-center justify-between mb-4 border-b border-gray-800/80 pb-2">
          <div className="flex items-center space-x-2">
            <span className="w-1.5 h-4 bg-green-500 rounded-full inline-block" />
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white tracking-wide">{title}</h2>
              {subtitle && <p className="text-[11px] text-gray-500">{subtitle}</p>}
            </div>
          </div>
          {totalFetched !== undefined && (
            <span className="text-xs text-gray-400 hidden sm:inline-block">
              {totalFetched.toLocaleString()} total in catalog
            </span>
          )}
        </div>
      )}

      {movies.length === 0 ? (
        <div className="p-8 text-center bg-[#060817] rounded border border-gray-800 text-gray-400 text-xs">
          {emptyMessage}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
          {movies.map((movie) => (
            <MovieCard
              key={movie.id}
              movie={movie}
              inMyList={myListIds.has(movie.external_movie_id)}
              onToggleMyList={onToggleMyList}
            />
          ))}
        </div>
      )}
    </section>
  );
};
