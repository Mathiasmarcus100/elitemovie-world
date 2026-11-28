import React from 'react';
import { Link } from 'react-router-dom';
import { Movie } from '../../lib/movie-api-types';

interface MovieCardProps {
  movie: Movie;
  inMyList?: boolean;
  onToggleMyList?: (movie: Movie) => void;
}

export const MovieCard: React.FC<MovieCardProps> = ({
  movie,
  inMyList = false,
  onToggleMyList,
}) => {
  return (
    <div className="group relative flex flex-col rounded-sm overflow-hidden bg-[#0a0d24] border border-gray-800/80 hover:border-green-500/70 transition-all duration-300 shadow-md">
      
      {/* Poster Image Container matching tile */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#060817]">
        <img
          src={movie.poster_url}
          alt={movie.title}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          onError={(e) => {
            (e.target as HTMLImageElement).src = 'https://munowatch.com/media/images/mmw.jpg';
          }}
        />

        {/* Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#010318] via-transparent to-transparent opacity-80" />

        {/* VJ Tag - green badge */}
        <div className="absolute top-2 left-2 flex flex-col gap-1">
          {movie.vj_name && (
            <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wide bg-green-600 text-white shadow-md uppercase">
              {movie.vj_name}
            </span>
          )}
        </div>

        {/* Year / Rating Badge */}
        <div className="absolute top-2 right-2 bg-black/70 px-1.5 py-0.5 rounded text-[10px] font-bold text-yellow-400 border border-white/10">
          ★ {movie.rating.toFixed(1)}
        </div>

        {/* Hover Quick Action */}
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

        {/* Watchlist Bookmark toggle */}
        {onToggleMyList && (
          <button
            onClick={(e) => {
              e.preventDefault();
              onToggleMyList(movie);
            }}
            className="absolute bottom-2 right-2 p-1.5 rounded bg-black/70 hover:bg-green-600 text-white transition-colors"
            title={inMyList ? 'Remove from Watchlist' : 'Add to Watchlist'}
          >
            {inMyList ? (
              <span className="text-xs text-green-400 font-bold">✓</span>
            ) : (
              <span className="text-xs font-bold">+</span>
            )}
          </button>
        )}
      </div>

      {/* Info label */}
      <div className="p-2.5 flex flex-col justify-between flex-1">
        <Link
          to={`/movie/${movie.external_movie_id}`}
          className="text-xs font-bold text-gray-200 group-hover:text-green-400 line-clamp-1 transition-colors"
        >
          {movie.title}
        </Link>
        <div className="flex items-center justify-between text-[11px] text-gray-400 mt-1">
          <span>{movie.release_year}</span>
          <span className="text-[10px] text-gray-500 uppercase">{movie.genre[0] || 'Action'}</span>
        </div>
      </div>
    </div>
  );
};
