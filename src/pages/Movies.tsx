import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { movieApi } from '../lib/movie-api';
import { Movie } from '../lib/movie-api-types';
import { MovieGrid } from '../components/movie/MovieGrid';
import { GENRES_LIST, VJ_LIST } from '../lib/movie-api-mappers';

export const Movies: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const genreParam = searchParams.get('genre') || 'All';
  const vjParam = searchParams.get('vj') || 'All VJs';
  const typeParam = searchParams.get('type') || 'all';

  const [movies, setMovies] = useState<Movie[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const PAGE_SIZE = 60;
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [selectedGenre, setSelectedGenre] = useState(genreParam);
  const [selectedVj, setSelectedVj] = useState(vjParam);
  const [selectedType, setSelectedType] = useState(typeParam);

  useEffect(() => {
    setSelectedGenre(genreParam);
    setSelectedVj(vjParam);
    setSelectedType(typeParam);
  }, [genreParam, vjParam, typeParam]);

  // Reset to page 1 whenever filters change (incl. arriving via See all →)
  useEffect(() => { setPage(1); }, [selectedGenre, selectedVj, selectedType]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      // Only show the skeleton on page 1 — later pages keep what's on screen
      if (page === 1) setLoading(true);
      try {
        const res = await movieApi.getMovies({
          genre: selectedGenre,
          vj: selectedVj,
          type: selectedType,
          page,
          limit: PAGE_SIZE,
        });
        if (cancelled) return;
        setTotal(res.total ?? res.data.length);
        setMovies(prev => (page === 1 ? res.data : [...prev, ...res.data]));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [selectedGenre, selectedVj, selectedType, page]);

  // Continuous infinite scroll when reaching the bottom of the grid
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || loading || movies.length >= total) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) {
          setPage(p => p + 1);
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, movies.length, total]);

  const handleGenreChange = (g: string) => {
    setSelectedGenre(g);
    setSearchParams(prev => {
      if (g === 'All') prev.delete('genre'); else prev.set('genre', g);
      return prev;
    });
  };
  const handleVjChange = (vj: string) => {
    setSelectedVj(vj);
    setSearchParams(prev => {
      if (vj === 'All VJs') prev.delete('vj'); else prev.set('vj', vj);
      return prev;
    });
  };
  const handleTypeChange = (t: string) => {
    setSelectedType(t);
    setSearchParams(prev => {
      if (t === 'all') prev.delete('type'); else prev.set('type', t);
      return prev;
    });
  };

  const title = selectedGenre !== 'All'
    ? `${selectedGenre} Movies`
    : selectedVj !== 'All VJs'
    ? `${selectedVj} Titles`
    : selectedType === 'series'
    ? 'TV Series'
    : 'All Movies';

  return (
    <div className="w-[95%] lg:w-[88%] mx-auto py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-800 pb-4">
        <div className="flex items-center space-x-2">
          <span className="w-1.5 h-5 bg-green-500 rounded-full inline-block" />
          <div>
            <h1 className="text-xl font-bold text-white tracking-wide">{title}</h1>
            <p className="text-xs text-gray-400">Stream and download translated movies &amp; series</p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Type */}
          <div className="flex rounded border border-gray-700 overflow-hidden">
            {['all', 'movie', 'series'].map(t => (
              <button
                key={t}
                onClick={() => handleTypeChange(t)}
                className={`px-3 py-1.5 capitalize transition-colors ${selectedType === t ? 'bg-green-600 text-white font-bold' : 'bg-[#060817] text-gray-400 hover:text-white'}`}
              >
                {t === 'all' ? 'All' : t === 'movie' ? 'Movies' : 'Series'}
              </button>
            ))}
          </div>

          {/* Genre */}
          <div className="flex items-center gap-1 bg-[#060817] px-3 py-1.5 rounded border border-gray-700">
            <span className="text-gray-400">Genre:</span>
            <select
              value={selectedGenre}
              onChange={e => handleGenreChange(e.target.value)}
              className="bg-transparent text-white font-bold focus:outline-none cursor-pointer"
            >
              {GENRES_LIST.map(g => (
                <option key={g} value={g} className="bg-[#010318] text-white">{g}</option>
              ))}
            </select>
          </div>

          {/* VJ */}
          <div className="flex items-center gap-1 bg-[#060817] px-3 py-1.5 rounded border border-gray-700">
            <span className="text-gray-400">VJ:</span>
            <select
              value={selectedVj}
              onChange={e => handleVjChange(e.target.value)}
              className="bg-transparent text-white font-bold focus:outline-none cursor-pointer"
            >
              {VJ_LIST.map(vj => (
                <option key={vj} value={vj} className="bg-[#010318] text-white">{vj}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <p className="text-xs text-gray-500">
        Showing {movies.length.toLocaleString()} of {total.toLocaleString()} titles
      </p>

      <MovieGrid
        movies={movies}
        loading={loading && page === 1}
        emptyMessage="No movies found for the selected filters."
      />

      {movies.length < total && (
        <div ref={loadMoreRef} className="flex justify-center pt-2 pb-4">
          <button
            onClick={() => setPage(p => p + 1)}
            disabled={loading}
            className="px-8 py-2.5 rounded-full bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white text-sm font-bold transition-colors"
          >
            {loading ? 'Loading…' : `Load More (${(total - movies.length).toLocaleString()} remaining)`}
          </button>
        </div>
      )}
      {movies.length >= total && total > 0 && (
        <p className="text-center text-xs text-gray-500 pb-4">
          All {total.toLocaleString()} titles loaded
        </p>
      )}
    </div>
  );
};
