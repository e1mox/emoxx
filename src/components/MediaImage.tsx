import React, { useState } from 'react';
import { Disc3, User } from 'lucide-react';

interface MediaImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackType?: 'music' | 'profile' | 'video';
}

export const MediaImage: React.FC<MediaImageProps> = ({
  src,
  alt,
  className = 'w-12 h-12 rounded-xl object-cover',
  fallbackType = 'music',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} flex items-center justify-center bg-gradient-to-br from-violet-950/70 via-slate-900/70 to-sky-950/70 border border-white/10 text-violet-200/80 shrink-0`}
        aria-label={alt}
      >
        {fallbackType === 'profile' ? (
          <User className="w-5 h-5" />
        ) : (
          <Disc3 className="w-5 h-5" />
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} shrink-0 bg-slate-900/50`}
    />
  );
};
