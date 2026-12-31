import React, { useEffect, useRef, useState } from 'react';
import type { BackgroundRotation } from '../types.ts';

interface VideoBackdropProps {
  videoUrl: string;
  rotation: BackgroundRotation;
  blur: number;
  dim: number;
  reduceMotion?: boolean;
}

export const VideoBackdrop: React.FC<VideoBackdropProps> = ({
  videoUrl,
  rotation,
  blur,
  dim,
  reduceMotion = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  useEffect(() => {
    const updateSize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);
    return () => {
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
    };
  }, []);

  useEffect(() => {
    setVideoFailed(false);
    const el = videoRef.current;
    if (!el) return;
    el.load();
    if (!reduceMotion) {
      el.play().catch(() => {
        // Autoplay may wait briefly for interaction on strict browsers
      });
    } else {
      el.pause();
    }
  }, [videoUrl, reduceMotion]);

  const isSideways = rotation === 90 || rotation === -90;

  // Explicitly override Tailwind Preflight's `video { max-width: 100%; height: auto; }`
  // so the rotated video covers 100% edge-to-edge of every viewport without shrinking
  const videoStyle: React.CSSProperties = isSideways
    ? {
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: `${viewport.h + 12}px`,
        height: `${viewport.w + 12}px`,
        maxWidth: 'none',
        maxHeight: 'none',
        transform: `translate(-50%, -50%) rotate(${rotation}deg) scale(1.03)`,
        objectFit: 'cover',
        filter: blur > 0 ? `blur(${blur}px) saturate(1.14)` : 'saturate(1.14)',
      }
    : {
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        maxWidth: 'none',
        maxHeight: 'none',
        transform: rotation === 180 ? 'rotate(180deg) scale(1.04)' : 'scale(1.03)',
        objectFit: 'cover',
        filter: blur > 0 ? `blur(${blur}px) saturate(1.14)` : 'saturate(1.14)',
      };

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden bg-[#03050a] pointer-events-none select-none"
      aria-hidden="true"
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 20% 20%, rgba(124, 58, 237, 0.42), transparent 52%), radial-gradient(circle at 82% 28%, rgba(56, 189, 248, 0.34), transparent 50%), #03050a',
        }}
      />

      {!videoFailed && (
        <video
          ref={videoRef}
          key={videoUrl}
          src={videoUrl}
          autoPlay={!reduceMotion}
          loop
          muted
          playsInline
          preload="auto"
          onError={() => setVideoFailed(true)}
          style={videoStyle}
        />
      )}

      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          background: `linear-gradient(180deg, rgba(4, 6, 18, ${Math.min(0.88, dim + 0.04)}) 0%, rgba(4, 6, 16, ${Math.max(0.14, dim - 0.14)}) 45%, rgba(3, 5, 14, ${Math.min(0.9, dim + 0.12)}) 100%)`,
        }}
      />
    </div>
  );
};
