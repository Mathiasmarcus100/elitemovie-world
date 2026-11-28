import React, { useEffect, useState } from 'react';
import { movieApi } from '../lib/movie-api';
import { Movie } from '../lib/movie-api-types';
import { MovieGrid } from '../components/movie/MovieGrid';
import { Link } from 'react-router-dom';

export const MyList: React.FC = () => {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [myListIds, setMyListIds] = useState<Set<string>>(() => {
    const saved = localStorage.getItem('em_mylist');
    return saved ? new Set(JSON.parse(saved)) : new Set();
  });

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await movieApi.getMovies();
        const savedIds = Array.from(myListIds);
        const filtered = res.data.filter(m => savedIds.includes(m.external_movie_id));
        setMovies(filtered);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [myListIds]);

  const handleToggleMyList = (movie: Movie) => {
    const next = new Set(myListIds);
    if (next.has(movie.external_movie_id)) {
      next.delete(movie.external_movie_id);
    } else {
      next.add(movie.external_movie_id);
    }
    setMyListIds(next);
    localStorage.setItem('em_mylist', JSON.stringify(Array.from(next)));
  };

  return (
    <div className="w-[95%] lg:w-[85%] mx-auto py-8 space-y-6">
      <div className="flex items-center space-x-2 border-b border-gray-800 pb-4">
        <span className="w-1.5 h-5 bg-green-500 rounded-full inline-block" />
        <h1 className="text-xl font-bold text-white tracking-wide">
          My Watchlist
        </h1>
      </div>

      {movies.length === 0 && !loading ? (
        <div className="p-16 text-center bg-[#060817] rounded border border-gray-800 max-w-lg mx-auto space-y-3">
          <p className="text-gray-400 text-sm">Your watchlist is currently empty.</p>
          <Link
            to="/movies"
            className="inline-block mt-2 px-5 py-2 bg-green-500 text-white font-bold text-xs rounded"
          >
            Browse Movies
          </Link>
        </div>
      ) : (
        <MovieGrid
          movies={movies}
          loading={loading}
          myListIds={myListIds}
          onToggleMyList={handleToggleMyList}
        />
      )}
    </div>
  );
};
