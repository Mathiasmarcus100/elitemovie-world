import React, { useState } from 'react';
import { GENRES_LIST, VJ_LIST } from '../lib/movie-api-mappers';
import { Link } from 'react-router-dom';

export const Categories: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'vjs' | 'genres'>('vjs');

  return (
    <div className="w-[95%] lg:w-[85%] mx-auto py-8 space-y-8">
      <div className="flex items-center justify-between border-b border-gray-800 pb-4">
        <div className="flex items-center space-x-2">
          <span className="w-1.5 h-5 bg-green-500 rounded-full inline-block" />
          <h1 className="text-xl font-bold text-white tracking-wide">
            Genres &amp; Veejay (VJ) Channels
          </h1>
        </div>

        {/* Tab switcher */}
        <div className="flex space-x-2 text-xs font-bold">
          <button
            onClick={() => setActiveTab('vjs')}
            className={`px-4 py-2 rounded transition-colors ${
              activeTab === 'vjs' ? 'bg-green-500 text-white' : 'bg-[#060817] text-gray-400 hover:text-white'
            }`}
          >
            Ugandan Veejays
          </button>
          <button
            onClick={() => setActiveTab('genres')}
            className={`px-4 py-2 rounded transition-colors ${
              activeTab === 'genres' ? 'bg-green-500 text-white' : 'bg-[#060817] text-gray-400 hover:text-white'
            }`}
          >
            Movie Genres
          </button>
        </div>
      </div>

      {activeTab === 'vjs' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {VJ_LIST.filter(v => v !== 'All VJs').map((vj) => (
            <Link
              key={vj}
              to={`/movies?vj=${encodeURIComponent(vj)}`}
              className="p-5 rounded-sm bg-[#060817] border border-gray-800 hover:border-green-500 transition-colors group flex items-center space-x-4"
            >
              <div className="w-12 h-12 rounded bg-green-950/60 border border-green-500/30 flex items-center justify-center font-bold text-green-400 text-sm group-hover:scale-105 transition-transform">
                {vj.replace('VJ ', '').slice(0, 2).toUpperCase()}
              </div>
              <div>
                <h3 className="text-sm font-bold text-white group-hover:text-green-400 transition-colors">
                  {vj}
                </h3>
                <p className="text-xs text-gray-400 mt-1">
                  Luganda voiceover translation &amp; commentary
                </p>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {GENRES_LIST.filter(g => g !== 'All').map((genre) => (
            <Link
              key={genre}
              to={`/movies?genre=${encodeURIComponent(genre)}`}
              className="p-4 rounded-sm bg-[#060817] border border-gray-800 hover:border-green-500 text-center font-bold text-xs text-gray-300 hover:text-green-400 transition-colors"
            >
              {genre}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
