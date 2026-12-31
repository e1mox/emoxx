import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  FolderDown,
  Home,
  Maximize2,
  Minimize2,
  Music,
  Phone,
  Settings,
  ShieldCheck,
  UserSearch,
} from 'lucide-react';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import type {
  DownloadJob,
  MusicSearchResponse,
  MusicTrack,
  NavTab,
  PublicAppConfig,
  RecentSearchItem,
  UserSettings,
} from './types.ts';
import { EmoxxLogo } from './components/EmoxxLogo.tsx';
import { VideoBackdrop } from './components/VideoBackdrop.tsx';
import { HomeDashboard } from './components/HomeDashboard.tsx';
import { MusicView } from './components/MusicView.tsx';
import { MusicPlayerBar } from './components/MusicPlayerBar.tsx';
import { VideoDownloaderView } from './components/VideoDownloaderView.tsx';
import { ProfileSearchView } from './components/ProfileSearchView.tsx';
import { PhoneLookupView } from './components/PhoneLookupView.tsx';
import { DownloadManagerView } from './components/DownloadManagerView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { AdminConsoleView } from './components/AdminConsoleView.tsx';

const DEFAULT_PUBLIC_CONFIG: PublicAppConfig = {
  backgroundVideoUrl:
    '/assets/aistudio/From_Klickpin.com-_Refresh_these_beautiful_pilates_flow_ideas_youll_want_to_recreate_this_weekend_with_realistic_ideas_for_busy_days_and_small_bud_0e01f530.mp4',
  defaultVideoUrl:
    '/assets/aistudio/From_Klickpin.com-_Refresh_these_beautiful_pilates_flow_ideas_youll_want_to_recreate_this_weekend_with_realistic_ideas_for_busy_days_and_small_bud_0e01f530.mp4',
  backgroundRotation: -90,
  backgroundBlur: 2,
  backgroundDim: 0.44,
  searchApiConfigured: false,
  phantomOsintConfigured: false,
  apiBaseUrl: '',
  ytDlpAvailable: false,
  updatedAt: new Date().toISOString(),
};

const DEFAULT_SETTINGS: UserSettings = {
  autoSaveHistory: true,
  downloadFolderLabel: 'Downloads/EMOXX',
  glassIntensity: 'balanced',
  reduceMotion: false,
  musicSearchMode: 'auto',
  preferredCountry: 'IN',
};

const SETTINGS_STORAGE_KEY = 'emoxx_settings_v1';
const SEARCHES_STORAGE_KEY = 'emoxx_recent_searches_v1';

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as T) };
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [wideMode, setWideMode] = useState(false);
  const [publicConfig, setPublicConfig] = useState<PublicAppConfig>(DEFAULT_PUBLIC_CONFIG);
  const [settings, setSettings] = useState<UserSettings>(() =>
    loadJsonStorage(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS),
  );
  const [recentSearches, setRecentSearches] = useState<RecentSearchItem[]>(() => {
    try {
      const raw = localStorage.getItem(SEARCHES_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as RecentSearchItem[]) : [];
    } catch {
      return [];
    }
  });

  // In-memory admin auth token (never persisted to browser storage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string | undefined>(undefined);

  // Music player & queue
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);
  const [playQueue, setPlayQueue] = useState<MusicTrack[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isResolvingAudio, setIsResolvingAudio] = useState(false);

  // Cross-tab quick search handoff
  const [musicSeedQuery, setMusicSeedQuery] = useState('');
  const [profileSeed, setProfileSeed] = useState<{ tab: 'instagram' | 'snapchat'; query: string }>({
    tab: 'instagram',
    query: '',
  });

  // Downloads state synced with backend
  const [downloads, setDownloads] = useState<DownloadJob[]>([]);
  const abortControllers = useRef<Map<string, AbortController>>(new Map());

  // Persist user preferences & recent searches
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(SEARCHES_STORAGE_KEY, JSON.stringify(recentSearches.slice(0, 20)));
    } catch {
      // Ignore storage quota errors
    }
  }, [recentSearches]);

  // Real-time global config sync (SSE pushes admin background/API key updates to all users immediately)
  useEffect(() => {
    let source: EventSource | null = null;
    fetch('/api/config/public')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PublicAppConfig | null) => {
        if (data) setPublicConfig(data);
      })
      .catch(() => {});

    try {
      source = new EventSource('/api/config/stream');
      source.addEventListener('config', (evt) => {
        try {
          const parsed = JSON.parse((evt as MessageEvent).data) as PublicAppConfig;
          setPublicConfig(parsed);
        } catch {
          // Ignore malformed event
        }
      });
    } catch {
      // SSE unavailable
    }

    return () => {
      source?.close();
    };
  }, []);

  // Load download history on startup
  useEffect(() => {
    fetch('/api/downloads/history')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { downloads?: DownloadJob[] } | null) => {
        if (Array.isArray(data?.downloads)) setDownloads(data.downloads);
      })
      .catch(() => {});
  }, []);

  const recordSearch = useCallback(
    (category: RecentSearchItem['category'], query: string) => {
      if (!settings.autoSaveHistory) return;
      const clean = query.trim();
      if (!clean) return;
      setRecentSearches((prev) => {
        const filtered = prev.filter(
          (i) => !(i.category === category && i.query.toLowerCase() === clean.toLowerCase()),
        );
        return [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            query: clean,
            category,
            timestamp: new Date().toISOString(),
          },
          ...filtered,
        ].slice(0, 20);
      });
    },
    [settings.autoSaveHistory],
  );

  const resolveStreamForTrack = useCallback(async (track: MusicTrack): Promise<MusicTrack> => {
    try {
      const resp = await fetch('/api/music/resolve-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: track.title, artist: track.artist }),
      });
      if (!resp.ok) return track;
      const data = (await resp.json()) as { audioUrl?: string; downloadUrl?: string; durationSec?: number };
      if (!data.audioUrl) return track;
      return {
        ...track,
        audioUrl: data.audioUrl,
        downloadUrl: data.downloadUrl || data.audioUrl,
        durationSec: track.durationSec || data.durationSec || null,
        isPlayable: true,
      };
    } catch {
      return track;
    }
  }, []);

  const handlePlayTrack = useCallback(
    (track: MusicTrack, queue?: MusicTrack[]) => {
      if (queue && queue.length > 0) setPlayQueue(queue);
      if (currentTrack?.id === track.id) {
        setIsPlaying((p) => !p);
        return;
      }

      // If track already has a direct playable stream (full-length 320kbps JioSaavn / Worker / iTunes), play immediately
      if (track.audioUrl) {
        setCurrentTrack(track);
        setIsPlaying(true);
        return;
      }

      // Only resolve when track has no audioUrl (e.g., Spotify catalog track)
      setCurrentTrack(track);
      setIsPlaying(false);
      setIsResolvingAudio(true);
      void resolveStreamForTrack(track).then((resolved) => {
        setCurrentTrack((prev) => (prev?.id === track.id ? resolved : prev));
        setIsResolvingAudio(false);
        setIsPlaying(Boolean(resolved.audioUrl));
      });
    },
    [currentTrack?.id, resolveStreamForTrack],
  );

  const handleStreamErrorFallback = useCallback(
    (track: MusicTrack) => {
      setIsResolvingAudio(true);
      void resolveStreamForTrack(track).then((resolved) => {
        setIsResolvingAudio(false);
        if (resolved.audioUrl && resolved.audioUrl !== track.audioUrl) {
          setCurrentTrack(resolved);
          setIsPlaying(true);
        } else {
          setIsPlaying(false);
        }
      });
    },
    [resolveStreamForTrack],
  );

  const handleStepQueue = useCallback(
    (direction: 1 | -1) => {
      if (!currentTrack || playQueue.length === 0) return;
      const idx = playQueue.findIndex((t) => t.id === currentTrack.id);
      if (idx < 0) return;
      const nextIdx = (idx + direction + playQueue.length) % playQueue.length;
      handlePlayTrack(playQueue[nextIdx]);
    },
    [currentTrack, playQueue, handlePlayTrack],
  );

  const streamDownloadWithProgress = useCallback(
    async (opts: {
      kind: 'music' | 'instagram' | 'pinterest' | 'snapchat';
      title: string;
      subtitle?: string | null;
      sourceUrl: string;
      mediaUrl: string;
      thumbnail?: string | null;
      ext: string;
    }) => {
      const safeName = `${opts.title.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 80) || 'emoxx-media'}.${opts.ext}`;
      const localId = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date().toISOString();

      const initialJob: DownloadJob = {
        id: localId,
        kind: opts.kind,
        title: opts.title,
        subtitle: opts.subtitle || null,
        sourceUrl: opts.sourceUrl,
        mediaUrl: opts.mediaUrl,
        thumbnail: opts.thumbnail || null,
        ext: opts.ext,
        status: 'downloading',
        progress: 4,
        bytesDownloaded: 0,
        totalBytes: null,
        speedBps: 0,
        createdAt: now,
        updatedAt: now,
      };

      setDownloads((prev) => [initialJob, ...prev]);
      const controller = new AbortController();
      abortControllers.current.set(localId, controller);

      const startTime = Date.now();
      const proxyUrl = `/api/download/stream?url=${encodeURIComponent(opts.mediaUrl)}&filename=${encodeURIComponent(safeName)}`;

      try {
        const resp = await fetch(proxyUrl, { signal: controller.signal });
        if (!resp.ok || !resp.body) {
          throw new Error(`Download failed (HTTP ${resp.status}).`);
        }

        const totalBytes = Number(resp.headers.get('content-length') || 0) || null;
        const reader = resp.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            const elapsed = Math.max(0.15, (Date.now() - startTime) / 1000);
            const speed = Math.round(received / elapsed);
            const pct = totalBytes ? Math.min(99, (received / totalBytes) * 100) : Math.min(92, 12 + received / 50000);
            setDownloads((prev) =>
              prev.map((j) =>
                j.id === localId
                  ? {
                      ...j,
                      progress: pct,
                      bytesDownloaded: received,
                      totalBytes,
                      speedBps: speed,
                      updatedAt: new Date().toISOString(),
                    }
                  : j,
              ),
            );
          }
        }

        const blob = new Blob(chunks as BlobPart[]);
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = safeName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);

        const elapsed = Math.max(0.15, (Date.now() - startTime) / 1000);
        const finalJob: DownloadJob = {
          ...initialJob,
          status: 'completed',
          progress: 100,
          bytesDownloaded: received,
          totalBytes: totalBytes || received,
          speedBps: Math.round(received / elapsed),
          updatedAt: new Date().toISOString(),
        };

        setDownloads((prev) => prev.map((j) => (j.id === localId ? finalJob : j)));
        await fetch('/api/downloads/record', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(finalJob),
        }).catch(() => {});
      } catch (err) {
        const canceled = err instanceof DOMException && err.name === 'AbortError';
        const failJob: DownloadJob = {
          ...initialJob,
          status: canceled ? 'canceled' : 'failed',
          speedBps: 0,
          error: canceled ? 'Canceled by user.' : err instanceof Error ? err.message : 'Download error.',
          updatedAt: new Date().toISOString(),
        };
        setDownloads((prev) => prev.map((j) => (j.id === localId ? failJob : j)));
        await fetch('/api/downloads/record', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(failJob),
        }).catch(() => {});
      } finally {
        abortControllers.current.delete(localId);
      }
    },
    [],
  );

  const handleDownloadTrack = useCallback(
    async (track: MusicTrack) => {
      let target = track;
      if (!target.downloadUrl) {
        const resolved = await resolveStreamForTrack(track);
        if (resolved.downloadUrl) target = resolved;
      }
      if (!target.downloadUrl) return;
      const ext = target.downloadUrl.toLowerCase().includes('.mp3')
        ? 'mp3'
        : target.downloadUrl.toLowerCase().includes('.mp4')
          ? 'mp4'
          : 'm4a';
      void streamDownloadWithProgress({
        kind: 'music',
        title: target.title,
        subtitle: target.artist,
        sourceUrl: target.externalUrl || target.downloadUrl,
        mediaUrl: target.downloadUrl,
        thumbnail: target.thumbnail,
        ext,
      });
    },
    [streamDownloadWithProgress, resolveStreamForTrack],
  );

  const handleCancelDownload = useCallback((id: string) => {
    const controller = abortControllers.current.get(id);
    if (controller) {
      controller.abort();
      abortControllers.current.delete(id);
    }
    setDownloads((prev) =>
      prev.map((j) => (j.id === id ? { ...j, status: 'canceled', speedBps: 0 } : j)),
    );
    void fetch(`/api/download/cancel/${encodeURIComponent(id)}`, { method: 'POST' }).catch(() => {});
  }, []);

  const handleDeleteDownload = useCallback((id: string) => {
    setDownloads((prev) => prev.filter((j) => j.id !== id));
    void fetch(`/api/downloads/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  }, []);

  const handleClearDownloads = useCallback(() => {
    setDownloads([]);
    void fetch('/api/downloads/history', { method: 'DELETE' }).catch(() => {});
  }, []);

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
    { id: 'music', label: 'Music', icon: <Music className="w-5 h-5" /> },
    { id: 'downloader', label: 'Videos', icon: <Download className="w-5 h-5" /> },
    { id: 'profiles', label: 'Profiles', icon: <UserSearch className="w-5 h-5" /> },
    { id: 'phone', label: 'Phone', icon: <Phone className="w-5 h-5" /> },
  ];

  const activeDownloadCount = downloads.filter(
    (d) => d.status === 'downloading' || d.status === 'queued',
  ).length;

  const glassThemeClass =
    settings.glassIntensity === 'crystal'
      ? 'glass-intensity-crystal'
      : settings.glassIntensity === 'deep'
        ? 'glass-intensity-deep'
        : 'glass-intensity-balanced';

  return (
    <div className={`min-h-[100dvh] relative text-slate-100 ${glassThemeClass}`}>
      {/* Persistent Full-Screen Live Background Video (globally updated by Admin) */}
      <VideoBackdrop
        videoUrl={publicConfig.backgroundVideoUrl}
        rotation={publicConfig.backgroundRotation}
        blur={publicConfig.backgroundBlur}
        dim={publicConfig.backgroundDim}
        reduceMotion={settings.reduceMotion}
      />

      <OfflineIndicator />

      {/* Centered Android Liquid Glass App Shell (edge-to-edge on phones, sleek phone frame on desktop) */}
      <div
        className={`relative z-10 mx-auto min-h-[100dvh] transition-all duration-300 ${
          wideMode
            ? 'w-full max-w-[1080px]'
            : 'w-full max-w-[460px] md:border-x md:border-white/10 md:shadow-[0_0_80px_rgba(0,0,0,0.65)] md:bg-black/15'
        }`}
      >
        {/* Native Compact Floating Top App Bar */}
        <header className="sticky top-0 z-30 pt-safe">
          <div className="h-14 px-3.5 flex items-center justify-between gap-2 liquid-glass-strong border-x-0 border-t-0 rounded-b-2xl">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="shrink-0 active:scale-95 transition-transform"
              aria-label="EMOXX Home"
            >
              <EmoxxLogo size={28} />
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <PWAInstallButton variant="header" />

              <button
                type="button"
                onClick={() => setActiveTab('downloads')}
                aria-label="Downloads"
                title="Downloads"
                className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-colors active:scale-95 ${
                  activeTab === 'downloads'
                    ? 'bg-sky-500/30 text-sky-200'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <FolderDown className="w-[18px] h-[18px]" />
                {activeDownloadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-sky-400 text-slate-950 text-[9px] font-bold font-mono-num flex items-center justify-center">
                    {activeDownloadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setWideMode((w) => !w)}
                aria-label={wideMode ? 'Switch to phone app view' : 'Expand view'}
                title={wideMode ? 'Phone View' : 'Wide View'}
                className="hidden md:flex w-9 h-9 rounded-full items-center justify-center text-slate-200 hover:bg-white/10 transition-colors active:scale-95"
              >
                {wideMode ? (
                  <Minimize2 className="w-[17px] h-[17px]" />
                ) : (
                  <Maximize2 className="w-[17px] h-[17px]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                aria-label="Settings"
                title="Settings"
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors active:scale-95 ${
                  activeTab === 'settings'
                    ? 'bg-white/20 text-white'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <Settings className="w-[18px] h-[18px]" />
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                aria-label="Admin Console"
                title="Admin Console"
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors active:scale-95 ${
                  activeTab === 'admin' || adminToken
                    ? 'bg-violet-500/35 text-sky-300'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <ShieldCheck className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable App Screen Content */}
        <main className={`px-3.5 pt-4 ${currentTrack ? 'pb-44' : 'pb-28'}`}>
          {activeTab === 'home' && (
            <HomeDashboard
              onNavigate={setActiveTab}
              onQuickMusicSearch={(q) => {
                setMusicSeedQuery(q);
                setActiveTab('music');
              }}
              onQuickPasteVideo={() => setActiveTab('downloader')}
              onQuickProfileSearch={(kind, q) => {
                setProfileSeed({ tab: kind, query: q });
                setActiveTab('profiles');
              }}
              downloads={downloads}
              onPlayTrack={handlePlayTrack}
              onDownloadTrack={(t) => void handleDownloadTrack(t)}
              currentTrackId={currentTrack?.id}
              isPlaying={isPlaying}
              wideMode={wideMode}
            />
          )}

          {activeTab === 'music' && (
            <MusicView
              initialQuery={musicSeedQuery}
              defaultMode={settings.musicSearchMode}
              preferredCountry={settings.preferredCountry}
              onPlayTrack={handlePlayTrack}
              onDownloadTrack={handleDownloadTrack}
              currentTrackId={currentTrack?.id}
              isPlaying={isPlaying}
              onRecordSearch={(q) => recordSearch('music', q)}
              searchApiConfigured={publicConfig.searchApiConfigured}
              onOpenAdmin={() => setActiveTab('admin')}
            />
          )}

          {activeTab === 'downloader' && (
            <VideoDownloaderView
              ytDlpAvailable={publicConfig.ytDlpAvailable}
              onStartMediaDownload={(payload) => void streamDownloadWithProgress(payload)}
              onRecordSearch={(cat, q) => recordSearch(cat, q)}
            />
          )}

          {activeTab === 'profiles' && (
            <ProfileSearchView
              initialTab={profileSeed.tab}
              initialQuery={profileSeed.query}
              searchApiConfigured={publicConfig.searchApiConfigured}
              onOpenAdmin={() => setActiveTab('admin')}
              onRecordSearch={(cat, q) => recordSearch(cat, q)}
              onStartMediaDownload={(payload) => void streamDownloadWithProgress(payload)}
            />
          )}

          {activeTab === 'phone' && (
            <PhoneLookupView
              phantomOsintConfigured={publicConfig.phantomOsintConfigured}
              onOpenAdmin={() => setActiveTab('admin')}
            />
          )}

          {activeTab === 'downloads' && (
            <DownloadManagerView
              downloads={downloads}
              onCancel={handleCancelDownload}
              onRetry={(job) => {
                if (!job.mediaUrl) return;
                void streamDownloadWithProgress({
                  kind: job.kind,
                  title: job.title,
                  subtitle: job.subtitle,
                  sourceUrl: job.sourceUrl,
                  mediaUrl: job.mediaUrl,
                  thumbnail: job.thumbnail,
                  ext: job.ext,
                });
              }}
              onDelete={handleDeleteDownload}
              onClearAll={handleClearDownloads}
              downloadFolderLabel={settings.downloadFolderLabel}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
              onClearSearchHistory={() => setRecentSearches([])}
              onClearCache={() => {
                try {
                  localStorage.removeItem(SEARCHES_STORAGE_KEY);
                } catch {
                  // Ignore
                }
              }}
              onOpenAdmin={() => setActiveTab('admin')}
            />
          )}

          {activeTab === 'admin' && (
            <AdminConsoleView
              adminToken={adminToken}
              adminUsername={adminUsername}
              onAuthChange={(tok, uname) => {
                setAdminToken(tok);
                setAdminUsername(uname);
              }}
              onPublicConfigSync={(cfg) => setPublicConfig(cfg)}
            />
          )}
        </main>
      </div>

      {/* Persistent Floating Mini-Player Capsule */}
      <MusicPlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        isResolving={isResolvingAudio}
        wideMode={wideMode}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onPrev={playQueue.length > 1 ? () => handleStepQueue(-1) : undefined}
        onNext={playQueue.length > 1 ? () => handleStepQueue(1) : undefined}
        onClose={() => {
          setIsPlaying(false);
          setCurrentTrack(null);
        }}
        onDownload={(t) => void handleDownloadTrack(t)}
        onAudioEnded={() => {
          if (playQueue.length > 1) handleStepQueue(1);
          else setIsPlaying(false);
        }}
        onPlaybackChange={setIsPlaying}
        onStreamErrorFallback={handleStreamErrorFallback}
      />

      {/* Native Floating Liquid Glass Bottom Navigation Dock */}
      <nav
        aria-label="App navigation"
        className={`fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] transition-all duration-300 ${
          wideMode ? 'max-w-[540px]' : 'max-w-[436px]'
        }`}
      >
        <div className="liquid-glass-strong rounded-[26px] px-1.5 py-1.5 grid grid-cols-5 items-center shadow-2xl shadow-black/65">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-[20px] transition-all active:scale-95 min-h-[50px] ${
                  active
                    ? 'bg-gradient-to-b from-violet-500/45 to-sky-500/35 text-white border border-white/20 shadow-inner'
                    : 'text-slate-300/80 hover:text-white border border-transparent'
                }`}
              >
                <span className={active ? 'text-sky-200' : ''}>{item.icon}</span>
                <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
