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

  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGenre, setSelectedGenre] = useState(genreParam);
  const [selectedVj, setSelectedVj] = useState(vjParam);

  useEffect(() => {
    setSelectedGenre(genreParam);
    setSelectedVj(vjParam);
  }, [genreParam, vjParam]);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await movieApi.getMovies({
          genre: selectedGenre,
          vj: selectedVj
        });
        setMovies(res.data);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [selectedGenre, selectedVj]);

  const handleGenreChange = (g: string) => {
    setSelectedGenre(g);
    setSearchParams(prev => {
      if (g === 'All') prev.delete('genre');
      else prev.set('genre', g);
      return prev;
    });
  };

  const handleVjChange = (vj: string) => {
    setSelectedVj(vj);
    setSearchParams(prev => {
      if (vj === 'All VJs') prev.delete('vj');
      else prev.set('vj', vj);
      return prev;
    });
  };

  return (
    <div className="w-[95%] lg:w-[85%] mx-auto py-8 space-y-6">
      
      {/* Header bar matching MunoWatch grid title bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-800 pb-4">
        <div className="flex items-center space-x-2">
          <span className="w-1.5 h-5 bg-green-500 rounded-full inline-block" />
          <h1 className="text-xl font-bold text-white tracking-wide">
            {selectedGenre !== 'All' ? `${selectedGenre} Movies` : selectedVj !== 'All VJs' ? `${selectedVj} Titles` : 'Latest Movies'}
          </h1>
          <span className="text-xs text-gray-400 font-semibold ml-2">
            ({movies.length} titles from UG SHACKS API)
          </span>
        </div>

        {/* MunoWatch Filter Selectors */}
        <div className="flex items-center space-x-3 text-xs">
          {/* Genre select */}
          <div className="flex items-center space-x-1.5 bg-[#060817] px-3 py-1.5 rounded border border-gray-700">
            <span className="text-gray-400">Genre:</span>
            <select
              value={selectedGenre}
              onChange={(e) => handleGenreChange(e.target.value)}
              className="bg-transparent text-white font-bold focus:outline-none cursor-pointer"
            >
              {GENRES_LIST.map((g) => (
                <option key={g} value={g} className="bg-[#010318] text-white">
                  {g}
                </option>
              ))}
            </select>
          </div>

          {/* VJ select */}
          <div className="flex items-center space-x-1.5 bg-[#060817] px-3 py-1.5 rounded border border-gray-700">
            <span className="text-gray-400">Vj:</span>
            <select
              value={selectedVj}
              onChange={(e) => handleVjChange(e.target.value)}
              className="bg-transparent text-white font-bold focus:outline-none cursor-pointer"
            >
              {VJ_LIST.map((vj) => (
                <option key={vj} value={vj} className="bg-[#010318] text-white">
                  {vj}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Grid of Results */}
      <MovieGrid
        movies={movies}
        loading={loading}
        emptyMessage="No movies found for the selected category."
      />
    </div>
  );
};
