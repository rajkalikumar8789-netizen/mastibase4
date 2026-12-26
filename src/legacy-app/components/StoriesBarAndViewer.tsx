// @ts-nocheck
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StoryGroup, StoryItem } from '../types.js';
import { api, resolveMediaUrl } from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useToast } from './Toast.js';
import { StoryRingAvatar } from './StoryRingAvatar.js';
import { StoryInsightsModal } from './StoryInsightsModal.js';
import {
  X,
  Plus,
  ChevronLeft,
  ChevronRight,
  Heart,
  Eye,
  Trash2,
  UploadCloud,
  Link2,
  Volume2,
  VolumeX,
  Pause,
  Play,
  Loader2,
  Image as ImageIcon,
  Film,
  Sparkles,
  BarChart2,
  Send,
  Share2,
} from 'lucide-react';

interface StoriesBarAndViewerProps {
  onStoriesChanged?: (groups: StoryGroup[]) => void;
  externalOpenGroupUserId?: string | null;
  onExternalOpenHandled?: () => void;
}

const formatRelativeTime = (iso: string): string => {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
};

export const StoriesBarAndViewer: React.FC<StoriesBarAndViewerProps> = ({
  onStoriesChanged,
  externalOpenGroupUserId,
  onExternalOpenHandled,
}) => {
  const { user, isAuthenticated, isAdmin } = useAuth();
  const { showToast } = useToast();

  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [loading, setLoading] = useState(true);

  // Viewer modal state
  const [viewerGroupIdx, setViewerGroupIdx] = useState<number | null>(null);
  const [viewerStoryIdx, setViewerStoryIdx] = useState<number>(0);
  const [progress, setProgress] = useState<number>(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [showViewersList, setShowViewersList] = useState(false);
  const [insightsTab, setInsightsTab] = useState<'viewers' | 'insights'>('insights');
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Add Story modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState<'file' | 'url'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string>('');
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [mediaTypeInput, setMediaTypeInput] = useState<'image' | 'video'>('image');
  const [captionInput, setCaptionInput] = useState('');
  const [textOverlayInput, setTextOverlayInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchStories = useCallback(async () => {
    try {
      const res = await api.getStories(user?.id);
      if (res?.success && Array.isArray(res.groups || res.data)) {
        const nextGroups: StoryGroup[] = res.groups || res.data;
        setGroups(nextGroups);
        onStoriesChanged?.(nextGroups);
      }
    } catch {
      // Keep previous list on transient network error
    } finally {
      setLoading(false);
    }
  }, [user?.id, onStoriesChanged]);

  useEffect(() => {
    fetchStories();
  }, [fetchStories, isAuthenticated]);

  // Open a user's story when triggered externally from a DP ring elsewhere in the app
  useEffect(() => {
    if (!externalOpenGroupUserId) return;
    const idx = groups.findIndex(
      (g) =>
        g.userId === externalOpenGroupUserId ||
        (g.userEmail && g.userEmail.toLowerCase() === externalOpenGroupUserId.toLowerCase())
    );
    if (idx >= 0) {
      setViewerGroupIdx(idx);
      const firstUnviewed = groups[idx].stories.findIndex((s) => !s.isViewed);
      setViewerStoryIdx(firstUnviewed >= 0 ? firstUnviewed : 0);
      setProgress(0);
      setShowViewersList(false);
    }
    onExternalOpenHandled?.();
  }, [externalOpenGroupUserId, groups, onExternalOpenHandled]);

  // Clean up object URL preview
  useEffect(() => {
    return () => {
      if (filePreview) URL.revokeObjectURL(filePreview);
    };
  }, [filePreview]);

  const activeGroup = viewerGroupIdx !== null ? groups[viewerGroupIdx] : null;
  const activeStory: StoryItem | null =
    activeGroup && activeGroup.stories[viewerStoryIdx] ? activeGroup.stories[viewerStoryIdx] : null;

  const myGroupIdx = user
    ? groups.findIndex(
        (g) =>
          g.userId === user.id ||
          (user.email && g.userEmail?.toLowerCase() === user.email.toLowerCase())
      )
    : -1;
  const myGroup = myGroupIdx >= 0 ? groups[myGroupIdx] : null;

  const openGroup = (idx: number) => {
    if (!groups[idx] || groups[idx].stories.length === 0) return;
    setViewerGroupIdx(idx);
    const firstUnviewed = groups[idx].stories.findIndex((s) => !s.isViewed);
    setViewerStoryIdx(firstUnviewed >= 0 ? firstUnviewed : 0);
    setProgress(0);
    setIsPaused(false);
    setShowViewersList(false);
  };

  const closeViewer = useCallback(() => {
    setViewerGroupIdx(null);
    setViewerStoryIdx(0);
    setProgress(0);
    setShowViewersList(false);
  }, []);

  const goNext = useCallback(() => {
    if (viewerGroupIdx === null || !activeGroup) return;
    if (viewerStoryIdx < activeGroup.stories.length - 1) {
      setViewerStoryIdx((i) => i + 1);
      setProgress(0);
    } else if (viewerGroupIdx < groups.length - 1) {
      setViewerGroupIdx((g) => (g !== null ? g + 1 : null));
      setViewerStoryIdx(0);
      setProgress(0);
    } else {
      closeViewer();
    }
  }, [viewerGroupIdx, activeGroup, viewerStoryIdx, groups.length, closeViewer]);

  const goPrev = useCallback(() => {
    if (viewerGroupIdx === null || !activeGroup) return;
    if (viewerStoryIdx > 0) {
      setViewerStoryIdx((i) => i - 1);
      setProgress(0);
    } else if (viewerGroupIdx > 0) {
      const prevIdx = viewerGroupIdx - 1;
      setViewerGroupIdx(prevIdx);
      setViewerStoryIdx(Math.max(0, groups[prevIdx].stories.length - 1));
      setProgress(0);
    } else {
      setProgress(0);
    }
  }, [viewerGroupIdx, activeGroup, viewerStoryIdx, groups]);

  // Mark story viewed whenever it opens
  useEffect(() => {
    if (!activeStory) return;
    const viewerId = user?.id || 'guest_web_viewer';
    api
      .markStoryViewed(activeStory.id, {
        viewerId,
        viewerName: user?.name || 'MastiBase Viewer',
        viewerAvatar: (user as any)?.avatarUrl || '',
      })
      .then((res) => {
        if (!res?.success) return;
        setGroups((prev) =>
          prev.map((g) => {
            if (g.userId !== activeStory.userId) return g;
            const nextStories = g.stories.map((s) =>
              s.id === activeStory.id
                ? {
                    ...s,
                    isViewed: true,
                    viewsCount: res.viewsCount ?? s.viewsCount,
                    viewers: res.viewers ?? s.viewers,
                  }
                : s
            );
            const hasUnviewed = nextStories.some((s) => !s.isViewed);
            return {
              ...g,
              stories: nextStories,
              hasUnviewed,
              ringColor: hasUnviewed ? 'pink-orange' : 'viewed',
            };
          })
        );
      })
      .catch(() => {});
  }, [activeStory?.id]);

  // Progress bar timer for images
  useEffect(() => {
    if (!activeStory || isPaused || showViewersList || activeStory.mediaType === 'video') return;
    const durationMs = (activeStory.durationSec || 5) * 1000;
    const tickMs = 60;
    const startedAt = Date.now() - (progress / 100) * durationMs;

    const timer = setInterval(() => {
      const pct = ((Date.now() - startedAt) / durationMs) * 100;
      if (pct >= 100) {
        clearInterval(timer);
        goNext();
      } else {
        setProgress(pct);
      }
    }, tickMs);

    return () => clearInterval(timer);
  }, [activeStory?.id, activeStory?.mediaType, isPaused, showViewersList, goNext]);

  // Reset video error on story change
  useEffect(() => {
    setVideoError(false);
  }, [activeStory?.id]);

  // Video play/pause sync (preserve audio; fall back to muted only if browser blocks autoplay)
  useEffect(() => {
    const el = videoRef.current;
    if (!el || activeStory?.mediaType !== 'video') return;
    if (isPaused || showViewersList) {
      el.pause();
      return;
    }
    const p = el.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        if (!el.muted) {
          el.muted = true;
          setIsMuted(true);
          el.play().catch(() => {});
        }
      });
    }
  }, [isPaused, showViewersList, activeStory?.id, activeStory?.mediaType]);

  // Keyboard shortcuts
  useEffect(() => {
    if (viewerGroupIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeViewer();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerGroupIdx, closeViewer, goNext, goPrev]);

  const handleToggleLike = async () => {
    if (!activeStory) return;
    if (!isAuthenticated) {
      showToast('error', 'Login required', 'Please sign in to like stories.');
      return;
    }
    try {
      const res = await api.toggleStoryLike(activeStory.id);
      if (res?.success) {
        setGroups((prev) =>
          prev.map((g) => ({
            ...g,
            stories: g.stories.map((s) =>
              s.id === activeStory.id
                ? {
                    ...s,
                    isLiked: res.isLiked,
                    likesCount: res.likesCount,
                    reactionsCount: res.reactionsCount ?? s.reactionsCount,
                  }
                : s
            ),
          }))
        );
      }
    } catch {
      showToast('error', 'Error', 'Failed to update story like');
    }
  };

  const handleReactEmoji = async (emoji: string) => {
    if (!activeStory) return;
    if (!isAuthenticated) {
      showToast('error', 'Login required', 'Please sign in to react to stories.');
      return;
    }
    try {
      const res = await api.reactToStory(activeStory.id, emoji);
      if (res?.success) {
        setGroups((prev) =>
          prev.map((g) => ({
            ...g,
            stories: g.stories.map((s) =>
              s.id === activeStory.id
                ? {
                    ...s,
                    myReaction: res.myReaction,
                    isLiked: res.isLiked,
                    likesCount: res.likesCount,
                    reactionsCount: res.reactionsCount,
                    totalInteractionsCount: res.insights?.overview?.interactions ?? s.totalInteractionsCount,
                  }
                : s
            ),
          }))
        );
        showToast('success', res.myReaction ? `Reacted ${emoji}` : 'Reaction removed', 'Updated in Story Insights.');
      }
    } catch {
      showToast('error', 'Error', 'Failed to send reaction');
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStory || !replyText.trim()) return;
    if (!isAuthenticated) {
      showToast('error', 'Login required', 'Please sign in to reply to stories.');
      return;
    }
    setSendingReply(true);
    try {
      const res = await api.replyToStory(activeStory.id, replyText.trim());
      if (res?.success) {
        setReplyText('');
        setGroups((prev) =>
          prev.map((g) => ({
            ...g,
            stories: g.stories.map((s) =>
              s.id === activeStory.id
                ? {
                    ...s,
                    repliesCount: res.repliesCount,
                    totalInteractionsCount: res.insights?.overview?.interactions ?? s.totalInteractionsCount,
                  }
                : s
            ),
          }))
        );
        showToast('success', 'Reply sent', 'Saved in Story Insights.');
      }
    } catch {
      showToast('error', 'Error', 'Failed to send reply');
    } finally {
      setSendingReply(false);
    }
  };

  const handleShareStory = async () => {
    if (!activeStory) return;
    try {
      const shareUrl = `${window.location.origin}/api/v1/stories/${encodeURIComponent(activeStory.id)}`;
      navigator.clipboard.writeText(shareUrl).catch(() => {});
      const res = await api.shareStory(activeStory.id);
      if (res?.success) {
        setGroups((prev) =>
          prev.map((g) => ({
            ...g,
            stories: g.stories.map((s) =>
              s.id === activeStory.id
                ? {
                    ...s,
                    sharesCount: res.sharesCount,
                    totalInteractionsCount: res.insights?.overview?.interactions ?? s.totalInteractionsCount,
                  }
                : s
            ),
          }))
        );
      }
      showToast('success', 'Story link copied', 'Share count updated in Insights.');
    } catch {
      showToast('error', 'Error', 'Failed to share story');
    }
  };

  const handleDeleteStory = async () => {
    if (!activeStory) return;
    try {
      const res = await api.deleteStory(activeStory.id);
      if (!res?.success) {
        showToast('error', 'Delete failed', res?.error || 'Could not delete story');
        return;
      }
      showToast('success', 'Story deleted', 'Story removed from MastiBase.');
      closeViewer();
      await fetchStories();
    } catch {
      showToast('error', 'Delete failed', 'Could not delete story');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (filePreview) URL.revokeObjectURL(filePreview);
    setSelectedFile(f);
    setFilePreview(URL.createObjectURL(f));
    const isVid = f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|3gp|mkv)$/i.test(f.name);
    setMediaTypeInput(isVid ? 'video' : 'image');
  };

  const handleOpenAddModal = () => {
    if (!isAuthenticated) {
      showToast('error', 'Sign in required', 'Sign in first to post a story on MastiBase.');
      return;
    }
    setAddModalOpen(true);
  };

  const handleSubmitStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadMode === 'file' && !selectedFile) {
      showToast('error', 'Select media', 'Please choose an image or video for your story.');
      return;
    }
    if (uploadMode === 'url' && !mediaUrlInput.trim()) {
      showToast('error', 'Enter URL', 'Please paste a valid image or video URL.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.createStory({
        file: uploadMode === 'file' ? selectedFile || undefined : undefined,
        mediaUrl: uploadMode === 'url' ? mediaUrlInput.trim() : undefined,
        mediaType: mediaTypeInput,
        caption: captionInput.trim(),
        textOverlay: textOverlayInput.trim(),
      });
      if (!res?.success) {
        showToast('error', 'Story failed', res?.error || 'Could not save story.');
        return;
      }
      showToast('success', 'Story Posted!', 'Saved on MastiBase & live with pink-orange ring.');
      setAddModalOpen(false);
      setSelectedFile(null);
      if (filePreview) URL.revokeObjectURL(filePreview);
      setFilePreview('');
      setMediaUrlInput('');
      setCaptionInput('');
      setTextOverlayInput('');
      await fetchStories();
    } catch (err: any) {
      showToast('error', 'Story failed', err?.message || 'Could not save story.');
    } finally {
      setSubmitting(false);
    }
  };

  const otherGroups = groups.filter((_, i) => i !== myGroupIdx);
  const canDeleteActive =
    Boolean(activeStory) && (isAdmin || (Boolean(user?.id) && activeStory?.userId === user?.id));

  return (
    <>
      {/* Instagram-style Horizontal Stories Tray */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 px-4 py-3.5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-gradient-to-tr from-pink-500 to-orange-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Stories
            </h3>
            <span className="text-[10px] font-mono text-pink-300 bg-pink-950/60 border border-pink-800/40 px-2 py-0.5 rounded-full">
              {groups.reduce((sum, g) => sum + g.totalStories, 0)} Live • 24h
            </span>
          </div>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="text-[11px] font-semibold text-orange-300 hover:text-orange-200 flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Story</span>
          </button>
        </div>

        <div className="flex items-start gap-4 overflow-x-auto pb-1">
          {/* Your Story Slot */}
          <div className="flex flex-col items-center gap-1.5 shrink-0 w-[76px]">
            <StoryRingAvatar
              src={(user as any)?.avatarUrl}
              name={user?.name || 'You'}
              size="lg"
              hasStory={Boolean(myGroup)}
              hasUnviewed={myGroup ? myGroup.hasUnviewed : false}
              showAddBadge={true}
              onClick={() => (myGroupIdx >= 0 ? openGroup(myGroupIdx) : handleOpenAddModal())}
              onAddClick={handleOpenAddModal}
              title={myGroup ? 'View your story' : 'Add your story'}
            />
            <span className="text-[11px] font-medium text-slate-300 truncate w-full text-center">
              {myGroup ? 'Your Story' : 'Add Story'}
            </span>
          </div>

          {loading ? (
            [1, 2, 3, 4].map((n) => (
              <div key={n} className="flex flex-col items-center gap-1.5 shrink-0 w-[76px] animate-pulse">
                <div className="w-[68px] h-[68px] rounded-full bg-slate-800" />
                <div className="w-12 h-2.5 rounded bg-slate-800" />
              </div>
            ))
          ) : otherGroups.length === 0 && !myGroup ? (
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-xs text-slate-400 my-auto">
              <Sparkles className="w-4 h-4 text-pink-400 shrink-0" />
              <span>
                No active stories yet. Stories posted from Masti Video app or here appear with a pink-orange ring for 24 hours.
              </span>
            </div>
          ) : (
            otherGroups.map((group) => {
              const realIdx = groups.findIndex((g) => g.userId === group.userId);
              return (
                <div key={group.userId} className="flex flex-col items-center gap-1.5 shrink-0 w-[76px]">
                  <StoryRingAvatar
                    src={group.userAvatar}
                    name={group.userName}
                    size="lg"
                    hasStory={true}
                    hasUnviewed={group.hasUnviewed}
                    onClick={() => openGroup(realIdx)}
                    title={`${group.userName} (${group.totalStories} stor${group.totalStories === 1 ? 'y' : 'ies'})`}
                  />
                  <span className="text-[11px] font-medium text-slate-200 truncate w-full text-center">
                    {group.userName.split(' ')[0]}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Fullscreen Instagram-style Story Viewer */}
      {activeGroup && activeStory && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-0 sm:p-4"
          onClick={closeViewer}
        >
          {/* Prev / Next Desktop Buttons */}
          {(viewerGroupIdx! > 0 || viewerStoryIdx > 0) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Previous story"
              className="hidden sm:flex absolute left-4 lg:left-10 z-20 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}
          {(viewerGroupIdx! < groups.length - 1 || viewerStoryIdx < activeGroup.stories.length - 1) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Next story"
              className="hidden sm:flex absolute right-4 lg:right-10 z-20 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          )}

          <div
            className="relative w-full h-full sm:w-[400px] sm:h-[85vh] sm:max-h-[760px] sm:rounded-2xl overflow-hidden bg-slate-950 flex flex-col justify-between shadow-2xl border border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Media Background */}
            <div className="absolute inset-0 flex items-center justify-center bg-black">
              {activeStory.mediaType === 'video' ? (
                videoError ? (
                  <div className="px-6 text-center space-y-2">
                    <Film className="w-8 h-8 text-pink-400 mx-auto" />
                    <p className="text-xs text-white/80">Video load nahi hua. Please dobara try karein.</p>
                  </div>
                ) : (
                  <video
                    key={activeStory.id}
                    ref={videoRef}
                    src={resolveMediaUrl(activeStory.mediaUrl)}
                    autoPlay
                    playsInline
                    preload="auto"
                    muted={isMuted}
                    onError={() => setVideoError(true)}
                    onTimeUpdate={(e) => {
                      const v = e.currentTarget;
                      if (v.duration && Number.isFinite(v.duration)) {
                        setProgress(Math.min(100, (v.currentTime / v.duration) * 100));
                      }
                    }}
                    onEnded={goNext}
                    className="w-full h-full object-contain bg-black"
                  />
                )
              ) : (
                <img
                  src={resolveMediaUrl(activeStory.mediaUrl)}
                  alt={activeStory.caption || activeGroup.userName}
                  className="w-full h-full object-contain"
                  referrerPolicy="no-referrer"
                />
              )}
              {activeStory.textOverlay && (
                <div className="pointer-events-none absolute inset-x-6 top-1/2 -translate-y-1/2 text-center">
                  <span className="inline-block px-4 py-2 rounded-xl bg-black/55 backdrop-blur-sm text-white text-lg font-bold shadow-lg">
                    {activeStory.textOverlay}
                  </span>
                </div>
              )}
            </div>

            {/* Tap Zones for Mobile / Mouse Navigation */}
            <div className="absolute inset-0 z-10 flex">
              <div className="w-1/3 h-full cursor-pointer" onClick={goPrev} />
              <div
                className="w-1/3 h-full cursor-pointer"
                onClick={() => setIsPaused((p) => !p)}
              />
              <div className="w-1/3 h-full cursor-pointer" onClick={goNext} />
            </div>

            {/* Top Gradient & Header */}
            <div className="relative z-20 bg-gradient-to-b from-black/80 via-black/40 to-transparent p-3.5 space-y-3">
              {/* Segmented Progress Bars */}
              <div className="flex items-center gap-1">
                {activeGroup.stories.map((s, idx) => (
                  <div key={s.id} className="h-[3px] flex-1 rounded-full bg-white/30 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-pink-500 to-orange-400 transition-[width] duration-75"
                      style={{
                        width:
                          idx < viewerStoryIdx
                            ? '100%'
                            : idx === viewerStoryIdx
                              ? `${progress}%`
                              : '0%',
                      }}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <StoryRingAvatar
                    src={activeGroup.userAvatar}
                    name={activeGroup.userName}
                    size="sm"
                    hasStory={true}
                    hasUnviewed={true}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white truncate">
                        {activeGroup.userName}
                      </span>
                      <span className="text-[11px] text-white/70">
                        {formatRelativeTime(activeStory.createdAt)}
                      </span>
                    </div>
                    {activeGroup.userUsername && (
                      <div className="text-[10px] text-white/60 font-mono truncate">
                        @{activeGroup.userUsername.replace(/^@/, '')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsPaused((p) => !p)}
                    className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center cursor-pointer"
                    aria-label={isPaused ? 'Resume' : 'Pause'}
                  >
                    {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>
                  {activeStory.mediaType === 'video' && (
                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center cursor-pointer"
                      aria-label={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                  )}
                  {canDeleteActive && (
                    <button
                      type="button"
                      onClick={handleDeleteStory}
                      className="w-8 h-8 rounded-full bg-black/40 hover:bg-rose-600/80 text-white flex items-center justify-center cursor-pointer"
                      aria-label="Delete story"
                      title="Delete story"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeViewer}
                    className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Caption, Quick Reactions, Reply & Viewers/Insights Triggers */}
            <div className="relative z-20 bg-gradient-to-t from-black/95 via-black/65 to-transparent p-4 space-y-2.5">
              {activeStory.caption && (
                <p className="text-sm text-white leading-snug drop-shadow">{activeStory.caption}</p>
              )}

              {/* Quick Emoji Reactions */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  {['❤️', '😂', '🔥', '😮', '👏'].map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => handleReactEmoji(em)}
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-sm transition-transform hover:scale-115 cursor-pointer ${
                        activeStory.myReaction === em
                          ? 'bg-white/25 ring-1 ring-pink-400'
                          : 'bg-white/10 hover:bg-white/20'
                      }`}
                      title={`React ${em}`}
                    >
                      {em}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleShareStory}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium backdrop-blur-sm cursor-pointer"
                  title="Share story"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{activeStory.sharesCount || 0}</span>
                </button>
              </div>

              {/* Reply Input */}
              <form onSubmit={handleSendReply} className="flex items-center gap-2">
                <input
                  type="text"
                  value={replyText}
                  onFocus={() => setIsPaused(true)}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Send a reply..."
                  className="flex-1 px-3.5 py-2 rounded-full bg-white/10 border border-white/15 text-xs text-white placeholder-white/60 focus:outline-none focus:border-pink-400 backdrop-blur-sm"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className="w-8 h-8 rounded-full bg-gradient-to-tr from-pink-500 to-orange-400 text-white flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
                  aria-label="Send reply"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>

              {/* Viewers & Insights Bar */}
              <div className="flex items-center justify-between pt-0.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setInsightsTab('viewers');
                      setShowViewersList(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-medium backdrop-blur-sm cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-orange-300" />
                    <span>{activeStory.viewsCount || 0} viewers</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setInsightsTab('insights');
                      setShowViewersList(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0f2948] hover:bg-[#163a66] text-[#66b2ff] text-xs font-semibold border border-[#66b2ff]/30 backdrop-blur-sm cursor-pointer"
                  >
                    <BarChart2 className="w-3.5 h-3.5" />
                    <span>Insights</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleToggleLike}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold backdrop-blur-sm transition-colors cursor-pointer ${
                    activeStory.isLiked
                      ? 'bg-pink-600 text-white'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${activeStory.isLiked ? 'fill-white' : ''}`} />
                  <span>{activeStory.reactionsCount ?? activeStory.likesCount ?? 0}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Viewers & Insights Sheet (matches Masti Video design) */}
      {showViewersList && activeStory && (
        <StoryInsightsModal
          story={activeStory}
          initialTab={insightsTab}
          canDelete={canDeleteActive}
          onClose={() => setShowViewersList(false)}
          onDelete={handleDeleteStory}
        />
      )}

      {/* Add Story Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !submitting && setAddModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-pink-500 via-rose-500 to-orange-400 p-[2px]">
                  <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center">
                    <Sparkles className="w-4 h-4 text-orange-300" />
                  </div>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Post a Story</h3>
                  <p className="text-[11px] text-slate-400">Saved on MastiBase for 24 hours</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setAddModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitStory} className="p-5 space-y-4">
              {/* Upload vs URL tabs */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setUploadMode('file')}
                  className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    uploadMode === 'file'
                      ? 'bg-gradient-to-r from-pink-600 to-orange-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>Upload File</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('url')}
                  className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    uploadMode === 'url'
                      ? 'bg-gradient-to-r from-pink-600 to-orange-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Media URL</span>
                </button>
              </div>

              {uploadMode === 'file' ? (
                <div className="rounded-xl border-2 border-dashed border-slate-700 hover:border-pink-500/70 bg-slate-950/60 p-4 text-center transition-colors">
                  {filePreview ? (
                    <div className="space-y-2.5">
                      {mediaTypeInput === 'video' ? (
                        <video
                          src={filePreview}
                          controls
                          playsInline
                          preload="metadata"
                          className="w-full max-h-52 mx-auto rounded-lg bg-black object-contain"
                        />
                      ) : (
                        <img src={filePreview} alt="Preview" className="max-h-52 mx-auto rounded-lg object-contain" />
                      )}
                      <label className="inline-flex items-center justify-center gap-1.5 text-[11px] text-emerald-400 hover:text-emerald-300 font-medium truncate max-w-full cursor-pointer">
                        <input
                          type="file"
                          accept="image/*,video/*"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                        <span>{selectedFile?.name} (Click to change)</span>
                      </label>
                    </div>
                  ) : (
                    <label className="block py-5 space-y-2 cursor-pointer">
                      <input
                        type="file"
                        accept="image/*,video/*"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                      <div className="w-12 h-12 mx-auto rounded-full bg-gradient-to-tr from-pink-500/20 to-orange-400/20 border border-pink-500/30 flex items-center justify-center">
                        <UploadCloud className="w-6 h-6 text-pink-400" />
                      </div>
                      <p className="text-xs font-semibold text-white">Choose Image or Video</p>
                      <p className="text-[11px] text-slate-400">JPG, PNG, WEBP, MP4, MOV supported</p>
                    </label>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <input
                    type="url"
                    value={mediaUrlInput}
                    onChange={(e) => setMediaUrlInput(e.target.value)}
                    placeholder="https://example.com/story.jpg or .mp4"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-pink-500"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMediaTypeInput('image')}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                        mediaTypeInput === 'image'
                          ? 'bg-pink-500/15 border-pink-500 text-pink-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" /> Image
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaTypeInput('video')}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                        mediaTypeInput === 'video'
                          ? 'bg-orange-500/15 border-orange-500 text-orange-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Film className="w-3.5 h-3.5" /> Video
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Caption (Optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={captionInput}
                  onChange={(e) => setCaptionInput(e.target.value)}
                  placeholder="Write something about your story..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-pink-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Overlay Text (Optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={textOverlayInput}
                  onChange={(e) => setTextOverlayInput(e.target.value)}
                  placeholder="Center text shown over the story..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-orange-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-pink-600 via-rose-500 to-orange-500 hover:from-pink-500 hover:to-orange-400 text-white text-xs font-bold shadow-lg shadow-pink-600/25 flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving Story...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Share Story</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
