import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { applyUpdate, isStandalone, onInstallAvailable, onUpdateAvailable, promptInstall } from '../../lib/pwa';

/**
 * Bottom banner (non-blocking):
 * - "Install EliteMovie app" when the browser offers install (Android/Chrome).
 *   iOS has no beforeinstallprompt: show Share → Add to Home Screen help instead.
 * - "New version ready — Update" when a new service worker is waiting.
 * Dismissal is remembered for 30 days (localStorage).
 */
const DISMISS_KEY = 'ew_pwa_banner_dismissed_until';

function recentlyDismissed(): boolean {
  try {
    const until = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Number.isFinite(until) && Date.now() < until;
  } catch {
    return false;
  }
}

export const PwaInstallBanner: React.FC = () => {
  const [installAvailable, setInstallAvailable] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(recentlyDismissed);
  const [standalone] = useState(isStandalone);
  const isIOS = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => onInstallAvailable(setInstallAvailable), []);
  useEffect(() => onUpdateAvailable(setUpdateAvailable), []);

  if (dismissed) return null;
  // Install promotion removed by owner request — only surface SW updates.
  if (!updateAvailable) return null;
  if (standalone && !updateAvailable) return null;

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now() + 30 * 24 * 3600 * 1000)); } catch { /* ignore */ }
    setDismissed(true);
  };

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-sm z-[70] rounded-2xl border border-green-500/30 bg-[#060817]/95 backdrop-blur shadow-2xl p-4 text-white">
      <button
        type="button"
        aria-label="Dismiss"
        onClick={dismiss}
        className="absolute top-2 right-2 text-gray-400 hover:text-white p-1"
      >
        <X className="w-4 h-4" />
      </button>

      {updateAvailable ? (
        <>
          <div className="font-bold text-sm">New version ready</div>
          <p className="text-xs text-gray-400 mt-1">EliteMovie updates automatically. Tap Update to get the latest version now.</p>
          <button
            type="button"
            onClick={() => applyUpdate()}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-full bg-green-600 hover:bg-green-500 px-4 py-2 text-sm font-bold"
          >
            <RefreshCw className="w-4 h-4" /> Update now
          </button>
        </>
      ) : installAvailable ? (
        <>
          <div className="font-bold text-sm">Install EliteMovie as an app</div>
          <p className="text-xs text-gray-400 mt-1">Add it to your home screen — opens full-screen like an app and updates automatically.</p>
          <button
            type="button"
            onClick={() => { void promptInstall(); }}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-full bg-green-600 hover:bg-green-500 px-4 py-2 text-sm font-bold"
          >
            <Download className="w-4 h-4" /> Install app
          </button>
        </>
      ) : isIOS && !standalone ? (
        <>
          <div className="font-bold text-sm">Add EliteMovie to Home Screen</div>
          <p className="text-xs text-gray-400 mt-1">Tap <strong className="text-gray-200">Share ↑</strong> in Safari, then <strong className="text-gray-200">Add to Home Screen</strong>. It updates automatically.</p>
        </>
      ) : null}
    </div>
  );
};
