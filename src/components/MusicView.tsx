import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  ExternalLink,
  Music,
  Pause,
  Play,
  Search,
} from 'lucide-react';
import type {
  FallbackStep,
  MusicSearchResponse,
  MusicSource,
  MusicTrack,
} from '../types.ts';
import { formatDuration, safeExternalHref, sourceLabel } from '../utils/format.ts';
import { MediaImage } from './MediaImage.tsx';

interface MusicViewProps {
  initialQuery?: string;
  defaultMode: 'auto' | MusicSource;
  preferredCountry: string;
  onPlayTrack: (track: MusicTrack) => void;
  onDownloadTrack: (track: MusicTrack) => void;
  currentTrackId?: string | null;
  isPlaying: boolean;
  onRecordSearch: (query: string) => void;
  searchApiConfigured: boolean;
  onOpenAdmin: () => void;
}

const MODE_OPTIONS: Array<{ value: 'auto' | MusicSource; label: string }> = [
  { value: 'auto', label: 'Auto Fallback' },
  { value: 'jiosaavn', label: 'JioSaavn' },
  { value: 'worker', label: 'Music Worker' },
  { value: 'spotify', label: 'Spotify' },
];

export const MusicView: React.FC<MusicViewProps> = ({
  initialQuery = '',
  defaultMode,
  preferredCountry,
  onPlayTrack,
  onDownloadTrack,
  currentTrackId,
  isPlaying,
  onRecordSearch,
  searchApiConfigured,
  onOpenAdmin,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [mode, setMode] = useState<'auto' | MusicSource>(defaultMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<MusicTrack[]>([]);
  const [fallbackChain, setFallbackChain] = useState<FallbackStep[]>([]);
  const [sourceUsed, setSourceUsed] = useState<MusicSource | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const runSearch = async (searchTerm: string, searchMode: 'auto' | MusicSource = mode) => {
    const clean = searchTerm.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setHasSearched(true);
    onRecordSearch(clean);

    try {
      const resp = await fetch('/api/music/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: clean,
          mode: searchMode,
          country: preferredCountry || 'IN',
        }),
      });
      const data = (await resp.json()) as MusicSearchResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Music search failed.');
      }
      setResults(data.results || []);
      setFallbackChain(data.fallbackChain || []);
      setSourceUsed(data.sourceUsed || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to search music.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery && initialQuery.trim()) {
      setQuery(initialQuery);
      void runSearch(initialQuery, mode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query, mode);
  };

  return (
    <div className="space-y-6 animate-glass-in">
      {/* Header & Search Controls */}
      <section className="liquid-glass rounded-3xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Music Search & Downloader
            </h1>
            <p className="text-sm text-slate-300/90 mt-1">
              Searches JioSaavn first, then the Music Downloader Worker, and falls back to Spotify Search last when neither returns results.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-950/50 border border-white/10 shrink-0">
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setMode(opt.value);
                  if (query.trim() && hasSearched) void runSearch(query, opt.value);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors min-h-[34px] ${
                  mode === opt.value
                    ? 'bg-gradient-to-r from-violet-600/80 to-sky-500/80 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search song name, artist, or album..."
              className="liquid-input w-full rounded-2xl pl-11 pr-4 py-3 text-sm outline-none min-h-[48px]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="btn-primary-glass px-6 py-3 rounded-2xl text-sm font-semibold whitespace-nowrap shrink-0 min-h-[48px]"
          >
            {loading ? 'Searching...' : 'Search Music'}
          </button>
        </form>

        {/* Live Fallback Trace (clean inline text, zero static pills) */}
        {fallbackChain.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300/90 pt-2 border-t border-white/10">
            <span className="text-slate-400">Pipeline:</span>
            {fallbackChain.map((step, i) => (
              <React.Fragment key={`${step.source}-${i}`}>
                {i > 0 && <span aria-hidden="true" className="text-slate-500">→</span>}
                <span
                  className={
                    step.status === 'success'
                      ? 'text-sky-300 font-medium'
                      : step.status === 'error'
                        ? 'text-amber-300'
                        : 'text-slate-400'
                  }
                >
                  {sourceLabel(step.source)}{' '}
                  {step.status === 'success'
                    ? `(${step.count} found)`
                    : step.status === 'empty'
                      ? '(0 results)'
                      : step.status === 'error'
                        ? '(unavailable)'
                        : '(not needed)'}
                </span>
              </React.Fragment>
            ))}
          </div>
        )}

        {!searchApiConfigured && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs text-amber-200/90">
            <span>
              Spotify fallback requires a SearchAPI key configured globally on the server.
            </span>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-sky-300 hover:text-sky-200 underline underline-offset-4 whitespace-nowrap text-left"
            >
              Configure in Admin
            </button>
          </div>
        )}
      </section>

      {/* Error State */}
      {error && (
        <div className="liquid-glass rounded-2xl p-4 border-amber-400/30 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-100">{error}</p>
        </div>
      )}

      {/* Results List */}
      <section className="liquid-glass rounded-3xl p-4 sm:p-6">
        <div className="flex items-center justify-between mb-4 px-2">
          <h2 className="font-display text-base font-semibold text-white">
            {sourceUsed ? `Results from ${sourceLabel(sourceUsed)}` : 'Track Results'}
          </h2>
          {results.length > 0 && (
            <span className="font-mono-num text-xs text-slate-400">{results.length} tracks</span>
          )}
        </div>

        {loading ? (
          <div className="space-y-3 p-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-4 py-2">
                <div className="w-14 h-14 rounded-xl glass-skeleton shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-3/5 rounded glass-skeleton" />
                  <div className="h-3 w-2/5 rounded glass-skeleton" />
                </div>
                <div className="h-9 w-20 rounded-xl glass-skeleton shrink-0" />
              </div>
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="py-14 text-center space-y-2.5">
            <Music className="w-8 h-8 text-violet-300/60 mx-auto" />
            <p className="text-sm text-slate-200">
              {hasSearched
                ? 'No matching tracks were returned by the active providers.'
                : 'Search any song, singer, or album to begin.'}
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Real audio previews and downloads appear only when provided directly by the API. Spotify fallback returns catalog matches with direct Spotify links.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {results.map((track) => {
              const active = currentTrackId === track.id;
              const extHref = safeExternalHref(track.externalUrl);
              return (
                <div
                  key={track.id}
                  className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 py-3.5 px-2 rounded-2xl hover:bg-white/5 transition-colors"
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <MediaImage
                      src={track.thumbnail}
                      alt={track.title}
                      className="w-14 h-14 rounded-xl object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm sm:text-base font-semibold truncate ${active ? 'text-sky-300' : 'text-white'}`}>
                        {track.title}
                      </p>
                      <p className="text-xs sm:text-sm text-slate-300/90 truncate mt-0.5">
                        {track.artist}
                      </p>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {track.album}
                        {track.year ? ` · ${track.year}` : ''}
                        {` · ${sourceLabel(track.source)}`}
                        {track.explicit ? ' · Explicit' : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 pl-[70px] sm:pl-0">
                    <span className="font-mono-num text-xs text-slate-400 mr-1">
                      {formatDuration(track.durationSec)}
                    </span>

                    <button
                      type="button"
                      onClick={() => onPlayTrack(track)}
                      className="min-w-[42px] min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-violet-500/40 border border-white/15 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white transition-colors"
                    >
                      {active && isPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current" />
                      )}
                      <span>{active && isPlaying ? 'Pause' : 'Play'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDownloadTrack(track)}
                      className="min-h-[40px] px-3 rounded-xl btn-primary-glass inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>

                    {extHref && track.source === 'spotify' && (
                      <a
                        href={extHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] w-10 rounded-xl btn-secondary-glass inline-flex items-center justify-center"
                        title="Open on Spotify"
                        aria-label="Open on Spotify"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
