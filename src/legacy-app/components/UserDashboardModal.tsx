// @ts-nocheck
import React, { useState, useEffect, useCallback } from 'react';
import { api, resolveMediaUrl } from '../services/api.js';
import { StoryRingAvatar } from './StoryRingAvatar.js';
import {
  X,
  Eye,
  Heart,
  Users,
  TrendingUp,
  IndianRupee,
  Film,
  Sparkles,
  Image as ImageIcon,
  Music,
  CheckCircle2,
  Loader2,
  Lightbulb,
  BarChart3,
  MessageCircle,
  Share2,
  Bookmark,
  Play,
} from 'lucide-react';

interface UserDashboardModalProps {
  userId: string;
  userName?: string;
  userAvatar?: string;
  onClose: () => void;
  onOpenStory?: (userId: string) => void;
}

const formatNum = (n: number): string => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n || 0);
};

export const UserDashboardModal: React.FC<UserDashboardModalProps> = ({
  userId,
  userName,
  userAvatar,
  onClose,
  onOpenStory,
}) => {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState<string>('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getCreatorDashboard(userId, days);
      if (res?.success && (res.data || res.insights)) {
        setData(res.data || res);
      } else {
        setError(res?.error || 'Could not load dashboard for this user.');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [userId, days]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const profile = data?.user;
  const insights = data?.insights;
  const earnings = data?.earnings;
  const content = data?.content;
  const tools = data?.tools;
  const tips = Array.isArray(data?.tips) ? data.tips : [];

  const toolItems = tools
    ? [
        { label: 'Monetization', active: tools.isMonetizationEnabled },
        { label: 'Ads / Boost', active: tools.isAdMobEnabled },
        { label: 'Verification', active: tools.isVerificationEnabled },
        { label: 'Live Streaming', active: tools.isLiveStreamingEnabled },
        { label: 'Virtual Gifts', active: tools.isVirtualGiftingEnabled },
        { label: 'Subscriptions', active: tools.isSubscriptionsEnabled },
      ]
    : [];

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:w-[480px] sm:h-[90vh] sm:max-h-[860px] sm:rounded-3xl bg-black text-white flex flex-col overflow-hidden border border-white/10 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <StoryRingAvatar
              src={profile?.avatarUrl || userAvatar}
              name={profile?.name || userName || 'Creator'}
              size="sm"
              hasStory={Boolean(profile?.hasActiveStory)}
              hasUnviewed={profile?.hasUnviewedStory !== false}
              onClick={
                profile?.hasActiveStory && onOpenStory
                  ? () => {
                      onClose();
                      onOpenStory(profile.id);
                    }
                  : undefined
              }
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-bold text-white truncate">
                  Professional Dashboard
                </h2>
                {profile?.isVerified && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-white/60 truncate">
                {profile?.name || userName || userId}
                {profile?.username ? ` • @${String(profile.username).replace(/^@/, '')}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dashboard"
            className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Timeframe Selector (7D / 30D / 90D) */}
        <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <span className="text-xs font-semibold text-white/70">Account Insights</span>
          <div className="flex items-center gap-1 p-1 rounded-full bg-zinc-900 border border-white/10">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                  days === d
                    ? 'bg-[#0f2948] text-[#66b2ff]'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {d}D
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {loading ? (
            <div className="py-20 flex flex-col items-center gap-3 text-white/60">
              <Loader2 className="w-6 h-6 animate-spin text-[#66b2ff]" />
              <span className="text-xs">Loading creator dashboard...</span>
            </div>
          ) : error ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm font-semibold text-rose-400">{error}</p>
              <p className="text-xs text-white/50">
                Sign in with an admin or this user&apos;s account to inspect private dashboard metrics.
              </p>
            </div>
          ) : (
            <>
              {/* 4 Key Account Insight Cards */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/15 bg-zinc-950 p-4">
                  <div className="flex items-center justify-between text-white/60 text-xs mb-1.5">
                    <span>Views / Reach</span>
                    <Eye className="w-3.5 h-3.5 text-[#66b2ff]" />
                  </div>
                  <div className="text-2xl font-bold text-white">
                    {formatNum(insights?.views || 0)}
                  </div>
                  <div className="text-[10px] text-white/45 mt-1">
                    Reels {formatNum(insights?.reelsViews || 0)} • Stories {formatNum(insights?.storyViews || 0)}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-zinc-950 p-4">
                  <div className="flex items-center justify-between text-white/60 text-xs mb-1.5">
                    <span>Interactions</span>
                    <Heart className="w-3.5 h-3.5 text-pink-400" />
                  </div>
                  <div className="text-2xl font-bold text-white">
                    {formatNum(insights?.interactions || 0)}
                  </div>
                  <div className="text-[10px] text-white/45 mt-1">
                    Stories {formatNum(insights?.storyInteractions || 0)} • Posts {formatNum((insights?.postLikes || 0) + (insights?.postComments || 0))}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-zinc-950 p-4">
                  <div className="flex items-center justify-between text-white/60 text-xs mb-1.5">
                    <span>Followers</span>
                    <Users className="w-3.5 h-3.5 text-cyan-400" />
                  </div>
                  <div className="text-2xl font-bold text-white">
                    {formatNum(insights?.followersCount || 0)}
                  </div>
                  <div className="text-[10px] text-white/45 mt-1">
                    Following {formatNum(insights?.followingCount || 0)}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-zinc-950 p-4">
                  <div className="flex items-center justify-between text-white/60 text-xs mb-1.5">
                    <span>Earnings</span>
                    <IndianRupee className="w-3.5 h-3.5 text-emerald-400" />
                  </div>
                  <div className="text-2xl font-bold text-emerald-300">
                    ₹{Number(earnings?.walletBalance || 0).toFixed(2)}
                  </div>
                  <div className="text-[10px] text-white/45 mt-1">
                    RPM ₹{earnings?.rpmRate || 10}/1K • {earnings?.isMonetized ? 'Active' : 'Off'}
                  </div>
                </div>
              </div>

              {/* Engagement Breakdown Rows */}
              <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-white mb-1">
                  <BarChart3 className="w-4 h-4 text-[#66b2ff]" />
                  <span>Engagement Breakdown</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center justify-between bg-black/60 rounded-xl px-3 py-2 border border-white/5">
                    <span className="flex items-center gap-1.5 text-white/70">
                      <Heart className="w-3.5 h-3.5 text-pink-400" /> Likes
                    </span>
                    <span className="font-bold text-white">{insights?.postLikes || 0}</span>
                  </div>
                  <div className="flex items-center justify-between bg-black/60 rounded-xl px-3 py-2 border border-white/5">
                    <span className="flex items-center gap-1.5 text-white/70">
                      <MessageCircle className="w-3.5 h-3.5 text-cyan-400" /> Comments
                    </span>
                    <span className="font-bold text-white">{insights?.postComments || 0}</span>
                  </div>
                  <div className="flex items-center justify-between bg-black/60 rounded-xl px-3 py-2 border border-white/5">
                    <span className="flex items-center gap-1.5 text-white/70">
                      <Share2 className="w-3.5 h-3.5 text-orange-400" /> Shares
                    </span>
                    <span className="font-bold text-white">{(insights?.postShares || 0) + (insights?.storyShares || 0)}</span>
                  </div>
                  <div className="flex items-center justify-between bg-black/60 rounded-xl px-3 py-2 border border-white/5">
                    <span className="flex items-center gap-1.5 text-white/70">
                      <Bookmark className="w-3.5 h-3.5 text-purple-400" /> Saves
                    </span>
                    <span className="font-bold text-white">{insights?.postSaves || 0}</span>
                  </div>
                </div>
              </div>

              {/* Content Summary */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-orange-400" />
                    <span>Content You Shared</span>
                  </h3>
                  <span className="text-[11px] text-white/50">
                    {content?.totalPosts || 0} total
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-xl bg-zinc-950 border border-white/10 py-2.5">
                    <Film className="w-3.5 h-3.5 text-purple-400 mx-auto mb-1" />
                    <div className="text-sm font-bold text-white">{content?.videosCount || 0}</div>
                    <div className="text-[10px] text-white/50">Reels</div>
                  </div>
                  <div className="rounded-xl bg-zinc-950 border border-white/10 py-2.5">
                    <Sparkles className="w-3.5 h-3.5 text-pink-400 mx-auto mb-1" />
                    <div className="text-sm font-bold text-pink-300">{content?.activeStoriesCount || 0}</div>
                    <div className="text-[10px] text-white/50">Stories</div>
                  </div>
                  <div className="rounded-xl bg-zinc-950 border border-white/10 py-2.5">
                    <ImageIcon className="w-3.5 h-3.5 text-cyan-400 mx-auto mb-1" />
                    <div className="text-sm font-bold text-white">{content?.photosCount || 0}</div>
                    <div className="text-[10px] text-white/50">Photos</div>
                  </div>
                  <div className="rounded-xl bg-zinc-950 border border-white/10 py-2.5">
                    <Music className="w-3.5 h-3.5 text-amber-400 mx-auto mb-1" />
                    <div className="text-sm font-bold text-white">{content?.audioCount || 0}</div>
                    <div className="text-[10px] text-white/50">Audio</div>
                  </div>
                </div>

                {Array.isArray(content?.topReels) && content.topReels.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {content.topReels.slice(0, 3).map((r: any) => (
                      <div
                        key={r.id}
                        className="relative aspect-[9/14] rounded-xl overflow-hidden bg-zinc-950 border border-white/10"
                      >
                        <video
                          src={resolveMediaUrl(r.fileUrl)}
                          preload="metadata"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-2 flex items-center gap-1 text-[10px] font-semibold text-white">
                          <Play className="w-3 h-3 fill-white" />
                          <span>{formatNum(r.views || 0)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Your Tools */}
              {toolItems.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold text-white">Your Tools</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {toolItems.map((t) => (
                      <div
                        key={t.label}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-xs"
                      >
                        <span className="text-white/85 font-medium">{t.label}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            t.active
                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/50'
                              : 'bg-zinc-900 text-white/40 border border-white/10'
                          }`}
                        >
                          {t.active ? 'On' : 'Off'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tips & Next Steps */}
              {tips.length > 0 && (
                <div className="space-y-2.5 pb-4">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Lightbulb className="w-4 h-4 text-amber-400" />
                    <span>Tips & Next Steps</span>
                  </h3>
                  <div className="space-y-2">
                    {tips.map((tip: any) => (
                      <div
                        key={tip.id}
                        className="rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-3"
                      >
                        <div className="text-xs font-bold text-white">{tip.title}</div>
                        <p className="text-[11px] text-white/60 mt-0.5 leading-relaxed">
                          {tip.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
