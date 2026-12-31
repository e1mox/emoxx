export type NavTab =
  | 'home'
  | 'music'
  | 'downloader'
  | 'profiles'
  | 'phone'
  | 'downloads'
  | 'settings'
  | 'admin';

export type BackgroundRotation = 0 | 90 | -90 | 180;

export interface PublicAppConfig {
  backgroundVideoUrl: string;
  defaultVideoUrl: string;
  backgroundRotation: BackgroundRotation;
  backgroundBlur: number;
  backgroundDim: number;
  searchApiConfigured: boolean;
  phantomOsintConfigured: boolean;
  apiBaseUrl: string;
  ytDlpAvailable: boolean;
  updatedAt: string;
}

export interface AdminConfigResponse extends PublicAppConfig {
  searchApiKeyMask: string;
  searchApiSource: 'admin' | 'env' | 'none';
  phantomOsintKeyMask: string;
  phantomOsintSource: 'admin' | 'env' | 'none';
  apiBaseUrlSource: 'admin' | 'env' | 'none';
  recentUploadedVideos: Array<{
    filename: string;
    url: string;
    sizeBytes: number;
    uploadedAt: string;
  }>;
}

export interface AdminStatusResponse {
  configured: boolean;
  envManaged: boolean;
  authenticated: boolean;
  username?: string;
}

export type MusicSource = 'jiosaavn' | 'worker' | 'spotify' | 'itunes';

export type MusicGenreKey =
  | 'trending'
  | 'new-hindi'
  | 'old-bollywood'
  | 'english'
  | 'haryanvi'
  | 'bhojpuri'
  | 'punjabi'
  | 'lofi';

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number | null;
  thumbnail: string | null;
  audioUrl: string | null;
  downloadUrl: string | null;
  externalUrl: string | null;
  year?: string | null;
  language?: string | null;
  explicit?: boolean;
  isPlayable?: boolean;
  source: MusicSource;
}

export interface FallbackStep {
  source: MusicSource;
  status: 'success' | 'empty' | 'skipped' | 'error';
  count: number;
  message?: string;
}

export interface MusicSearchResponse {
  query: string;
  mode: 'auto' | MusicSource;
  sourceUsed: MusicSource | null;
  fallbackChain: FallbackStep[];
  results: MusicTrack[];
}

export interface MediaFormat {
  formatId: string;
  label: string;
  ext: string;
  quality?: string | null;
  sizeBytes?: number | null;
  url: string;
  mediaType: 'video' | 'image' | 'audio';
}

export interface MediaExtractionResponse {
  platform: 'instagram' | 'pinterest';
  sourceUrl: string;
  resolvedUrl?: string;
  title?: string | null;
  author?: string | null;
  thumbnail?: string | null;
  durationSec?: number | null;
  mediaType: 'video' | 'image' | 'unknown';
  extractorUsed: 'yt-dlp' | 'opengraph' | 'none';
  formats: MediaFormat[];
  note?: string;
  error?: string;
}

export interface InstagramPost {
  id: string;
  thumbnail: string;
  rawThumbnail: string;
  videoUrl?: string | null;
  permalink?: string | null;
  caption?: string | null;
  likes?: number | null;
  comments?: number | null;
  isVideo: boolean;
}

export interface InstagramProfile {
  username: string;
  fullName?: string | null;
  biography?: string | null;
  followers?: number | null;
  following?: number | null;
  posts?: number | null;
  isPrivate?: boolean | null;
  isVerified?: boolean | null;
  externalUrl?: string | null;
  profilePicUrl?: string | null;
  rawProfilePicUrl?: string | null;
  category?: string | null;
  profileUrl: string;
  postItems: InstagramPost[];
}

export interface SnapchatProfileResult {
  title: string;
  handle?: string | null;
  description?: string | null;
  url: string;
  thumbnail?: string | null;
  rawThumbnail?: string | null;
  source?: string | null;
  exactMatch?: boolean;
}

export interface SnapchatStorySnap {
  id: string;
  type: 'video' | 'image';
  mediaUrl: string | null;
  thumbnail: string | null;
  rawThumbnail: string | null;
}

export interface SnapchatStory {
  id: string;
  title: string;
  type?: string | null;
  isoDate?: string | null;
  isPinned?: boolean;
  thumbnail: string | null;
  rawThumbnail: string | null;
  link?: string | null;
  snaps: SnapchatStorySnap[];
}

export interface SnapchatSpotlight {
  id: string;
  title: string;
  description?: string | null;
  link?: string | null;
  thumbnail: string | null;
  rawThumbnail: string | null;
  videoUrl: string | null;
  views?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  isoDate?: string | null;
}

export interface SnapchatLens {
  id: string;
  name: string;
  link?: string | null;
  thumbnail: string | null;
  icon: string | null;
}

export interface SnapchatRelatedAccount {
  username: string;
  name: string;
  link?: string | null;
  avatar: string | null;
  badge?: string | null;
}

export interface SnapchatFullProfile {
  username: string;
  name: string;
  link: string;
  bio?: string | null;
  address?: string | null;
  avatar: string | null;
  rawAvatar: string | null;
  banner: string | null;
  rawBanner: string | null;
  badge?: string | null;
  subscribers?: number | null;
  createdAt?: string | null;
  stories: SnapchatStory[];
  spotlights: SnapchatSpotlight[];
  lenses: SnapchatLens[];
  relatedAccounts: SnapchatRelatedAccount[];
}

export interface DownloadJob {
  id: string;
  kind: 'music' | 'instagram' | 'pinterest' | 'snapchat';
  title: string;
  subtitle?: string | null;
  sourceUrl: string;
  mediaUrl?: string | null;
  thumbnail?: string | null;
  ext: string;
  status: 'queued' | 'downloading' | 'completed' | 'failed' | 'canceled';
  progress: number;
  bytesDownloaded: number;
  totalBytes: number | null;
  speedBps: number;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecentSearchItem {
  id: string;
  query: string;
  category: 'music' | 'instagram-video' | 'pinterest' | 'instagram-profile' | 'snapchat';
  timestamp: string;
}

export interface UserSettings {
  autoSaveHistory: boolean;
  downloadFolderLabel: string;
  glassIntensity: 'crystal' | 'balanced' | 'deep';
  reduceMotion: boolean;
  musicSearchMode: 'auto' | MusicSource;
  preferredCountry: string;
}

export interface PhoneLookupResponse {
  status: 'ok';
  number: string;
  query: string;
  raw: unknown;
  isEmpty?: boolean;
}

