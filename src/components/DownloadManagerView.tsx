import React, { useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FolderDown,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { DownloadJob } from '../types.ts';
import { formatBytes, formatRelativeTime, formatSpeed, safeExternalHref } from '../utils/format.ts';
import { MediaImage } from './MediaImage.tsx';

interface DownloadManagerViewProps {
  downloads: DownloadJob[];
  onCancel: (id: string) => void;
  onRetry: (job: DownloadJob) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  downloadFolderLabel: string;
}

type FilterKey = 'all' | 'active' | 'completed' | 'failed';

export const DownloadManagerView: React.FC<DownloadManagerViewProps> = ({
  downloads,
  onCancel,
  onRetry,
  onDelete,
  onClearAll,
  downloadFolderLabel,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sharedId, setSharedId] = useState<string | null>(null);

  const filtered = downloads.filter((job) => {
    if (filter === 'active') return job.status === 'queued' || job.status === 'downloading';
    if (filter === 'completed') return job.status === 'completed';
    if (filter === 'failed') return job.status === 'failed' || job.status === 'canceled';
    return true;
  });

  const handleShare = async (job: DownloadJob) => {
    const shareUrl = safeExternalHref(job.mediaUrl || job.sourceUrl);
    if (!shareUrl) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: job.title, url: shareUrl });
      } else {
        await navigator.clipboard.writeText(shareUrl);
      }
      setSharedId(job.id);
      setTimeout(() => setSharedId(null), 1800);
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div className="space-y-6 animate-glass-in">
      <section className="liquid-glass rounded-3xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Download Manager
            </h1>
            <p className="text-sm text-slate-300/90 mt-1">
              Target folder: <span className="text-slate-100 font-medium">{downloadFolderLabel}</span>
            </p>
          </div>
          {downloads.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="btn-secondary-glass px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-950/50 border border-white/10 w-fit">
          {(['all', 'active', 'completed', 'failed'] as FilterKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors min-h-[36px] ${
                filter === key
                  ? 'bg-gradient-to-r from-violet-600/80 to-sky-500/80 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {key}
            </button>
          ))}
        </div>
      </section>

      <section className="liquid-glass rounded-3xl p-4 sm:p-6">
        {filtered.length === 0 ? (
          <div className="py-14 text-center space-y-2.5">
            <FolderDown className="w-8 h-8 text-violet-300/60 mx-auto" />
            <p className="text-sm text-slate-200">No downloads in this view yet.</p>
            <p className="text-xs text-slate-400">
              Start a song, Instagram Reel, or Pinterest media download to monitor progress here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {filtered.map((job) => {
              const isActive = job.status === 'queued' || job.status === 'downloading';
              const isFailed = job.status === 'failed' || job.status === 'canceled';
              const openHref = safeExternalHref(job.mediaUrl || job.sourceUrl);
              return (
                <div key={job.id} className="py-4 px-2 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
                    <div className="flex items-center gap-3.5 flex-1 min-w-0">
                      <MediaImage
                        src={job.thumbnail}
                        alt={job.title}
                        className="w-12 h-12 rounded-xl object-cover"
                        fallbackType={job.kind === 'music' ? 'music' : 'video'}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm sm:text-base font-semibold text-white truncate">
                          {job.title}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5 capitalize">
                          {job.kind}
                          <span aria-hidden="true"> · </span>
                          <span
                            className={
                              job.status === 'completed'
                                ? 'text-sky-300'
                                : isFailed
                                  ? 'text-amber-300'
                                  : 'text-violet-200'
                            }
                          >
                            {job.status}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span className="uppercase">{job.ext}</span>
                          {job.bytesDownloaded > 0 && ` · ${formatBytes(job.bytesDownloaded)}`}
                          {job.totalBytes && job.bytesDownloaded !== job.totalBytes
                            ? ` / ${formatBytes(job.totalBytes)}`
                            : ''}
                          {isActive && job.speedBps > 0 ? ` · ${formatSpeed(job.speedBps)}` : ''}
                          <span aria-hidden="true"> · </span>
                          {formatRelativeTime(job.createdAt)}
                        </p>
                        {job.error && (
                          <p className="text-xs text-amber-300 mt-1">{job.error}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pl-[62px] sm:pl-0 flex-wrap">
                      {isActive && (
                        <button
                          type="button"
                          onClick={() => onCancel(job.id)}
                          className="btn-secondary-glass px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Cancel</span>
                        </button>
                      )}
                      {(isFailed || job.status === 'completed') && job.mediaUrl && (
                        <button
                          type="button"
                          onClick={() => onRetry(job)}
                          className="btn-secondary-glass px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1"
                        >
                          {isFailed ? <RotateCcw className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                          <span>{isFailed ? 'Retry' : 'Save Again'}</span>
                        </button>
                      )}
                      {openHref && (
                        <a
                          href={openHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary-glass px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleShare(job)}
                        className="btn-secondary-glass w-9 h-9 rounded-xl flex items-center justify-center"
                        aria-label="Share download link"
                      >
                        {sharedId === job.id ? (
                          <Check className="w-3.5 h-3.5 text-sky-300" />
                        ) : (
                          <Share2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(job.id)}
                        className="btn-secondary-glass w-9 h-9 rounded-xl flex items-center justify-center text-slate-300 hover:text-amber-300"
                        aria-label="Delete download item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isActive && (
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-sky-400 transition-all duration-200"
                          style={{ width: `${Math.max(4, Math.min(100, job.progress))}%` }}
                        />
                      </div>
                      <p className="font-mono-num text-[11px] text-slate-400 text-right">
                        {Math.round(job.progress)}%
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
