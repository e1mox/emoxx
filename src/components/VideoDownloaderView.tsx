import React, { useState } from 'react';
import {
  AlertCircle,
  ClipboardPaste,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Info,
} from 'lucide-react';
import type { MediaExtractionResponse, MediaFormat } from '../types.ts';
import {
  detectVideoPlatform,
  formatBytes,
  formatDuration,
  safeExternalHref,
} from '../utils/format.ts';
import { MediaImage } from './MediaImage.tsx';

interface VideoDownloaderViewProps {
  ytDlpAvailable: boolean;
  onStartMediaDownload: (payload: {
    kind: 'instagram' | 'pinterest';
    title: string;
    sourceUrl: string;
    mediaUrl: string;
    thumbnail?: string | null;
    ext: string;
  }) => void;
  onRecordSearch: (category: 'instagram-video' | 'pinterest', query: string) => void;
}

export const VideoDownloaderView: React.FC<VideoDownloaderViewProps> = ({
  ytDlpAvailable,
  onStartMediaDownload,
  onRecordSearch,
}) => {
  const [platform, setPlatform] = useState<'instagram' | 'pinterest'>('instagram');
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MediaExtractionResponse | null>(null);

  const handleUrlChange = (value: string) => {
    setUrl(value);
    const detected = detectVideoPlatform(value);
    if (detected) setPlatform(detected);
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) handleUrlChange(text.trim());
    } catch {
      // Browser clipboard permissions may require manual paste
    }
  };

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = url.trim();
    if (!clean) return;
    const detected = detectVideoPlatform(clean) || platform;
    setPlatform(detected);
    setLoading(true);
    setError(null);
    setResult(null);
    onRecordSearch(detected === 'instagram' ? 'instagram-video' : 'pinterest', clean);

    try {
      const endpoint = detected === 'instagram' ? '/api/instagram/download' : '/api/pinterest/download';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: clean }),
      });
      const data = (await resp.json()) as MediaExtractionResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Extraction failed.');
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extract media metadata.');
    } finally {
      setLoading(false);
    }
  };

  const triggerDownload = (fmt: MediaFormat) => {
    if (!result) return;
    onStartMediaDownload({
      kind: result.platform,
      title: result.title || `${result.platform === 'instagram' ? 'Instagram' : 'Pinterest'} Media`,
      sourceUrl: result.sourceUrl,
      mediaUrl: fmt.url,
      thumbnail: result.thumbnail,
      ext: fmt.ext || (fmt.mediaType === 'image' ? 'jpg' : 'mp4'),
    });
  };

  return (
    <div className="space-y-6 animate-glass-in">
      <section className="liquid-glass rounded-3xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Video & Media Downloader
            </h1>
            <p className="text-sm text-slate-300/90 mt-1">
              Paste a public Instagram Reel, post URL, or Pinterest pin link (including short pin.it links) to extract real formats.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/50 border border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => setPlatform('instagram')}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors min-h-[36px] ${
                platform === 'instagram'
                  ? 'bg-gradient-to-r from-violet-600/80 to-sky-500/80 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Instagram
            </button>
            <button
              type="button"
              onClick={() => setPlatform('pinterest')}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors min-h-[36px] ${
                platform === 'pinterest'
                  ? 'bg-gradient-to-r from-violet-600/80 to-sky-500/80 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Pinterest
            </button>
          </div>
        </div>

        <form onSubmit={handleExtract} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 flex items-center">
            <input
              type="url"
              value={url}
              onChange={(e) => handleUrlChange(e.target.value)}
              placeholder={
                platform === 'instagram'
                  ? 'https://www.instagram.com/reel/...'
                  : 'https://www.pinterest.com/pin/... or https://pin.it/...'
              }
              className="liquid-input w-full rounded-2xl pl-4 pr-12 py-3 text-sm outline-none min-h-[48px]"
              required
            />
            <button
              type="button"
              onClick={handlePaste}
              title="Paste link from clipboard"
              aria-label="Paste link from clipboard"
              className="absolute right-2 w-9 h-9 rounded-xl hover:bg-white/10 flex items-center justify-center text-slate-300 hover:text-white transition-colors"
            >
              <ClipboardPaste className="w-4 h-4" />
            </button>
          </div>
          <button
            type="submit"
            disabled={loading || !url.trim()}
            className="btn-primary-glass px-6 py-3 rounded-2xl text-sm font-semibold whitespace-nowrap shrink-0 min-h-[48px]"
          >
            {loading ? 'Extracting...' : 'Fetch Media'}
          </button>
        </form>

        <div className="flex items-start gap-2.5 text-xs text-slate-300/85 pt-2 border-t border-white/10">
          <Info className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
          <p>
            {ytDlpAvailable
              ? 'Server extraction engine yt-dlp is active for public video inspection.'
              : 'This preview host checks public OpenGraph and Pinterest video streams directly. For full Instagram Reel yt-dlp extraction, deploy the Python FastAPI companion backend in /companion/python_backend.'}
          </p>
        </div>
      </section>

      {error && (
        <div className="liquid-glass rounded-2xl p-4 border-amber-400/30 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-100">{error}</p>
        </div>
      )}

      {loading && (
        <div className="liquid-glass rounded-3xl p-6 flex flex-col sm:flex-row gap-6">
          <div className="w-full sm:w-52 h-52 rounded-2xl glass-skeleton shrink-0" />
          <div className="flex-1 space-y-3 py-2">
            <div className="h-5 w-3/4 rounded glass-skeleton" />
            <div className="h-4 w-1/2 rounded glass-skeleton" />
            <div className="h-12 w-full rounded-xl glass-skeleton mt-4" />
            <div className="h-12 w-full rounded-xl glass-skeleton" />
          </div>
        </div>
      )}

      {result && !loading && (
        <section className="liquid-glass rounded-3xl p-6 animate-glass-in">
          <div className="flex flex-col md:flex-row gap-6">
            <div className="w-full md:w-56 shrink-0">
              <MediaImage
                src={result.thumbnail}
                alt={result.title || 'Extracted media preview'}
                className="w-full aspect-square md:h-56 rounded-2xl object-cover border border-white/10"
                fallbackType="video"
              />
            </div>

            <div className="flex-1 min-w-0 space-y-4">
              <div>
                <p className="text-xs text-sky-300 font-medium capitalize">
                  {result.platform}
                  <span aria-hidden="true"> · </span>
                  {result.mediaType}
                  <span aria-hidden="true"> · </span>
                  Extractor: {result.extractorUsed}
                  {result.durationSec ? ` · ${formatDuration(result.durationSec)}` : ''}
                </p>
                <h2 className="font-display text-xl font-bold text-white mt-1 break-words">
                  {result.title || 'Public Media Item'}
                </h2>
                {result.author && (
                  <p className="text-xs text-slate-400 mt-0.5">By {result.author}</p>
                )}
              </div>

              {result.note && (
                <p className="text-xs text-amber-200/90 leading-relaxed bg-amber-500/10 border border-amber-400/20 rounded-xl p-3">
                  {result.note}
                </p>
              )}

              {result.formats.length > 0 ? (
                <div className="divide-y divide-white/10 border-t border-white/10">
                  {result.formats.map((fmt) => {
                    const directHref = safeExternalHref(fmt.url);
                    return (
                      <div
                        key={fmt.formatId}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {fmt.mediaType === 'image' ? (
                            <ImageIcon className="w-4 h-4 text-violet-300 shrink-0" />
                          ) : (
                            <Film className="w-4 h-4 text-sky-300 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">{fmt.label}</p>
                            <p className="text-xs text-slate-400 uppercase">
                              {fmt.ext}
                              {fmt.sizeBytes ? ` · ${formatBytes(fmt.sizeBytes)}` : ''}
                              {fmt.quality ? ` · ${fmt.quality}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {directHref && (
                            <a
                              href={directHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-secondary-glass px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Source</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => triggerDownload(fmt)}
                            className="btn-primary-glass px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download {fmt.ext.toUpperCase()}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="pt-2">
                  <p className="text-sm text-slate-300">
                    No direct downloadable stream was returned. We never fabricate fake download links.
                  </p>
                  {safeExternalHref(result.resolvedUrl || result.sourceUrl) && (
                    <a
                      href={safeExternalHref(result.resolvedUrl || result.sourceUrl) || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary-glass px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 mt-3"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Original Post</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
