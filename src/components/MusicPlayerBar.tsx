import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MusicTrack } from '../types.ts';
import { formatDuration, safeExternalHref } from '../utils/format.ts';
import { MediaImage } from './MediaImage.tsx';

interface MusicPlayerBarProps {
  track: MusicTrack | null;
  isPlaying: boolean;
  isResolving?: boolean;
  wideMode?: boolean;
  onTogglePlay: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
  onDownload: (track: MusicTrack) => void;
  onAudioEnded?: () => void;
  onPlaybackChange?: (playing: boolean) => void;
  onStreamErrorFallback?: (track: MusicTrack) => void;
}

export const MusicPlayerBar: React.FC<MusicPlayerBarProps> = ({
  track,
  isPlaying,
  isResolving = false,
  wideMode = false,
  onTogglePlay,
  onPrev,
  onNext,
  onClose,
  onDownload,
  onAudioEnded,
  onPlaybackChange,
  onStreamErrorFallback,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const triedFallbackRef = useRef<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setCurrentTime(0);
    setDuration(track?.durationSec || 0);
    setAudioError(null);
    const audio = audioRef.current;
    if (!audio) return;
    if (track?.audioUrl) {
      audio.src = track.audioUrl;
      audio.volume = muted ? 0 : volume;
      if (isPlaying) {
        audio.play().catch(() => {
          if (track && onStreamErrorFallback && triedFallbackRef.current !== track.id) {
            triedFallbackRef.current = track.id;
            onStreamErrorFallback(track);
          } else {
            setAudioError('Preview unavailable.');
            onPlaybackChange?.(false);
          }
        });
      }
    } else {
      audio.pause();
      audio.removeAttribute('src');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.id, track?.audioUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !track?.audioUrl) return;
    if (isPlaying) {
      audio.play().catch(() => {
        setAudioError('Tap play again to start audio.');
        onPlaybackChange?.(false);
      });
    } else {
      audio.pause();
    }
  }, [isPlaying, track?.audioUrl, onPlaybackChange]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  if (!track) return null;

  const progressMax = Math.max(1, duration || track.durationSec || 1);
  const progressPct = Math.min(100, (currentTime / progressMax) * 100);
  const extHref = safeExternalHref(track.externalUrl);

  return (
    <div
      className={`fixed bottom-[82px] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] transition-all duration-200 ${
        wideMode ? 'max-w-[1056px]' : 'max-w-[436px]'
      }`}
      role="region"
      aria-label="Audio player"
    >
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => onAudioEnded?.()}
        onError={() => {
          if (track && onStreamErrorFallback && triedFallbackRef.current !== track.id) {
            triedFallbackRef.current = track.id;
            onStreamErrorFallback(track);
          } else {
            setAudioError('Stream unavailable for this track.');
            onPlaybackChange?.(false);
          }
        }}
      />

      <div className="liquid-glass-strong rounded-2xl overflow-hidden shadow-2xl shadow-black/60 animate-glass-in">
        {/* Sleek Top Progress Line */}
        <div className="h-[2.5px] w-full bg-white/10">
          <div
            className="h-full bg-gradient-to-r from-violet-400 to-sky-400 transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Compact App Mini-Player Capsule */}
        <div className="px-3 py-2.5 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-2.5 flex-1 min-w-0 text-left active:scale-[0.98] transition-transform"
            aria-label={expanded ? 'Collapse player controls' : 'Expand player controls'}
          >
            <MediaImage
              src={track.thumbnail}
              alt={track.title}
              className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/15"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{track.title}</p>
              <p className="text-[11px] text-slate-300/80 truncate">
                {isResolving
                  ? 'Loading audio...'
                  : audioError
                    ? audioError
                    : track.artist}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={isResolving}
              className="w-9 h-9 rounded-full btn-primary-glass flex items-center justify-center shrink-0 active:scale-95 transition-transform"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isResolving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            {onNext && (
              <button
                type="button"
                onClick={onNext}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-200 active:scale-95 transition-transform"
                aria-label="Next track"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-300"
              aria-label={expanded ? 'Hide seek controls' : 'Show seek controls'}
            >
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Expandable Seek, Queue & Download Controls */}
        {expanded && (
          <div className="px-3.5 pb-3 pt-1 border-t border-white/10 space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="font-mono-num text-[10px] text-slate-300 w-9 text-right shrink-0">
                {formatDuration(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={progressMax}
                step={0.5}
                value={Math.min(currentTime, progressMax)}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setCurrentTime(next);
                  if (audioRef.current) audioRef.current.currentTime = next;
                }}
                aria-label="Seek audio position"
                className="glass-slider flex-1 min-w-0"
              />
              <span className="font-mono-num text-[10px] text-slate-300 w-9 shrink-0">
                {formatDuration(duration || track.durationSec)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {onPrev && (
                  <button
                    type="button"
                    onClick={onPrev}
                    className="btn-secondary-glass w-8 h-8 rounded-full flex items-center justify-center"
                    aria-label="Previous track"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  className="btn-secondary-glass w-8 h-8 rounded-full flex items-center justify-center text-slate-200"
                  aria-label={muted ? 'Unmute' : 'Mute'}
                >
                  {muted || volume === 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolume(v);
                    if (v > 0 && muted) setMuted(false);
                  }}
                  aria-label="Volume"
                  className="glass-slider w-16"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onDownload(track)}
                  className="btn-secondary-glass px-3 h-8 rounded-full text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-sky-300" />
                  <span>Save</span>
                </button>
                {extHref && (
                  <a
                    href={extHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary-glass w-8 h-8 rounded-full inline-flex items-center justify-center"
                    title="Open source link"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-secondary-glass w-8 h-8 rounded-full flex items-center justify-center text-slate-300"
                  aria-label="Close player"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
