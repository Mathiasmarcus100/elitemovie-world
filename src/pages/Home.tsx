import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { MovieGrid } from '../components/movie/MovieGrid';
import { movieApi } from '../lib/movie-api';
import { Movie } from '../lib/movie-api-types';

const TYPEWRITER_ITEMS = [
  "We make it",
  "Easy",
  "Comfortable",
  "To watch foreign",
  "TV shows and films",
  "Spiced up by",
  "Vj Junior",
  "Vj Emmy",
  "Vj Jingo",
  "Vj Mark",
  "Omutaka Ice P",
  "and more! ..."
];

export const Home: React.FC = () => {
  const [typeIndex, setTypeIndex] = useState(0);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);

  // Typewriter rotation
  useEffect(() => {
    const timer = setInterval(() => {
      setTypeIndex((prev) => (prev + 1) % TYPEWRITER_ITEMS.length);
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await movieApi.getMovies();
        setMovies(res.data);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="w-full">
      {/* MunoWatch Exact Hero Landing with Video Background & Typewriter */}
      <section className="relative min-h-[90vh] flex flex-col justify-center items-center text-center px-4 overflow-hidden -mt-16 sm:-mt-20">
        
        {/* Background Video Backdrop like MunoWatch */}
        <video
          playsInline
          autoPlay
          muted
          loop
          poster="https://munowatch.com/media/images/mmw.jpg"
          className="absolute top-0 left-0 object-cover w-full h-full -z-10 filter brightness-[0.35]"
        >
          <source src="https://munotek-vault.b-cdn.net/CLIPS/MOVIES%20HD.mp4" type="video/mp4" />
        </video>

        {/* Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#010318]/70 via-transparent to-[#010318] -z-10" />

        {/* Hero Center Text & Typewriter */}
        <div className="max-w-4xl mx-auto space-y-6 pt-24 pb-12 z-10 flex flex-col items-center">
          <div className="min-h-[120px] flex items-center justify-center">
            <h1
              className="text-4xl sm:text-6xl font-black text-white text-center tracking-tight transition-all duration-300"
              style={{ textShadow: '2px 2px 10px rgba(0, 0, 0, 0.9)' }}
            >
              {TYPEWRITER_ITEMS[typeIndex]}
            </h1>
          </div>

          <p className="text-gray-300 text-sm sm:text-base max-w-xl mx-auto leading-relaxed" style={{ textShadow: '1px 1px 4px rgba(0,0,0,0.8)' }}>
            Watch TRANSLATED Movies Online &amp; TV shows. Katandika Butandisi — Twolekede Ekyatuleese ...| Ekiseera Kyoona Woona Wooli.
          </p>

          {/* MunoWatch "Get Started" Pill Button */}
          <div className="pt-4 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/movies"
              className="p-3 px-8 border border-white text-white rounded-full bg-white/20 hover:bg-green-500 hover:border-green-500 font-bold inline-block transition-all shadow-xl hover:scale-105"
            >
              Get Started
            </Link>

            <Link
              to="/subscription"
              className="p-3 px-8 border border-green-500 text-green-400 rounded-full bg-green-500/10 hover:bg-green-500 hover:text-white font-bold inline-block transition-all"
            >
              VIP Access (UGX)
            </Link>
          </div>
        </div>
      </section>

      {/* Main Catalog Grids like MunoWatch */}
      <div className="w-[95%] lg:w-[85%] mx-auto py-10 space-y-12">
        
        {/* Latest Translated Movies Section */}
        <MovieGrid
          title="Latest movies"
          subtitle="Newly released cinematic titles with Luganda narration"
          movies={movies}
          loading={loading}
        />

        {/* VJ Junior Special */}
        <MovieGrid
          title="VJ Junior (The Voice)"
          subtitle="Uganda's legendary voiceover translations"
          movies={movies.filter(m => m.vj_name?.toLowerCase().includes('junior'))}
          loading={loading}
        />

        {/* VJ Emmy Special */}
        <MovieGrid
          title="VJ Emmy Translations"
          subtitle="Top rated Luganda translated blockbusters"
          movies={movies.filter(m => m.vj_name?.toLowerCase().includes('emmy'))}
          loading={loading}
        />
      </div>
    </div>
  );
};
