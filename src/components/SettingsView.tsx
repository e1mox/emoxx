import React, { useState } from 'react';
import {
  Check,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { MusicSource, UserSettings } from '../types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface SettingsViewProps {
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onClearSearchHistory: () => void;
  onClearCache: () => void;
  onOpenAdmin: () => void;
}

const COUNTRY_OPTIONS = [
  { code: 'IN', label: 'India (IN)' },
  { code: 'US', label: 'United States (US)' },
  { code: 'GB', label: 'United Kingdom (GB)' },
  { code: 'CA', label: 'Canada (CA)' },
  { code: 'AU', label: 'Australia (AU)' },
  { code: 'PK', label: 'Pakistan (PK)' },
  { code: 'AE', label: 'UAE (AE)' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onClearSearchHistory,
  onClearCache,
  onOpenAdmin,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);

  const flash = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 2200);
  };

  return (
    <div className="space-y-6 animate-glass-in">
      <section className="liquid-glass rounded-3xl p-6">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Settings</h1>
        <p className="text-sm text-slate-300/90 mt-1">
          Personalize your Liquid Glass clarity, playback defaults, and local storage preferences.
        </p>
        {feedback && (
          <p className="inline-flex items-center gap-1.5 text-xs text-sky-300 mt-3">
            <Check className="w-3.5 h-3.5" />
            {feedback}
          </p>
        )}
      </section>

      <section className="liquid-glass rounded-3xl p-5 flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <img
            src="/pwa-192x192.png"
            alt="EMOXX App Icon"
            className="w-12 h-12 rounded-2xl border border-white/20 shadow-lg shrink-0"
          />
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-white">Install as Mobile App</h2>
            <p className="text-xs text-slate-300/85">
              Launch EMOXX fullscreen on your phone home screen with no browser bar.
            </p>
          </div>
        </div>
        <PWAInstallButton variant="card" />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Theme & Liquid Glass Preferences */}
        <section className="liquid-glass rounded-3xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-white">Appearance</h2>

          <div className="space-y-2">
            <p className="text-xs text-slate-400">Glass translucency</p>
            <div className="grid grid-cols-3 gap-2">
              {(['crystal', 'balanced', 'deep'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => onUpdateSettings({ glassIntensity: level })}
                  className={`py-2.5 px-3 rounded-xl text-xs font-medium capitalize transition-colors min-h-[42px] ${
                    settings.glassIntensity === level
                      ? 'btn-primary-glass'
                      : 'btn-secondary-glass'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 py-3 border-t border-white/10 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-white">Reduce background motion</p>
              <p className="text-xs text-slate-400 mt-0.5">Pause the looping ambient video backdrop on this device.</p>
            </div>
            <input
              type="checkbox"
              checked={settings.reduceMotion}
              onChange={(e) => onUpdateSettings({ reduceMotion: e.target.checked })}
              className="w-5 h-5 accent-sky-400 rounded shrink-0"
            />
          </label>
        </section>

        {/* Music & Downloads Defaults */}
        <section className="liquid-glass rounded-3xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-white">Music & Downloads</h2>

          <div className="space-y-2">
            <label htmlFor="default-music-mode" className="text-xs text-slate-400 block">
              Default music search pipeline
            </label>
            <select
              id="default-music-mode"
              value={settings.musicSearchMode}
              onChange={(e) => onUpdateSettings({ musicSearchMode: e.target.value as 'auto' | MusicSource })}
              className="liquid-input w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            >
              <option value="auto" className="bg-slate-950">Auto (JioSaavn → Worker → Spotify)</option>
              <option value="jiosaavn" className="bg-slate-950">JioSaavn only</option>
              <option value="worker" className="bg-slate-950">Music Worker only</option>
              <option value="spotify" className="bg-slate-950">Spotify Search only</option>
            </select>
          </div>

          <div className="space-y-2">
            <label htmlFor="spotify-country" className="text-xs text-slate-400 block">
              Spotify fallback region
            </label>
            <select
              id="spotify-country"
              value={settings.preferredCountry}
              onChange={(e) => onUpdateSettings({ preferredCountry: e.target.value })}
              className="liquid-input w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            >
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code} className="bg-slate-950">
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label htmlFor="download-location" className="text-xs text-slate-400 block">
              Download destination label
            </label>
            <input
              id="download-location"
              type="text"
              value={settings.downloadFolderLabel}
              onChange={(e) => onUpdateSettings({ downloadFolderLabel: e.target.value })}
              className="liquid-input w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            />
          </div>

          <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-white">Auto-save search history</p>
              <p className="text-xs text-slate-400 mt-0.5">Remember recent songs and profile lookups locally.</p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoSaveHistory}
              onChange={(e) => onUpdateSettings({ autoSaveHistory: e.target.checked })}
              className="w-5 h-5 accent-sky-400 rounded shrink-0"
            />
          </label>
        </section>
      </div>

      {/* Storage & Global Admin Link */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="liquid-glass rounded-3xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-white">Storage & Cleanup</h2>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                onClearSearchHistory();
                flash('Search history cleared.');
              }}
              className="btn-secondary-glass px-4 py-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-2 min-h-[42px]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Search History</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClearCache();
                flash('Local app cache cleared.');
              }}
              className="btn-secondary-glass px-4 py-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-2 min-h-[42px]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Cache</span>
            </button>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Privacy: All API keys remain strictly on the backend server. EMOXX only accesses public media and profile endpoints returned by the configured APIs.
          </p>
        </section>

        <section className="liquid-glass rounded-3xl p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">About EMOXX</h2>
            <p className="text-xs text-slate-300/90 mt-1.5 leading-relaxed">
              EMOXX (com.emoxx.app) brings music search, video downloads, and public social profile lookup into a single Dark Liquid Glass experience. Global background video and API keys sync live from the Admin console.
            </p>
          </div>
          <div className="flex items-center justify-between pt-4 border-t border-white/10">
            <span className="font-mono-num text-xs text-slate-400">Release 1.0</span>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="btn-primary-glass px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Admin Console</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
