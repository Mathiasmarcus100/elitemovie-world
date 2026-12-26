/**
 * PWA registration + install/update helpers.
 * Updates are automatic: the service worker is network-first for HTML/API,
 * and we check for a new worker on load/focus/online. A waiting worker only
 * reloads the page when it is safe (no <video> playing) or the user taps Update.
 */

let deferredInstallPrompt: Event | null = null;
const installListeners = new Set<(available: boolean) => void>();
const updateListeners = new Set<(available: boolean) => void>();

function notifyInstall() {
  const available = !!deferredInstallPrompt;
  installListeners.forEach((fn) => { try { fn(available); } catch { /* ignore */ } });
}
function notifyUpdate(available: boolean) {
  updateListeners.forEach((fn) => { try { fn(available); } catch { /* ignore */ } });
}

export function onInstallAvailable(fn: (available: boolean) => void): () => void {
  installListeners.add(fn);
  fn(!!deferredInstallPrompt);
  return () => { installListeners.delete(fn); };
}

export function onUpdateAvailable(fn: (available: boolean) => void): () => void {
  updateListeners.add(fn);
  return () => { updateListeners.delete(fn); };
}

export async function promptInstall(): Promise<boolean> {
  const evt = deferredInstallPrompt as (Event & { prompt?: () => Promise<void>; userChoice?: Promise<{ outcome: string }> }) | null;
  if (!evt || typeof evt.prompt !== 'function') return false;
  try {
    await evt.prompt();
    const choice = await evt.userChoice;
    deferredInstallPrompt = null;
    notifyInstall();
    return choice?.outcome === 'accepted';
  } catch {
    return false;
  }
}

export function isStandalone(): boolean {
  try {
    return window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeToWebPush(authToken?: string): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    Notification.permission !== 'granted'
  ) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const vapidRes = await fetch('/api/notifications?action=vapid', { cache: 'no-store' });
      const vapidJson = await vapidRes.json().catch(() => ({}));
      const publicKey = String(vapidJson?.publicKey || '').trim();
      if (!publicKey) return false;
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await fetch('/api/notifications', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function requestNotificationPermissionAndSync(authToken?: string): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  let perm = Notification.permission;
  if (perm === 'default') {
    perm = await Notification.requestPermission();
  }
  if (perm === 'granted' && 'serviceWorker' in navigator) {
    void subscribeToWebPush(authToken);
    try {
      const reg = await navigator.serviceWorker.ready;
      const periodic = (reg as ServiceWorkerRegistration & {
        periodicSync?: { register: (tag: string, opts: { minInterval: number }) => Promise<void> };
      }).periodicSync;
      if (periodic) {
        await periodic.register('ew-notifications-sync', { minInterval: 15 * 60 * 1000 });
      }
    } catch { /* periodicSync optional */ }
  }
  return perm;
}

export async function showSystemNotification(title: string, body: string, url = '/history'): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, {
        body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        data: { url },
      });
      return;
    }
    new Notification(title, { body, icon: '/icons/icon-192.png' });
  } catch { /* ignore */ }
}

function isVideoPlaying(): boolean {
  try {
    return Array.from(document.querySelectorAll('video')).some((v) => !v.paused && !v.ended);
  } catch {
    return false;
  }
}

let waitingWorker: ServiceWorker | null = null;
let reloading = false;

export function applyUpdate(): void {
  if (waitingWorker) {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  } else {
    // No waiting worker (first install / same version): safe reload picks up fresh HTML.
    window.location.reload();
  }
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  if (import.meta.env.DEV) return; // avoid stale-cache pain in dev

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    notifyInstall();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    notifyInstall();
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    // A new controller means the waiting worker activated: reload into the new version.
    window.location.reload();
  });

  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
      if (reg.waiting && navigator.serviceWorker.controller) {
        waitingWorker = reg.waiting;
        notifyUpdate(true);
        if (!isVideoPlaying()) applyUpdate();
      }
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            waitingWorker = installing;
            notifyUpdate(true);
            if (!isVideoPlaying()) applyUpdate();
          }
        });
      });
      // Periodic + on-focus/online checks so installed apps update automatically.
      const check = () => { reg.update().catch(() => { /* offline */ }); };
      // Recovery: if a transient network blip ever landed the user on the
      // service-worker offline page, reload back into the app as soon as
      // connectivity returns (online event / regaining focus / tab visible).
      const recover = () => {
        try {
          const text = document.body?.innerText || '';
          if (/you are offline/i.test(text) && !document.querySelector('video')) {
            window.location.reload();
          }
        } catch { /* ignore */ }
      };
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { check(); recover(); } });
      window.addEventListener('online', () => { check(); recover(); });
      window.addEventListener('focus', () => { check(); recover(); });
    } catch {
      /* SW registration must never break the app */
    }
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
