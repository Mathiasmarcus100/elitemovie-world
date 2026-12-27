import React, { useState } from 'react';
import { X, Download, Check, Info } from 'lucide-react';
import {
  DOWNLOAD_QUALITY_OPTIONS,
  DownloadQuality,
  resolveDownloadUrlForQuality,
} from '../../lib/download';

interface DownloadQualityModalProps {
  open: boolean;
  title: string;
  streamUrl: string;
  externalMetadata?: Record<string, unknown>;
  onClose: () => void;
  onConfirm: (quality: DownloadQuality) => void;
}

export const DownloadQualityModal: React.FC<DownloadQualityModalProps> = ({
  open,
  title,
  streamUrl,
  externalMetadata,
  onClose,
  onConfirm,
}) => {
  const [selected, setSelected] = useState<DownloadQuality>(() => {
    try {
      const saved = localStorage.getItem('ew_download_quality') as DownloadQuality | null;
      if (saved && DOWNLOAD_QUALITY_OPTIONS.some((o) => o.id === saved)) return saved;
    } catch { /* ignore */ }
    return '1080p';
  });

  if (!open) return null;

  const hasAnyDedicated = DOWNLOAD_QUALITY_OPTIONS.some(
    (opt) => opt.id !== 'original' && resolveDownloadUrlForQuality(streamUrl, opt.id, externalMetadata).isDedicatedQuality
  );

  const handleStart = () => {
    try {
      localStorage.setItem('ew_download_quality', selected);
    } catch { /* ignore */ }
    onConfirm(selected);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-[#060817] border border-gray-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800">
          <div className="min-w-0">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Select Download Quality</span>
            </h3>
            <p className="text-[11px] text-gray-400 truncate mt-0.5">{title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white"
            aria-label="Close quality selector"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2">
          {DOWNLOAD_QUALITY_OPTIONS.map((opt) => {
            const resolved = resolveDownloadUrlForQuality(streamUrl, opt.id, externalMetadata);
            const isSelected = selected === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelected(opt.id)}
                className={`w-full flex items-center justify-between gap-3 p-3 rounded-lg border text-left transition-colors ${
                  isSelected
                    ? 'bg-blue-600/15 border-blue-500 text-white'
                    : 'bg-white/[0.03] border-gray-800 text-gray-200 hover:border-gray-700'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                      opt.id === '4k'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : opt.id === '1080p'
                          ? 'bg-green-500/20 text-green-300 border border-green-500/40'
                          : 'bg-white/10 text-gray-300'
                    }`}
                  >
                    {opt.badge}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{opt.label}</div>
                    <div className="text-[11px] text-gray-400 truncate">
                      {opt.description}
                      {resolved.sizeLabel ? ` • ${resolved.sizeLabel}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {opt.id !== 'original' && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                        resolved.isDedicatedQuality
                          ? 'bg-green-500/15 text-green-400'
                          : 'bg-white/5 text-gray-400'
                      }`}
                    >
                      {resolved.isDedicatedQuality ? 'Available' : 'Source'}
                    </span>
                  )}
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                      isSelected ? 'bg-blue-500 border-blue-500 text-white' : 'border-gray-600'
                    }`}
                  >
                    {isSelected && <Check className="w-2.5 h-2.5" />}
                  </span>
                </div>
              </button>
            );
          })}

          {!hasAnyDedicated && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200/90 mt-2">
              <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                This title currently has a single upstream source file. Selecting any option downloads the best available original file.
              </span>
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-gray-800 flex items-center justify-end gap-2 bg-black/30">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-gray-300 hover:text-white bg-white/5 hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleStart}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 shadow"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Now</span>
          </button>
        </div>
      </div>
    </div>
  );
};
