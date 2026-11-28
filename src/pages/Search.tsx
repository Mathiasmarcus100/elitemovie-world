import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { movieApi } from '../lib/movie-api';
import { Movie } from '../lib/movie-api-types';
import { MovieGrid } from '../components/movie/MovieGrid';

export const Search: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const [query, setQuery] = useState(initialQuery);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q) {
      setQuery(q);
      executeSearch(q);
    }
  }, [searchParams]);

  const executeSearch = async (searchTerm: string) => {
    if (!searchTerm.trim()) return;
    setLoading(true);
    setHasSearched(true);
    try {
      const res = await movieApi.getMovies({ search: searchTerm });
      setMovies(res.data);
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      setSearchParams({ q: query.trim() });
    }
  };

  return (
    <div className="w-[95%] lg:w-[85%] mx-auto py-8 space-y-8">
      <div className="flex items-center space-x-2 border-b border-gray-800 pb-4">
        <span className="w-1.5 h-5 bg-green-500 rounded-full inline-block" />
        <h1 className="text-xl font-bold text-white tracking-wide">
          Search UG SHACKS Movies &amp; Veejays
        </h1>
      </div>

      {/* Input bar matching MunoWatch simple input style */}
      <form onSubmit={handleFormSubmit} className="flex gap-2 max-w-2xl">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by title, Veejay (e.g. Junior, Emmy), or genre..."
          className="flex-1 bg-[#060817] text-white placeholder-gray-500 rounded-sm px-4 py-3 border border-gray-700 focus:outline-none focus:border-green-500 text-sm"
        />
        <button
          type="submit"
          className="px-6 py-3 bg-green-500 hover:bg-green-600 text-white font-bold text-sm rounded-sm transition-colors"
        >
          Search
        </button>
      </form>

      {/* Results */}
      {hasSearched ? (
        <MovieGrid
          title={`Results for "${query}" (${movies.length} matches)`}
          movies={movies}
          loading={loading}
          emptyMessage={`No movies found on UG SHACKS matching "${query}". Try searching for another title or VJ name.`}
        />
      ) : (
        <div className="p-12 text-center bg-[#060817] rounded border border-gray-800 max-w-lg mx-auto text-xs text-gray-400">
          Enter any title (e.g. Heist, Kampala, Prison Break) or Ugandan VJ to query the live API.
        </div>
      )}
    </div>
  );
};
