import React, { useEffect, useState } from 'react';
import {
  Download,
  FolderDown,
  Instagram,
  Pause,
  Phone,
  Play,
  Search,
  UserSearch,
} from 'lucide-react';
import type { DownloadJob, MusicGenreKey, MusicTrack, NavTab } from '../types.ts';
import { formatDuration } from '../utils/format.ts';
import { MediaImage } from './MediaImage.tsx';

interface HomeDashboardProps {
  onNavigate: (tab: NavTab) => void;
  onQuickMusicSearch: (query: string) => void;
  onQuickPasteVideo: (url: string) => void;
  onQuickProfileSearch: (kind: 'instagram' | 'snapchat', query: string) => void;
  downloads: DownloadJob[];
  onPlayTrack: (track: MusicTrack, queue?: MusicTrack[]) => void;
  onDownloadTrack: (track: MusicTrack) => void;
  currentTrackId?: string | null;
  isPlaying: boolean;
  wideMode?: boolean;
}

const GENRE_TABS: Array<{ key: MusicGenreKey; label: string }> = [
  { key: 'trending', label: 'Trending' },
  { key: 'new-hindi', label: 'New Hindi' },
  { key: 'old-bollywood', label: 'Old Gold' },
  { key: 'english', label: 'English' },
  { key: 'haryanvi', label: 'Haryanvi' },
  { key: 'bhojpuri', label: 'Bhojpuri' },
  { key: 'punjabi', label: 'Punjabi' },
  { key: 'lofi', label: 'Lo-Fi' },
];

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  onNavigate,
  onQuickMusicSearch,
  onQuickProfileSearch,
  downloads,
  onPlayTrack,
  onDownloadTrack,
  currentTrackId,
  isPlaying,
  wideMode = false,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [activeGenre, setActiveGenre] = useState<MusicGenreKey>('trending');
  const [catalog, setCatalog] = useState<Partial<Record<MusicGenreKey, MusicTrack[]>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadFeed = async () => {
      if (catalog[activeGenre] && catalog[activeGenre]!.length > 0) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const resp = await fetch(`/api/music/home-feed?genre=${encodeURIComponent(activeGenre)}`);
        const data = (await resp.json()) as { results?: MusicTrack[]; error?: string };
        if (!active) return;
        if (!resp.ok) throw new Error(data.error || 'Could not load songs.');
        setCatalog((prev) => ({ ...prev, [activeGenre]: data.results || [] }));
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load tracks right now.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadFeed();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGenre]);

  const activeTracks = catalog[activeGenre] || [];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) onQuickMusicSearch(searchInput.trim());
    else onNavigate('music');
  };

  const quickApps = [
    {
      label: 'Videos',
      icon: Download,
      bg: 'from-violet-600/80 to-indigo-600/80',
      onClick: () => onNavigate('downloader'),
    },
    {
      label: 'Instagram',
      icon: Instagram,
      bg: 'from-fuchsia-600/80 to-pink-600/80',
      onClick: () => onQuickProfileSearch('instagram', ''),
    },
    {
      label: 'Snapchat',
      icon: UserSearch,
      bg: 'from-amber-400/85 to-yellow-500/85',
      iconClass: 'text-slate-950',
      onClick: () => onQuickProfileSearch('snapchat', ''),
    },
    {
      label: 'Phone',
      icon: Phone,
      bg: 'from-sky-500/85 to-cyan-500/85',
      onClick: () => onNavigate('phone'),
    },
    {
      label: 'Saved',
      icon: FolderDown,
      bg: 'from-slate-700/85 to-slate-800/85',
      onClick: () => onNavigate('downloads'),
    },
  ];

  return (
    <div className="space-y-4 animate-glass-in">
      {/* Compact App Search Bar */}
      <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-300/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search songs, artists, albums..."
            className="liquid-input w-full rounded-full pl-10 pr-4 py-2.5 text-sm outline-none min-h-[44px]"
          />
        </div>
        <button
          type="submit"
          className="btn-primary-glass h-[44px] px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95"
        >
          Search
        </button>
      </form>

      {/* Native App Launcher Icon Strip */}
      <section className="grid grid-cols-5 gap-2 pt-1">
        {quickApps.map(({ label, icon: Icon, bg, iconClass, onClick }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            className="flex flex-col items-center gap-1.5 group active:scale-95 transition-transform"
          >
            <span
              className={`w-12 h-12 rounded-[18px] bg-gradient-to-br ${bg} border border-white/20 shadow-lg shadow-black/40 flex items-center justify-center`}
            >
              <Icon className={`w-5 h-5 ${iconClass || 'text-white'}`} />
            </span>
            <span className="text-[11px] font-medium text-slate-200/95 truncate max-w-full">
              {label}
            </span>
          </button>
        ))}
      </section>

      {/* Horizontal Genre Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-3.5 px-3.5 snap-x">
        {GENRE_TABS.map((tab) => {
          const active = activeGenre === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveGenre(tab.key)}
              className={`snap-start px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 min-h-[34px] transition-all active:scale-95 ${
                active
                  ? 'btn-primary-glass'
                  : 'liquid-glass text-slate-200/90 hover:text-white border-white/15'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* App-Style Playable Song List */}
      <section className="liquid-glass rounded-[26px] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-sm font-semibold text-white">
            {GENRE_TABS.find((t) => t.key === activeGenre)?.label} Songs
          </h2>
          {activeTracks.length > 0 && (
            <span className="font-mono-num text-[11px] text-slate-300/75">
              {activeTracks.length} tracks
            </span>
          )}
        </div>

        {loading && activeTracks.length === 0 ? (
          <div className={`grid gap-2.5 ${wideMode ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1'}`}>
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 p-2 rounded-2xl bg-slate-950/35">
                <div className="w-12 h-12 rounded-xl glass-skeleton shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-3/4 rounded glass-skeleton" />
                  <div className="h-2.5 w-1/2 rounded glass-skeleton" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <p className="text-xs text-amber-200 py-8 text-center">{error}</p>
        ) : activeTracks.length === 0 ? (
          <p className="text-xs text-slate-300 py-8 text-center">No songs returned for this category yet.</p>
        ) : (
          <div className={`grid gap-2 ${wideMode ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1'}`}>
            {activeTracks.map((track) => {
              const active = currentTrackId === track.id;
              return (
                <div
                  key={track.id}
                  className={`flex items-center gap-2.5 p-2 rounded-2xl border transition-colors ${
                    active
                      ? 'bg-violet-500/25 border-sky-400/50'
                      : 'bg-slate-950/35 hover:bg-white/10 border-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, activeTracks)}
                    className="w-12 h-12 rounded-xl overflow-hidden shrink-0 active:scale-95 transition-transform"
                    aria-label={active && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                  >
                    <MediaImage
                      src={track.thumbnail}
                      alt={track.title}
                      className="w-12 h-12 object-cover"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, activeTracks)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className={`text-[13px] font-semibold truncate ${active ? 'text-sky-300' : 'text-white'}`}>
                      {track.title}
                    </p>
                    <p className="text-[11px] text-slate-300/80 truncate mt-0.5">{track.artist}</p>
                    <p className="text-[10px] font-mono-num text-slate-400 mt-0.5 truncate">
                      {formatDuration(track.durationSec)}
                      {track.year ? ` · ${track.year}` : ''}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track, activeTracks)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform active:scale-95 ${
                        active && isPlaying
                          ? 'btn-primary-glass'
                          : 'bg-white/12 hover:bg-violet-500/45 border border-white/20 text-white'
                      }`}
                      aria-label={active && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                    >
                      {active && isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadTrack(track)}
                      className="w-8 h-8 rounded-full bg-white/8 hover:bg-sky-500/35 border border-white/12 flex items-center justify-center text-slate-200 hover:text-white active:scale-95 transition-transform"
                      title="Download full song"
                      aria-label={`Download ${track.title}`}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {downloads.length > 0 && (
        <button
          type="button"
          onClick={() => onNavigate('downloads')}
          className="liquid-glass rounded-2xl w-full px-4 py-3 flex items-center justify-between gap-3 text-xs text-slate-200 active:scale-[0.98] transition-transform"
        >
          <span className="truncate">
            Recent download: <strong className="text-white">{downloads[0].title}</strong>
          </span>
          <span className="text-sky-300 font-medium whitespace-nowrap shrink-0">
            View ({downloads.length})
          </span>
        </button>
      )}
    </div>
  );
};
