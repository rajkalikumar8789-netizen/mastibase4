// @ts-nocheck
import React, { useState, useEffect, useMemo } from 'react';
import { MediaFile, CreatorProfileItem } from '../types.js';
import { resolveMediaUrl, api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useToast } from './Toast.js';
import { StoriesBarAndViewer } from './StoriesBarAndViewer.js';
import { StoryRingAvatar } from './StoryRingAvatar.js';
import { UserDashboardModal } from './UserDashboardModal.js';
import {
  BarChart3,
  Users,
  Search,
  Copy,
  Check,
  Eye,
  Heart,
  Play,
  Music,
  Film,
  Image as ImageIcon,
  Sparkles,
  LogIn,
} from 'lucide-react';

interface ProfessionalDashboardHubProps {
  media: MediaFile[];
  onNavigateToLibrary: () => void;
  onSelectVideo: (media: MediaFile) => void;
  onSelectImage: (media: MediaFile) => void;
  onSelectAudio?: (media: MediaFile) => void;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

const UniqueMastiVerifiedBadge = ({ className = 'w-3.5 h-3.5' }: { className?: string }) => (
  <svg
    aria-label="Verified"
    className={`shrink-0 drop-shadow-[0_0_3px_rgba(168,85,247,0.6)] ${className}`}
    viewBox="0 0 100 100"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <linearGradient id="mastiProDashGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#00F0FF" />
        <stop offset="50%" stopColor="#8A2BE2" />
        <stop offset="100%" stopColor="#FF1493" />
      </linearGradient>
    </defs>
    <path
      d="M50 0L64.4 12.5H82.5V30.6L100 50L82.5 69.4V87.5H64.4L50 100L35.6 87.5H17.5V69.4L0 50L17.5 30.6V12.5H35.6L50 0Z"
      fill="url(#mastiProDashGrad)"
    />
    <path
      d="M35 50L45 60L65 40"
      stroke="white"
      strokeWidth="8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ProfessionalDashboardHub: React.FC<ProfessionalDashboardHubProps> = ({
  media,
  onNavigateToLibrary,
  onSelectVideo,
  onSelectImage,
  onSelectAudio,
  onOpenAuth,
}) => {
  const { isAuthenticated, user } = useAuth();
  const { showToast } = useToast();

  const [creatorsList, setCreatorsList] = useState<CreatorProfileItem[]>([]);
  const [storyGroups, setStoryGroups] = useState<any[]>([]);
  const [openStoryUserId, setOpenStoryUserId] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'stories' | 'media'>('all');
  const [dashboardUser, setDashboardUser] = useState<{
    id: string;
    name: string;
    avatarUrl: string;
  } | null>(null);
  const [copiedEndpoint, setCopiedEndpoint] = useState<string | null>(null);

  useEffect(() => {
    api
      .getCreators()
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setCreatorsList(res.data);
        }
      })
      .catch(() => {});
  }, [isAuthenticated, media.length]);

  const handleCopyEndpoint = (endpoint: string) => {
    navigator.clipboard.writeText(endpoint).catch(() => {});
    setCopiedEndpoint(endpoint);
    showToast('success', 'API Endpoint Copied', endpoint);
    setTimeout(() => setCopiedEndpoint(null), 2000);
  };

  // Build separate per-user dashboard records combining creators, stories, and uploads
  const perUserRecords = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        username: string;
        email: string;
        avatarUrl: string;
        isVerified: boolean;
        followersCount: number;
        likesCount: number;
        viewsCount: number;
        videosCount: number;
        imagesCount: number;
        audioCount: number;
        mediaItems: MediaFile[];
        storyGroup: any | null;
        storiesCount: number;
        storyViews: number;
        storyInteractions: number;
      }
    >();

    const findExistingKey = (id?: string, email?: string) => {
      const idLow = (id || '').trim().toLowerCase();
      const emailLow = (email || '').trim().toLowerCase();
      for (const [k, rec] of map.entries()) {
        if (idLow && rec.id.toLowerCase() === idLow) return k;
        if (emailLow && rec.email && rec.email.toLowerCase() === emailLow) return k;
      }
      return null;
    };

    const ensureUser = (seed: {
      id?: string;
      name?: string;
      username?: string;
      email?: string;
      avatarUrl?: string;
      isVerified?: boolean;
      followersCount?: number;
      likesCount?: number;
      viewsCount?: number;
    }) => {
      const existingKey = findExistingKey(seed.id, seed.email);
      if (existingKey) {
        const rec = map.get(existingKey)!;
        if (!rec.avatarUrl && seed.avatarUrl) rec.avatarUrl = seed.avatarUrl;
        if (!rec.email && seed.email) rec.email = seed.email;
        if (!rec.username && seed.username) rec.username = seed.username;
        if (seed.isVerified) rec.isVerified = true;
        if ((seed.followersCount || 0) > rec.followersCount)
          rec.followersCount = seed.followersCount || 0;
        if ((seed.likesCount || 0) > rec.likesCount) rec.likesCount = seed.likesCount || 0;
        if ((seed.viewsCount || 0) > rec.viewsCount) rec.viewsCount = seed.viewsCount || 0;
        return rec;
      }
      const key = (seed.id || seed.email || seed.name || `u_${map.size}`).toLowerCase();
      const rec = {
        id: seed.id || seed.email || key,
        name: seed.name || (seed.email ? seed.email.split('@')[0] : 'Masti User'),
        username: seed.username || (seed.email ? seed.email.split('@')[0] : ''),
        email: seed.email || '',
        avatarUrl: seed.avatarUrl || '',
        isVerified: Boolean(seed.isVerified),
        followersCount: seed.followersCount || 0,
        likesCount: seed.likesCount || 0,
        viewsCount: seed.viewsCount || 0,
        videosCount: 0,
        imagesCount: 0,
        audioCount: 0,
        mediaItems: [] as MediaFile[],
        storyGroup: null as any,
        storiesCount: 0,
        storyViews: 0,
        storyInteractions: 0,
      };
      map.set(key, rec);
      return rec;
    };

    for (const c of creatorsList) {
      ensureUser({
        id: c.id,
        name: c.name,
        username: c.username,
        email: c.email,
        avatarUrl: c.avatarUrl,
        isVerified: c.isVerified,
        followersCount: c.followersCount,
        likesCount: c.likesCount,
        viewsCount: c.viewsCount ?? c.totalViewsReceived,
      });
    }

    for (const g of storyGroups) {
      const rec = ensureUser({
        id: g.userId,
        name: g.userName,
        username: g.userUsername,
        email: g.userEmail,
        avatarUrl: g.userAvatar,
        isVerified: g.isVerified,
      });
      rec.storyGroup = g;
      const stories = Array.isArray(g.stories) ? g.stories : [];
      rec.storiesCount = g.totalStories ?? stories.length;
      rec.storyViews = stories.reduce(
        (sum: number, s: any) => sum + Number(s.viewsCount || 0),
        0
      );
      rec.storyInteractions = stories.reduce(
        (sum: number, s: any) =>
          sum +
          Number(
            s.totalInteractionsCount ??
              Number(s.reactionsCount || 0) +
                Number(s.repliesCount || 0) +
                Number(s.sharesCount || 0) +
                Number(s.stickerInteractionsCount || 0)
          ),
        0
      );
    }

    for (const item of media) {
      const rec = ensureUser({
        id: item.userId,
        name: item.userName,
        email: item.userEmail,
        avatarUrl: item.userAvatar,
      });
      rec.mediaItems.push(item);
      if (item.mediaType === 'video') rec.videosCount += 1;
      else if (item.mediaType === 'audio') rec.audioCount += 1;
      else rec.imagesCount += 1;
    }

    return Array.from(map.values())
      .map((rec) => ({
        ...rec,
        mediaItems: [...rec.mediaItems].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ),
      }))
      .sort((a, b) => {
        if (Boolean(a.storyGroup) !== Boolean(b.storyGroup)) return a.storyGroup ? -1 : 1;
        if (b.mediaItems.length !== a.mediaItems.length)
          return b.mediaItems.length - a.mediaItems.length;
        return a.name.localeCompare(b.name);
      });
  }, [creatorsList, storyGroups, media]);

  const filteredUsers = perUserRecords.filter((u) => {
    if (userFilter === 'stories' && !u.storyGroup) return false;
    if (userFilter === 'media' && u.mediaItems.length === 0) return false;
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      u.id.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
    );
  });

  const totals = useMemo(() => {
    return perUserRecords.reduce(
      (acc, u) => {
        acc.videos += u.videosCount;
        acc.images += u.imagesCount;
        acc.stories += u.storiesCount;
        acc.storyViews += u.storyViews;
        return acc;
      },
      { videos: 0, images: 0, stories: 0, storyViews: 0 }
    );
  }, [perUserRecords]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-[#0b1f3a] via-slate-900 to-pink-950/40 border border-[#66b2ff]/25 p-5 sm:p-7 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0f2948] border border-[#66b2ff]/30 text-[#66b2ff] text-[11px] font-bold">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Instagram-Style Creator Tools</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Professional Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            Har Masti Video user ki alag story ring, uploads, 7D/30D/90D insights, reach, interactions aur earnings ek hi jagah manage karein.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isAuthenticated && user ? (
            <button
              type="button"
              onClick={() =>
                setDashboardUser({
                  id: user.id,
                  name: user.name,
                  avatarUrl: user.avatarUrl || '',
                })
              }
              className="px-4 py-2.5 rounded-xl bg-[#0f2948] hover:bg-[#163a66] text-[#66b2ff] border border-[#66b2ff]/35 text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <BarChart3 className="w-4 h-4" />
              <span>My Dashboard</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth?.('login')}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#0f2948] text-[#66b2ff] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Users</div>
            <div className="text-lg font-bold text-white">{perUserRecords.length}</div>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-purple-600/20 text-purple-300 flex items-center justify-center shrink-0">
            <Film className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Videos</div>
            <div className="text-lg font-bold text-white">{totals.videos}</div>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-pink-600/20 text-pink-300 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Active Stories</div>
            <div className="text-lg font-bold text-pink-300">{totals.stories}</div>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-cyan-600/20 text-cyan-300 flex items-center justify-center shrink-0">
            <ImageIcon className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Photos</div>
            <div className="text-lg font-bold text-white">{totals.images}</div>
          </div>
        </div>
      </div>

      {/* Stories Bar (so tapping any user's story ring opens viewer & Insights right here) */}
      <StoriesBarAndViewer
        onStoriesChanged={setStoryGroups}
        externalOpenGroupUserId={openStoryUserId}
        onExternalOpenHandled={() => setOpenStoryUserId(null)}
      />

      {/* Per-User Masti Video Breakdown */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-pink-400" />
              <span>Masti Video Users</span>
              <span className="text-[11px] font-mono text-pink-300 bg-pink-950/60 border border-pink-800/50 px-2 py-0.5 rounded-full">
                {filteredUsers.length}
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Har user ki apni story ring, uploads, stats aur Professional Dashboard alag-alag
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search user..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-pink-500 w-40 sm:w-48"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
              {(
                [
                  { key: 'all', label: 'All' },
                  { key: 'stories', label: 'Stories' },
                  { key: 'media', label: 'Uploads' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setUserFilter(tab.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    userFilter === tab.key
                      ? 'bg-gradient-to-r from-pink-600 to-orange-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center">
            <Users className="w-8 h-8 text-slate-600 mx-auto mb-2" />
            <p className="text-xs text-slate-400">
              {perUserRecords.length === 0
                ? 'No Masti Video users synced yet. Sign in or connect the app to see each user separately.'
                : 'No users match this filter.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredUsers.map((u) => {
              const hasStory = Boolean(u.storyGroup);
              const previewItems = u.mediaItems.slice(0, 4);
              return (
                <div
                  key={u.id}
                  className="rounded-2xl bg-slate-900 border border-slate-800 hover:border-pink-500/40 transition-all p-4 flex flex-col gap-3.5 shadow-sm"
                >
                  {/* User Header with Individual Pink-Orange Story Ring */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <StoryRingAvatar
                        src={u.avatarUrl}
                        name={u.name}
                        size="md"
                        hasStory={hasStory}
                        hasUnviewed={hasStory ? Boolean(u.storyGroup.hasUnviewed) : false}
                        onClick={
                          hasStory
                            ? () => setOpenStoryUserId(u.storyGroup.userId)
                            : undefined
                        }
                        title={hasStory ? `View ${u.name}'s story` : u.name}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-bold text-white truncate">{u.name}</h4>
                          {u.isVerified && <UniqueMastiVerifiedBadge className="w-3.5 h-3.5" />}
                        </div>
                        {u.username && (
                          <div className="text-[11px] text-purple-300 font-mono truncate">
                            @{u.username.replace(/^@/, '')}
                          </div>
                        )}
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className="font-mono text-[10px] text-slate-400 truncate max-w-[140px]">
                            {u.id}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(u.id).catch(() => {});
                              showToast('success', 'User ID Copied', u.id);
                            }}
                            className="text-slate-500 hover:text-cyan-400 p-0.5 cursor-pointer"
                            title="Copy User ID"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {hasStory && (
                      <button
                        type="button"
                        onClick={() => setOpenStoryUserId(u.storyGroup.userId)}
                        className="px-2.5 py-1 rounded-full bg-gradient-to-r from-pink-600/20 to-orange-500/20 border border-pink-500/40 text-pink-300 hover:text-white text-[10px] font-bold shrink-0 cursor-pointer"
                      >
                        {u.storiesCount} Stor{u.storiesCount === 1 ? 'y' : 'ies'}
                      </button>
                    )}
                  </div>

                  {/* Individual User Stats */}
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-xl bg-slate-950 border border-slate-800/80 py-2 px-1">
                      <div className="text-sm font-bold text-white">{u.videosCount}</div>
                      <div className="text-[10px] text-slate-400">Videos</div>
                    </div>
                    <div className="rounded-xl bg-slate-950 border border-slate-800/80 py-2 px-1">
                      <div className="text-sm font-bold text-white">{u.imagesCount}</div>
                      <div className="text-[10px] text-slate-400">Photos</div>
                    </div>
                    <div className="rounded-xl bg-slate-950 border border-slate-800/80 py-2 px-1">
                      <div className="text-sm font-bold text-pink-300">{u.storiesCount}</div>
                      <div className="text-[10px] text-slate-400">Stories</div>
                    </div>
                    <div className="rounded-xl bg-slate-950 border border-slate-800/80 py-2 px-1">
                      <div className="text-sm font-bold text-cyan-300">{u.followersCount}</div>
                      <div className="text-[10px] text-slate-400">Followers</div>
                    </div>
                  </div>

                  {/* Story Insights Mini Summary */}
                  {hasStory && (
                    <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-gradient-to-r from-pink-950/40 to-orange-950/30 border border-pink-500/20 text-[11px]">
                      <span className="flex items-center gap-1 text-orange-200">
                        <Eye className="w-3 h-3" /> {u.storyViews} story views
                      </span>
                      <span className="flex items-center gap-1 text-pink-200">
                        <Heart className="w-3 h-3" /> {u.storyInteractions} interactions
                      </span>
                    </div>
                  )}

                  {/* This User's Own Uploads Strip */}
                  {previewItems.length > 0 ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="font-semibold uppercase tracking-wider">
                          {u.name.split(' ')[0]}&apos;s Uploads ({u.mediaItems.length})
                        </span>
                        <button
                          type="button"
                          onClick={onNavigateToLibrary}
                          className="text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer"
                        >
                          See all
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {previewItems.map((item) => {
                          const isVid = item.mediaType === 'video';
                          const isAud = item.mediaType === 'audio';
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                if (isAud && onSelectAudio) onSelectAudio(item);
                                else if (isVid) onSelectVideo(item);
                                else onSelectImage(item);
                              }}
                              className="group relative aspect-square rounded-lg overflow-hidden bg-slate-950 border border-slate-800 hover:border-indigo-500/60 cursor-pointer"
                              title={item.originalName}
                            >
                              {isAud ? (
                                <div className="w-full h-full flex items-center justify-center bg-gradient-to-tr from-amber-900/50 to-slate-900">
                                  <Music className="w-4 h-4 text-amber-300" />
                                </div>
                              ) : isVid ? (
                                <>
                                  <video
                                    src={resolveMediaUrl(item.fileUrl)}
                                    preload="metadata"
                                    className="w-full h-full object-cover"
                                  />
                                  <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                                    <Play className="w-3.5 h-3.5 text-white fill-white" />
                                  </div>
                                </>
                              ) : (
                                <img
                                  src={resolveMediaUrl(item.fileUrl)}
                                  alt={item.originalName}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-500 bg-slate-950/60 border border-dashed border-slate-800 rounded-xl px-3 py-2 text-center">
                      No media uploads yet
                    </div>
                  )}

                  {/* Per-User Instagram-style Professional Dashboard Button */}
                  <button
                    type="button"
                    onClick={() =>
                      setDashboardUser({
                        id: u.id,
                        name: u.name,
                        avatarUrl: u.avatarUrl,
                      })
                    }
                    className="w-full py-2 px-3 rounded-xl bg-[#0f2948] hover:bg-[#163a66] text-[#66b2ff] border border-[#66b2ff]/25 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Open Professional Dashboard</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Masti Video App API Endpoints Card */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#66b2ff]" />
            <span>Masti Video Dashboard API</span>
          </h3>
          <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-950/60 border border-emerald-800/50 px-2 py-0.5 rounded-full">
            Auth Protected
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          {[
            { label: 'Signed-in User', path: '/api/v1/dashboard/me?days=30' },
            { label: 'By User ID', path: '/api/v1/dashboard/:userId?days=7|30|90' },
          ].map((ep) => (
            <button
              key={ep.path}
              type="button"
              onClick={() => handleCopyEndpoint(ep.path)}
              className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-[#66b2ff]/40 text-left cursor-pointer transition-colors"
            >
              <div className="min-w-0">
                <div className="text-[10px] text-slate-400">{ep.label}</div>
                <div className="font-mono text-[#66b2ff] truncate">{ep.path}</div>
              </div>
              {copiedEndpoint === ep.path ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Per-User Instagram-style Professional Dashboard Modal */}
      {dashboardUser && (
        <UserDashboardModal
          userId={dashboardUser.id}
          userName={dashboardUser.name}
          userAvatar={dashboardUser.avatarUrl}
          onClose={() => setDashboardUser(null)}
          onOpenStory={(uid) => setOpenStoryUserId(uid)}
        />
      )}
    </div>
  );
};
