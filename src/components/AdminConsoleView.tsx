import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  KeyRound,
  LogOut,
  RotateCw,
  ShieldCheck,
  Upload,
  Video,
} from 'lucide-react';
import type {
  AdminConfigResponse,
  AdminStatusResponse,
  BackgroundRotation,
  PublicAppConfig,
} from '../types.ts';
import { formatBytes, formatRelativeTime } from '../utils/format.ts';

interface AdminConsoleViewProps {
  adminToken: string | null;
  onAuthChange: (token: string | null, username?: string) => void;
  adminUsername?: string;
  onPublicConfigSync: (config: PublicAppConfig) => void;
}

const ROTATION_OPTIONS: Array<{ value: BackgroundRotation; label: string }> = [
  { value: 0, label: '0° Original' },
  { value: -90, label: '-90° Upright' },
  { value: 90, label: '90° Flipped' },
  { value: 180, label: '180° Invert' },
];

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  adminToken,
  onAuthChange,
  adminUsername,
  onPublicConfigSync,
}) => {
  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  // Login / First-run setup state
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Admin settings state
  const [config, setConfig] = useState<AdminConfigResponse | null>(null);
  const [searchApiKeyInput, setSearchApiKeyInput] = useState('');
  const [phantomKeyInput, setPhantomKeyInput] = useState('');
  const [apiBaseUrlInput, setApiBaseUrlInput] = useState('');
  const [bgVideoUrlInput, setBgVideoUrlInput] = useState('');
  const [bgRotation, setBgRotation] = useState<BackgroundRotation>(-90);
  const [bgBlur, setBgBlur] = useState(2);
  const [bgDim, setBgDim] = useState(0.44);

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [testingPhantom, setTestingPhantom] = useState(false);
  const [phantomTestJson, setPhantomTestJson] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const applyConfigToForm = (cfg: AdminConfigResponse) => {
    setConfig(cfg);
    setApiBaseUrlInput(cfg.apiBaseUrl || '');
    setBgVideoUrlInput(cfg.backgroundVideoUrl || '');
    setBgRotation(cfg.backgroundRotation);
    setBgBlur(cfg.backgroundBlur);
    setBgDim(cfg.backgroundDim);
    onPublicConfigSync({
      backgroundVideoUrl: cfg.backgroundVideoUrl,
      defaultVideoUrl: cfg.defaultVideoUrl,
      backgroundRotation: cfg.backgroundRotation,
      backgroundBlur: cfg.backgroundBlur,
      backgroundDim: cfg.backgroundDim,
      searchApiConfigured: cfg.searchApiConfigured,
      phantomOsintConfigured: cfg.phantomOsintConfigured,
      apiBaseUrl: cfg.apiBaseUrl,
      ytDlpAvailable: cfg.ytDlpAvailable,
      updatedAt: cfg.updatedAt,
    });
  };

  useEffect(() => {
    let active = true;
    const loadStatus = async () => {
      setStatusLoading(true);
      try {
        const resp = await fetch('/api/admin/status', {
          headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
        });
        const data = (await resp.json()) as AdminStatusResponse;
        if (!active) return;
        setStatus(data);
        if (data.authenticated && adminToken) {
          const cfgResp = await fetch('/api/admin/config', {
            headers: { Authorization: `Bearer ${adminToken}` },
          });
          if (cfgResp.ok) {
            const cfgData = (await cfgResp.json()) as AdminConfigResponse;
            if (active) applyConfigToForm(cfgData);
          }
        }
      } catch {
        // Leave default state
      } finally {
        if (active) setStatusLoading(false);
      }
    };
    void loadStatus();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken]);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passwordInput !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const resp = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameInput.trim(), password: passwordInput }),
      });
      const data = (await resp.json()) as {
        token?: string;
        username?: string;
        config?: AdminConfigResponse;
        error?: string;
      };
      if (!resp.ok || !data.token) {
        throw new Error(data.error || 'Setup failed.');
      }
      setPasswordInput('');
      setConfirmPassword('');
      onAuthChange(data.token, data.username);
      if (data.config) applyConfigToForm(data.config);
      setStatus({ configured: true, envManaged: false, authenticated: true, username: data.username });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to create admin account.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const resp = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameInput.trim(), password: passwordInput }),
      });
      const data = (await resp.json()) as {
        token?: string;
        username?: string;
        config?: AdminConfigResponse;
        error?: string;
      };
      if (!resp.ok || !data.token) {
        throw new Error(data.error || 'Invalid credentials.');
      }
      setPasswordInput('');
      onAuthChange(data.token, data.username);
      if (data.config) applyConfigToForm(data.config);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    setConfig(null);
    onAuthChange(null);
  };

  const handleSaveConfig = async (extraPatch: Record<string, unknown> = {}) => {
    if (!adminToken) return;
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const resp = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          searchApiKey: searchApiKeyInput.trim() || undefined,
          phantomOsintApiKey: phantomKeyInput.trim() || undefined,
          apiBaseUrl: apiBaseUrlInput.trim(),
          backgroundVideoUrl: bgVideoUrlInput.trim(),
          backgroundRotation: bgRotation,
          backgroundBlur: bgBlur,
          backgroundDim: bgDim,
          ...extraPatch,
        }),
      });
      const data = (await resp.json()) as AdminConfigResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to update global settings.');
      }
      setSearchApiKeyInput('');
      setPhantomKeyInput('');
      applyConfigToForm(data);
      setSaveMessage('Updated globally. Every connected user now receives the new API keys and background.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !adminToken) return;
    setUploading(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const formData = new FormData();
      formData.append('video', file);
      const resp = await fetch('/api/admin/background/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: formData,
      });
      const data = (await resp.json()) as AdminConfigResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Video upload failed.');
      }
      applyConfigToForm(data);
      setSaveMessage('New background video uploaded and broadcast live to all connected users.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleTestSearchApi = async () => {
    if (!adminToken) return;
    setTestingKey(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const resp = await fetch('/api/admin/test-searchapi', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string };
      if (!resp.ok || !data.ok) {
        throw new Error(data.message || 'SearchAPI test failed.');
      }
      setSaveMessage(data.message || 'SearchAPI connected successfully.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Key test failed.');
    } finally {
      setTestingKey(false);
    }
  };

  const handleTestPhantom = async () => {
    if (!adminToken) return;
    setTestingPhantom(true);
    setSaveError(null);
    setSaveMessage(null);
    setPhantomTestJson(null);
    try {
      const resp = await fetch('/api/admin/test-phantom', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ number: '+14155550100' }),
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string; raw?: unknown };
      if (!resp.ok || !data.ok) {
        throw new Error(data.message || 'Phantom OSINT test failed.');
      }
      setSaveMessage(data.message || 'Phantom OSINT connected cleanly.');
      if (data.raw !== undefined) {
        setPhantomTestJson(JSON.stringify(data.raw, null, 2));
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Phantom OSINT test failed.');
    } finally {
      setTestingPhantom(false);
    }
  };

  if (statusLoading) {
    return (
      <div className="liquid-glass rounded-3xl p-8 animate-glass-in">
        <div className="h-6 w-48 rounded glass-skeleton mb-4" />
        <div className="h-4 w-72 rounded glass-skeleton" />
      </div>
    );
  }

  // Unauthenticated View: First-run claim form OR Admin Login
  if (!adminToken || !config) {
    const needsSetup = status ? !status.configured && !status.envManaged : false;
    return (
      <div className="max-w-lg mx-auto pt-4 animate-glass-in">
        <section className="liquid-glass-strong rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-violet-500/20 border border-violet-400/30 flex items-center justify-center text-sky-300">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="font-display text-2xl font-bold text-white">
              {needsSetup ? 'Set Up EMOXX Admin' : 'Admin Sign In'}
            </h1>
            <p className="text-sm text-slate-300/90 leading-relaxed">
              {needsSetup
                ? 'Claim your server admin account once to manage global API keys and live background videos for every user. You can also configure ADMIN_USERNAME and ADMIN_PASSWORD via environment secrets.'
                : 'Sign in to update API keys (SearchAPI / Spotify / Snapchat / OSINT) and push a new background video live to every connected device.'}
            </p>
          </div>

          {authError && (
            <div className="rounded-xl p-3 bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={needsSetup ? handleSetup : handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-user" className="text-xs text-slate-300 block">
                Admin username
              </label>
              <input
                id="admin-user"
                type="text"
                autoComplete="username"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="admin00"
                className="liquid-input w-full rounded-xl px-4 py-3 text-sm outline-none min-h-[46px]"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-pass" className="text-xs text-slate-300 block">
                Password
              </label>
              <input
                id="admin-pass"
                type="password"
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder={needsSetup ? 'Choose a strong password (min 6 chars)' : 'Enter admin password'}
                className="liquid-input w-full rounded-xl px-4 py-3 text-sm outline-none min-h-[46px]"
                required
              />
            </div>

            {needsSetup && (
              <div className="space-y-1.5">
                <label htmlFor="admin-pass-confirm" className="text-xs text-slate-300 block">
                  Confirm password
                </label>
                <input
                  id="admin-pass-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="liquid-input w-full rounded-xl px-4 py-3 text-sm outline-none min-h-[46px]"
                  required
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="btn-primary-glass w-full py-3 rounded-xl text-sm font-semibold min-h-[48px]"
            >
              {authSubmitting
                ? 'Verifying...'
                : needsSetup
                  ? 'Create Admin Account'
                  : 'Sign In to Admin Console'}
            </button>
          </form>

          <p className="text-xs text-slate-400">
            Admin sessions stay strictly in memory for this browser tab and API keys are never exposed to client devices.
          </p>
        </section>
      </div>
    );
  }

  // Authenticated Global Admin Console
  return (
    <div className="space-y-6 animate-glass-in">
      <section className="liquid-glass rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Global Admin Console
          </h1>
          <p className="text-sm text-slate-300/90 mt-1">
            Signed in as <span className="text-sky-300 font-medium">{adminUsername || status?.username || 'admin'}</span>
            <span aria-hidden="true"> · </span>
            Last broadcast {formatRelativeTime(config.updatedAt)}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="btn-secondary-glass px-4 py-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </section>

      {saveMessage && (
        <div className="liquid-glass rounded-2xl p-4 border-sky-400/30 flex items-start gap-2.5 text-sm text-sky-200">
          <Check className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{saveMessage}</span>
        </div>
      )}
      {saveError && (
        <div className="liquid-glass rounded-2xl p-4 border-amber-400/30 flex items-start gap-2.5 text-sm text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{saveError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* Global API Keys Manager */}
        <section className="liquid-glass rounded-3xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <KeyRound className="w-5 h-5 text-sky-300" />
            <div>
              <h2 className="font-display text-lg font-semibold text-white">Global API Keys</h2>
              <p className="text-xs text-slate-400">
                Updates apply immediately for every connected user and stay safely on the server.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {/* SearchAPI Key (powers Spotify fallback + Snapchat search) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="admin-searchapi" className="text-slate-200 font-medium">
                  SEARCHAPI_API_KEY (Spotify & Snapchat)
                </label>
                <span className={config.searchApiConfigured ? 'text-sky-300 font-mono-num' : 'text-amber-300'}>
                  {config.searchApiConfigured
                    ? `${config.searchApiKeyMask} (${config.searchApiSource})`
                    : 'Not set'}
                </span>
              </div>
              <input
                id="admin-searchapi"
                type="password"
                value={searchApiKeyInput}
                onChange={(e) => setSearchApiKeyInput(e.target.value)}
                placeholder="Paste new SearchAPI key to update globally..."
                className="liquid-input w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
              />
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleTestSearchApi}
                  disabled={testingKey || !config.searchApiConfigured}
                  className="text-xs text-sky-300 hover:text-sky-200 underline underline-offset-4 disabled:opacity-40"
                >
                  {testingKey ? 'Testing key...' : 'Test active Spotify key'}
                </button>
                {config.searchApiSource === 'admin' && (
                  <button
                    type="button"
                    onClick={() => void handleSaveConfig({ clearSearchApiKey: true })}
                    className="text-xs text-amber-300 hover:text-amber-200 underline underline-offset-4"
                  >
                    Reset override
                  </button>
                )}
              </div>
            </div>

            {/* Phantom OSINT Key */}
            <div className="space-y-1.5 pt-3 border-t border-white/10">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="admin-phantom" className="text-slate-200 font-medium">
                  PHANTOM_OSINT_API_KEY
                </label>
                <span className={config.phantomOsintConfigured ? 'text-sky-300 font-mono-num' : 'text-slate-400'}>
                  {config.phantomOsintConfigured
                    ? `${config.phantomOsintKeyMask} (${config.phantomOsintSource})`
                    : 'Optional'}
                </span>
              </div>
              <input
                id="admin-phantom"
                type="password"
                value={phantomKeyInput}
                onChange={(e) => setPhantomKeyInput(e.target.value)}
                placeholder="Paste new Phantom OSINT key..."
                className="liquid-input w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
              />
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleTestPhantom}
                  disabled={testingPhantom || !config.phantomOsintConfigured}
                  className="text-xs text-sky-300 hover:text-sky-200 underline underline-offset-4 disabled:opacity-40"
                >
                  {testingPhantom ? 'Testing Phantom OSINT...' : 'Test Phantom OSINT key'}
                </button>
                {config.phantomOsintSource === 'admin' && (
                  <button
                    type="button"
                    onClick={() => void handleSaveConfig({ clearPhantomOsintApiKey: true })}
                    className="text-xs text-amber-300 hover:text-amber-200 underline underline-offset-4"
                  >
                    Reset override
                  </button>
                )}
              </div>
              {phantomTestJson && (
                <pre className="mt-2 rounded-xl p-3 bg-black/60 border border-white/10 text-[11px] font-mono text-sky-100 overflow-x-auto max-h-48">
                  {phantomTestJson}
                </pre>
              )}
            </div>

            {/* Companion API Base URL */}
            <div className="space-y-1.5 pt-3 border-t border-white/10">
              <label htmlFor="admin-apibase" className="text-xs text-slate-200 font-medium block">
                External FastAPI Base URL (optional)
              </label>
              <input
                id="admin-apibase"
                type="url"
                value={apiBaseUrlInput}
                onChange={(e) => setApiBaseUrlInput(e.target.value)}
                placeholder="https://your-fastapi-backend.example.com"
                className="liquid-input w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleSaveConfig()}
              disabled={saving}
              className="btn-primary-glass w-full py-3 rounded-xl text-sm font-semibold min-h-[46px]"
            >
              {saving ? 'Broadcasting Update...' : 'Update API Keys & Sync All Users'}
            </button>
          </div>
        </section>

        {/* Global Background Video Manager */}
        <section className="liquid-glass rounded-3xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <Video className="w-5 h-5 text-violet-300" />
            <div>
              <h2 className="font-display text-lg font-semibold text-white">Global Background Video</h2>
              <p className="text-xs text-slate-400">
                Change the looping Liquid Glass video backdrop for every installed app & browser live.
              </p>
            </div>
          </div>

          {/* Upload File */}
          <div className="space-y-2">
            <p className="text-xs text-slate-200 font-medium">Upload new video (MP4, WebM, MOV · max 40MB)</p>
            <label className="btn-secondary-glass w-full py-3.5 px-4 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer min-h-[48px]">
              <Upload className="w-4 h-4 text-sky-300" />
              <span>{uploading ? 'Uploading & broadcasting...' : 'Choose Video File'}</span>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={handleVideoUpload}
                disabled={uploading}
                className="sr-only"
              />
            </label>
          </div>

          {/* Or Video URL */}
          <div className="space-y-1.5 pt-2 border-t border-white/10">
            <label htmlFor="admin-video-url" className="text-xs text-slate-200 font-medium block">
              Active background video URL
            </label>
            <input
              id="admin-video-url"
              type="text"
              value={bgVideoUrlInput}
              onChange={(e) => setBgVideoUrlInput(e.target.value)}
              placeholder="https://... or /assets/..."
              className="liquid-input w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            />
            <button
              type="button"
              onClick={() => {
                setBgVideoUrlInput(config.defaultVideoUrl);
                void handleSaveConfig({ backgroundVideoUrl: config.defaultVideoUrl, backgroundRotation: -90 });
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-sky-300 pt-1"
            >
              <RotateCw className="w-3 h-3" />
              <span>Restore default EMOXX video</span>
            </button>
          </div>

          {/* Rotation Controls */}
          <div className="space-y-2 pt-2 border-t border-white/10">
            <p className="text-xs text-slate-200 font-medium">Video orientation</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ROTATION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setBgRotation(opt.value)}
                  className={`py-2 px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors min-h-[38px] ${
                    bgRotation === opt.value ? 'btn-primary-glass' : 'btn-secondary-glass'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Blur & Dim Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Background blur</span>
                <span className="font-mono-num text-sky-300">{bgBlur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={bgBlur}
                onChange={(e) => setBgBlur(Number(e.target.value))}
                className="glass-slider w-full"
              />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Dark glass scrim</span>
                <span className="font-mono-num text-sky-300">{Math.round(bgDim * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.85}
                step={0.02}
                value={bgDim}
                onChange={(e) => setBgDim(Number(e.target.value))}
                className="glass-slider w-full"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSaveConfig()}
            disabled={saving}
            className="btn-primary-glass w-full py-3 rounded-xl text-sm font-semibold min-h-[46px]"
          >
            {saving ? 'Applying Globally...' : 'Publish Background to All Users'}
          </button>

          {config.recentUploadedVideos.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-2">
              <p className="text-xs text-slate-400">Recently uploaded videos</p>
              <div className="divide-y divide-white/10">
                {config.recentUploadedVideos.slice(0, 4).map((v) => (
                  <div key={v.filename} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-300 truncate">
                      {v.filename.slice(0, 14)}... · {formatBytes(v.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setBgVideoUrlInput(v.url);
                        void handleSaveConfig({ backgroundVideoUrl: v.url });
                      }}
                      className="text-sky-300 hover:text-sky-200 whitespace-nowrap"
                    >
                      Use live
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
