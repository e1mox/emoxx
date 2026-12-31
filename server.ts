import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import dns from 'node:dns/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import CryptoJS from 'crypto-js';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import type {
  AdminConfigResponse,
  BackgroundRotation,
  DownloadJob,
  FallbackStep,
  InstagramProfile,
  MediaExtractionResponse,
  MediaFormat,
  MusicSearchResponse,
  MusicSource,
  MusicTrack,
  PublicAppConfig,
} from './src/types.ts';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3000);
const DEFAULT_VIDEO_URL =
  '/assets/aistudio/From_Klickpin.com-_Refresh_these_beautiful_pilates_flow_ideas_youll_want_to_recreate_this_weekend_with_realistic_ideas_for_busy_days_and_small_bud_0e01f530.mp4';

const JIOSAAVN_API = 'https://www.jiosaavn.com/api.php';
const MUSIC_WORKER_API = 'https://music-downoader-api.froxtdevil.workers.dev/search';
const IG_PROFILE_WORKER_API = 'https://instagram-profile-info-api.froxtdevil.workers.dev/';
const SEARCHAPI_URL = 'https://www.searchapi.io/api/v1/search';
const PHANTOM_OSINT_API_URL = 'https://phantom-osint.unknowns.app/api/v1/lookup';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');
const CONFIG_FILE = path.resolve(DATA_DIR, 'app-config.json');
const DOWNLOADS_FILE = path.resolve(DATA_DIR, 'downloads.json');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Signing key kept in env or ephemeral process memory (never hardcoded or saved to client)
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const revokedTokens = new Set<string>();

interface StoredUploadedVideo {
  filename: string;
  sizeBytes: number;
  uploadedAt: string;
}

interface StoredConfig {
  searchApiKey: string;
  phantomOsintApiKey: string;
  apiBaseUrl: string;
  backgroundVideoUrl: string;
  backgroundRotation: BackgroundRotation;
  backgroundBlur: number;
  backgroundDim: number;
  adminUsername: string;
  adminPasswordHash: string;
  adminPasswordSalt: string;
  recentUploadedVideos: StoredUploadedVideo[];
  updatedAt: string;
}

const DEFAULT_STORED_CONFIG: StoredConfig = {
  searchApiKey: '',
  phantomOsintApiKey: '',
  apiBaseUrl: '',
  backgroundVideoUrl: DEFAULT_VIDEO_URL,
  backgroundRotation: -90,
  backgroundBlur: 2,
  backgroundDim: 0.44,
  adminUsername: '',
  adminPasswordHash: '',
  adminPasswordSalt: '',
  recentUploadedVideos: [],
  updatedAt: new Date().toISOString(),
};

function atomicWriteJson(filePath: string, data: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tempPath, filePath);
}

function loadStoredConfig(): StoredConfig {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) as Partial<StoredConfig>;
      return {
        ...DEFAULT_STORED_CONFIG,
        ...parsed,
        backgroundRotation: ([0, 90, -90, 180].includes(parsed.backgroundRotation as number)
          ? parsed.backgroundRotation
          : DEFAULT_STORED_CONFIG.backgroundRotation) as BackgroundRotation,
        backgroundBlur: clampNumber(parsed.backgroundBlur, 0, 24, DEFAULT_STORED_CONFIG.backgroundBlur),
        backgroundDim: clampNumber(parsed.backgroundDim, 0.15, 0.88, DEFAULT_STORED_CONFIG.backgroundDim),
        recentUploadedVideos: Array.isArray(parsed.recentUploadedVideos)
          ? parsed.recentUploadedVideos.slice(0, 12)
          : [],
      };
    }
  } catch {
    // Ignore malformed config and fall back to defaults
  }
  return { ...DEFAULT_STORED_CONFIG };
}

let configState: StoredConfig = loadStoredConfig();

function loadDownloads(): DownloadJob[] {
  try {
    if (fs.existsSync(DOWNLOADS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DOWNLOADS_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        return parsed.slice(0, 100) as DownloadJob[];
      }
    }
  } catch {
    // Ignore malformed history
  }
  return [];
}

let downloadsState: DownloadJob[] = loadDownloads();

function saveConfig() {
  configState.updatedAt = new Date().toISOString();
  atomicWriteJson(CONFIG_FILE, configState);
}

function saveDownloads() {
  downloadsState = downloadsState.slice(0, 100);
  atomicWriteJson(DOWNLOADS_FILE, downloadsState);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function getEffectiveSearchApiKey(): { key: string; source: 'admin' | 'env' | 'none' } {
  if (configState.searchApiKey.trim()) return { key: configState.searchApiKey.trim(), source: 'admin' };
  if (process.env.SEARCHAPI_API_KEY?.trim()) return { key: process.env.SEARCHAPI_API_KEY.trim(), source: 'env' };
  return { key: '', source: 'none' };
}

function getEffectivePhantomKey(): { key: string; source: 'admin' | 'env' | 'none' } {
  if (configState.phantomOsintApiKey.trim()) return { key: configState.phantomOsintApiKey.trim(), source: 'admin' };
  if (process.env.PHANTOM_OSINT_API_KEY?.trim()) return { key: process.env.PHANTOM_OSINT_API_KEY.trim(), source: 'env' };
  return { key: '', source: 'none' };
}

function getEffectiveApiBaseUrl(): { value: string; source: 'admin' | 'env' | 'none' } {
  if (configState.apiBaseUrl.trim()) return { value: configState.apiBaseUrl.trim(), source: 'admin' };
  if (process.env.API_BASE_URL?.trim()) return { value: process.env.API_BASE_URL.trim(), source: 'env' };
  return { value: '', source: 'none' };
}

function maskKey(value: string): string {
  if (!value) return '';
  if (value.length <= 6) return '••••••';
  return `••••${value.slice(-4)}`;
}

let ytDlpAvailable = false;
async function detectYtDlp() {
  try {
    await execFileAsync('yt-dlp', ['--version'], { timeout: 3000 });
    ytDlpAvailable = true;
  } catch {
    ytDlpAvailable = false;
  }
}
void detectYtDlp();

function buildPublicConfig(): PublicAppConfig {
  return {
    backgroundVideoUrl: configState.backgroundVideoUrl || DEFAULT_VIDEO_URL,
    defaultVideoUrl: DEFAULT_VIDEO_URL,
    backgroundRotation: configState.backgroundRotation,
    backgroundBlur: configState.backgroundBlur,
    backgroundDim: configState.backgroundDim,
    searchApiConfigured: Boolean(getEffectiveSearchApiKey().key),
    phantomOsintConfigured: Boolean(getEffectivePhantomKey().key),
    apiBaseUrl: getEffectiveApiBaseUrl().value,
    ytDlpAvailable,
    updatedAt: configState.updatedAt,
  };
}

function buildAdminConfig(): AdminConfigResponse {
  const search = getEffectiveSearchApiKey();
  const phantom = getEffectivePhantomKey();
  const apiBase = getEffectiveApiBaseUrl();
  return {
    ...buildPublicConfig(),
    searchApiKeyMask: maskKey(search.key),
    searchApiSource: search.source,
    phantomOsintKeyMask: maskKey(phantom.key),
    phantomOsintSource: phantom.source,
    apiBaseUrlSource: apiBase.source,
    recentUploadedVideos: configState.recentUploadedVideos.map((v) => ({
      filename: v.filename,
      url: `/api/media/background/${encodeURIComponent(v.filename)}`,
      sizeBytes: v.sizeBytes,
      uploadedAt: v.uploadedAt,
    })),
  };
}

// SSE clients for instant global config push
const sseClients = new Set<Response>();
function broadcastConfigUpdate() {
  const payload = `event: config\ndata: ${JSON.stringify(buildPublicConfig())}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

// URL & SSRF validation helpers
function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:')) return true;
  const v4 = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
  if (net.isIPv4(v4)) {
    const parts = v4.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function hostMatchesAllowlist(hostname: string, allowlist: string[]): boolean {
  const host = hostname.toLowerCase();
  return allowlist.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

const IMAGE_HOST_ALLOWLIST = [
  'saavncdn.com',
  'jiosaavn.com',
  'scdn.co',
  'spotifycdn.com',
  'cdninstagram.com',
  'fbcdn.net',
  'instagram.com',
  'pinimg.com',
  'pinterest.com',
  'sc-cdn.net',
  'snapchat.com',
  'googleusercontent.com',
  'encrypted-tbn0.gstatic.com',
  'gstatic.com',
  'mzstatic.com',
  'itunes.apple.com',
  'storage.googleapis.com',
  'workers.dev',
];

const MEDIA_HOST_ALLOWLIST = [
  'saavncdn.com',
  'jiosaavn.com',
  'pinimg.com',
  'pinterest.com',
  'cdninstagram.com',
  'fbcdn.net',
  'instagram.com',
  'sc-cdn.net',
  'snapchat.com',
  'googleusercontent.com',
  'encrypted-tbn0.gstatic.com',
  'gstatic.com',
  'mzstatic.com',
  'itunes.apple.com',
  'apple.com',
  'storage.googleapis.com',
  'workers.dev',
];

async function assertSafeExternalUrl(rawUrl: string, allowlist?: string[]): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP and HTTPS URLs are allowed.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or local hostnames are blocked.');
  }
  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    throw new Error('Private IP addresses are blocked.');
  }
  if (allowlist && !hostMatchesAllowlist(host, allowlist)) {
    throw new Error('Host is not permitted.');
  }
  // Resolve DNS to block rebinding to private IPs
  try {
    const records = await dns.lookup(host, { all: true });
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('Resolved address points to a restricted network.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted network')) throw err;
    // Allow DNS lookup failures to fail normally at fetch time
  }
  return parsed;
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

// Auth helpers (scrypt hashing + constant-time comparison + HMAC Bearer token)
function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD?.trim());
}

function isLocalAdminClaimed(): boolean {
  return Boolean(configState.adminPasswordHash && configState.adminPasswordSalt);
}

function hashPassword(password: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function safeEqualStrings(a: string, b: string): boolean {
  const aBuf = crypto.createHash('sha256').update(a).digest();
  const bBuf = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function createAuthToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: username,
      jti: crypto.randomBytes(12).toString('hex'),
      exp: Date.now() + TOKEN_TTL_MS,
    }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAuthToken(token: string | undefined): { valid: boolean; username?: string; jti?: string } {
  if (!token || revokedTokens.has(token)) return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  if (!safeEqualStrings(sigB64, expectedSig)) return { valid: false };
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      jti?: string;
      exp?: number;
    };
    if (!parsed.exp || parsed.exp < Date.now() || !parsed.sub) return { valid: false };
    return { valid: true, username: parsed.sub, jti: parsed.jti };
  } catch {
    return { valid: false };
  }
}

function extractBearerToken(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return undefined;
  return auth.slice(7).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  const verified = verifyAuthToken(token);
  if (!verified.valid) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  next();
}

// Simple per-IP login rate limiter
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 10) return false;
  entry.count += 1;
  return true;
}

// Per-IP rate limiter for phone OSINT lookups (12 requests per minute)
const phoneLookupAttempts = new Map<string, { count: number; resetAt: number }>();
function checkPhoneLookupRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (phoneLookupAttempts.size > 500) {
    for (const [k, v] of phoneLookupAttempts) {
      if (v.resetAt < now) phoneLookupAttempts.delete(k);
    }
  }
  const entry = phoneLookupAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    phoneLookupAttempts.set(ip, { count: 1, resetAt: now + 60 * 1000 });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= 12) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function normalizeAndValidatePhoneNumber(rawInput: unknown): { valid: true; normalized: string } | { valid: false; error: string } {
  if (typeof rawInput !== 'string') {
    return { valid: false, error: 'Please enter a valid phone number string.' };
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, error: 'Phone number is required.' };
  }
  // Reject unexpected letters/symbols before stripping standard formatting separators
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) {
    return { valid: false, error: 'Phone number can only contain digits, +, spaces, hyphens, and parentheses.' };
  }
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, error: 'Enter a valid phone number with 7 to 15 digits (for example: +919876543210).' };
  }
  return { valid: true, normalized: hasPlus ? `+${digits}` : digits };
}

function isEmptyLookupPayload(data: unknown): boolean {
  if (data === null || data === undefined) return true;
  if (typeof data === 'string') return data.trim().length === 0;
  if (Array.isArray(data)) return data.length === 0;
  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.length === 0) return true;
    const inner = obj.data ?? obj.result ?? obj.results;
    if (keys.every((k) => ['status', 'success', 'message', 'query', 'data', 'result', 'results'].includes(k))) {
      if (inner === null || inner === undefined) return true;
      if (Array.isArray(inner) && inner.length === 0) return true;
      if (typeof inner === 'object' && Object.keys(inner as Record<string, unknown>).length === 0) return true;
    }
  }
  return false;
}

async function callPhantomOsintLookup(queryNumber: string): Promise<
  | { ok: true; status: number; data: unknown; isEmpty: boolean }
  | { ok: false; status: number; code: string; error: string; raw?: unknown }
> {
  const { key } = getEffectivePhantomKey();
  if (!key) {
    return {
      ok: false,
      status: 503,
      code: 'NOT_CONFIGURED',
      error: 'PHANTOM_OSINT_API_KEY is not configured on the server yet. Set it in Admin Console or environment secrets.',
    };
  }

  try {
    const resp = await fetchWithTimeout(
      PHANTOM_OSINT_API_URL,
      {
        method: 'POST',
        headers: {
          'X-API-Key': key,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          query: queryNumber,
          search_mode: 'auto',
        }),
      },
      15000,
    );

    const text = await resp.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (resp.status === 401 || resp.status === 403) {
      return {
        ok: false,
        status: 401,
        code: 'AUTH_ERROR',
        error: 'Phantom OSINT authentication failed. Please verify PHANTOM_OSINT_API_KEY on the server.',
      };
    }
    if (resp.status === 429) {
      return {
        ok: false,
        status: 429,
        code: 'RATE_LIMITED',
        error: 'Phantom OSINT API rate limit reached. Please wait a moment and try again.',
      };
    }
    if (resp.status === 400 || resp.status === 422) {
      const apiMsg =
        parsed && typeof parsed === 'object' && typeof (parsed as Record<string, unknown>).error === 'string'
          ? String((parsed as Record<string, unknown>).error)
          : parsed && typeof parsed === 'object' && typeof (parsed as Record<string, unknown>).message === 'string'
            ? String((parsed as Record<string, unknown>).message)
            : 'The phone number format was rejected by the lookup service.';
      return {
        ok: false,
        status: 400,
        code: 'INVALID_NUMBER',
        error: apiMsg,
        raw: parsed,
      };
    }
    if (resp.status === 404) {
      return {
        ok: true,
        status: 200,
        data: parsed ?? {},
        isEmpty: true,
      };
    }
    if (!resp.ok) {
      return {
        ok: false,
        status: 502,
        code: 'UPSTREAM_ERROR',
        error: `Phantom OSINT API returned HTTP ${resp.status}. Please try again shortly.`,
      };
    }
    if (parsed === null) {
      return {
        ok: false,
        status: 502,
        code: 'BAD_RESPONSE',
        error: 'Phantom OSINT API returned an unexpected non-JSON response.',
      };
    }

    return {
      ok: true,
      status: 200,
      data: parsed,
      isEmpty: isEmptyLookupPayload(parsed),
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: isAbort ? 504 : 502,
      code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      error: isAbort
        ? 'Phantom OSINT API request timed out. Please retry.'
        : 'Unable to reach Phantom OSINT API right now. Check your connection and retry.',
    };
  }
}

// Safe HTML entity decode helper
function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : '';
    });
}

// JioSaavn encrypted_media_url decoder using pure-JS DES-ECB (full-length 320kbps aac.saavncdn.com MP4)
function tryDecryptJioSaavnUrl(encryptedBase64: string, quality: '_320.mp4' | '_160.mp4' | '_96.mp4' = '_320.mp4'): string | null {
  try {
    const key = CryptoJS.enc.Utf8.parse('38346591');
    const decrypted = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(encryptedBase64.trim()) } as CryptoJS.lib.CipherParams,
      key,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 },
    ).toString(CryptoJS.enc.Utf8);
    if (decrypted.startsWith('http://') || decrypted.startsWith('https://')) {
      return decrypted
        .replace(/^http:\/\//i, 'https://')
        .replace(/_(96|160|320)\.mp4$/i, quality);
    }
  } catch {
    // Fall back to media_preview_url if decryption fails
  }
  return null;
}

function upgradeJioSaavnImage(url?: string | null): string | null {
  if (!url) return null;
  return url
    .replace(/^http:\/\//i, 'https://')
    .replace(/50x50|150x150/, '500x500');
}

function sanitizeImageForClient(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.startsWith('//') ? `https:${url}` : url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (hostMatchesAllowlist(parsed.hostname, IMAGE_HOST_ALLOWLIST)) {
      return `/api/image/proxy?url=${encodeURIComponent(parsed.toString())}`;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

// Helper to normalize a JioSaavn song record
function mapJioSaavnSong(row: Record<string, unknown>, fallbackAlbum = 'Single'): MusicTrack | null {
  const more = (row.more_info && typeof row.more_info === 'object' ? row.more_info : {}) as Record<string, unknown>;
  const title = decodeHtmlEntities(String(row.title || row.song || '')).trim();
  if (!title) return null;

  let artist = '';
  const artistMap = more.artistMap as Record<string, unknown> | undefined;
  if (artistMap && Array.isArray(artistMap.primary_artists) && artistMap.primary_artists.length > 0) {
    artist = artistMap.primary_artists
      .map((a) => (a && typeof a === 'object' ? String((a as Record<string, unknown>).name || '') : ''))
      .filter(Boolean)
      .join(', ');
  }
  if (!artist) {
    artist = String(row.primary_artists || row.singers || more.music || row.subtitle || 'Unknown Artist');
  }
  artist = decodeHtmlEntities(artist);

  const album = decodeHtmlEntities(String(more.album || row.album || fallbackAlbum));
  const durationRaw = Number(more.duration || row.duration || 0);
  const durationSec = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : null;
  const encUrl = typeof more.encrypted_media_url === 'string'
    ? more.encrypted_media_url
    : typeof row.encrypted_media_url === 'string'
      ? row.encrypted_media_url
      : '';
  const vlink = typeof more.vlink === 'string'
    ? more.vlink
    : typeof row.vlink === 'string'
      ? row.vlink
      : '';
  const previewUrl =
    (encUrl ? tryDecryptJioSaavnUrl(encUrl) : null) ||
    (typeof row.media_preview_url === 'string' ? row.media_preview_url.replace('http://', 'https://') : null) ||
    (vlink && vlink.startsWith('http') ? vlink : null);

  return {
    id: `jiosaavn-${String(row.id || crypto.randomBytes(4).toString('hex'))}`,
    title,
    artist,
    album,
    durationSec,
    thumbnail: sanitizeImageForClient(upgradeJioSaavnImage(typeof row.image === 'string' ? row.image : null)),
    audioUrl: previewUrl,
    downloadUrl: previewUrl,
    externalUrl: typeof row.perma_url === 'string' ? row.perma_url : null,
    year: typeof row.year === 'string' ? row.year : null,
    language: typeof row.language === 'string' ? row.language : null,
    explicit: String(row.explicit_content) === '1',
    isPlayable: Boolean(previewUrl),
    source: 'jiosaavn',
  };
}

// Music search Stage 1: JioSaavn (search.getResults + autocomplete album/playlist hydration fallback)
async function searchJioSaavn(query: string, page = 1): Promise<MusicTrack[]> {
  const headers = {
    Accept: 'application/json',
    Referer: 'https://www.jiosaavn.com/',
    'Accept-Language': 'en-IN,en;q=0.9',
  };

  // Primary direct search
  try {
    const searchUrl = `${JIOSAAVN_API}?__call=search.getResults&q=${encodeURIComponent(query)}&p=${page}&n=15&_format=json&_marker=0&api_version=4&ctx=web6dot0`;
    const resp = await fetchWithTimeout(searchUrl, { headers }, 8000);
    if (resp.ok) {
      const json = JSON.parse(await resp.text()) as Record<string, unknown>;
      const results = Array.isArray(json.results) ? json.results : [];
      const mapped = results
        .map((item) => (item && typeof item === 'object' ? mapJioSaavnSong(item as Record<string, unknown>) : null))
        .filter((x): x is MusicTrack => Boolean(x));
      if (mapped.length > 0) return mapped;
    }
  } catch {
    // Proceed to autocomplete fallback below
  }

  // Fallback via autocomplete.get -> hydrate real songs from matching albums & playlists
  const acUrl = `${JIOSAAVN_API}?__call=autocomplete.get&query=${encodeURIComponent(query)}&_format=json&_marker=0&api_version=4&ctx=web6dot0`;
  const acResp = await fetchWithTimeout(acUrl, { headers }, 9000);
  if (!acResp.ok) throw new Error(`JioSaavn returned ${acResp.status}`);
  const acJson = JSON.parse(await acResp.text()) as Record<string, unknown>;

  const directSongs = Array.isArray((acJson.songs as Record<string, unknown>)?.data)
    ? ((acJson.songs as Record<string, unknown>).data as Record<string, unknown>[])
    : [];

  const collected: MusicTrack[] = [];
  const seenIds = new Set<string>();
  const pushTrack = (t: MusicTrack | null) => {
    if (!t || seenIds.has(t.id)) return;
    seenIds.add(t.id);
    collected.push(t);
  };

  for (const s of directSongs) {
    pushTrack(mapJioSaavnSong(s));
  }

  const albums = Array.isArray((acJson.albums as Record<string, unknown>)?.data)
    ? ((acJson.albums as Record<string, unknown>).data as Record<string, unknown>[])
    : [];
  const playlists = Array.isArray((acJson.playlists as Record<string, unknown>)?.data)
    ? ((acJson.playlists as Record<string, unknown>).data as Record<string, unknown>[])
    : [];

  const detailFetches: Array<Promise<void>> = [];

  for (const alb of albums.slice(0, 3)) {
    const albId = String(alb.id || '').trim();
    if (!albId) continue;
    detailFetches.push(
      fetchWithTimeout(`${JIOSAAVN_API}?__call=content.getAlbumDetails&albumid=${encodeURIComponent(albId)}&_format=json&_marker=0`, { headers }, 8000)
        .then(async (r) => {
          if (!r.ok) return;
          const d = (await r.json()) as Record<string, unknown>;
          const list = Array.isArray(d.songs) ? d.songs : Array.isArray(d.list) ? d.list : [];
          for (const item of list) {
            if (item && typeof item === 'object') {
              pushTrack(mapJioSaavnSong(item as Record<string, unknown>, String(alb.title || 'Album')));
            }
          }
        })
        .catch(() => {}),
    );
  }

  for (const pl of playlists.slice(0, 2)) {
    const plId = String(pl.id || '').trim();
    if (!plId) continue;
    detailFetches.push(
      fetchWithTimeout(`${JIOSAAVN_API}?__call=playlist.getDetails&listid=${encodeURIComponent(plId)}&_format=json&_marker=0`, { headers }, 8000)
        .then(async (r) => {
          if (!r.ok) return;
          const d = (await r.json()) as Record<string, unknown>;
          const list = Array.isArray(d.songs) ? d.songs : Array.isArray(d.list) ? d.list : [];
          for (const item of list.slice(0, 12)) {
            if (item && typeof item === 'object') {
              pushTrack(mapJioSaavnSong(item as Record<string, unknown>, String(pl.title || 'Playlist')));
            }
          }
        })
        .catch(() => {}),
    );
  }

  await Promise.all(detailFetches);

  // Rank songs matching query terms higher so the best hits show first
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  collected.sort((a, b) => {
    const score = (t: MusicTrack) => {
      const hay = `${t.title} ${t.artist} ${t.album}`.toLowerCase();
      return tokens.reduce((acc, tok) => acc + (t.title.toLowerCase().includes(tok) ? 3 : hay.includes(tok) ? 1 : 0), 0);
    };
    return score(b) - score(a);
  });

  return collected.slice(0, 20);
}

// Music search Stage 2: Music Downloader Worker API (exact format: ?song=<query>)
async function searchMusicWorker(query: string): Promise<MusicTrack[]> {
  const url = `${MUSIC_WORKER_API}?song=${encodeURIComponent(query)}`;
  const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 12000);
  if (!resp.ok) throw new Error(`Music worker returned ${resp.status}`);
  const payload = await resp.json();

  let list: unknown[] = [];
  if (Array.isArray(payload)) {
    list = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.results)) list = obj.results;
    else if (Array.isArray(obj.data)) list = obj.data;
    else if (Array.isArray(obj.songs)) list = obj.songs;
    else if (Array.isArray(obj.tracks)) list = obj.tracks;
    else if (obj.data && typeof obj.data === 'object') {
      const nested = obj.data as Record<string, unknown>;
      if (Array.isArray(nested.results)) list = nested.results;
      else if (Array.isArray(nested.songs)) list = nested.songs;
    }
  }

  const tracks: MusicTrack[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const title = decodeHtmlEntities(String(item.title || item.name || item.song || '')).trim();
    if (!title) continue;

    let downloadUrl: string | null = null;
    if (typeof item.downloadUrl === 'string') downloadUrl = item.downloadUrl;
    else if (typeof item.download_url === 'string') downloadUrl = item.download_url;
    else if (typeof item.audioUrl === 'string') downloadUrl = item.audioUrl;
    else if (typeof item.audio_url === 'string') downloadUrl = item.audio_url;
    else if (typeof item.media_url === 'string') downloadUrl = item.media_url;
    else if (Array.isArray(item.downloadUrl) && item.downloadUrl.length > 0) {
      const last = item.downloadUrl[item.downloadUrl.length - 1] as Record<string, unknown>;
      if (typeof last?.url === 'string') downloadUrl = last.url;
      else if (typeof last?.link === 'string') downloadUrl = last.link;
    }

    let thumbnail: string | null = null;
    if (typeof item.image === 'string') thumbnail = item.image;
    else if (typeof item.thumbnail === 'string') thumbnail = item.thumbnail;
    else if (typeof item.cover === 'string') thumbnail = item.cover;
    else if (Array.isArray(item.image) && item.image.length > 0) {
      const lastImg = item.image[item.image.length - 1] as Record<string, unknown>;
      if (typeof lastImg?.url === 'string') thumbnail = lastImg.url;
      else if (typeof lastImg?.link === 'string') thumbnail = lastImg.link;
    }

    const durationVal = Number(item.duration || item.duration_sec || 0);
    const artistRaw =
      item.artist ||
      item.primaryArtists ||
      item.singers ||
      (Array.isArray(item.artists) ? item.artists.map((a) => (typeof a === 'string' ? a : (a as Record<string, unknown>)?.name)).filter(Boolean).join(', ') : '');
    const albumRaw =
      typeof item.album === 'object' && item.album
        ? String((item.album as Record<string, unknown>).name || (item.album as Record<string, unknown>).title || 'Single')
        : String(item.album || 'Single');

    tracks.push({
      id: `worker-${String(item.id || crypto.randomBytes(4).toString('hex'))}`,
      title,
      artist: decodeHtmlEntities(String(artistRaw || 'Unknown Artist')),
      album: decodeHtmlEntities(albumRaw),
      durationSec: Number.isFinite(durationVal) && durationVal > 0 ? Math.round(durationVal) : null,
      thumbnail: sanitizeImageForClient(thumbnail),
      audioUrl: downloadUrl,
      downloadUrl,
      externalUrl: typeof item.url === 'string' ? item.url : typeof item.link === 'string' ? item.link : null,
      year: typeof item.year === 'string' || typeof item.year === 'number' ? String(item.year) : null,
      language: typeof item.language === 'string' ? item.language : null,
      isPlayable: Boolean(downloadUrl),
      source: 'worker',
    });
  }
  return tracks;
}

// Universal playable audio preview helper (works worldwide with zero geo-block)
async function searchITunesTracks(query: string, limit = 16): Promise<MusicTrack[]> {
  const url = `https://itunes.apple.com/search?${new URLSearchParams({
    term: query.slice(0, 160),
    media: 'music',
    entity: 'song',
    limit: String(Math.min(25, Math.max(1, limit))),
  }).toString()}`;
  const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 10000);
  if (!resp.ok) throw new Error(`Catalog stream returned ${resp.status}`);
  const data = (await resp.json()) as { results?: Array<Record<string, unknown>> };
  const items = Array.isArray(data.results) ? data.results : [];
  const tracks: MusicTrack[] = [];
  for (const row of items) {
    const title = String(row.trackName || '').trim();
    const previewUrl = typeof row.previewUrl === 'string' && row.previewUrl.startsWith('http')
      ? row.previewUrl
      : null;
    if (!title || !previewUrl) continue;
    const rawArt = typeof row.artworkUrl100 === 'string' ? row.artworkUrl100.replace('100x100bb', '600x600bb') : null;
    const ms = Number(row.trackTimeMillis || 0);
    const releaseYear = typeof row.releaseDate === 'string' ? row.releaseDate.slice(0, 4) : null;
    tracks.push({
      id: `itunes-${String(row.trackId || crypto.randomBytes(4).toString('hex'))}`,
      title,
      artist: String(row.artistName || 'Unknown Artist'),
      album: String(row.collectionName || 'Single'),
      durationSec: Number.isFinite(ms) && ms > 0 ? Math.round(ms / 1000) : null,
      thumbnail: sanitizeImageForClient(rawArt),
      audioUrl: previewUrl,
      downloadUrl: previewUrl,
      externalUrl: typeof row.trackViewUrl === 'string' ? row.trackViewUrl : null,
      year: releaseYear,
      language: typeof row.primaryGenreName === 'string' ? row.primaryGenreName : null,
      explicit: row.trackExplicitness === 'explicit',
      isPlayable: true,
      source: 'itunes',
    });
  }
  return tracks;
}

const GENRE_QUERIES: Record<string, string[]> = {
  trending: ['Arijit Singh hits', 'Diljit Dosanjh', 'The Weeknd'],
  'new-hindi': ['Arijit Singh bollywood 2024', 'Vishal Mishra hindi'],
  'old-bollywood': ['Kishore Kumar classic', 'Lata Mangeshkar old hindi'],
  english: ['The Weeknd Dua Lipa pop', 'Billie Eilish Drake'],
  haryanvi: ['Sapna Choudhary haryanvi', 'Masoom Sharma haryanvi'],
  bhojpuri: ['Pawan Singh bhojpuri', 'Khesari Lal Yadav bhojpuri'],
  punjabi: ['Diljit Dosanjh Karan Aujla', 'AP Dhillon Sidhu Moose Wala'],
  lofi: ['Hindi lofi chill', 'Late night lofi beats'],
};

const catalogCache = new Map<string, { at: number; tracks: MusicTrack[] }>();

// Music search Stage 3 (LAST fallback): Spotify Search API via SearchAPI.io
async function searchSpotifyFallback(query: string, country = 'IN', page = 1): Promise<MusicTrack[]> {
  const { key } = getEffectiveSearchApiKey();
  if (!key) {
    throw new Error('SEARCHAPI_API_KEY is not configured. Update it in the Admin panel.');
  }

  const safeCountry = /^[A-Z]{2}$/.test(country.toUpperCase()) ? country.toUpperCase() : 'IN';
  const params = new URLSearchParams({
    engine: 'spotify_search',
    q: query.slice(0, 250),
    type: 'tracks',
    country: safeCountry,
    page: String(Math.max(1, page)),
    num: '15',
  });

  const resp = await fetchWithTimeout(`${SEARCHAPI_URL}?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
    },
  }, 15000);

  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Spotify search returned ${resp.status}`);
  }

  const rawTracks = Array.isArray(data.tracks) ? data.tracks : [];
  return rawTracks
    .map((item): MusicTrack | null => {
      if (!item || typeof item !== 'object') return null;
      const t = item as Record<string, unknown>;
      const title = String(t.title || '').trim();
      if (!title) return null;
      const artists = Array.isArray(t.artists)
        ? t.artists
            .map((a) => (a && typeof a === 'object' ? String((a as Record<string, unknown>).name || '') : ''))
            .filter(Boolean)
            .join(', ')
        : 'Unknown Artist';
      const albumObj = (t.album && typeof t.album === 'object' ? t.album : {}) as Record<string, unknown>;
      const durationMs = Number(t.duration_ms || 0);
      return {
        id: `spotify-${String(t.id || crypto.randomBytes(4).toString('hex'))}`,
        title,
        artist: artists || 'Unknown Artist',
        album: String(albumObj.title || 'Spotify Single'),
        durationSec: Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs / 1000) : null,
        thumbnail: sanitizeImageForClient(typeof t.thumbnail === 'string' ? t.thumbnail : null),
        audioUrl: null, // Spotify Search API does not return raw MP3 audio URLs
        downloadUrl: null,
        externalUrl: typeof t.link === 'string' ? t.link : null,
        explicit: Boolean(t.is_explicit),
        isPlayable: false,
        source: 'spotify',
      };
    })
    .filter((x): x is MusicTrack => Boolean(x));
}

// Helper for extracting meta tags from public HTML safely
function extractMetaTags(html: string): Record<string, string> {
  const tags: Record<string, string> = {};
  const regex = /<meta\s+(?:[^>]*?(?:property|name)=["']([^"']+)["'][^>]*?content=["']([^"']+)["']|[^>]*?content=["']([^"']+)["'][^>]*?(?:property|name)=["']([^"']+)["'])[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const key = (match[1] || match[4] || '').toLowerCase().trim();
    const val = decodeHtmlEntities((match[2] || match[3] || '').trim());
    if (key && val && !tags[key]) {
      tags[key] = val;
    }
  }
  return tags;
}

async function resolveSafeRedirects(startUrl: string, allowlist: string[], maxHops = 5): Promise<URL> {
  let current = await assertSafeExternalUrl(startUrl, allowlist);
  for (let i = 0; i < maxHops; i++) {
    const resp = await fetchWithTimeout(
      current.toString(),
      { method: 'HEAD', redirect: 'manual' },
      8000,
    ).catch(() => null);
    if (!resp || resp.status < 300 || resp.status >= 400) return current;
    const loc = resp.headers.get('location');
    if (!loc) return current;
    const nextUrl = new URL(loc, current.toString()).toString();
    current = await assertSafeExternalUrl(nextUrl, allowlist);
  }
  return current;
}

async function extractWithYtDlp(targetUrl: string, platform: 'instagram' | 'pinterest'): Promise<MediaExtractionResponse | null> {
  if (!ytDlpAvailable) return null;
  try {
    const { stdout } = await execFileAsync(
      'yt-dlp',
      ['-J', '--no-playlist', '--no-warnings', targetUrl],
      { timeout: 25000, maxBuffer: 8 * 1024 * 1024 },
    );
    const info = JSON.parse(stdout) as Record<string, unknown>;
    const formats: MediaFormat[] = [];
    const rawFormats = Array.isArray(info.formats) ? info.formats : [];
    for (const f of rawFormats) {
      if (!f || typeof f !== 'object') continue;
      const fmt = f as Record<string, unknown>;
      const url = typeof fmt.url === 'string' ? fmt.url : '';
      if (!url.startsWith('http')) continue;
      const ext = String(fmt.ext || 'mp4');
      const vcodec = String(fmt.vcodec || '');
      const isVideo = vcodec !== 'none' && ext !== 'm4a' && ext !== 'mp3';
      if (!isVideo && ext !== 'mp4' && ext !== 'm4a') continue;
      const height = Number(fmt.height || 0);
      formats.push({
        formatId: String(fmt.format_id || formats.length),
        label: height > 0 ? `${height}p ${ext.toUpperCase()}` : String(fmt.format_note || ext.toUpperCase()),
        ext,
        quality: height > 0 ? `${height}p` : null,
        sizeBytes: Number(fmt.filesize || fmt.filesize_approx || 0) || null,
        url,
        mediaType: isVideo ? 'video' : 'audio',
      });
    }
    const directUrl = typeof info.url === 'string' ? info.url : '';
    if (formats.length === 0 && directUrl.startsWith('http')) {
      formats.push({
        formatId: 'direct',
        label: 'Best available MP4',
        ext: String(info.ext || 'mp4'),
        quality: 'Best',
        url: directUrl,
        mediaType: 'video',
      });
    }

    const deduped = formats.slice(-8).reverse();
    return {
      platform,
      sourceUrl: targetUrl,
      resolvedUrl: typeof info.webpage_url === 'string' ? info.webpage_url : targetUrl,
      title: typeof info.title === 'string' ? info.title : null,
      author: typeof info.uploader === 'string' ? info.uploader : typeof info.channel === 'string' ? info.channel : null,
      thumbnail: sanitizeImageForClient(typeof info.thumbnail === 'string' ? info.thumbnail : null),
      durationSec: Number(info.duration || 0) || null,
      mediaType: deduped.length > 0 ? 'video' : 'unknown',
      extractorUsed: 'yt-dlp',
      formats: deduped,
    };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Secure upload handler for admin background videos
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const safeExt = ['.mp4', '.webm', '.mov'].includes(ext) ? ext : '.mp4';
        cb(null, `${crypto.randomUUID()}${safeExt}`);
      },
    }),
    limits: { fileSize: 40 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const allowedMime = ['video/mp4', 'video/webm', 'video/quicktime'];
      const ext = path.extname(file.originalname).toLowerCase();
      if (allowedMime.includes(file.mimetype) || ['.mp4', '.webm', '.mov'].includes(ext)) {
        cb(null, true);
      } else {
        cb(new Error('Only MP4, WebM, or MOV videos are supported.'));
      }
    },
  });

  // ---------------------------------------------------------------------------
  // Public Config & Real-Time Global Sync (SSE)
  // ---------------------------------------------------------------------------
  app.get('/api/config/public', (_req, res) => {
    res.json(buildPublicConfig());
  });

  app.get('/api/config/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: config\ndata: ${JSON.stringify(buildPublicConfig())}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Stream uploaded admin background video with HTTP Range support & path confinement
  app.get('/api/media/background/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    if (!/^[0-9a-f-]+\.(mp4|webm|mov)$/i.test(filename)) {
      res.status(400).json({ error: 'Invalid media filename.' });
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, filename);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Background video not found.' });
      return;
    }

    const stat = fs.statSync(resolved);
    const total = stat.size;
    const ext = path.extname(filename).toLowerCase();
    const contentType = ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';
    const range = req.headers.range;

    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start >= 0 && start <= end) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Content-Length', String(end - start + 1));
          res.setHeader('Content-Type', contentType);
          fs.createReadStream(resolved, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', String(total));
    res.setHeader('Content-Type', contentType);
    fs.createReadStream(resolved).pipe(res);
  });

  // ---------------------------------------------------------------------------
  // Admin Authentication & Global Configuration Management
  // ---------------------------------------------------------------------------
  app.get('/api/admin/status', (req, res) => {
    const token = extractBearerToken(req);
    const verified = verifyAuthToken(token);
    res.json({
      configured: isEnvAdminConfigured() || isLocalAdminClaimed(),
      envManaged: isEnvAdminConfigured(),
      authenticated: verified.valid,
      username: verified.valid ? verified.username : undefined,
    });
  });

  // First-run setup (locks permanently once claimed OR when ADMIN_PASSWORD env is set)
  app.post('/api/admin/setup', (req, res) => {
    if (isEnvAdminConfigured() || isLocalAdminClaimed()) {
      res.status(403).json({ error: 'Admin account is already configured.' });
      return;
    }
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3–32 characters (letters, numbers, ., _, -).' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    const { hash, salt } = hashPassword(password);
    configState.adminUsername = username;
    configState.adminPasswordHash = hash;
    configState.adminPasswordSalt = salt;
    saveConfig();

    const token = createAuthToken(username);
    res.json({ token, username, config: buildAdminConfig() });
  });

  app.post('/api/admin/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      return;
    }

    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    if (isEnvAdminConfigured()) {
      const envPass = process.env.ADMIN_PASSWORD || '';
      const envUser = (process.env.ADMIN_USERNAME || 'admin').trim();
      if (!safeEqualStrings(username, envUser) || !safeEqualStrings(password, envPass)) {
        res.status(401).json({ error: 'Invalid admin credentials.' });
        return;
      }
      const token = createAuthToken(envUser);
      res.json({ token, username: envUser, config: buildAdminConfig() });
      return;
    }

    if (!isLocalAdminClaimed()) {
      res.status(409).json({ error: 'Admin account not set up yet. Complete first-run setup.' });
      return;
    }

    const { hash } = hashPassword(password, configState.adminPasswordSalt);
    if (!safeEqualStrings(username, configState.adminUsername) || !safeEqualStrings(hash, configState.adminPasswordHash)) {
      res.status(401).json({ error: 'Invalid admin credentials.' });
      return;
    }

    const token = createAuthToken(configState.adminUsername);
    res.json({ token, username: configState.adminUsername, config: buildAdminConfig() });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) revokedTokens.add(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/config', requireAdmin, (_req, res) => {
    res.json(buildAdminConfig());
  });

  app.put('/api/admin/config', requireAdmin, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;

      if (typeof body.searchApiKey === 'string' && body.searchApiKey.trim()) {
        configState.searchApiKey = body.searchApiKey.trim();
      } else if (body.clearSearchApiKey === true) {
        configState.searchApiKey = '';
      }

      if (typeof body.phantomOsintApiKey === 'string' && body.phantomOsintApiKey.trim()) {
        configState.phantomOsintApiKey = body.phantomOsintApiKey.trim();
      } else if (body.clearPhantomOsintApiKey === true) {
        configState.phantomOsintApiKey = '';
      }

      if (typeof body.apiBaseUrl === 'string') {
        const val = body.apiBaseUrl.trim();
        if (val) {
          const parsed = new URL(val);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            res.status(400).json({ error: 'API Base URL must use HTTP or HTTPS.' });
            return;
          }
          configState.apiBaseUrl = parsed.toString().replace(/\/$/, '');
        } else if (body.clearApiBaseUrl === true) {
          configState.apiBaseUrl = '';
        }
      }

      if (typeof body.backgroundVideoUrl === 'string') {
        const rawVideo = body.backgroundVideoUrl.trim();
        if (!rawVideo) {
          configState.backgroundVideoUrl = DEFAULT_VIDEO_URL;
        } else if (
          rawVideo.startsWith('/assets/') ||
          /^\/api\/media\/background\/[0-9a-f-]+\.(mp4|webm|mov)$/i.test(rawVideo)
        ) {
          configState.backgroundVideoUrl = rawVideo;
        } else {
          const parsedVideo = await assertSafeExternalUrl(rawVideo);
          configState.backgroundVideoUrl = parsedVideo.toString();
        }
      }

      if (body.backgroundRotation !== undefined) {
        const rot = Number(body.backgroundRotation);
        if ([0, 90, -90, 180].includes(rot)) {
          configState.backgroundRotation = rot as BackgroundRotation;
        }
      }

      if (body.backgroundBlur !== undefined) {
        configState.backgroundBlur = clampNumber(body.backgroundBlur, 0, 24, configState.backgroundBlur);
      }

      if (body.backgroundDim !== undefined) {
        configState.backgroundDim = clampNumber(body.backgroundDim, 0.15, 0.88, configState.backgroundDim);
      }

      saveConfig();
      broadcastConfigUpdate();
      res.json(buildAdminConfig());
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update configuration.' });
    }
  });

  app.post('/api/admin/background/upload', requireAdmin, (req, res) => {
    upload.single('video')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Please select a video file to upload.' });
        return;
      }
      const entry: StoredUploadedVideo = {
        filename: req.file.filename,
        sizeBytes: req.file.size,
        uploadedAt: new Date().toISOString(),
      };
      configState.recentUploadedVideos = [entry, ...configState.recentUploadedVideos].slice(0, 12);
      configState.backgroundVideoUrl = `/api/media/background/${encodeURIComponent(req.file.filename)}`;
      saveConfig();
      broadcastConfigUpdate();
      res.json(buildAdminConfig());
    });
  });

  app.post('/api/admin/test-searchapi', requireAdmin, async (_req, res) => {
    const { key } = getEffectiveSearchApiKey();
    if (!key) {
      res.status(400).json({ ok: false, message: 'No SearchAPI key is configured.' });
      return;
    }
    try {
      const tracks = await searchSpotifyFallback('lofi', 'US', 1);
      res.json({
        ok: true,
        message: `Connected cleanly. Returned ${tracks.length} Spotify catalog tracks.`,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        message: err instanceof Error ? err.message : 'SearchAPI test failed.',
      });
    }
  });

  app.post('/api/admin/test-phantom', requireAdmin, async (req, res) => {
    const rawSample = typeof req.body?.number === 'string' && req.body.number.trim()
      ? req.body.number.trim()
      : '+14155550100';
    const check = normalizeAndValidatePhoneNumber(rawSample);
    if (!check.valid) {
      res.status(400).json({ ok: false, message: check.error });
      return;
    }
    const result = await callPhantomOsintLookup(check.normalized);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.error,
      });
      return;
    }
    res.json({
      ok: true,
      status: result.status,
      message: result.isEmpty
        ? 'Phantom OSINT connected cleanly (empty payload for test number).'
        : 'Phantom OSINT connected cleanly and returned JSON data.',
      raw: result.data,
    });
  });

  // ---------------------------------------------------------------------------
  // Phone Number OSINT Lookup (Server-side Phantom OSINT Proxy; No History Saved)
  // ---------------------------------------------------------------------------
  app.post('/api/lookup/number', async (req, res) => {
    const ip = req.ip || 'unknown';
    const rl = checkPhoneLookupRateLimit(ip);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: `Too many lookup requests. Please wait ${rl.retryAfterSec}s before trying again.`,
      });
      return;
    }

    const validation = normalizeAndValidatePhoneNumber(req.body?.number);
    if (!validation.valid) {
      res.status(400).json({
        code: 'INVALID_NUMBER',
        error: validation.error,
      });
      return;
    }

    const lookup = await callPhantomOsintLookup(validation.normalized);
    if (!lookup.ok) {
      res.status(lookup.status).json({
        code: lookup.code,
        error: lookup.error,
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      number: validation.normalized,
      query: validation.normalized,
      raw: lookup.data,
      isEmpty: lookup.isEmpty,
    });
  });

  // ---------------------------------------------------------------------------
  // Music Search & 3-Stage Fallback Pipeline (JioSaavn -> Worker -> Spotify)
  // ---------------------------------------------------------------------------
  app.post('/api/music/search', async (req, res) => {
    const query = String(req.body?.query || '').trim().slice(0, 200);
    const requestedMode = String(req.body?.mode || 'auto');
    const mode: 'auto' | MusicSource =
      requestedMode === 'jiosaavn' || requestedMode === 'worker' || requestedMode === 'spotify'
        ? requestedMode
        : 'auto';
    const country = String(req.body?.country || 'IN').toUpperCase();
    const page = clampNumber(req.body?.page, 1, 20, 1);

    if (!query) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }

    const fallbackChain: FallbackStep[] = [];
    let sourceUsed: MusicSource | null = null;
    let results: MusicTrack[] = [];

    const runStage = async (source: MusicSource): Promise<boolean> => {
      try {
        const items =
          source === 'jiosaavn'
            ? await searchJioSaavn(query, page)
            : source === 'worker'
              ? await searchMusicWorker(query)
              : await searchSpotifyFallback(query, country, page);

        if (items.length > 0) {
          fallbackChain.push({ source, status: 'success', count: items.length });
          results = items;
          sourceUsed = source;
          return true;
        }
        fallbackChain.push({ source, status: 'empty', count: 0, message: 'No matching tracks returned.' });
        return false;
      } catch (err) {
        fallbackChain.push({
          source,
          status: 'error',
          count: 0,
          message: err instanceof Error ? err.message : 'Provider unavailable.',
        });
        return false;
      }
    };

    if (mode === 'auto') {
      const gotJio = await runStage('jiosaavn');
      if (gotJio) {
        fallbackChain.push({ source: 'worker', status: 'skipped', count: 0 });
        fallbackChain.push({ source: 'spotify', status: 'skipped', count: 0 });
      } else {
        const gotWorker = await runStage('worker');
        if (gotWorker) {
          fallbackChain.push({ source: 'spotify', status: 'skipped', count: 0 });
        } else {
          await runStage('spotify');
        }
      }
    } else {
      await runStage(mode);
    }

    const payload: MusicSearchResponse = {
      query,
      mode,
      sourceUsed,
      fallbackChain,
      results,
    };
    res.json(payload);
  });

  // Rich Multi-Genre Homepage Catalog (FULL-LENGTH 320kbps JioSaavn tracks across all genres)
  app.get('/api/music/catalog', async (req, res) => {
    const category = String(req.query.category || 'trending').toLowerCase();
    const key = GENRE_QUERIES[category] ? category : 'trending';
    const cached = catalogCache.get(key);
    if (cached && Date.now() - cached.at < 15 * 60 * 1000 && cached.tracks.length > 0) {
      res.json({ category: key, tracks: cached.tracks });
      return;
    }

    const terms = GENRE_QUERIES[key];
    const groups = await Promise.all(
      terms.map((t) => searchJioSaavn(t, 1).catch(() => [])),
    );
    const seen = new Set<string>();
    const tracks: MusicTrack[] = [];
    for (const group of groups) {
      for (const track of group) {
        if (!track.audioUrl) continue;
        const dedupeKey = `${track.title.toLowerCase()}::${track.artist.toLowerCase()}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        tracks.push(track);
      }
    }

    // Fallback to iTunes only if JioSaavn returned zero tracks
    if (tracks.length === 0) {
      const fallbackGroups = await Promise.all(
        terms.map((t) => searchITunesTracks(t, 6).catch(() => [])),
      );
      for (const group of fallbackGroups) {
        for (const track of group) {
          const dedupeKey = `${track.title.toLowerCase()}::${track.artist.toLowerCase()}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          tracks.push(track);
        }
      }
    }

    const finalTracks = tracks.slice(0, 18);
    if (finalTracks.length > 0) {
      catalogCache.set(key, { at: Date.now(), tracks: finalTracks });
    }
    res.json({ category: key, tracks: finalTracks });
  });

  // Resolve a FULL-LENGTH 320kbps playable audio stream for ANY track (Spotify / Worker / fallback)
  app.post('/api/music/resolve-stream', async (req, res) => {
    const title = String(req.body?.title || '').trim().slice(0, 140);
    const artist = String(req.body?.artist || '').trim().slice(0, 120);
    if (!title) {
      res.status(400).json({ error: 'Track title is required.' });
      return;
    }
    try {
      const cleanArtist = artist.split(',')[0]?.trim() || '';
      const cleanTitle = title.split('(')[0].split('-')[0].trim();

      // Try FULL-LENGTH JioSaavn stream first!
      const jioMatches = await searchJioSaavn(`${cleanTitle} ${cleanArtist}`.trim(), 1).catch(() => []);
      const jioBest =
        jioMatches.find((t) => t.audioUrl && t.title.toLowerCase().includes(cleanTitle.toLowerCase())) ||
        jioMatches.find((t) => Boolean(t.audioUrl));
      if (jioBest?.audioUrl) {
        res.json({
          audioUrl: jioBest.audioUrl,
          downloadUrl: jioBest.downloadUrl,
          durationSec: jioBest.durationSec,
          thumbnail: jioBest.thumbnail,
          source: 'jiosaavn',
        });
        return;
      }

      // Secondary fallback: iTunes preview if JioSaavn has no match
      const primaryMatches = await searchITunesTracks(`${cleanTitle} ${cleanArtist}`.trim(), 6);
      const best =
        primaryMatches.find((t) => t.title.toLowerCase().includes(cleanTitle.toLowerCase())) ||
        primaryMatches[0];
      if (!best || !best.audioUrl) {
        res.status(404).json({ error: 'No playable stream found for this track.' });
        return;
      }
      res.json({
        audioUrl: best.audioUrl,
        downloadUrl: best.downloadUrl,
        durationSec: best.durationSec,
        thumbnail: best.thumbnail,
        source: best.source,
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to resolve stream.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Instagram & Pinterest Video Extraction
  // ---------------------------------------------------------------------------
  app.post('/api/instagram/download', async (req, res) => {
    const rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'Instagram URL is required.' });
      return;
    }

    let safeUrl: URL;
    try {
      safeUrl = await assertSafeExternalUrl(rawUrl, ['instagram.com', 'instagr.am']);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid Instagram URL.' });
      return;
    }

    const ytResult = await extractWithYtDlp(safeUrl.toString(), 'instagram');
    if (ytResult && ytResult.formats.length > 0) {
      res.json(ytResult);
      return;
    }

    // Real OpenGraph fallback check (never fabricates fake video links)
    try {
      const resp = await fetchWithTimeout(safeUrl.toString(), { redirect: 'follow' }, 10000);
      const html = await resp.text();
      const meta = extractMetaTags(html);
      const formats: MediaFormat[] = [];
      const ogVideo = meta['og:video'] || meta['og:video:secure_url'];
      const ogImage = meta['og:image'];

      if (ogVideo && ogVideo.startsWith('http')) {
        formats.push({
          formatId: 'og-mp4',
          label: 'Public Video (MP4)',
          ext: 'mp4',
          quality: 'Original',
          url: ogVideo,
          mediaType: 'video',
        });
      }
      if (ogImage && ogImage.startsWith('http') && formats.length === 0) {
        formats.push({
          formatId: 'og-image',
          label: 'Post Cover Image',
          ext: 'jpg',
          quality: 'Original',
          url: ogImage,
          mediaType: 'image',
        });
      }

      const payload: MediaExtractionResponse = {
        platform: 'instagram',
        sourceUrl: safeUrl.toString(),
        title: meta['og:title'] || null,
        author: null,
        thumbnail: sanitizeImageForClient(ogImage || null),
        durationSec: null,
        mediaType: ogVideo ? 'video' : ogImage ? 'image' : 'unknown',
        extractorUsed: formats.length > 0 ? 'opengraph' : 'none',
        formats,
        note: ytDlpAvailable
          ? 'Instagram blocked automated extraction for this post. Ensure it is public.'
          : 'Full Reel/video extraction uses yt-dlp on the Python FastAPI companion backend (included in /companion). Public metadata was checked directly.',
      };
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach Instagram post.',
      });
    }
  });

  app.post('/api/pinterest/download', async (req, res) => {
    const rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'Pinterest URL is required.' });
      return;
    }

    let resolvedUrl: URL;
    try {
      resolvedUrl = await resolveSafeRedirects(rawUrl, ['pinterest.com', 'pin.it']);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid Pinterest URL.' });
      return;
    }

    const ytResult = await extractWithYtDlp(resolvedUrl.toString(), 'pinterest');
    if (ytResult && ytResult.formats.length > 0) {
      res.json(ytResult);
      return;
    }

    // Real Pinterest public HTML metadata / video / original image extractor
    try {
      const resp = await fetchWithTimeout(resolvedUrl.toString(), { redirect: 'follow' }, 12000);
      const html = await resp.text();
      const meta = extractMetaTags(html);

      const formats: MediaFormat[] = [];
      const seenUrls = new Set<string>();

      const pushFormat = (fmt: MediaFormat) => {
        if (!fmt.url.startsWith('http') || seenUrls.has(fmt.url)) return;
        seenUrls.add(fmt.url);
        formats.push(fmt);
      };

      // Extract real MP4 URLs from Pinterest's public HTML JSON payloads
      const mp4Matches = html.match(/https:\/\/v1\.pinimg\.com\/videos\/[^"'\\\s]+\.mp4/gi) || [];
      for (const mp4 of mp4Matches.slice(0, 4)) {
        const clean = mp4.replace(/\\u002F/g, '/');
        pushFormat({
          formatId: `pin-mp4-${formats.length}`,
          label: clean.includes('720p') ? '720p MP4' : 'Pinterest Video MP4',
          ext: 'mp4',
          quality: clean.includes('720p') ? '720p' : 'HD',
          url: clean,
          mediaType: 'video',
        });
      }

      if (meta['og:video']?.startsWith('http')) {
        pushFormat({
          formatId: 'pin-og-video',
          label: 'Video (MP4)',
          ext: 'mp4',
          quality: 'Original',
          url: meta['og:video'],
          mediaType: 'video',
        });
      }

      const ogImg = meta['og:image'];
      if (ogImg?.startsWith('http')) {
        const origImg = ogImg.replace(/\/\d+x\//, '/originals/');
        pushFormat({
          formatId: 'pin-img-orig',
          label: 'Original Image',
          ext: origImg.toLowerCase().endsWith('.png') ? 'png' : 'jpg',
          quality: 'Original',
          url: origImg,
          mediaType: 'image',
        });
        if (origImg !== ogImg) {
          pushFormat({
            formatId: 'pin-img-std',
            label: 'Standard Image',
            ext: 'jpg',
            quality: 'Preview',
            url: ogImg,
            mediaType: 'image',
          });
        }
      }

      const payload: MediaExtractionResponse = {
        platform: 'pinterest',
        sourceUrl: rawUrl,
        resolvedUrl: resolvedUrl.toString(),
        title: meta['og:title'] || null,
        author: null,
        thumbnail: sanitizeImageForClient(ogImg || null),
        durationSec: null,
        mediaType: formats.some((f) => f.mediaType === 'video')
          ? 'video'
          : formats.length > 0
            ? 'image'
            : 'unknown',
        extractorUsed: formats.length > 0 ? 'opengraph' : 'none',
        formats,
        note:
          formats.length === 0
            ? 'No downloadable public media was found at this Pinterest URL.'
            : undefined,
      };
      res.json(payload);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to reach Pinterest URL.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Instagram Profile Search (Reference Worker)
  // ---------------------------------------------------------------------------
  app.get('/api/instagram/profile', async (req, res) => {
    const rawUser = String(req.query.username || '').trim().replace(/^@/, '');
    if (!/^[a-zA-Z0-9._]{1,30}$/.test(rawUser)) {
      res.status(400).json({ error: 'Enter a valid Instagram username (1–30 letters, numbers, dots, underscores).' });
      return;
    }

    const candidates = [
      `${IG_PROFILE_WORKER_API}?type=profile&username=${encodeURIComponent(rawUser)}`,
      `${IG_PROFILE_WORKER_API}?username=${encodeURIComponent(rawUser)}`,
    ];

    let rawJson: Record<string, unknown> | null = null;
    let lastError = 'Instagram profile service did not return profile data.';

    for (const url of candidates) {
      try {
        const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 12000);
        if (!resp.ok) {
          lastError = `Profile service returned HTTP ${resp.status}.`;
          continue;
        }
        const parsed = (await resp.json()) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && !parsed.error && parsed.status !== 'error') {
          rawJson = parsed;
          break;
        }
        if (typeof parsed.error === 'string') lastError = parsed.error;
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Network error reaching Instagram profile API.';
      }
    }

    if (!rawJson) {
      res.status(404).json({ error: lastError });
      return;
    }

    // Unwrap common worker response envelopes without fabricating missing fields
    const userObj = (
      (rawJson.data as Record<string, unknown>)?.user ||
      rawJson.user ||
      rawJson.profile ||
      rawJson.data ||
      rawJson
    ) as Record<string, unknown>;

    const pickNumber = (...vals: unknown[]): number | null => {
      for (const v of vals) {
        if (typeof v === 'number' && Number.isFinite(v)) return v;
        if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v.replace(/,/g, '')))) {
          return Number(v.replace(/,/g, ''));
        }
        if (v && typeof v === 'object' && typeof (v as Record<string, unknown>).count === 'number') {
          return (v as Record<string, unknown>).count as number;
        }
      }
      return null;
    };

    const pickString = (...vals: unknown[]): string | null => {
      for (const v of vals) {
        if (typeof v === 'string' && v.trim()) return v.trim();
      }
      return null;
    };

    const username = pickString(userObj.username, userObj.handle) || rawUser;
    const picUrl = pickString(
      userObj.profile_pic_hd,
      userObj.profile_pic_url_hd,
      userObj.profile_pic,
      userObj.profile_pic_url,
      userObj.profilePicUrl,
      userObj.avatar,
      userObj.image,
    );

    // Extract posts returned directly by the worker (or fetch ?type=posts as fallback)
    let rawPosts: unknown[] = Array.isArray(userObj.posts)
      ? userObj.posts
      : Array.isArray(rawJson.posts)
        ? rawJson.posts
        : [];

    if (rawPosts.length === 0 && userObj.is_private !== true) {
      try {
        const postsResp = await fetchWithTimeout(
          `${IG_PROFILE_WORKER_API}?type=posts&username=${encodeURIComponent(rawUser)}`,
          { headers: { Accept: 'application/json' } },
          10000,
        );
        if (postsResp.ok) {
          const postsJson = (await postsResp.json()) as Record<string, unknown>;
          if (Array.isArray(postsJson.posts)) rawPosts = postsJson.posts;
          else if (Array.isArray(postsJson.items)) rawPosts = postsJson.items;
        }
      } catch {
        // Keep empty post list gracefully
      }
    }

    const postItems = rawPosts
      .slice(0, 18)
      .map((entry, idx) => {
        if (!entry || typeof entry !== 'object') return null;
        const p = entry as Record<string, unknown>;
        const thumb = pickString(p.thumbnail, p.display_url, p.image_url, p.image, p.src);
        if (!thumb || !thumb.startsWith('http')) return null;
        const proxied = sanitizeImageForClient(thumb);
        if (!proxied) return null;
        const videoUrl = pickString(p.video_url, p.videoUrl);
        const permalink = pickString(p.permalink, p.url, p.link);
        return {
          id: String(p.id || p.shortcode || `post-${idx}`),
          thumbnail: proxied,
          rawThumbnail: thumb,
          videoUrl: videoUrl && videoUrl.startsWith('http') ? videoUrl : null,
          permalink: permalink && permalink.startsWith('http') ? permalink : null,
          caption: pickString(p.caption, p.title),
          likes: pickNumber(p.likes, p.like_count),
          comments: pickNumber(p.comments, p.comment_count),
          isVideo: Boolean(p.is_video || p.isVideo || videoUrl),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const profile: InstagramProfile = {
      username,
      fullName: pickString(userObj.full_name, userObj.fullName, userObj.name),
      biography: pickString(userObj.biography, userObj.bio),
      followers: pickNumber(userObj.follower_count, userObj.followers, userObj.edge_followed_by),
      following: pickNumber(userObj.following_count, userObj.following, userObj.edge_follow),
      posts: pickNumber(userObj.post_count, userObj.media_count, userObj.posts_count, userObj.edge_owner_to_timeline_media, userObj.posts),
      isPrivate:
        typeof userObj.is_private === 'boolean'
          ? userObj.is_private
          : typeof userObj.isPrivate === 'boolean'
            ? userObj.isPrivate
            : null,
      isVerified:
        typeof userObj.is_verified === 'boolean'
          ? userObj.is_verified
          : typeof userObj.isVerified === 'boolean'
            ? userObj.isVerified
            : null,
      externalUrl: pickString(userObj.external_url, userObj.externalUrl, userObj.website),
      profilePicUrl: sanitizeImageForClient(picUrl),
      rawProfilePicUrl: picUrl && picUrl.startsWith('http') ? picUrl : null,
      category: pickString(userObj.category_name, userObj.category),
      profileUrl: `https://www.instagram.com/${encodeURIComponent(username)}/`,
      postItems,
    };

    res.json({ profile });
  });

  // ---------------------------------------------------------------------------
  // Snapchat Full Public Profile API (SearchAPI.io engine=snapchat_profile)
  // ---------------------------------------------------------------------------
  app.get('/api/snapchat/profile', async (req, res) => {
    const rawUser = String(req.query.username || '').trim().replace(/^@/, '').slice(0, 80);
    if (!rawUser) {
      res.status(400).json({ error: 'Snapchat username is required.' });
      return;
    }

    const { key } = getEffectiveSearchApiKey();
    if (!key) {
      res.status(503).json({
        error: 'SEARCHAPI_API_KEY is not configured yet. Sign in to the Admin panel to set it globally for all users.',
      });
      return;
    }

    const authHeaders = {
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
    };

    try {
      const resp = await fetchWithTimeout(
        `${SEARCHAPI_URL}?${new URLSearchParams({
          engine: 'snapchat_profile',
          username: rawUser,
        }).toString()}`,
        { headers: authHeaders },
        20000,
      );

      const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;

      if (resp.ok && data.profile && typeof data.profile === 'object') {
        const p = data.profile as Record<string, unknown>;
        const rawAvatar = typeof p.avatar === 'string' && p.avatar.startsWith('http')
          ? p.avatar.replace('_RS0,90_', '_RS0,640_')
          : null;
        const rawBanner = typeof p.banner === 'string' && p.banner.startsWith('http') ? p.banner : null;

        const stories = (Array.isArray(data.stories) ? data.stories : [])
          .slice(0, 24)
          .map((item, idx) => {
            if (!item || typeof item !== 'object') return null;
            const st = item as Record<string, unknown>;
            const rawThumb = typeof st.thumbnail === 'string' && st.thumbnail.startsWith('http') ? st.thumbnail : null;
            const snaps = (Array.isArray(st.snaps) ? st.snaps : [])
              .slice(0, 12)
              .map((sn, sIdx) => {
                if (!sn || typeof sn !== 'object') return null;
                const sObj = sn as Record<string, unknown>;
                const mediaLink = typeof sObj.link === 'string' && sObj.link.startsWith('http') ? sObj.link : null;
                const sThumb = typeof sObj.thumbnail === 'string' && sObj.thumbnail.startsWith('http') ? sObj.thumbnail : rawThumb;
                return {
                  id: String(sObj.id || `snap-${idx}-${sIdx}`),
                  type: sObj.type === 'video' ? ('video' as const) : ('image' as const),
                  mediaUrl: mediaLink,
                  thumbnail: sanitizeImageForClient(sThumb),
                  rawThumbnail: sThumb,
                };
              })
              .filter((x): x is NonNullable<typeof x> => Boolean(x));

            return {
              id: String(st.id || `story-${idx}`),
              title: String(st.title || rawUser),
              type: typeof st.type === 'string' ? st.type : null,
              isoDate: typeof st.iso_date === 'string' ? st.iso_date : null,
              isPinned: Boolean(st.is_pinned),
              thumbnail: sanitizeImageForClient(rawThumb),
              rawThumbnail: rawThumb,
              link: typeof st.link === 'string' ? st.link : null,
              snaps,
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        const spotlights = (Array.isArray(data.spotlights) ? data.spotlights : [])
          .slice(0, 24)
          .map((item, idx) => {
            if (!item || typeof item !== 'object') return null;
            const sp = item as Record<string, unknown>;
            const rawThumb = typeof sp.thumbnail === 'string' && sp.thumbnail.startsWith('http') ? sp.thumbnail : null;
            const videoUrl = typeof sp.video_link === 'string' && sp.video_link.startsWith('http') ? sp.video_link : null;
            const toNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
            return {
              id: String(sp.id || `spotlight-${idx}`),
              title: String(sp.title || 'Spotlight Video'),
              description: typeof sp.description === 'string' ? sp.description : null,
              link: typeof sp.link === 'string' ? sp.link : null,
              thumbnail: sanitizeImageForClient(rawThumb),
              rawThumbnail: rawThumb,
              videoUrl,
              views: toNum(sp.views),
              likes: toNum(sp.likes),
              comments: toNum(sp.comments),
              shares: toNum(sp.shares),
              isoDate: typeof sp.iso_date === 'string' ? sp.iso_date : null,
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        const lenses = (Array.isArray(data.lenses) ? data.lenses : [])
          .slice(0, 18)
          .map((item, idx) => {
            if (!item || typeof item !== 'object') return null;
            const ln = item as Record<string, unknown>;
            return {
              id: String(ln.id || `lens-${idx}`),
              name: String(ln.name || 'Snapchat Lens'),
              link: typeof ln.link === 'string' ? ln.link : null,
              thumbnail: sanitizeImageForClient(typeof ln.thumbnail === 'string' ? ln.thumbnail : null),
              icon: sanitizeImageForClient(typeof ln.icon === 'string' ? ln.icon : null),
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        const relatedAccounts = (Array.isArray(data.related_accounts) ? data.related_accounts : [])
          .slice(0, 12)
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const rel = item as Record<string, unknown>;
            const uname = typeof rel.username === 'string' ? rel.username : '';
            if (!uname) return null;
            return {
              username: uname,
              name: String(rel.name || uname),
              link: typeof rel.link === 'string' ? rel.link : `https://www.snapchat.com/@${encodeURIComponent(uname)}`,
              avatar: sanitizeImageForClient(typeof rel.avatar === 'string' ? rel.avatar : null),
              badge: typeof rel.badge === 'string' ? rel.badge : null,
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        const fullProfile = {
          username: String(p.username || rawUser),
          name: String(p.name || p.username || rawUser),
          link: typeof p.link === 'string' ? p.link : `https://www.snapchat.com/@${encodeURIComponent(rawUser)}`,
          bio: typeof p.bio === 'string' ? p.bio : null,
          address: typeof p.address === 'string' ? p.address : null,
          avatar: sanitizeImageForClient(rawAvatar),
          rawAvatar,
          banner: sanitizeImageForClient(rawBanner),
          rawBanner,
          badge: typeof p.badge === 'string' ? p.badge : null,
          subscribers: typeof p.subscribers === 'number' && Number.isFinite(p.subscribers) ? p.subscribers : null,
          createdAt: typeof p.created_at === 'string' ? p.created_at : null,
          stories,
          spotlights,
          lenses,
          relatedAccounts,
        };

        res.json({ query: rawUser, fullProfile, results: [] });
        return;
      }

      // If snapchat_profile returned no profile (e.g., private/unindexed username), return clear error message
      res.status(resp.ok ? 404 : resp.status).json({
        error:
          typeof data.error === 'string'
            ? data.error
            : `No public Snapchat profile found for @${rawUser}.`,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach SearchAPI.io.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Download Job History & Safe Media Proxy
  // ---------------------------------------------------------------------------
  app.get('/api/downloads/history', (_req, res) => {
    res.json({ downloads: downloadsState });
  });

  app.get('/api/download/status/:jobId', (req, res) => {
    const job = downloadsState.find((d) => d.id === req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Download job not found.' });
      return;
    }
    res.json({ job });
  });

  app.post('/api/music/download', async (req, res) => {
    const { title, artist, sourceUrl, mediaUrl, thumbnail, ext } = (req.body || {}) as Record<string, unknown>;
    const cleanUrl = String(mediaUrl || '').trim();
    if (!cleanUrl) {
      res.status(400).json({ error: 'No direct audio download URL is available for this track.' });
      return;
    }
    try {
      await assertSafeExternalUrl(cleanUrl, MEDIA_HOST_ALLOWLIST);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unsupported download host.' });
      return;
    }

    const now = new Date().toISOString();
    const job: DownloadJob = {
      id: `dl-${crypto.randomUUID().slice(0, 8)}`,
      kind: 'music',
      title: String(title || 'Audio Track').slice(0, 120),
      subtitle: artist ? String(artist).slice(0, 120) : null,
      sourceUrl: String(sourceUrl || cleanUrl),
      mediaUrl: cleanUrl,
      thumbnail: typeof thumbnail === 'string' ? thumbnail : null,
      ext: typeof ext === 'string' && /^[a-z0-9]{2,5}$/i.test(ext) ? ext.toLowerCase() : 'mp4',
      status: 'queued',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: null,
      speedBps: 0,
      createdAt: now,
      updatedAt: now,
    };

    downloadsState.unshift(job);
    saveDownloads();
    res.json({
      job,
      streamUrl: `/api/download/stream?url=${encodeURIComponent(cleanUrl)}&filename=${encodeURIComponent(
        `${job.title.replace(/[^a-zA-Z0-9._ -]/g, '_')}.${job.ext}`,
      )}&jobId=${encodeURIComponent(job.id)}`,
    });
  });

  app.post('/api/downloads/record', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const kind =
      body.kind === 'instagram' || body.kind === 'pinterest' || body.kind === 'snapchat'
        ? body.kind
        : 'music';
    const now = new Date().toISOString();
    const job: DownloadJob = {
      id: `dl-${crypto.randomUUID().slice(0, 8)}`,
      kind,
      title: String(body.title || 'Downloaded Media').slice(0, 140),
      subtitle: body.subtitle ? String(body.subtitle).slice(0, 120) : null,
      sourceUrl: String(body.sourceUrl || ''),
      mediaUrl: typeof body.mediaUrl === 'string' ? body.mediaUrl : null,
      thumbnail: typeof body.thumbnail === 'string' ? body.thumbnail : null,
      ext: typeof body.ext === 'string' && /^[a-z0-9]{2,5}$/i.test(body.ext) ? body.ext.toLowerCase() : 'mp4',
      status:
        body.status === 'completed' || body.status === 'failed' || body.status === 'canceled' || body.status === 'downloading'
          ? body.status
          : 'completed',
      progress: clampNumber(body.progress, 0, 100, 100),
      bytesDownloaded: Math.max(0, Number(body.bytesDownloaded || 0) || 0),
      totalBytes: Number(body.totalBytes || 0) > 0 ? Number(body.totalBytes) : null,
      speedBps: Math.max(0, Number(body.speedBps || 0) || 0),
      error: typeof body.error === 'string' ? body.error : null,
      createdAt: now,
      updatedAt: now,
    };
    downloadsState.unshift(job);
    saveDownloads();
    res.json({ job });
  });

  app.post('/api/download/cancel/:jobId', (req, res) => {
    const job = downloadsState.find((d) => d.id === req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    job.status = 'canceled';
    job.speedBps = 0;
    job.updatedAt = new Date().toISOString();
    saveDownloads();
    res.json({ job });
  });

  app.delete('/api/downloads/history', (_req, res) => {
    downloadsState = [];
    saveDownloads();
    res.json({ ok: true });
  });

  app.delete('/api/downloads/:jobId', (req, res) => {
    downloadsState = downloadsState.filter((d) => d.id !== req.params.jobId);
    saveDownloads();
    res.json({ ok: true });
  });

  // Safe proxied download stream (supports live byte progress on the client + updates job record)
  app.get('/api/download/stream', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    const filename = String(req.query.filename || 'emoxx-media')
      .replace(/[^a-zA-Z0-9._ -]/g, '_')
      .slice(0, 120);
    const jobId = String(req.query.jobId || '').trim();

    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url parameter.' });
      return;
    }

    let safeUrl: URL;
    try {
      safeUrl = await assertSafeExternalUrl(rawUrl, MEDIA_HOST_ALLOWLIST);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Download host is blocked.' });
      return;
    }

    const job = jobId ? downloadsState.find((d) => d.id === jobId) : undefined;
    try {
      const upstream = await fetchWithTimeout(safeUrl.toString(), {}, 30000);
      if (!upstream.ok || !upstream.body) {
        if (job) {
          job.status = 'failed';
          job.error = `Source returned HTTP ${upstream.status}.`;
          job.updatedAt = new Date().toISOString();
          saveDownloads();
        }
        res.status(upstream.status || 502).json({ error: `Source returned HTTP ${upstream.status}.` });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const contentLength = upstream.headers.get('content-length');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      if (contentLength) res.setHeader('Content-Length', contentLength);

      if (job) {
        job.status = 'downloading';
        job.totalBytes = contentLength ? Number(contentLength) : null;
        job.updatedAt = new Date().toISOString();
        saveDownloads();
      }

      const reader = upstream.body.getReader();
      let downloaded = 0;
      const startTime = Date.now();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          downloaded += value.byteLength;
          res.write(Buffer.from(value));
        }
      }
      res.end();

      if (job) {
        const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
        job.status = 'completed';
        job.progress = 100;
        job.bytesDownloaded = downloaded;
        job.totalBytes = job.totalBytes || downloaded;
        job.speedBps = Math.round(downloaded / elapsedSec);
        job.updatedAt = new Date().toISOString();
        saveDownloads();
      }
    } catch (err) {
      if (job) {
        job.status = 'failed';
        job.error = err instanceof Error ? err.message : 'Stream failed.';
        job.updatedAt = new Date().toISOString();
        saveDownloads();
      }
      if (!res.headersSent) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Stream failed.' });
      }
    }
  });

  // Safe image proxy so JioSaavn, Spotify, Instagram & Pinterest artwork renders cleanly
  app.get('/api/image/proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).end();
      return;
    }
    try {
      const safeUrl = await assertSafeExternalUrl(rawUrl, IMAGE_HOST_ALLOWLIST);
      const upstream = await fetchWithTimeout(safeUrl.toString(), {
        headers: { Accept: 'image/*,*/*;q=0.8' },
      }, 10000);
      if (!upstream.ok || !upstream.body) {
        res.status(upstream.status || 404).end();
        return;
      }
      const ct = upstream.headers.get('content-type') || 'image/jpeg';
      if (!ct.startsWith('image/')) {
        res.status(415).end();
        return;
      }
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      const arrBuf = await upstream.arrayBuffer();
      res.send(Buffer.from(arrBuf));
    } catch {
      res.status(502).end();
    }
  });

  // Vite middlewares in dev / static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EMOXX server listening on http://localhost:${PORT}`);
  });
}

void startServer();
