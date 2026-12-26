// @ts-nocheck
import React, { useState, useEffect, useCallback } from 'react';
import { StoryInsightsSummary, StoryItem } from '../types.js';
import { api, resolveMediaUrl } from '../services/api.js';
import { StoryRingAvatar } from './StoryRingAvatar.js';
import { useToast } from './Toast.js';
import {
  X,
  MoreHorizontal,
  Info,
  ChevronRight,
  ChevronDown,
  Trash2,
  Copy,
  Eye,
  Loader2,
} from 'lucide-react';

interface StoryInsightsModalProps {
  story: StoryItem;
  initialTab?: 'viewers' | 'insights';
  canDelete?: boolean;
  onClose: () => void;
  onDelete?: () => void;
}

const formatRelativeTime = (iso: string): string => {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
};

export const StoryInsightsModal: React.FC<StoryInsightsModalProps> = ({
  story,
  initialTab = 'insights',
  canDelete = false,
  onClose,
  onDelete,
}) => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'viewers' | 'insights'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [insights, setInsights] = useState<StoryInsightsSummary | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showOverviewInfo, setShowOverviewInfo] = useState(false);
  const [showInteractionsInfo, setShowInteractionsInfo] = useState(false);
  const [reactionsExpanded, setReactionsExpanded] = useState(false);
  const [repliesExpanded, setRepliesExpanded] = useState(false);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getStoryInsights(story.id);
      if (res?.success && (res.data || res.overview)) {
        setInsights(res.data || res);
      }
    } catch {
      // Fallback to props-derived metrics if offline
    } finally {
      setLoading(false);
    }
  }, [story.id]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  const viewers = insights?.viewers ?? story.viewers ?? [];
  const reactionsList = insights?.reactionsList ?? story.reactions ?? [];
  const repliesList = insights?.repliesList ?? story.replies ?? [];
  const reactionsByEmoji = insights?.reactionsByEmoji ?? {};

  const reactionsCount = insights?.interactions?.reactions ?? story.reactionsCount ?? story.likesCount ?? 0;
  const repliesCount = insights?.interactions?.replies ?? story.repliesCount ?? 0;
  const sharesCount = insights?.interactions?.shares ?? story.sharesCount ?? 0;
  const stickerInteractionsCount =
    insights?.interactions?.stickerInteractions ?? story.stickerInteractionsCount ?? 0;
  const totalInteractionsCount =
    insights?.interactions?.totalInteractions ??
    story.totalInteractionsCount ??
    reactionsCount + repliesCount + sharesCount + stickerInteractionsCount;
  const viewersCount = insights?.overview?.viewers ?? story.viewsCount ?? viewers.length;
  const earningsFormatted = insights?.overview?.earningsFormatted ?? (typeof story.earnings === 'number' ? `₹${story.earnings.toFixed(2)}` : '—');

  const handleCopyLink = () => {
    const url = `${window.location.origin}/api/v1/stories/${encodeURIComponent(story.id)}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setMenuOpen(false);
    showToast('success', 'Story Link Copied', 'Ready to share in Masti Video app.');
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/95 flex items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:w-[410px] sm:h-[88vh] sm:max-h-[820px] sm:rounded-3xl bg-black text-white flex flex-col overflow-hidden border border-white/10 shadow-2xl"
        onClick={(e) => {
          e.stopPropagation();
          if (menuOpen) setMenuOpen(false);
        }}
      >
        {/* Top Header: ••• and X */}
        <div className="relative flex items-center justify-end gap-4 px-5 pt-4 pb-2 shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((o) => !o);
              }}
              aria-label="More options"
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-6 h-6" />
            </button>
            {menuOpen && (
              <div
                className="absolute right-0 top-10 w-44 rounded-2xl bg-zinc-900 border border-white/15 shadow-xl overflow-hidden z-30"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="w-full px-4 py-2.5 text-left text-xs text-white hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-300" />
                  <span>Copy story link</span>
                </button>
                {canDelete && onDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onDelete();
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs text-rose-400 hover:bg-rose-500/10 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete story</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close insights"
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto">
          {/* Centered Vertical Story Thumbnail */}
          <div className="flex justify-center pt-1 pb-5">
            <div className="w-[116px] h-[182px] rounded-2xl overflow-hidden border border-white/15 bg-zinc-950 shadow-lg">
              {story.mediaType === 'video' ? (
                <video
                  src={resolveMediaUrl(story.mediaUrl)}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={resolveMediaUrl(story.mediaUrl)}
                  alt={story.caption || 'Story preview'}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              )}
            </div>
          </div>

          {/* Segmented Pill Toggle: Viewers | Insights */}
          <div className="px-4 py-3 border-t border-white/10 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('viewers')}
              className={`px-5 py-2 rounded-full text-[15px] font-semibold transition-colors cursor-pointer ${
                activeTab === 'viewers'
                  ? 'bg-[#0f2948] text-[#66b2ff]'
                  : 'text-white/90 hover:bg-white/5'
              }`}
            >
              Viewers
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('insights')}
              className={`px-5 py-2 rounded-full text-[15px] font-semibold transition-colors cursor-pointer ${
                activeTab === 'insights'
                  ? 'bg-[#0f2948] text-[#66b2ff]'
                  : 'text-white/90 hover:bg-white/5'
              }`}
            >
              Insights
            </button>
          </div>

          {loading && !insights ? (
            <div className="py-16 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#66b2ff]" />
            </div>
          ) : activeTab === 'insights' ? (
            <div className="px-4 pt-3 pb-10 space-y-6">
              {/* Overview Section */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-[22px] font-bold tracking-tight text-white">Overview</h2>
                  <button
                    type="button"
                    onClick={() => setShowOverviewInfo((v) => !v)}
                    aria-label="Overview info"
                    className="text-white/60 hover:text-white cursor-pointer"
                  >
                    <Info className="w-4 h-4" />
                  </button>
                </div>

                {showOverviewInfo && (
                  <p className="text-xs text-white/70 bg-zinc-900 border border-white/10 rounded-xl px-3 py-2">
                    Summary of story earnings, unique viewers, and total interactions recorded on MastiBase.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-white/15 bg-black px-4 py-4">
                    <div className="text-[22px] font-bold text-white leading-none mb-2">
                      {earningsFormatted}
                    </div>
                    <div className="text-[14px] text-white/70 font-medium">Earnings</div>
                  </div>
                  <div className="rounded-2xl border border-white/15 bg-black px-4 py-4">
                    <div className="text-[22px] font-bold text-white leading-none mb-2">
                      {totalInteractionsCount}
                    </div>
                    <div className="text-[14px] text-white/70 font-medium">Interactions</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('viewers')}
                  className="w-full flex items-center justify-between pt-3 pb-2 text-left hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
                >
                  <span className="text-[18px] font-medium text-white">Viewers</span>
                  <span className="text-[18px] font-medium text-white">{viewersCount}</span>
                </button>
              </div>

              <div className="h-px bg-white/15" />

              {/* Interactions Section */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-[22px] font-bold tracking-tight text-white">Interactions</h2>
                  <button
                    type="button"
                    onClick={() => setShowInteractionsInfo((v) => !v)}
                    aria-label="Interactions info"
                    className="text-white/60 hover:text-white cursor-pointer"
                  >
                    <Info className="w-4 h-4" />
                  </button>
                </div>

                {showInteractionsInfo && (
                  <p className="text-xs text-white/70 bg-zinc-900 border border-white/10 rounded-xl px-3 py-2">
                    Includes emoji reactions, replies, shares, and sticker taps on this story.
                  </p>
                )}

                <div className="space-y-1">
                  {/* Reactions > */}
                  <button
                    type="button"
                    onClick={() => setReactionsExpanded((v) => !v)}
                    className="w-full flex items-center justify-between py-2.5 text-left hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 text-[18px] font-medium text-white">
                      <span>Reactions</span>
                      {reactionsExpanded ? (
                        <ChevronDown className="w-4 h-4 text-white/60" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-white/60" />
                      )}
                    </span>
                    <span className="text-[18px] font-medium text-white">{reactionsCount}</span>
                  </button>

                  {reactionsExpanded && (
                    <div className="pl-2 pb-2 space-y-2">
                      {Object.keys(reactionsByEmoji).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(reactionsByEmoji).map(([emoji, count]) => (
                            <span
                              key={emoji}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 text-xs font-semibold text-white"
                            >
                              <span>{emoji}</span>
                              <span>{count}</span>
                            </span>
                          ))}
                        </div>
                      )}
                      {reactionsList.length === 0 ? (
                        <p className="text-xs text-white/50">No reactions yet.</p>
                      ) : (
                        <div className="space-y-2 pt-1">
                          {reactionsList.map((r, idx) => (
                            <div key={`${r.userId}_${idx}`} className="flex items-center justify-between">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <StoryRingAvatar src={r.userAvatar} name={r.userName || 'User'} size="xs" />
                                <span className="text-xs text-white/90 truncate">{r.userName || r.userId}</span>
                              </div>
                              <span className="text-base">{r.emoji}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Replies */}
                  <button
                    type="button"
                    onClick={() => setRepliesExpanded((v) => !v)}
                    className="w-full flex items-center justify-between py-2.5 text-left hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 text-[18px] font-medium text-white">
                      <span>Replies</span>
                      {repliesCount > 0 && (
                        repliesExpanded ? (
                          <ChevronDown className="w-4 h-4 text-white/60" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-white/60" />
                        )
                      )}
                    </span>
                    <span className="text-[18px] font-medium text-white">{repliesCount}</span>
                  </button>

                  {repliesExpanded && (
                    <div className="pl-2 pb-2 space-y-2">
                      {repliesList.length === 0 ? (
                        <p className="text-xs text-white/50">No replies yet.</p>
                      ) : (
                        repliesList.map((rep) => (
                          <div key={rep.id} className="flex items-start gap-2.5 bg-zinc-900/70 rounded-xl px-3 py-2">
                            <StoryRingAvatar src={rep.userAvatar} name={rep.userName || 'User'} size="xs" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white truncate">
                                  {rep.userName || rep.userId}
                                </span>
                                <span className="text-[10px] text-white/50 shrink-0">
                                  {formatRelativeTime(rep.createdAt)}
                                </span>
                              </div>
                              <p className="text-xs text-white/80 mt-0.5 break-words">{rep.text}</p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* Shares */}
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[18px] font-medium text-white">Shares</span>
                    <span className="text-[18px] font-medium text-white">{sharesCount}</span>
                  </div>

                  {/* Total interactions */}
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[18px] font-medium text-white">Total interactions</span>
                    <span className="text-[18px] font-medium text-white">{totalInteractionsCount}</span>
                  </div>

                  {/* Sticker interactions */}
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[18px] font-medium text-white">Sticker interactions</span>
                    <span className="text-[18px] font-medium text-white">{stickerInteractionsCount}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Viewers Tab */
            <div className="px-4 pt-3 pb-10 space-y-3">
              <div className="flex items-center justify-between pb-1">
                <div className="flex items-center gap-2 text-white/80 text-sm font-semibold">
                  <Eye className="w-4 h-4 text-[#66b2ff]" />
                  <span>{viewersCount} viewer{viewersCount === 1 ? '' : 's'}</span>
                </div>
              </div>

              {viewers.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-full bg-white/5 flex items-center justify-center">
                    <Eye className="w-5 h-5 text-white/40" />
                  </div>
                  <p className="text-sm font-medium text-white/70">No viewers yet</p>
                  <p className="text-xs text-white/45">
                    When someone views your story on Masti Video app or MastiBase, they will appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {viewers.map((v) => (
                    <div
                      key={v.userId}
                      className="flex items-center justify-between gap-3 py-2 px-2 rounded-xl hover:bg-white/5 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative shrink-0">
                          <StoryRingAvatar src={v.userAvatar} name={v.userName || 'Viewer'} size="sm" />
                          {v.reactionEmoji && (
                            <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-black border border-white/20 flex items-center justify-center text-[11px]">
                              {v.reactionEmoji}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {v.userName || v.userId}
                          </div>
                          <div className="text-xs text-white/50">
                            {formatRelativeTime(v.viewedAt)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
