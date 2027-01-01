import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { MovieRow } from '../components/movie/MovieRow';
import { movieApi } from '../lib/movie-api';
import { Movie } from '../lib/movie-api-types';
import { FAVOURITE_GENRES } from '../lib/movie-api-mappers';
import { useAuth } from '../lib/auth';
import { usePaymentModal } from '../components/payment/PaymentModal';

const TYPEWRITER_ITEMS = [
  'EliteWatch UG',
  'We Make it Easy',
  'Comfortable',
  'To Watch Foreign',
  'TV Shows and Films',
  'Spiced up by',
  'VJ Junior',
  'VJ Emmy',
  'VJ Jingo',
  'VJ Mark',
  'Omutaka Ice P',
  'and more! ...',
];

export const Home: React.FC = () => {
  const { openPaymentModal } = usePaymentModal();
  const [typeIndex, setTypeIndex] = useState(0);
  const [latest, setLatest] = useState<Movie[]>([]);
  const [latestLimit, setLatestLimit] = useState(40);
  const [mostLiked, setMostLiked] = useState<Movie[]>([]);
  const [genreMovies, setGenreMovies] = useState<Record<string, Movie[]>>({});
  const [loading, setLoading] = useState(true);
  const [totalMovies, setTotalMovies] = useState(0);
  const { isAdmin } = useAuth();

  // Typewriter rotation
  useEffect(() => {
    const timer = setInterval(() => {
      setTypeIndex(prev => (prev + 1) % TYPEWRITER_ITEMS.length);
    }, 2200);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const applyCatalog = () => {
      if (cancelled) return;
      const latestList = movieApi.getLatest(latestLimit);
      const latestIds = new Set(latestList.map(m => m.external_movie_id));
      setLatest(latestList);
      setMostLiked(movieApi.getMostLiked(20));
      setTotalMovies(isAdmin ? (movieApi.dbTotal || movieApi.totalCount) : 0);
      const genreData: Record<string, Movie[]> = {};
      for (const genre of FAVOURITE_GENRES) {
        if (genre === 'Action') {
          const pool = movieApi.getByGenre(genre, 44);
          const deduped = pool.filter(m => !latestIds.has(m.external_movie_id));
          genreData[genre] = (deduped.length >= 10 ? deduped : pool).slice(0, 20);
        } else {
          genreData[genre] = movieApi.getByGenre(genre, 20);
        }
      }
      setGenreMovies(genreData);
    };

    // Instant first paint from bundled/local catalog — never block on slow network
    applyCatalog();
    setLoading(false);

    // Background refresh for newly synced titles
    const refreshLive = () => {
      movieApi
        .fetchFromApi()
        .then(() => applyCatalog())
        .catch(() => { /* keep bundled catalog */ });
    };
    refreshLive();

    const pollTimer = window.setInterval(() => {
      if (!document.hidden) refreshLive();
    }, 60000);
    const onFocus = () => {
      if (!document.hidden) refreshLive();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      window.removeEventListener('focus', onFocus);
    };
  }, [isAdmin, latestLimit]);

  return (
    <div className="w-full">
      {/* Hero Section */}
      <section className="relative min-h-[85vh] flex flex-col justify-center items-center text-center px-4 overflow-hidden -mt-16 sm:-mt-20">
        {/* Background Video */}
        <video
          playsInline autoPlay muted loop
          poster="https://images.unsplash.com/photo-1536440136628-849c177e76a1?q=80&w=1600&auto=format&fit=crop"
          className="absolute top-0 left-0 object-cover w-full h-full -z-10 filter brightness-[0.3]"
        >
          <source src="https://munotek-vault.b-cdn.net/CLIPS/MOVIES%20HD.mp4" type="video/mp4" />
        </video>

        <div className="absolute inset-0 bg-gradient-to-b from-[#010318]/70 via-transparent to-[#010318] -z-10" />

        <div className="max-w-4xl mx-auto space-y-6 pt-24 pb-12 z-10 flex flex-col items-center">
          <div className="min-h-[100px] flex items-center justify-center">
            <h1
              className="text-4xl sm:text-6xl font-black text-white text-center tracking-tight transition-all duration-500"
              style={{ textShadow: '2px 2px 10px rgba(0,0,0,0.9)' }}
            >
              {TYPEWRITER_ITEMS[typeIndex]}
            </h1>
          </div>

          <p className="text-gray-300 text-sm sm:text-base max-w-xl mx-auto leading-relaxed" style={{ textShadow: '1px 1px 4px rgba(0,0,0,0.8)' }}>
            Watch Translated Movies Online & TV Shows — Katandika Butandisi — Twolekede Ekyatuleese | Ekiseera Kyoona Woona Wooli.
          </p>

          {/* Movie count badge — admins only */}
          {isAdmin && totalMovies > 0 && (
            <div className="px-4 py-1.5 rounded-full bg-green-500/20 border border-green-500/40 text-green-300 text-xs font-bold">
              🎬 {totalMovies.toLocaleString()} Movies & Series in Catalog
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/movies"
              className="p-3 px-8 border border-white text-white rounded-full bg-white/20 hover:bg-green-500 hover:border-green-500 font-bold inline-block transition-all shadow-xl hover:scale-105"
            >
              Browse Movies
            </Link>
            <button
              type="button"
              onClick={() => openPaymentModal()}
              className="p-3 px-8 border border-green-500 text-green-400 rounded-full bg-green-500/10 hover:bg-green-500 hover:text-white font-bold inline-block transition-all"
            >
              VIP Access (UGX)
            </button>
          </div>
        </div>
      </section>

      {/* Movie Catalog Rows */}
      <div className="w-[95%] lg:w-[88%] mx-auto py-10 space-y-10">

        {/* Latest Movies first — newest API uploads regardless of release year */}
        <MovieRow
          title="Latest on EliteWatch"
          subtitle="Newest releases with Luganda narration"
          movies={latest}
          loading={loading}
          viewAllLink="/movies"
          hasMore={latest.length >= latestLimit}
          onLoadMore={() => setLatestLimit(prev => {
            const next = prev + 40;
            setLatest(movieApi.getLatest(next));
            return next;
          })}
        />

        {/* Action Movies second */}
        <MovieRow
          title="Action Movies"
          subtitle="Top action picks — VJ translated"
          movies={genreMovies['Action'] || []}
          loading={loading}
          viewAllLink="/movies?genre=Action"
        />

        {/* Favourites / Most Liked */}
        <MovieRow
          title="Favourites & Most Liked"
          subtitle="Top rated translations loved by viewers"
          movies={mostLiked}
          loading={loading}
          viewAllLink="/movies"
        />

        {/* Remaining Favourite Genre Sections */}
        {FAVOURITE_GENRES.filter(g => g !== 'Action').map(genre => (
          <MovieRow
            key={genre}
            title={`${genre} Movies`}
            subtitle={`Top ${genre.toLowerCase()} picks — VJ translated`}
            movies={genreMovies[genre] || []}
            loading={loading}
            viewAllLink={`/movies?genre=${encodeURIComponent(genre)}`}
          />
        ))}

        {/* VJ Junior Special */}
        <MovieRow
          title="VJ Junior Specials"
          subtitle="Uganda's legendary voice — full translations"
          movies={(genreMovies['Action'] || []).filter(m => m.vj_name?.toLowerCase().includes('junior'))}
          loading={loading}
          viewAllLink="/movies?vj=VJ+Junior"
        />
      </div>
    </div>
  );
};
