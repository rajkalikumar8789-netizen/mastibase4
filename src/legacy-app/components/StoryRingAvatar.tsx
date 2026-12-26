// @ts-nocheck
import React from 'react';
import { Plus } from 'lucide-react';

interface StoryRingAvatarProps {
  src?: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  hasStory?: boolean;
  hasUnviewed?: boolean;
  showAddBadge?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  onAddClick?: (e: React.MouseEvent) => void;
  className?: string;
  title?: string;
}

const SIZE_MAP = {
  xs: {
    outer: 'w-6 h-6',
    pad: 'p-[1.5px]',
    gap: 'p-[1px]',
    text: 'text-[9px]',
    badge: 'w-3 h-3',
    icon: 'w-2 h-2',
  },
  sm: {
    outer: 'w-10 h-10',
    pad: 'p-[2px]',
    gap: 'p-[1.5px]',
    text: 'text-xs',
    badge: 'w-4 h-4',
    icon: 'w-2.5 h-2.5',
  },
  md: {
    outer: 'w-14 h-14',
    pad: 'p-[2.5px]',
    gap: 'p-[2px]',
    text: 'text-sm',
    badge: 'w-5 h-5',
    icon: 'w-3 h-3',
  },
  lg: {
    outer: 'w-[68px] h-[68px]',
    pad: 'p-[3px]',
    gap: 'p-[2px]',
    text: 'text-base',
    badge: 'w-5 h-5',
    icon: 'w-3.5 h-3.5',
  },
  xl: {
    outer: 'w-20 h-20',
    pad: 'p-[3px]',
    gap: 'p-[2.5px]',
    text: 'text-lg',
    badge: 'w-6 h-6',
    icon: 'w-4 h-4',
  },
};

export const StoryRingAvatar: React.FC<StoryRingAvatarProps> = ({
  src,
  name = 'U',
  size = 'lg',
  hasStory = false,
  hasUnviewed = true,
  showAddBadge = false,
  onClick,
  onAddClick,
  className = '',
  title,
}) => {
  const s = SIZE_MAP[size] || SIZE_MAP.lg;
  const fallbackInitial = (name || 'U').trim().charAt(0).toUpperCase() || 'U';
  const ringClass = hasStory
    ? hasUnviewed
      ? 'bg-gradient-to-tr from-pink-500 via-rose-500 to-orange-400 shadow-[0_0_16px_rgba(244,63,94,0.38)]'
      : 'bg-slate-600/80'
    : 'bg-slate-700/60';

  const avatarRing = (
    <div
      className={`${s.outer} rounded-full ${ringClass} ${s.pad} transition-transform duration-200 ${
        onClick ? 'group-hover:scale-105 cursor-pointer' : ''
      }`}
    >
      <div className={`w-full h-full rounded-full bg-slate-950 ${s.gap} flex items-center justify-center overflow-hidden`}>
        {src?.trim() ? (
          <img
            src={src.trim()}
            alt={name}
            className="w-full h-full rounded-full object-cover bg-slate-800"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div
            className={`w-full h-full rounded-full bg-gradient-to-br from-pink-600/80 via-purple-600/80 to-orange-500/80 flex items-center justify-center font-bold text-white ${s.text}`}
          >
            {fallbackInitial}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          title={title}
          className="group relative inline-flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 cursor-pointer"
        >
          {avatarRing}
        </button>
      ) : (
        avatarRing
      )}

      {showAddBadge && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (onAddClick) onAddClick(e);
            else if (onClick) onClick(e);
          }}
          aria-label="Add Story"
          title="Add Story"
          className={`absolute -bottom-0.5 -right-0.5 ${s.badge} rounded-full bg-gradient-to-tr from-pink-500 to-orange-400 text-white border-2 border-slate-950 flex items-center justify-center shadow-md hover:scale-110 transition-transform cursor-pointer z-10`}
        >
          <Plus className={s.icon} strokeWidth={3} />
        </button>
      )}
    </div>
  );
};
