import React, { useEffect, useState } from 'react';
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
  const [loading, setLoading] = useState(true);
  const [selectedGenre, setSelectedGenre] = useState(genreParam);
  const [selectedVj, setSelectedVj] = useState(vjParam);
  const [selectedType, setSelectedType] = useState(typeParam);

  useEffect(() => {
    setSelectedGenre(genreParam);
    setSelectedVj(vjParam);
    setSelectedType(typeParam);
  }, [genreParam, vjParam, typeParam]);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await movieApi.getMovies({
          genre: selectedGenre,
          vj: selectedVj,
          type: selectedType,
        });
        setMovies(res.data);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [selectedGenre, selectedVj, selectedType]);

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
            <p className="text-xs text-gray-400">{movies.length.toLocaleString()} titles • {movieApi.totalCount.toLocaleString()} total in catalog</p>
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

      <MovieGrid
        movies={movies}
        loading={loading}
        emptyMessage="No movies found for the selected filters."
        totalFetched={movieApi.totalCount}
      />
    </div>
  );
};
