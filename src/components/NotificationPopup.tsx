import React, { useState, useEffect } from 'react';
import { Bell, X, CheckCheck } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { requestNotificationPermissionAndSync } from '../lib/pwa';

export const NotificationPopup: React.FC = () => {
  const { notifications, markNotificationRead, markAllNotificationsRead } = useAuth();
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [visible, setVisible] = useState(false);

  const unread = notifications.filter(n => !n.read && !dismissedIds.has(n.id));
  const current = unread[0];

  useEffect(() => {
    if (unread.length > 0) {
      setVisible(true);
    } else {
      setVisible(false);
    }
  }, [unread.length]);

  if (!visible || !current) return null;

  const handleDismiss = () => {
    markNotificationRead(current.id);
    setDismissedIds(prev => new Set(prev).add(current.id));
  };

  const handleDismissAll = () => {
    markAllNotificationsRead();
    const next = new Set(dismissedIds);
    unread.forEach(n => next.add(n.id));
    setDismissedIds(next);
    setVisible(false);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-[#060817] border border-green-500/40 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between px-5 py-4 bg-green-500/10 border-b border-green-500/20">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center text-green-400">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-green-400">
                EliteWatch Announcement {unread.length > 1 ? `(${unread.length} unread)` : ''}
              </p>
              <h3 className="text-sm font-bold text-white">{current.title}</h3>
            </div>
          </div>
          <button
            onClick={handleDismiss}
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-gray-200 leading-relaxed whitespace-pre-wrap">
            {current.message}
          </p>
          <div className="flex items-center justify-between text-[11px] text-gray-500 pt-2 border-t border-gray-800">
            <span>From: {current.sent_by_admin || 'EliteWatch Admin'}</span>
            <span>{new Date(current.created_at).toLocaleString()}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-5 pb-5">
          <button
            onClick={handleDismiss}
            className="flex-1 py-2.5 px-4 bg-green-500 hover:bg-green-600 text-white font-bold text-xs rounded-lg transition-colors"
          >
            Got it
          </button>
          {typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default' && (
            <button
              type="button"
              onClick={() => { void requestNotificationPermissionAndSync(); }}
              className="py-2.5 px-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-lg transition-colors"
            >
              Allow Alerts
            </button>
          )}
          {unread.length > 1 && (
            <button
              onClick={handleDismissAll}
              className="inline-flex items-center gap-1.5 py-2.5 px-3 bg-white/10 hover:bg-white/20 text-gray-200 font-semibold text-xs rounded-lg transition-colors"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
