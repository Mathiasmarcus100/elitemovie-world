import React, { useEffect, useState } from 'react';
import { movieApi } from '../lib/movie-api';
import { Movie } from '../lib/movie-api-types';
import { MovieGrid } from '../components/movie/MovieGrid';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export const MyList: React.FC = () => {
  const { user } = useAuth();
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [myListIds, setMyListIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('em_mylist');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured()) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('my_list')
          .select('external_movie_id')
          .eq('user_id', user.id);
        if (error || !data || cancelled) return;
        const dbIds = data.map((r: { external_movie_id: string }) => String(r.external_movie_id));
        if (dbIds.length > 0) {
          setMyListIds((prev) => {
            const merged = new Set([...Array.from(prev), ...dbIds]);
            localStorage.setItem('em_mylist', JSON.stringify(Array.from(merged)));
            return merged;
          });
        }
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const savedIds = Array.from(myListIds);
        if (savedIds.length === 0) {
          if (!cancelled) setMovies([]);
          return;
        }
        const res = await movieApi.getMovies();
        const byId = new Map(res.data.map((m) => [m.external_movie_id, m]));
        const missingIds = savedIds.filter((id) => !byId.has(id));
        if (missingIds.length > 0) {
          const fetched = await Promise.all(
            missingIds.map((id) => movieApi.getMovieDetails(id).catch(() => null))
          );
          fetched.forEach((r: { data: Movie | null } | null) => {
            if (r?.data) byId.set(r.data.external_movie_id, r.data);
          });
        }
        const resolved = savedIds.map((id) => byId.get(id)).filter((m): m is Movie => !!m);
        if (!cancelled) setMovies(resolved);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [myListIds]);

  const handleToggleMyList = async (movie: Movie) => {
    const next = new Set(myListIds);
    const removing = next.has(movie.external_movie_id);
    if (removing) {
      next.delete(movie.external_movie_id);
    } else {
      next.add(movie.external_movie_id);
    }
    setMyListIds(next);
    localStorage.setItem('em_mylist', JSON.stringify(Array.from(next)));
    if (user?.id && isSupabaseConfigured()) {
      try {
        if (removing) {
          await supabase.from('my_list').delete().match({ user_id: user.id, external_movie_id: movie.external_movie_id });
        } else {
          await supabase.from('my_list').upsert(
            { user_id: user.id, external_movie_id: movie.external_movie_id },
            { onConflict: 'user_id,external_movie_id' }
          );
        }
      } catch { /* ignore */ }
    }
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
