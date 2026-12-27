// @ts-nocheck
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Bell,
  Send,
  Users,
  User as UserIcon,
  ImagePlus,
  Trash2,
  Check,
  CheckCheck,
  RefreshCw,
  Search,
  Megaphone,
  Radio,
  Camera,
  Heart,
  MessageCircle,
  UserPlus,
  IndianRupee,
  Sparkles,
  Share2,
  Bookmark,
  Video,
  Phone,
  Smartphone,
  Globe,
  AlertTriangle,
  Copy,
  Eye,
  EyeOff,
  X,
  CheckCircle2,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.js';
import { useToast } from './Toast.js';
import { api } from '../services/api.js';
import {
  requestAndGetFcmWebToken,
  getBrowserNotificationPermission,
  isWebPushEnvConfigured,
} from '../../lib/firebaseMessaging';

type ManagerTab = 'send' | 'history' | 'push';

const NOTIF_TYPE_OPTIONS = [
  { value: 'admin', label: 'Announcement (Admin)' },
  { value: 'system', label: 'System Alert' },
  { value: 'story', label: 'Story Alert' },
  { value: 'live', label: 'Live Stream Alert' },
  { value: 'monetization', label: 'Monetization / Payout' },
  { value: 'follow', label: 'Follow Alert' },
  { value: 'like', label: 'Like Alert' },
  { value: 'comment', label: 'Comment Alert' },
];

const getTypeBadge = (type: string) => {
  switch (type) {
    case 'like':
      return { icon: Heart, cls: 'text-rose-400 bg-rose-500/10 border-rose-500/30', label: 'Like' };
    case 'comment':
      return { icon: MessageCircle, cls: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/30', label: 'Comment' };
    case 'follow':
      return { icon: UserPlus, cls: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30', label: 'Follow' };
    case 'share':
      return { icon: Share2, cls: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30', label: 'Share' };
    case 'save':
      return { icon: Bookmark, cls: 'text-teal-400 bg-teal-500/10 border-teal-500/30', label: 'Save' };
    case 'story':
      return { icon: Camera, cls: 'text-pink-400 bg-pink-500/10 border-pink-500/30', label: 'Story' };
    case 'live':
      return { icon: Radio, cls: 'text-red-400 bg-red-500/10 border-red-500/30', label: 'Live' };
    case 'admin':
      return { icon: Megaphone, cls: 'text-amber-400 bg-amber-500/10 border-amber-500/30', label: 'Admin' };
    case 'monetization':
      return { icon: IndianRupee, cls: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30', label: 'Monetization' };
    case 'video_call':
      return { icon: Video, cls: 'text-purple-400 bg-purple-500/10 border-purple-500/30', label: 'Video Call' };
    case 'audio_call':
      return { icon: Phone, cls: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30', label: 'Audio Call' };
    default:
      return { icon: Sparkles, cls: 'text-sky-400 bg-sky-500/10 border-sky-500/30', label: 'System' };
  }
};

const formatDateTime = (iso?: string) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

const PUSH_STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  sent: { text: 'Push Sent', cls: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30' },
  partial: { text: 'Push Partial', cls: 'text-amber-300 bg-amber-500/15 border-amber-500/30' },
  failed: { text: 'Push Failed', cls: 'text-rose-300 bg-rose-500/15 border-rose-500/30' },
  not_configured: { text: 'FCM Not Configured', cls: 'text-amber-300 bg-amber-500/15 border-amber-500/30' },
  no_tokens: { text: 'No Device Tokens', cls: 'text-slate-300 bg-slate-800 border-slate-700' },
  skipped: { text: 'In-App Only', cls: 'text-slate-400 bg-slate-800/80 border-slate-700' },
};

const ANDROID_KOTLIN_SNIPPET = `// MastiFirebaseMessagingService.kt
class MastiFirebaseMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        // POST https://<YOUR_SERVER>/api/v1/social/push/register
        // Header: Authorization: Bearer <USER_JWT_OR_FIREBASE_ID_TOKEN>
        // Body: { "token": token, "platform": "android", "deviceLabel": Build.MODEL }
        MastiPushApi.registerToken(applicationContext, token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val title = message.notification?.title ?: message.data["title"] ?: "MastiBase"
        val body = message.notification?.body ?: message.data["body"] ?: ""
        val imageUrl = message.notification?.imageUrl?.toString() ?: message.data["imageUrl"]
        val actionUrl = message.data["actionUrl"] ?: "/"
        MastiNotificationHelper.show(this, title, body, imageUrl, actionUrl)
    }
}`;

const ANDROID_MANIFEST_SNIPPET = `<!-- AndroidManifest.xml -->
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

<application ...>
    <meta-data
        android:name="com.google.firebase.messaging.default_notification_channel_id"
        android:value="mastibase_notifications" />

    <service
        android:name=".MastiFirebaseMessagingService"
        android:exported="false">
        <intent-filter>
            <action android:name="com.google.firebase.MESSAGING_EVENT" />
        </intent-filter>
    </service>
</application>`;

const ANDROID_GRADLE_SNIPPET = `// app/build.gradle.kts
plugins {
    id("com.google.gms.google-services")
}
dependencies {
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging")
}`;

export const NotificationManagerPanel: React.FC = () => {
  const { user, isAdmin, isAuthenticated } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<ManagerTab>(isAdmin ? 'send' : 'push');
  const [historySubView, setHistorySubView] = useState<'notifications' | 'campaigns'>('notifications');

  // Send Form State
  const [audience, setAudience] = useState<'all' | 'individual' | 'multiple'>('all');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [notifType, setNotifType] = useState('admin');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [actionUrl, setActionUrl] = useState('');
  const [sendPush, setSendPush] = useState(true);
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sending, setSending] = useState(false);
  const [lastSendResult, setLastSendResult] = useState<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Data State
  const [users, setUsers] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [allNotifications, setAllNotifications] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState('all');
  const [historyReadFilter, setHistoryReadFilter] = useState<'all' | 'unread' | 'read'>('all');

  // Push State
  const [pushConfig, setPushConfig] = useState<any>(null);
  const [myTokens, setMyTokens] = useState<any[]>([]);
  const [tokenStatsByPlatform, setTokenStatsByPlatform] = useState<any>(null);
  const [enablingPush, setEnablingPush] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<string>('default');

  useEffect(() => {
    setBrowserPermission(getBrowserNotificationPermission());
  }, []);

  const loadAllData = useCallback(async (silent = false) => {
    if (!isAuthenticated) return;
    if (!silent) setLoadingData(true);
    try {
      const promises: Promise<any>[] = [
        api.getPushConfig().catch(() => null),
        api.getMyPushTokens().catch(() => null),
      ];
      if (isAdmin) {
        promises.push(
          api.getAdminUsers().catch(() => null),
          api.getNotificationStatsAdmin().catch(() => null),
          api.getAllNotificationsAdmin().catch(() => null),
          api.getNotificationCampaignsAdmin().catch(() => null)
        );
      }
      const results = await Promise.all(promises);
      const [cfgRes, tokRes, usrRes, statsRes, notifRes, cmpRes] = results;

      if (cfgRes?.success) setPushConfig(cfgRes.data);
      if (tokRes?.success) {
        setMyTokens(tokRes.data || []);
        if (tokRes.byPlatform) setTokenStatsByPlatform(tokRes.byPlatform);
      }
      if (isAdmin) {
        if (usrRes?.success && Array.isArray(usrRes.data)) setUsers(usrRes.data);
        if (statsRes?.success) setStats(statsRes.data);
        if (notifRes?.success && Array.isArray(notifRes.data)) setAllNotifications(notifRes.data);
        if (cmpRes?.success && Array.isArray(cmpRes.data)) setCampaigns(cmpRes.data);
      }
    } finally {
      if (!silent) setLoadingData(false);
    }
  }, [isAuthenticated, isAdmin]);

  useEffect(() => {
    loadAllData(false);
  }, [loadAllData]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.username || '').toLowerCase().includes(q) ||
        String(u.id || '').toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return allNotifications.filter((n) => {
      if (historyTypeFilter !== 'all' && n.type !== historyTypeFilter) return false;
      if (historyReadFilter === 'unread' && n.isRead) return false;
      if (historyReadFilter === 'read' && !n.isRead) return false;
      if (!q) return true;
      return (
        String(n.title || '').toLowerCase().includes(q) ||
        String(n.message || '').toLowerCase().includes(q) ||
        String(n.recipientName || n.userId || '').toLowerCase().includes(q) ||
        String(n.actorName || '').toLowerCase().includes(q)
      );
    });
  }, [allNotifications, historySearch, historyTypeFilter, historyReadFilter]);

  const handleToggleRecipient = (uid: string) => {
    if (audience === 'individual') {
      setSelectedUserIds([uid]);
      return;
    }
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleImageUpload = async (file?: File | null) => {
    if (!file) return;
    const isValidMime = file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/jpg';
    const isValidExt = /\.(png|jpe?g)$/i.test(file.name);
    if (!isValidMime || !isValidExt) {
      showToast('error', 'Invalid File', 'Only PNG and JPG/JPEG images are supported.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('error', 'File Too Large', 'Maximum notification image size is 5 MB.');
      return;
    }
    setUploadingImage(true);
    try {
      const res = await api.uploadNotificationImage(file);
      if (res?.success && res.data?.url) {
        setImageUrl(res.data.url);
        showToast('success', 'Image Uploaded', `${file.name} attached to notification.`);
      } else {
        showToast('error', 'Upload Failed', res?.error || 'Could not upload notification image.');
      }
    } catch (err: any) {
      showToast('error', 'Upload Error', err?.message || 'Failed to upload image.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      showToast('error', 'Missing Fields', 'Please enter both Title and Message.');
      return;
    }
    if (audience !== 'all' && selectedUserIds.length === 0) {
      showToast('error', 'Select Recipients', 'Please select at least one user.');
      return;
    }
    setSending(true);
    setLastSendResult(null);
    try {
      const res = await api.broadcastNotificationAdmin({
        audience,
        recipientIds: audience === 'all' ? undefined : selectedUserIds,
        title: title.trim(),
        message: message.trim(),
        type: notifType,
        imageUrl: imageUrl.trim() || undefined,
        actionUrl: actionUrl.trim() || undefined,
        sendPush,
      });
      if (res?.success && res.data) {
        setLastSendResult(res.data);
        showToast(
          'success',
          'Notification Sent',
          `Saved for ${res.data.inAppSent} user(s). ${res.data.push?.message || ''}`
        );
        setTitle('');
        setMessage('');
        setImageUrl('');
        setActionUrl('');
        if (audience !== 'all') setSelectedUserIds([]);
        await loadAllData(true);
      } else {
        showToast('error', 'Send Failed', res?.error || 'Could not send notification.');
      }
    } catch (err: any) {
      showToast('error', 'Send Error', err?.message || 'Failed to send notification.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleRead = async (notif: any) => {
    try {
      const res = notif.isRead
        ? await api.markNotificationUnread(notif.id)
        : await api.markNotificationRead(notif.id);
      if (res?.success) {
        setAllNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: !notif.isRead } : n))
        );
        loadAllData(true);
      } else {
        showToast('error', 'Update Failed', res?.message || 'Could not update status.');
      }
    } catch {
      showToast('error', 'Update Failed', 'Could not update read status.');
    }
  };

  const handleDeleteNotif = async (notif: any) => {
    try {
      const targetUserId = notif.ownerId || notif.userId;
      const res = await api.deleteNotification(targetUserId, notif.id);
      if (res?.success) {
        setAllNotifications((prev) => prev.filter((n) => n.id !== notif.id));
        showToast('success', 'Deleted', 'Notification removed from history.');
        loadAllData(true);
      }
    } catch {
      showToast('error', 'Delete Failed', 'Could not delete notification.');
    }
  };

  const handleEnableBrowserPush = async () => {
    setEnablingPush(true);
    try {
      const result = await requestAndGetFcmWebToken();
      setBrowserPermission(getBrowserNotificationPermission());
      if (!result.ok || !result.token) {
        showToast('error', 'Web Push Setup Needed', result.error || 'Could not enable browser push.');
        return;
      }
      const reg = await api.registerPushToken({
        token: result.token,
        platform: 'web',
        deviceLabel: typeof navigator !== 'undefined' ? navigator.platform || 'Web Browser' : 'Web Browser',
      });
      if (reg?.success) {
        showToast('success', 'Push Enabled', 'This browser is now registered for real FCM notifications.');
        await loadAllData(true);
      } else {
        showToast('error', 'Registration Failed', reg?.error || 'Could not save device token.');
      }
    } finally {
      setEnablingPush(false);
    }
  };

  const handleRemoveToken = async (id: string) => {
    const res = await api.unregisterPushToken(id);
    if (res?.success) {
      showToast('success', 'Device Removed', 'Push token unregistered.');
      loadAllData(true);
    }
  };

  const handleSendTestPush = async () => {
    setTestingPush(true);
    try {
      const res = await api.sendTestPush({
        title: 'MastiBase Test Push',
        message: 'If you see this notification, real FCM push delivery is working!',
      });
      if (res?.success) {
        showToast('success', 'Test Push Sent', res?.data?.message || 'Sent to your device.');
      } else {
        showToast('error', 'Test Push Status', res?.data?.message || res?.error || 'Not sent.');
      }
    } finally {
      setTestingPush(false);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(
      () => showToast('success', 'Copied', `${label} copied to clipboard.`),
      () => showToast('error', 'Copy Failed', 'Please select and copy manually.')
    );
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-mastibase-host';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-indigo-950/70 via-slate-900 to-slate-900 border border-indigo-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-slate-950 border border-indigo-500/30 flex items-center justify-center p-1 shrink-0 overflow-hidden">
            <img
              src="/notification-icon.png"
              alt="MastiBase Notification Icon"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white">
              Notification Management Hub
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              {isAdmin
                ? 'Send announcements to all or individual users, upload PNG/JPG banners, track history, and manage FCM Web & Android push.'
                : 'Enable browser push notifications and manage your registered devices.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadAllData(false)}
          disabled={loadingData}
          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-2 self-start sm:self-auto cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setTab('send')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                tab === 'send'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Notification</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                tab === 'history'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>History & Stats ({stats?.total ?? allNotifications.length})</span>
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setTab('push')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
            tab === 'push'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Push & Android FCM</span>
        </button>
      </div>

      {/* TAB 1: SEND NOTIFICATION (Admin only) */}
      {tab === 'send' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSendNotification}
            className="lg:col-span-2 p-5 sm:p-6 rounded-3xl bg-slate-900 border border-slate-800 space-y-5"
          >
            {/* Audience selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Recipients
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { id: 'all', label: `All Users (${users.length})`, icon: Users },
                  { id: 'individual', label: 'Individual User', icon: UserIcon },
                  { id: 'multiple', label: 'Selected Users', icon: CheckCheck },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = audience === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setAudience(opt.id as any);
                        if (opt.id === 'individual' && selectedUserIds.length > 1) {
                          setSelectedUserIds([selectedUserIds[0]]);
                        }
                      }}
                      className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                        active
                          ? 'bg-indigo-600/20 border-indigo-500 text-indigo-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* User picker when individual/multiple */}
            {audience !== 'all' && (
              <div className="space-y-2.5 p-4 rounded-2xl bg-slate-950 border border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-300">
                    Selected: <strong className="text-indigo-400">{selectedUserIds.length}</strong> user(s)
                  </span>
                  {selectedUserIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedUserIds([])}
                      className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                    >
                      Clear selection
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search user by name, email, username or ID..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {filteredUsers.length === 0 ? (
                    <div className="text-xs text-slate-500 text-center py-4">No users found.</div>
                  ) : (
                    filteredUsers.map((u) => {
                      const selected = selectedUserIds.includes(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => handleToggleRecipient(u.id)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                            selected
                              ? 'bg-indigo-600/20 border-indigo-500/60 text-white'
                              : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{u.name || 'Masti User'}</div>
                            <div className="text-[10px] text-slate-400 font-mono truncate">
                              {u.email || u.id}
                            </div>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              selected
                                ? 'bg-indigo-600 border-indigo-500 text-white'
                                : 'border-slate-700 bg-slate-950'
                            }`}
                          >
                            {selected && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Type & Optional Action Link */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300">Notification Type</label>
                <select
                  value={notifType}
                  onChange={(e) => setNotifType(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  {NOTIF_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300">Action Link (Optional)</label>
                <input
                  type="text"
                  value={actionUrl}
                  onChange={(e) => setActionUrl(e.target.value)}
                  placeholder="/live or https://..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Title */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-300">Title *</label>
                <span className="text-[10px] text-slate-500 font-mono">{title.length}/120</span>
              </div>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. New Creator Challenge is Live!"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                required
              />
            </div>

            {/* Message */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-300">Message *</label>
                <span className="text-[10px] text-slate-500 font-mono">{message.length}/1000</span>
              </div>
              <textarea
                rows={4}
                maxLength={1000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write the notification message users will receive..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-y"
                required
              />
            </div>

            {/* PNG / JPG Image Upload */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-300">
                Banner Image (PNG / JPG, Max 5 MB)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,.png,.jpg,.jpeg"
                className="hidden"
                onChange={(e) => handleImageUpload(e.target.files?.[0])}
              />
              {imageUrl ? (
                <div className="relative rounded-2xl overflow-hidden border border-slate-700 bg-slate-950">
                  <img
                    src={imageUrl}
                    alt="Notification banner preview"
                    className="w-full max-h-48 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-slate-950/85 hover:bg-rose-600 text-white border border-slate-700 cursor-pointer"
                    title="Remove image"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingImage}
                  className="w-full p-5 rounded-2xl border-2 border-dashed border-slate-700 hover:border-indigo-500 bg-slate-950/60 text-slate-400 hover:text-indigo-300 flex flex-col items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                >
                  <ImagePlus className="w-6 h-6" />
                  <span className="text-xs font-semibold">
                    {uploadingImage ? 'Uploading image...' : 'Click to upload PNG or JPG image'}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Stored securely in MastiBase media storage
                  </span>
                </button>
              )}
            </div>

            {/* Push toggle */}
            <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={sendPush}
                onChange={(e) => setSendPush(e.target.checked)}
                className="mt-0.5 rounded border-slate-600 text-indigo-600 focus:ring-indigo-500"
              />
              <div className="text-xs">
                <div className="font-bold text-white flex flex-wrap items-center gap-2">
                  <span>Also send FCM Push Notification (Web & Android)</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      pushConfig?.serverPushConfigured
                        ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
                        : 'text-amber-300 bg-amber-500/15 border-amber-500/30'
                    }`}
                  >
                    {pushConfig?.serverPushConfigured ? 'FCM Ready' : 'Credentials Pending'}
                  </span>
                </div>
                <p className="text-slate-400 mt-0.5 leading-relaxed">
                  {pushConfig?.serverPushConfigured
                    ? 'Dispatches real push alerts via Firebase Cloud Messaging HTTP v1 to registered Web & Android tokens.'
                    : 'In-app notifications will always be saved. Real background push will activate once Firebase Server Credentials are added in Secrets.'}
                </p>
              </div>
            </label>

            {/* Submit */}
            <button
              type="submit"
              disabled={sending || uploadingImage}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white text-sm font-bold shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>
                {sending
                  ? 'Sending...'
                  : audience === 'all'
                  ? `Send to All Users (${users.length})`
                  : `Send to ${selectedUserIds.length || 0} Selected User(s)`}
              </span>
            </button>

            {lastSendResult && (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5 text-xs">
                <div className="font-bold text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Saved to {lastSendResult.inAppSent} user inbox(es) — Campaign ID:{' '}
                    <span className="font-mono">{lastSendResult.campaign?.id}</span>
                  </span>
                </div>
                <p className="text-slate-300">
                  Push Status:{' '}
                  <strong className="uppercase">{lastSendResult.push?.status}</strong> —{' '}
                  {lastSendResult.push?.message}
                </p>
              </div>
            )}
          </form>

          {/* Live Preview Card */}
          <div className="space-y-4">
            <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Live Preview
              </div>
              <div className="p-4 rounded-2xl bg-slate-950 border border-indigo-500/30 space-y-3 shadow-xl">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                    <img
                      src="/notification-icon.png"
                      alt="Masti Video"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white break-words">
                      {title.trim() || 'Notification Title Preview'}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-relaxed break-words">
                      {message.trim() || 'Your notification message will appear here for Masti Video users.'}
                    </p>
                  </div>
                </div>
                {imageUrl && (
                  <img
                    src={imageUrl}
                    alt="Preview"
                    className="w-full h-36 object-cover rounded-xl border border-slate-800"
                  />
                )}
                <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono">
                  <span>{user?.name || 'MastiBase Admin'}</span>
                  <span>Just now</span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-1.5 text-[11px] text-slate-400">
                <div className="font-bold text-slate-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Automatic Triggers Active</span>
                </div>
                <ul className="space-y-1 text-slate-400 list-disc pl-4">
                  <li>Like, Comment, Follow, Share & Save</li>
                  <li>Story Posted, Story Like, Reaction & Reply</li>
                  <li>Creator Go-Live Alerts (`/social/live/start`)</li>
                  <li>Chat, Calls, Monetization & Challenges</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HISTORY & STATS (Admin only) */}
      {tab === 'history' && isAdmin && (
        <div className="space-y-5">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Total Saved', value: stats?.total ?? allNotifications.length, cls: 'text-white' },
              { label: 'Unread', value: stats?.unreadCount ?? 0, cls: 'text-amber-400' },
              { label: 'Read', value: stats?.readCount ?? 0, cls: 'text-emerald-400' },
              { label: 'Campaigns', value: stats?.campaignsCount ?? campaigns.length, cls: 'text-indigo-400' },
              { label: 'Web Tokens', value: stats?.pushTokensByPlatform?.web ?? 0, cls: 'text-cyan-400' },
              { label: 'Android Tokens', value: stats?.pushTokensByPlatform?.android ?? 0, cls: 'text-pink-400' },
            ].map((card) => (
              <div
                key={card.label}
                className="p-4 rounded-2xl bg-slate-900 border border-slate-800"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {card.label}
                </div>
                <div className={`text-2xl font-black mt-1 ${card.cls}`}>{card.value}</div>
              </div>
            ))}
          </div>

          {/* Sub-view toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center rounded-xl bg-slate-900 border border-slate-800 p-1">
              <button
                type="button"
                onClick={() => setHistorySubView('notifications')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  historySubView === 'notifications'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All Notifications ({filteredHistory.length})
              </button>
              <button
                type="button"
                onClick={() => setHistorySubView('campaigns')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  historySubView === 'campaigns'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Sent Campaigns ({campaigns.length})
              </button>
            </div>

            {historySubView === 'notifications' && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search history..."
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <select
                  value={historyTypeFilter}
                  onChange={(e) => setHistoryTypeFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none"
                >
                  <option value="all">All Types</option>
                  <option value="admin">Admin</option>
                  <option value="like">Like</option>
                  <option value="comment">Comment</option>
                  <option value="follow">Follow</option>
                  <option value="story">Story</option>
                  <option value="live">Live</option>
                  <option value="chat">Chat</option>
                  <option value="monetization">Monetization</option>
                  <option value="system">System</option>
                </select>
                <select
                  value={historyReadFilter}
                  onChange={(e) => setHistoryReadFilter(e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none"
                >
                  <option value="all">All Status</option>
                  <option value="unread">Unread</option>
                  <option value="read">Read</option>
                </select>
              </div>
            )}
          </div>

          {/* All Notifications list */}
          {historySubView === 'notifications' && (
            <div className="space-y-2.5">
              {filteredHistory.length === 0 ? (
                <div className="p-10 rounded-3xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-500">
                  No notifications match the current filters.
                </div>
              ) : (
                filteredHistory.slice(0, 150).map((n) => {
                  const badge = getTypeBadge(n.type);
                  const Icon = badge.icon;
                  const banner = n.imageUrl || n.mediaThumbnail;
                  return (
                    <div
                      key={n.id}
                      className={`p-4 rounded-2xl border flex items-start gap-3.5 ${
                        n.isRead
                          ? 'bg-slate-900/70 border-slate-800'
                          : 'bg-indigo-950/25 border-indigo-500/40'
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${badge.cls}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-bold text-white truncate">{n.title}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            {!n.isRead && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                Unread
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-500 font-mono shrink-0">
                            {formatDateTime(n.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">{n.message}</p>
                        {banner && (
                          <img
                            src={banner}
                            alt="Notification banner"
                            className="mt-2 max-h-36 rounded-xl border border-slate-800 object-cover"
                          />
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                          <div className="text-[10px] font-mono text-slate-400 flex flex-wrap items-center gap-3">
                            <span>By: {n.actorName || n.actorId}</span>
                            <span className="text-emerald-400">
                              To: {n.recipientName || n.ownerId || n.userId}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleToggleRead(n)}
                              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
                            >
                              {n.isRead ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                              <span>{n.isRead ? 'Mark Unread' : 'Mark Read'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteNotif(n)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Campaigns history list */}
          {historySubView === 'campaigns' && (
            <div className="space-y-3">
              {campaigns.length === 0 ? (
                <div className="p-10 rounded-3xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-500">
                  No admin broadcast campaigns sent yet.
                </div>
              ) : (
                campaigns.map((c) => {
                  const pStyle = PUSH_STATUS_LABEL[c.pushStatus] || PUSH_STATUS_LABEL.skipped;
                  return (
                    <div
                      key={c.id}
                      className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row gap-4 justify-between"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{c.title}</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${pStyle.cls}`}>
                            {pStyle.text}
                          </span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                            {c.audience === 'all' ? 'All Users' : `${c.recipientCount} User(s)`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">{c.message}</p>
                        {c.pushMessage && (
                          <p className="text-[11px] text-slate-500">{c.pushMessage}</p>
                        )}
                        <div className="text-[10px] text-slate-500 font-mono flex flex-wrap items-center gap-3 pt-1">
                          <span>ID: {c.id}</span>
                          <span>In-App: {c.recipientCount}</span>
                          <span>Push Sent: {c.pushSentCount || 0}</span>
                          <span>{formatDateTime(c.createdAt)}</span>
                        </div>
                      </div>
                      {c.imageUrl && (
                        <img
                          src={c.imageUrl}
                          alt="Campaign banner"
                          className="w-full sm:w-32 h-24 object-cover rounded-xl border border-slate-800 shrink-0"
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PUSH NOTIFICATIONS & ANDROID FCM INTEGRATION */}
      {tab === 'push' && (
        <div className="space-y-5">
          {/* Honest Firebase Configuration Status */}
          <div className="p-5 sm:p-6 rounded-3xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-400" />
                <span>Firebase Cloud Messaging (FCM) Configuration Status</span>
              </h3>
              {pushConfig?.projectId && (
                <span className="text-[11px] font-mono text-slate-400">
                  Project: <strong className="text-white">{pushConfig.projectId}</strong>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-cyan-400" />
                    <span>Web Push (VAPID Key)</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Env var: <code className="text-indigo-300">VITE_FIREBASE_VAPID_KEY</code>
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                    pushConfig?.webPushConfigured || isWebPushEnvConfigured()
                      ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
                      : 'text-amber-300 bg-amber-500/15 border-amber-500/30'
                  }`}
                >
                  {pushConfig?.webPushConfigured || isWebPushEnvConfigured() ? 'Configured' : 'Missing'}
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-emerald-400" />
                    <span>Server FCM HTTP v1 Credentials</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Env var: <code className="text-indigo-300">FIREBASE_SERVICE_ACCOUNT_JSON</code>
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                    pushConfig?.serverPushConfigured
                      ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
                      : 'text-amber-300 bg-amber-500/15 border-amber-500/30'
                  }`}
                >
                  {pushConfig?.serverPushConfigured ? 'Configured' : 'Missing'}
                </span>
              </div>
            </div>

            {Array.isArray(pushConfig?.missingEnvKeys) && pushConfig.missingEnvKeys.length > 0 && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <div className="space-y-1">
                  <div className="font-bold">Missing Firebase Secrets (Add in Settings → Secrets):</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-amber-100/90 font-mono text-[11px]">
                    {pushConfig.missingEnvKeys.map((k: string) => (
                      <li key={k}>{k}</li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-amber-200/80 pt-1">
                    No fake keys or mock tokens are used. Once these are added, live Web & Android push delivery turns on automatically.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Browser Web Push Registration */}
          <div className="p-5 sm:p-6 rounded-3xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">This Browser — Web Push Notifications</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Browser permission: <strong className="text-slate-200 uppercase">{browserPermission}</strong>
                  {tokenStatsByPlatform && (
                    <span className="ml-3 font-mono text-[11px] text-indigo-300">
                      (Total active: {tokenStatsByPlatform.web || 0} Web · {tokenStatsByPlatform.android || 0} Android · {tokenStatsByPlatform.ios || 0} iOS)
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleEnableBrowserPush}
                  disabled={enablingPush}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>{enablingPush ? 'Registering...' : 'Enable Browser Push'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSendTestPush}
                  disabled={testingPush || myTokens.length === 0}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{testingPush ? 'Sending...' : 'Send Test Push'}</span>
                </button>
              </div>
            </div>

            {myTokens.length === 0 ? (
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
                No push devices registered on your account yet. Click &ldquo;Enable Browser Push&rdquo; above or register an Android FCM token from the APK.
              </div>
            ) : (
              <div className="space-y-2">
                {myTokens.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white uppercase flex items-center gap-2">
                        <span>{t.platform}</span>
                        {t.deviceLabel && (
                          <span className="text-slate-400 font-normal normal-case">{t.deviceLabel}</span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">
                        {t.tokenPreview} · Updated {formatDateTime(t.updatedAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveToken(t.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      title="Unregister device"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Android APK Native FCM Integration Guide */}
          <div className="p-5 sm:p-6 rounded-3xl bg-slate-900 border border-slate-800 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                <span>Android APK Native FCM Integration Guide</span>
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Connect your Masti Video Android APK directly to this MastiBase backend using real Firebase Cloud Messaging tokens.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
              <div className="font-bold text-slate-200">Backend Token Registration Endpoints</div>
              <div className="font-mono text-[11px] text-cyan-300 break-all">
                POST {origin}/api/v1/social/push/register
              </div>
              <div className="font-mono text-[11px] text-slate-400 break-all">
                POST {origin}/api/v1/social/push/unregister
              </div>
              <pre className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-300 overflow-x-auto">
{`Authorization: Bearer <USER_JWT_OR_FIREBASE_ID_TOKEN>
Content-Type: application/json

{
  "token": "<REAL_FCM_DEVICE_TOKEN>",
  "platform": "android",
  "deviceLabel": "Pixel / Samsung Model"
}`}
              </pre>
            </div>

            {[
              { label: 'build.gradle.kts', code: ANDROID_GRADLE_SNIPPET },
              { label: 'AndroidManifest.xml', code: ANDROID_MANIFEST_SNIPPET },
              { label: 'MastiFirebaseMessagingService.kt', code: ANDROID_KOTLIN_SNIPPET },
            ].map((block) => (
              <div key={block.label} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-300 font-mono">{block.label}</span>
                  <button
                    type="button"
                    onClick={() => copyText(block.code, block.label)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </button>
                </div>
                <pre className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300 overflow-x-auto leading-relaxed">
                  {block.code}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
