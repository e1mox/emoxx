import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Film,
  Heart,
  Image as ImageIcon,
  Instagram,
  Lock,
  MapPin,
  MessageCircle,
  Pin,
  Play,
  Search,
  Share2,
  Sparkles,
  UserSearch,
  Users,
  X,
} from 'lucide-react';
import type {
  InstagramPost,
  InstagramProfile,
  SnapchatFullProfile,
  SnapchatSpotlight,
  SnapchatStory,
} from '../types.ts';
import { formatCompactCount, safeExternalHref } from '../utils/format.ts';
import { MediaImage } from './MediaImage.tsx';

interface ProfileSearchViewProps {
  initialTab?: 'instagram' | 'snapchat';
  initialQuery?: string;
  searchApiConfigured: boolean;
  onOpenAdmin: () => void;
  onRecordSearch: (category: 'instagram-profile' | 'snapchat', query: string) => void;
  onStartMediaDownload: (payload: {
    kind: 'instagram' | 'pinterest' | 'snapchat';
    title: string;
    subtitle?: string | null;
    sourceUrl: string;
    mediaUrl: string;
    thumbnail?: string | null;
    ext: string;
  }) => void;
}

type SnapSection = 'spotlights' | 'stories' | 'lenses' | 'related';

interface LightboxMediaItem {
  src: string | null;
  rawUrl: string;
  title: string;
  subtitle?: string;
  ext: string;
  sourceUrl: string;
  mediaType: 'image' | 'video';
  poster?: string | null;
  kind: 'instagram' | 'snapchat';
}

interface LightboxState {
  items: LightboxMediaItem[];
  index: number;
}

function formatIsoShort(value?: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatJoinedYear(value?: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

export const ProfileSearchView: React.FC<ProfileSearchViewProps> = ({
  initialTab = 'instagram',
  initialQuery = '',
  searchApiConfigured,
  onOpenAdmin,
  onRecordSearch,
  onStartMediaDownload,
}) => {
  const [tab, setTab] = useState<'instagram' | 'snapchat'>(initialTab);
  const [username, setUsername] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [igProfile, setIgProfile] = useState<InstagramProfile | null>(null);
  const [snapProfile, setSnapProfile] = useState<SnapchatFullProfile | null>(null);
  const [snapSection, setSnapSection] = useState<SnapSection>('spotlights');
  const [snapSearched, setSnapSearched] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard may be restricted
    }
  };

  const triggerDownload = (opts: {
    kind: 'instagram' | 'snapchat';
    title: string;
    subtitle?: string;
    sourceUrl: string;
    rawUrl: string;
    thumbnail?: string | null;
    ext?: string;
  }) => {
    onStartMediaDownload({
      kind: opts.kind,
      title: opts.title,
      subtitle: opts.subtitle || null,
      sourceUrl: opts.sourceUrl,
      mediaUrl: opts.rawUrl,
      thumbnail: opts.thumbnail || null,
      ext: opts.ext || 'jpg',
    });
  };

  const openSingleLightbox = (item: LightboxMediaItem) => {
    setLightbox({ items: [item], index: 0 });
  };

  const runSearch = async (value: string, targetTab: 'instagram' | 'snapchat' = tab) => {
    const clean = value.trim().replace(/^@/, '');
    if (!clean) return;
    setTab(targetTab);
    setUsername(clean);
    setLoading(true);
    setError(null);
    setLightbox(null);
    onRecordSearch(targetTab === 'instagram' ? 'instagram-profile' : 'snapchat', clean);

    try {
      if (targetTab === 'instagram') {
        setIgProfile(null);
        const resp = await fetch(`/api/instagram/profile?username=${encodeURIComponent(clean)}`);
        const data = (await resp.json()) as { profile?: InstagramProfile; error?: string };
        if (!resp.ok || !data.profile) {
          throw new Error(data.error || 'Instagram profile not found.');
        }
        setIgProfile(data.profile);
      } else {
        setSnapProfile(null);
        setSnapSearched(true);
        const resp = await fetch(`/api/snapchat/profile?username=${encodeURIComponent(clean)}`);
        const data = (await resp.json()) as { fullProfile?: SnapchatFullProfile; error?: string };
        if (!resp.ok || !data.fullProfile) {
          throw new Error(data.error || `No public Snapchat profile found for @${clean}.`);
        }
        const profile = data.fullProfile;
        setSnapProfile(profile);
        if (profile.spotlights.length > 0) setSnapSection('spotlights');
        else if (profile.stories.length > 0) setSnapSection('stories');
        else if (profile.lenses.length > 0) setSnapSection('lenses');
        else setSnapSection('related');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete profile search.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void runSearch(initialQuery, initialTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, initialTab]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(username, tab);
  };

  const handleDownloadIgPost = (post: InstagramPost, ownerUsername: string) => {
    const targetUrl = post.videoUrl || post.rawThumbnail;
    const ext = post.videoUrl ? 'mp4' : 'jpg';
    triggerDownload({
      kind: 'instagram',
      title: `${ownerUsername}_post_${post.id}`,
      subtitle: `@${ownerUsername}`,
      sourceUrl: post.permalink || `https://www.instagram.com/${encodeURIComponent(ownerUsername)}/`,
      rawUrl: targetUrl,
      thumbnail: post.thumbnail,
      ext,
    });
  };

  const openSpotlightLightbox = (sp: SnapchatSpotlight, profile: SnapchatFullProfile) => {
    const hasVideo = Boolean(sp.videoUrl);
    const rawUrl = sp.videoUrl || sp.rawThumbnail || '';
    if (!rawUrl) return;
    openSingleLightbox({
      src: sp.thumbnail,
      poster: sp.thumbnail,
      rawUrl,
      title: `${profile.username}_spotlight_${sp.id}`,
      subtitle: sp.title || `@${profile.username} Spotlight`,
      ext: hasVideo ? 'mp4' : 'jpg',
      sourceUrl: sp.link || profile.link,
      mediaType: hasVideo ? 'video' : 'image',
      kind: 'snapchat',
    });
  };

  const openStoryLightbox = (story: SnapchatStory, profile: SnapchatFullProfile) => {
    const items: LightboxMediaItem[] = [];
    story.snaps.forEach((snap, idx) => {
      const isVideo = snap.type === 'video' && Boolean(snap.mediaUrl);
      const rawUrl = snap.mediaUrl || snap.rawThumbnail || story.rawThumbnail || '';
      if (!rawUrl) return;
      items.push({
        src: snap.thumbnail || story.thumbnail,
        poster: snap.thumbnail || story.thumbnail,
        rawUrl,
        title: `${profile.username}_story_${story.id}_${idx + 1}`,
        subtitle: `${story.title}${story.snaps.length > 1 ? ` · Snap ${idx + 1}/${story.snaps.length}` : ''}`,
        ext: isVideo ? 'mp4' : 'jpg',
        sourceUrl: story.link || profile.link,
        mediaType: isVideo ? 'video' : 'image',
        kind: 'snapchat',
      });
    });

    if (items.length === 0 && story.rawThumbnail) {
      openSingleLightbox({
        src: story.thumbnail,
        poster: story.thumbnail,
        rawUrl: story.rawThumbnail,
        title: `${profile.username}_story_${story.id}`,
        subtitle: story.title,
        ext: 'jpg',
        sourceUrl: story.link || profile.link,
        mediaType: 'image',
        kind: 'snapchat',
      });
      return;
    }

    if (items.length > 0) {
      setLightbox({ items, index: 0 });
    }
  };

  const activeLightboxItem = lightbox ? lightbox.items[lightbox.index] : null;
  const hasMultipleLightboxItems = Boolean(lightbox && lightbox.items.length > 1);

  return (
    <div className="space-y-6 animate-glass-in">
      {/* Search Header Card */}
      <section className="liquid-glass rounded-3xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Social Profile Search
            </h1>
            <p className="text-sm text-slate-300/90 mt-1">
              Look up public Instagram and Snapchat profiles with full details, DP, stories, spotlights, and downloads.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/50 border border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => {
                setTab('instagram');
                setError(null);
              }}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap min-h-[36px] transition-colors ${
                tab === 'instagram'
                  ? 'bg-gradient-to-r from-violet-600/80 to-sky-500/80 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Instagram className="w-3.5 h-3.5" />
              <span>Instagram</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('snapchat');
                setError(null);
              }}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap min-h-[36px] transition-colors ${
                tab === 'snapchat'
                  ? 'bg-gradient-to-r from-violet-600/80 to-sky-500/80 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <UserSearch className="w-3.5 h-3.5" />
              <span>Snapchat</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={
                tab === 'instagram'
                  ? 'Enter Instagram username (without @)...'
                  : 'Enter exact Snapchat username (e.g. nfl)...'
              }
              className="liquid-input w-full rounded-2xl pl-11 pr-4 py-3 text-sm outline-none min-h-[48px]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !username.trim()}
            className="btn-primary-glass px-6 py-3 rounded-2xl text-sm font-semibold whitespace-nowrap shrink-0 min-h-[48px]"
          >
            {loading ? 'Searching...' : 'Search Profile'}
          </button>
        </form>

        {tab === 'snapchat' && !searchApiConfigured && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs text-amber-200/90">
            <span>
              Snapchat profile search uses SearchAPI.io. Set SEARCHAPI_API_KEY in the Admin panel to activate it globally for all users.
            </span>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-sky-300 hover:text-sky-200 underline underline-offset-4 whitespace-nowrap text-left"
            >
              Open Admin
            </button>
          </div>
        )}
      </section>

      {error && (
        <div className="liquid-glass rounded-2xl p-4 border-amber-400/30 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-100">{error}</p>
        </div>
      )}

      {loading && (
        <div className="liquid-glass rounded-3xl overflow-hidden">
          <div className="h-32 sm:h-40 glass-skeleton" />
          <div className="p-6 flex items-center gap-5">
            <div className="w-24 h-24 rounded-full glass-skeleton shrink-0" />
            <div className="flex-1 space-y-2.5">
              <div className="h-5 w-48 rounded glass-skeleton" />
              <div className="h-3.5 w-32 rounded glass-skeleton" />
              <div className="h-3.5 w-full max-w-md rounded glass-skeleton" />
            </div>
          </div>
        </div>
      )}

      {/* Instagram Profile Result + Posts Grid */}
      {tab === 'instagram' && igProfile && !loading && (
        <div className="space-y-6 animate-glass-in">
          <section className="liquid-glass rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-6">
              <button
                type="button"
                onClick={() => {
                  if (igProfile.profilePicUrl && igProfile.rawProfilePicUrl) {
                    openSingleLightbox({
                      src: igProfile.profilePicUrl,
                      rawUrl: igProfile.rawProfilePicUrl,
                      title: `${igProfile.username}_dp`,
                      subtitle: `@${igProfile.username} profile picture`,
                      ext: 'jpg',
                      sourceUrl: igProfile.profileUrl,
                      mediaType: 'image',
                      kind: 'instagram',
                    });
                  }
                }}
                className="relative group shrink-0 self-start sm:self-center rounded-full"
                title="View full profile picture"
              >
                <MediaImage
                  src={igProfile.profilePicUrl}
                  alt={`@${igProfile.username}`}
                  className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover border-2 border-sky-400/50 shadow-lg shadow-violet-900/40"
                  fallbackType="profile"
                />
              </button>

              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-2xl font-bold text-white truncate">
                    @{igProfile.username}
                  </h2>
                  {igProfile.isVerified && (
                    <BadgeCheck className="w-5 h-5 text-sky-400 shrink-0" aria-label="Verified account" />
                  )}
                  {igProfile.isPrivate && (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-300">
                      <Lock className="w-3.5 h-3.5" />
                      Private account
                    </span>
                  )}
                </div>
                {igProfile.fullName && (
                  <p className="text-base text-slate-200">{igProfile.fullName}</p>
                )}
                {igProfile.category && (
                  <p className="text-xs text-slate-400">{igProfile.category}</p>
                )}
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(igProfile.username, 'ig')}
                    className="btn-secondary-glass px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
                  >
                    {copiedKey === 'ig' ? <Check className="w-3.5 h-3.5 text-sky-300" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'ig' ? 'Copied' : 'Copy Username'}</span>
                  </button>
                  {igProfile.rawProfilePicUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload({
                          kind: 'instagram',
                          title: `${igProfile.username}_dp`,
                          subtitle: `@${igProfile.username}`,
                          sourceUrl: igProfile.profileUrl,
                          rawUrl: igProfile.rawProfilePicUrl!,
                          thumbnail: igProfile.profilePicUrl,
                          ext: 'jpg',
                        })
                      }
                      className="btn-secondary-glass px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
                    >
                      <Download className="w-3.5 h-3.5 text-sky-300" />
                      <span>Download DP</span>
                    </button>
                  )}
                  <a
                    href={igProfile.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary-glass px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Instagram</span>
                  </a>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 py-5 border-y border-white/10">
              <div>
                <p className="text-xs text-slate-400">Posts</p>
                <p className="font-mono-num text-xl sm:text-2xl font-semibold text-white mt-0.5">
                  {formatCompactCount(igProfile.posts)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Followers</p>
                <p className="font-mono-num text-xl sm:text-2xl font-semibold text-sky-300 mt-0.5">
                  {formatCompactCount(igProfile.followers)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Following</p>
                <p className="font-mono-num text-xl sm:text-2xl font-semibold text-violet-200 mt-0.5">
                  {formatCompactCount(igProfile.following)}
                </p>
              </div>
            </div>

            {(igProfile.biography || igProfile.externalUrl) && (
              <div className="space-y-3">
                {igProfile.biography && (
                  <div>
                    <p className="text-xs text-slate-400 mb-1">Biography</p>
                    <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                      {igProfile.biography}
                    </p>
                  </div>
                )}
                {safeExternalHref(igProfile.externalUrl) && (
                  <div>
                    <p className="text-xs text-slate-400 mb-1">Website</p>
                    <a
                      href={safeExternalHref(igProfile.externalUrl) || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-sky-300 hover:text-sky-200 underline underline-offset-4 break-all"
                    >
                      {igProfile.externalUrl}
                    </a>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Public Posts Grid */}
          <section className="liquid-glass rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-white">Recent Public Posts</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {igProfile.isPrivate
                    ? 'This account is private, so posts are not accessible.'
                    : igProfile.postItems.length > 0
                      ? 'Tap any post to preview full-size or download.'
                      : 'No public posts were returned for this profile.'}
                </p>
              </div>
              {igProfile.postItems.length > 0 && (
                <span className="font-mono-num text-xs text-slate-400">
                  {igProfile.postItems.length} loaded
                </span>
              )}
            </div>

            {igProfile.postItems.length > 0 && (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {igProfile.postItems.map((post) => (
                  <div
                    key={post.id}
                    className="group relative rounded-2xl overflow-hidden bg-slate-950/50 border border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        openSingleLightbox({
                          src: post.thumbnail,
                          poster: post.thumbnail,
                          rawUrl: post.videoUrl || post.rawThumbnail,
                          title: `${igProfile.username}_post_${post.id}`,
                          subtitle: post.caption || `@${igProfile.username}`,
                          ext: post.videoUrl ? 'mp4' : 'jpg',
                          sourceUrl: post.permalink || igProfile.profileUrl,
                          mediaType: post.videoUrl ? 'video' : 'image',
                          kind: 'instagram',
                        })
                      }
                      className="block w-full aspect-square overflow-hidden"
                      aria-label={`Preview post by @${igProfile.username}`}
                    >
                      <MediaImage
                        src={post.thumbnail}
                        alt={post.caption || `Post by @${igProfile.username}`}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        fallbackType="video"
                      />
                    </button>

                    {post.isVideo && (
                      <div className="pointer-events-none absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-slate-950/70 backdrop-blur-md flex items-center justify-center text-sky-300 border border-white/15">
                        <Film className="w-3.5 h-3.5" />
                      </div>
                    )}

                    <div className="p-2.5 flex items-center justify-between gap-2 bg-slate-950/60 backdrop-blur-md border-t border-white/10">
                      <div className="flex items-center gap-2.5 text-[11px] font-mono-num text-slate-300 min-w-0">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-3 h-3 text-violet-300" />
                          {formatCompactCount(post.likes)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageCircle className="w-3 h-3 text-sky-300" />
                          {formatCompactCount(post.comments)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadIgPost(post, igProfile.username)}
                        className="w-8 h-8 rounded-lg bg-white/10 hover:bg-sky-500/35 border border-white/15 flex items-center justify-center text-white shrink-0 transition-colors"
                        title={post.videoUrl ? 'Download video' : 'Download post image'}
                        aria-label={post.videoUrl ? 'Download video' : 'Download post image'}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Snapchat Full Detailed Public Profile Card */}
      {tab === 'snapchat' && !loading && (
        <div className="space-y-6 animate-glass-in">
          {!snapProfile ? (
            <section className="liquid-glass rounded-3xl p-6 py-12 text-center space-y-2">
              <UserSearch className="w-8 h-8 text-sky-300/60 mx-auto" />
              <p className="text-sm text-slate-200">
                {snapSearched
                  ? 'No public Snapchat profile was returned for that username.'
                  : 'Enter a public Snapchat username (for example: nfl, snapchat, or espn) to load the full profile card.'}
              </p>
            </section>
          ) : (
            <>
              {/* Profile Header Card with Banner + Avatar + Subscribers + Bio */}
              <section className="liquid-glass rounded-3xl overflow-hidden">
                <div className="relative h-36 sm:h-48 w-full bg-gradient-to-br from-violet-900/70 via-slate-900/80 to-sky-900/60 overflow-hidden">
                  {snapProfile.banner && (
                    <MediaImage
                      src={snapProfile.banner}
                      alt={`${snapProfile.name} banner`}
                      className="w-full h-full object-cover"
                      fallbackType="video"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
                  {snapProfile.rawBanner && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload({
                          kind: 'snapchat',
                          title: `${snapProfile.username}_banner`,
                          subtitle: `@${snapProfile.username} banner`,
                          sourceUrl: snapProfile.link,
                          rawUrl: snapProfile.rawBanner!,
                          thumbnail: snapProfile.banner,
                          ext: 'jpg',
                        })
                      }
                      className="btn-secondary-glass absolute top-3 right-3 px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-sky-300" />
                      <span>Save Banner</span>
                    </button>
                  )}
                </div>

                <div className="px-6 sm:px-8 pb-7 pt-2 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end gap-5 -mt-14 sm:-mt-16 relative z-10">
                    <button
                      type="button"
                      onClick={() => {
                        if (snapProfile.avatar && snapProfile.rawAvatar) {
                          openSingleLightbox({
                            src: snapProfile.avatar,
                            rawUrl: snapProfile.rawAvatar,
                            title: `${snapProfile.username}_dp`,
                            subtitle: `@${snapProfile.username} profile picture`,
                            ext: 'jpg',
                            sourceUrl: snapProfile.link,
                            mediaType: 'image',
                            kind: 'snapchat',
                          });
                        }
                      }}
                      className="shrink-0 self-start rounded-full ring-4 ring-slate-950/80 shadow-xl shadow-violet-950/60"
                      title="View full Snapchat avatar"
                    >
                      <MediaImage
                        src={snapProfile.avatar}
                        alt={snapProfile.name}
                        className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover border-2 border-sky-400/60"
                        fallbackType="profile"
                      />
                    </button>

                    <div className="flex-1 min-w-0 space-y-1.5 sm:pb-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-2xl sm:text-3xl font-bold text-white truncate">
                          {snapProfile.name}
                        </h2>
                        {snapProfile.badge === 'star' && (
                          <BadgeCheck
                            className="w-5 h-5 text-amber-300 shrink-0"
                            aria-label="Verified Snapchat creator"
                          />
                        )}
                      </div>
                      <p className="text-sm text-sky-200/90 font-medium">@{snapProfile.username}</p>
                      {(snapProfile.address || formatJoinedYear(snapProfile.createdAt)) && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300/90 pt-0.5">
                          {snapProfile.address && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-violet-300" />
                              {snapProfile.address}
                            </span>
                          )}
                          {formatJoinedYear(snapProfile.createdAt) && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-sky-300" />
                              Joined {formatJoinedYear(snapProfile.createdAt)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleCopy(snapProfile.username, 'snap-user')}
                      className="btn-secondary-glass px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
                    >
                      {copiedKey === 'snap-user' ? (
                        <Check className="w-3.5 h-3.5 text-sky-300" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === 'snap-user' ? 'Copied' : 'Copy Username'}</span>
                    </button>
                    {snapProfile.rawAvatar && (
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownload({
                            kind: 'snapchat',
                            title: `${snapProfile.username}_dp`,
                            subtitle: `@${snapProfile.username}`,
                            sourceUrl: snapProfile.link,
                            rawUrl: snapProfile.rawAvatar!,
                            thumbnail: snapProfile.avatar,
                            ext: 'jpg',
                          })
                        }
                        className="btn-secondary-glass px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
                      >
                        <Download className="w-3.5 h-3.5 text-sky-300" />
                        <span>Save DP</span>
                      </button>
                    )}
                    {safeExternalHref(snapProfile.link) && (
                      <a
                        href={safeExternalHref(snapProfile.link) || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-primary-glass px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Snapchat</span>
                      </a>
                    )}
                  </div>

                  {/* Stats Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-y border-white/10">
                    <div>
                      <p className="text-xs text-slate-400">Subscribers</p>
                      <p className="font-mono-num text-xl sm:text-2xl font-semibold text-sky-300 mt-0.5">
                        {formatCompactCount(snapProfile.subscribers)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Spotlights</p>
                      <p className="font-mono-num text-xl sm:text-2xl font-semibold text-white mt-0.5">
                        {snapProfile.spotlights.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Stories</p>
                      <p className="font-mono-num text-xl sm:text-2xl font-semibold text-violet-200 mt-0.5">
                        {snapProfile.stories.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Lenses</p>
                      <p className="font-mono-num text-xl sm:text-2xl font-semibold text-slate-100 mt-0.5">
                        {snapProfile.lenses.length}
                      </p>
                    </div>
                  </div>

                  {snapProfile.bio && (
                    <div>
                      <p className="text-xs text-slate-400 mb-1">Bio</p>
                      <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                        {snapProfile.bio}
                      </p>
                    </div>
                  )}
                </div>
              </section>

              {/* Sectioned Content Browser */}
              <section className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-950/50 border border-white/10 w-fit max-w-full overflow-x-auto">
                  {(
                    [
                      { key: 'spotlights', label: 'Spotlights', count: snapProfile.spotlights.length, icon: Film },
                      { key: 'stories', label: 'Stories', count: snapProfile.stories.length, icon: Play },
                      { key: 'lenses', label: 'Lenses', count: snapProfile.lenses.length, icon: Sparkles },
                      { key: 'related', label: 'Related', count: snapProfile.relatedAccounts.length, icon: Users },
                    ] as const
                  ).map(({ key, label, count, icon: Icon }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSnapSection(key)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap min-h-[36px] transition-colors ${
                        snapSection === key
                          ? 'bg-gradient-to-r from-violet-600/80 to-sky-500/80 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                      <span className="font-mono-num text-[11px] opacity-80">{count}</span>
                    </button>
                  ))}
                </div>

                {/* Spotlights Grid */}
                {snapSection === 'spotlights' && (
                  snapProfile.spotlights.length === 0 ? (
                    <p className="text-sm text-slate-400 py-8 text-center">
                      No public Spotlight videos were returned for @{snapProfile.username}.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                      {snapProfile.spotlights.map((sp) => (
                        <article
                          key={sp.id}
                          className="group flex flex-col rounded-2xl overflow-hidden bg-slate-950/50 border border-white/10"
                        >
                          <button
                            type="button"
                            onClick={() => openSpotlightLightbox(sp, snapProfile)}
                            className="relative w-full aspect-[3/4] overflow-hidden bg-slate-900/60"
                            aria-label={`Play spotlight: ${sp.title}`}
                          >
                            <MediaImage
                              src={sp.thumbnail}
                              alt={sp.title}
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                              fallbackType="video"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-transparent" />
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className="w-11 h-11 rounded-full bg-slate-950/65 backdrop-blur-md border border-white/25 flex items-center justify-center text-white transition-transform group-hover:scale-110">
                                <Play className="w-4 h-4 fill-white ml-0.5" />
                              </span>
                            </div>
                            {sp.views !== null && sp.views !== undefined && (
                              <div className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 text-[11px] font-mono-num text-white/95 drop-shadow">
                                <Eye className="w-3 h-3 text-sky-300" />
                                {formatCompactCount(sp.views)}
                              </div>
                            )}
                          </button>

                          <div className="p-3 flex-1 flex flex-col gap-2.5 bg-slate-950/60 border-t border-white/10">
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-white line-clamp-2 leading-snug">
                                {sp.title}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono-num text-slate-400 mt-1.5">
                                {sp.likes !== null && sp.likes !== undefined && (
                                  <span className="inline-flex items-center gap-1">
                                    <Heart className="w-3 h-3 text-violet-300" />
                                    {formatCompactCount(sp.likes)}
                                  </span>
                                )}
                                {sp.comments !== null && sp.comments !== undefined && (
                                  <span className="inline-flex items-center gap-1">
                                    <MessageCircle className="w-3 h-3 text-sky-300" />
                                    {formatCompactCount(sp.comments)}
                                  </span>
                                )}
                                {sp.shares !== null && sp.shares !== undefined && (
                                  <span className="inline-flex items-center gap-1">
                                    <Share2 className="w-3 h-3 text-slate-300" />
                                    {formatCompactCount(sp.shares)}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="mt-auto flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => openSpotlightLightbox(sp, snapProfile)}
                                className="btn-secondary-glass flex-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap min-h-[34px]"
                              >
                                <Play className="w-3 h-3" />
                                <span>{sp.videoUrl ? 'Play' : 'View'}</span>
                              </button>
                              {(sp.videoUrl || sp.rawThumbnail) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerDownload({
                                      kind: 'snapchat',
                                      title: `${snapProfile.username}_spotlight_${sp.id}`,
                                      subtitle: sp.title,
                                      sourceUrl: sp.link || snapProfile.link,
                                      rawUrl: sp.videoUrl || sp.rawThumbnail!,
                                      thumbnail: sp.thumbnail,
                                      ext: sp.videoUrl ? 'mp4' : 'jpg',
                                    })
                                  }
                                  className="btn-primary-glass px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap min-h-[34px]"
                                  title={sp.videoUrl ? 'Download Spotlight MP4' : 'Download thumbnail'}
                                >
                                  <Download className="w-3 h-3" />
                                  <span>{sp.videoUrl ? 'MP4' : 'JPG'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  )
                )}

                {/* Stories Grid */}
                {snapSection === 'stories' && (
                  snapProfile.stories.length === 0 ? (
                    <p className="text-sm text-slate-400 py-8 text-center">
                      No public stories were returned for @{snapProfile.username}.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                      {snapProfile.stories.map((story) => {
                        const firstSnap = story.snaps[0];
                        const hasVideoSnap = story.snaps.some((sn) => sn.type === 'video');
                        const downloadTarget = firstSnap?.mediaUrl || story.rawThumbnail;
                        const downloadExt = firstSnap?.type === 'video' && firstSnap?.mediaUrl ? 'mp4' : 'jpg';
                        return (
                          <article
                            key={story.id}
                            className="group flex flex-col rounded-2xl overflow-hidden bg-slate-950/50 border border-white/10"
                          >
                            <button
                              type="button"
                              onClick={() => openStoryLightbox(story, snapProfile)}
                              className="relative w-full aspect-[3/4] overflow-hidden bg-slate-900/60"
                              aria-label={`Open story: ${story.title}`}
                            >
                              <MediaImage
                                src={story.thumbnail || firstSnap?.thumbnail || null}
                                alt={story.title}
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                fallbackType="video"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-transparent" />
                              <div className="pointer-events-none absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-slate-950/70 backdrop-blur-md flex items-center justify-center text-sky-300 border border-white/15">
                                {hasVideoSnap ? (
                                  <Film className="w-3.5 h-3.5" />
                                ) : (
                                  <ImageIcon className="w-3.5 h-3.5" />
                                )}
                              </div>
                              {story.isPinned && (
                                <div className="pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-200 drop-shadow">
                                  <Pin className="w-3 h-3" />
                                  Pinned
                                </div>
                              )}
                              <div className="absolute bottom-2.5 left-2.5 text-[11px] font-mono-num text-white/95 drop-shadow">
                                {story.snaps.length > 0
                                  ? `${story.snaps.length} ${story.snaps.length === 1 ? 'snap' : 'snaps'}`
                                  : 'Preview'}
                              </div>
                            </button>

                            <div className="p-3 flex-1 flex flex-col gap-2 bg-slate-950/60 border-t border-white/10">
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-white line-clamp-1">{story.title}</p>
                                {formatIsoShort(story.isoDate) && (
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    {formatIsoShort(story.isoDate)}
                                  </p>
                                )}
                              </div>
                              <div className="mt-auto flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => openStoryLightbox(story, snapProfile)}
                                  className="btn-secondary-glass flex-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap min-h-[34px]"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Watch</span>
                                </button>
                                {downloadTarget && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      triggerDownload({
                                        kind: 'snapchat',
                                        title: `${snapProfile.username}_story_${story.id}`,
                                        subtitle: story.title,
                                        sourceUrl: story.link || snapProfile.link,
                                        rawUrl: downloadTarget,
                                        thumbnail: story.thumbnail || firstSnap?.thumbnail || null,
                                        ext: downloadExt,
                                      })
                                    }
                                    className="btn-primary-glass px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap min-h-[34px]"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>{downloadExt.toUpperCase()}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )
                )}

                {/* Lenses Grid */}
                {snapSection === 'lenses' && (
                  snapProfile.lenses.length === 0 ? (
                    <p className="text-sm text-slate-400 py-8 text-center">
                      No public Snapchat lenses were returned for @{snapProfile.username}.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                      {snapProfile.lenses.map((lens) => {
                        const lensHref = safeExternalHref(lens.link);
                        return (
                          <div
                            key={lens.id}
                            className="rounded-2xl overflow-hidden bg-slate-950/50 border border-white/10 flex flex-col"
                          >
                            <div className="aspect-square bg-slate-900/60 overflow-hidden relative">
                              <MediaImage
                                src={lens.thumbnail || lens.icon}
                                alt={lens.name}
                                className="w-full h-full object-cover"
                                fallbackType="video"
                              />
                              {lens.icon && lens.thumbnail && (
                                <MediaImage
                                  src={lens.icon}
                                  alt=""
                                  className="w-9 h-9 rounded-full object-cover border border-white/30 shadow-md absolute bottom-2.5 left-2.5"
                                  fallbackType="profile"
                                />
                              )}
                            </div>
                            <div className="p-3 flex items-center justify-between gap-2 bg-slate-950/60 border-t border-white/10">
                              <p className="text-xs font-medium text-white truncate">{lens.name}</p>
                              {lensHref && (
                                <a
                                  href={lensHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-sky-500/30 border border-white/15 flex items-center justify-center text-sky-300 shrink-0 transition-colors"
                                  aria-label={`Open lens ${lens.name}`}
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {/* Related Accounts */}
                {snapSection === 'related' && (
                  snapProfile.relatedAccounts.length === 0 ? (
                    <p className="text-sm text-slate-400 py-8 text-center">
                      No related Snapchat accounts were returned.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {snapProfile.relatedAccounts.map((rel) => (
                        <button
                          key={rel.username}
                          type="button"
                          onClick={() => void runSearch(rel.username, 'snapchat')}
                          className="text-left p-3.5 rounded-2xl bg-slate-950/45 hover:bg-white/10 border border-white/10 flex items-center gap-3.5 transition-colors"
                        >
                          <MediaImage
                            src={rel.avatar}
                            alt={rel.name}
                            className="w-12 h-12 rounded-full object-cover border border-white/15 shrink-0"
                            fallbackType="profile"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="text-sm font-semibold text-white truncate">{rel.name}</p>
                              {rel.badge === 'star' && (
                                <BadgeCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-slate-400 truncate">@{rel.username}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* Full-Size Media & Video Lightbox */}
      {lightbox && activeLightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-glass-in"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Media preview"
        >
          <div
            className="liquid-glass-strong rounded-3xl p-4 sm:p-5 max-w-xl w-full space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-white truncate">
                {activeLightboxItem.subtitle || activeLightboxItem.title}
              </p>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="w-9 h-9 rounded-xl hover:bg-white/10 flex items-center justify-center text-slate-300 shrink-0"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative rounded-2xl overflow-hidden bg-slate-950/80 border border-white/10 max-h-[65vh] flex items-center justify-center">
              {activeLightboxItem.mediaType === 'video' ? (
                <video
                  key={activeLightboxItem.rawUrl}
                  src={activeLightboxItem.rawUrl}
                  poster={activeLightboxItem.poster || undefined}
                  controls
                  autoPlay
                  playsInline
                  className="w-full max-h-[65vh] object-contain bg-black"
                />
              ) : (
                <MediaImage
                  key={activeLightboxItem.rawUrl}
                  src={activeLightboxItem.src}
                  alt={activeLightboxItem.title}
                  className="w-full h-full max-h-[65vh] object-contain"
                  fallbackType="video"
                />
              )}

              {hasMultipleLightboxItems && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox((prev) =>
                        prev
                          ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length }
                          : null,
                      )
                    }
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/70 hover:bg-slate-900 border border-white/20 flex items-center justify-center text-white transition-colors"
                    aria-label="Previous snap"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox((prev) =>
                        prev ? { ...prev, index: (prev.index + 1) % prev.items.length } : null,
                      )
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/70 hover:bg-slate-900 border border-white/20 flex items-center justify-center text-white transition-colors"
                    aria-label="Next snap"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="text-xs font-mono-num text-slate-400">
                {hasMultipleLightboxItems ? `${lightbox.index + 1} / ${lightbox.items.length}` : ''}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2.5">
                {safeExternalHref(activeLightboxItem.sourceUrl) && (
                  <a
                    href={safeExternalHref(activeLightboxItem.sourceUrl) || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary-glass px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Original</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload({
                      kind: activeLightboxItem.kind,
                      title: activeLightboxItem.title,
                      subtitle: activeLightboxItem.subtitle,
                      sourceUrl: activeLightboxItem.sourceUrl,
                      rawUrl: activeLightboxItem.rawUrl,
                      thumbnail: activeLightboxItem.src,
                      ext: activeLightboxItem.ext,
                    })
                  }
                  className="btn-primary-glass px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download {activeLightboxItem.ext.toUpperCase()}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
