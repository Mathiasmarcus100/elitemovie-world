import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { movieApi } from '../lib/movie-api';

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
  const { user, notifications, unreadCount, markNotificationRead, markAllNotificationsRead } = useAuth();
  const [history, setHistory] = useState<HistoryRecord[]>(() => {
    try {
      const saved = localStorage.getItem('em_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured()) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('watch_history')
          .select('*')
          .eq('user_id', user.id)
          .order('last_watched_at', { ascending: false })
          .limit(30);
        if (error || !data || cancelled) return;

        const localMap = new Map<string, HistoryRecord>();
        try {
          const saved = JSON.parse(localStorage.getItem('em_history') || '[]') as HistoryRecord[];
          saved.forEach((h) => localMap.set(h.external_movie_id, h));
        } catch { /* ignore */ }

        const mergedRows: HistoryRecord[] = await Promise.all(
          data.map(async (row: Record<string, unknown>) => {
            const id = String(row.external_movie_id || '');
            const existing = localMap.get(id);
            let title = existing?.title || '';
            let poster = existing?.poster_url || '';
            if (!title) {
              const res = await movieApi.getMovieDetails(id).catch(() => null);
              if (res?.data) {
                title = res.data.title;
                poster = res.data.poster_url;
              }
            }
            return {
              external_movie_id: id,
              title: title || 'Watched Title',
              poster_url: poster || '/icons/icon-192.png',
              progress_seconds: Number(row.progress_seconds || existing?.progress_seconds || 0),
              duration_seconds: Number(row.duration_seconds || existing?.duration_seconds || 0),
              completed: Boolean(row.completed ?? existing?.completed),
              last_watched_at: String(row.last_watched_at || existing?.last_watched_at || new Date().toISOString()),
            };
          })
        );

        const seen = new Set(mergedRows.map((r) => r.external_movie_id));
        const combined = [
          ...mergedRows,
          ...Array.from(localMap.values()).filter((l) => !seen.has(l.external_movie_id)),
        ]
          .sort((a, b) => new Date(b.last_watched_at).getTime() - new Date(a.last_watched_at).getTime())
          .slice(0, 30);

        if (!cancelled) {
          setHistory(combined);
          localStorage.setItem('em_history', JSON.stringify(combined));
        }
      } catch { /* keep local history */ }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  const clearHistory = async () => {
    localStorage.removeItem('em_history');
    setHistory([]);
    if (user?.id && isSupabaseConfigured()) {
      try {
        await supabase.from('watch_history').delete().eq('user_id', user.id);
      } catch { /* ignore */ }
    }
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

      {/* Notifications Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Bell className="w-4 h-4 text-green-400" />
            Notifications {unreadCount > 0 && <span className="px-2 py-0.5 rounded-full bg-green-500/20 text-green-300 text-[10px]">{unreadCount} unread</span>}
          </h2>
          {unreadCount > 0 && (
            <button
              onClick={markAllNotificationsRead}
              className="inline-flex items-center gap-1 text-xs text-green-400 hover:text-green-300 font-semibold"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <div className="p-6 text-center bg-[#060817] rounded border border-gray-800 text-xs text-gray-500">
            No notifications yet.
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map(n => (
              <div
                key={n.id}
                onClick={() => !n.read && markNotificationRead(n.id)}
                className={`p-4 rounded-sm border transition-colors ${n.read ? 'bg-[#060817] border-gray-800' : 'bg-green-500/10 border-green-500/40 cursor-pointer'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-white">{n.title}</h3>
                  <span className="text-[10px] text-gray-500">{new Date(n.created_at).toLocaleString()}</span>
                </div>
                <p className="text-xs text-gray-300 mt-1 whitespace-pre-wrap">{n.message}</p>
              </div>
            ))}
          </div>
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
