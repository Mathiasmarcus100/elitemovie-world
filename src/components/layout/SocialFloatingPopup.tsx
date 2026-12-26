import React, { useEffect, useState } from 'react';
import { X, MessageCircle } from 'lucide-react';

interface SocialLinks {
  whatsapp: string;
  telegram: string;
}

const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.79 14.12c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.19-1.18-1.57-1.18-3 0-1.43.75-2.13 1.02-2.42.27-.29.59-.36.79-.36h.57c.18 0 .43-.07.67.51.24.59.82 2.02.89 2.17.07.15.12.32.02.51-.1.19-.15.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.75 1.24 1.61 2.01 1.11.99 2.04 1.3 2.33 1.44.29.14.46.12.63-.07.17-.19.73-.85.93-1.14.19-.29.39-.24.65-.14.27.1 1.69.8 1.98.94.29.15.48.22.55.34.07.12.07.7-.17 1.38z" />
  </svg>
);

const TelegramIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
  </svg>
);

function normalizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const SocialFloatingPopup: React.FC = () => {
  const [links, setLinks] = useState<SocialLinks>({ whatsapp: '', telegram: '' });
  const [open, setOpen] = useState(() => {
    try {
      return sessionStorage.getItem('ew_social_popup_closed') !== '1';
    } catch {
      return true;
    }
  });

  const loadLinks = () => {
    fetch('/api/free-plan', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.socialLinks && typeof json.socialLinks === 'object') {
          setLinks({
            whatsapp: String(json.socialLinks.whatsapp || '').trim(),
            telegram: String(json.socialLinks.telegram || '').trim(),
          });
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadLinks();
    const onUpdated = () => loadLinks();
    window.addEventListener('ew-social-links-updated', onUpdated);
    return () => window.removeEventListener('ew-social-links-updated', onUpdated);
  }, []);

  const whatsappUrl = normalizeExternalUrl(links.whatsapp);
  const telegramUrl = normalizeExternalUrl(links.telegram);

  if (!whatsappUrl && !telegramUrl) return null;

  const handleClose = () => {
    setOpen(false);
    try { sessionStorage.setItem('ew_social_popup_closed', '1'); } catch { /* ignore */ }
  };

  return (
    <div className="fixed bottom-20 sm:bottom-6 right-4 z-40 flex flex-col items-end gap-2">
      {open ? (
        <div className="w-64 rounded-2xl bg-[#060817]/95 backdrop-blur-md border border-green-500/30 shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-center justify-between px-3.5 py-2.5 bg-green-500/10 border-b border-gray-800">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <MessageCircle className="w-3.5 h-3.5 text-green-400" />
              Join Our Community
            </span>
            <button
              type="button"
              onClick={handleClose}
              className="p-1 rounded-md text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Minimize community popup"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-3 space-y-2">
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl bg-[#25D366]/15 hover:bg-[#25D366]/25 border border-[#25D366]/40 text-white text-xs font-bold transition-colors"
              >
                <span className="w-7 h-7 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0">
                  <WhatsAppIcon className="w-4 h-4" />
                </span>
                <span>Join WhatsApp Group</span>
              </a>
            )}
            {telegramUrl && (
              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl bg-[#229ED9]/15 hover:bg-[#229ED9]/25 border border-[#229ED9]/40 text-white text-xs font-bold transition-colors"
              >
                <span className="w-7 h-7 rounded-full bg-[#229ED9] text-white flex items-center justify-center shrink-0">
                  <TelegramIcon className="w-4 h-4" />
                </span>
                <span>Join Telegram Channel</span>
              </a>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-9 h-9 rounded-full bg-gradient-to-br from-[#25D366] to-[#229ED9] text-white flex items-center justify-center shadow-lg opacity-85 hover:opacity-100 hover:scale-105 border border-white/20 transition-all"
          title="Join WhatsApp & Telegram"
          aria-label="Open community links"
        >
          {whatsappUrl && !telegramUrl ? (
            <WhatsAppIcon className="w-4 h-4" />
          ) : telegramUrl && !whatsappUrl ? (
            <TelegramIcon className="w-4 h-4" />
          ) : (
            <MessageCircle className="w-4 h-4" />
          )}
        </button>
      )}
    </div>
  );
};
