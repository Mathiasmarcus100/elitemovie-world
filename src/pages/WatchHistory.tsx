import React, { useState } from 'react';
import { Link } from 'react-router-dom';

interface HistoryRecord {
  external_movie_id: string;
  title: string;
  poster_url: string;
  progress_seconds: number;
  duration_seconds: number;
  completed: boolean;
  last_watched_at: string;
}

export const WatchHistory: React.FC = () => {
  const [history, setHistory] = useState<HistoryRecord[]>(() => {
    const saved = localStorage.getItem('em_history');
    return saved ? JSON.parse(saved) : [];
  });

  const clearHistory = () => {
    localStorage.removeItem('em_history');
    setHistory([]);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="w-[95%] lg:w-[85%] mx-auto py-8 space-y-6">
      <div className="flex items-center justify-between border-b border-gray-800 pb-4">
        <div className="flex items-center space-x-2">
          <span className="w-1.5 h-5 bg-green-500 rounded-full inline-block" />
          <h1 className="text-xl font-bold text-white tracking-wide">
            Notifications &amp; Viewing History
          </h1>
        </div>

        {history.length > 0 && (
          <button
            onClick={clearHistory}
            className="px-3 py-1.5 rounded text-xs font-semibold text-red-400 hover:text-white hover:bg-red-600/20 border border-red-500/30"
          >
            Clear History
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="p-16 text-center bg-[#060817] rounded border border-gray-800 max-w-lg mx-auto space-y-3">
          <p className="text-gray-400 text-sm">No recent viewing history or notifications recorded.</p>
          <Link
            to="/movies"
            className="inline-block mt-2 px-5 py-2 bg-green-500 text-white font-bold text-xs rounded"
          >
            Explore Catalog
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {history.map((item) => {
            const percent = item.duration_seconds > 0 ? (item.progress_seconds / item.duration_seconds) * 100 : 0;
            return (
              <div
                key={item.external_movie_id}
                className="p-4 rounded-sm bg-[#060817] border border-gray-800 flex items-center space-x-4"
              >
                <img
                  src={item.poster_url}
                  alt={item.title}
                  className="w-14 h-20 object-cover rounded shrink-0"
                />
                <div className="flex-1 space-y-2">
                  <h4 className="text-xs font-bold text-white line-clamp-1">{item.title}</h4>
                  <div className="w-full bg-gray-800 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-green-500 h-full rounded-full"
                      style={{ width: `${Math.min(100, percent)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-gray-400">
                    <span>{formatTime(item.progress_seconds)} / {formatTime(item.duration_seconds)}</span>
                    <Link
                      to={`/movie/${item.external_movie_id}`}
                      className="text-green-400 hover:underline font-bold"
                    >
                      Resume
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
