import { describe, it, expect } from 'vitest';
import { db, runInDatabaseContext } from '../db';
import { getPushConfigStatus, dispatchFcmPush } from './fcmPush';

function ensureTestUser(input: Parameters<typeof db.ensureAppUser>[0]) {
  const user = db.ensureAppUser(input);
  if (!user) {
    throw new Error(`Could not ensure test user ${input.userId ?? input.email ?? '(unknown)'}`);
  }
  return user;
}

describe('MastiBase Notification Management & Push System', () => {
  it('broadcasts to all users and individual users, tracks campaigns, and toggles read/unread', () => {
    runInDatabaseContext(() => {
      const admin = ensureTestUser({
        userId: 'usr_admin_test',
        email: 'admin@example.com',
        userName: 'Admin Tester',
      });
      const userA = ensureTestUser({
        userId: 'usr_alice_test',
        email: 'alice@example.com',
        userName: 'Alice',
      });
      const userB = ensureTestUser({
        userId: 'usr_bob_test',
        email: 'bob@example.com',
        userName: 'Bob',
      });

      const allRes = db.broadcastNotification({
        audience: 'all',
        title: 'Platform Update',
        message: 'New features are live!',
        type: 'admin',
        imageUrl: '/uploads/banner.png',
        senderId: admin.id,
        senderName: admin.name,
        pushRequested: true,
      });
      expect(allRes.recipientIds.length).toBeGreaterThanOrEqual(3);
      expect(allRes.campaign.imageUrl).toBe('/uploads/banner.png');

      const singleRes = db.broadcastNotification({
        audience: 'individual',
        recipientIds: [userA.id],
        title: 'Personal Offer',
        message: 'Special bonus for you!',
        type: 'admin',
        senderId: admin.id,
        senderName: admin.name,
        pushRequested: false,
      });
      expect(singleRes.recipientIds).toEqual([userA.id]);

      const aliceNotifs = db.getUserNotifications(userA.id);
      expect(aliceNotifs.length).toBeGreaterThanOrEqual(2);
      const targetNotif = aliceNotifs[0];
      if (!targetNotif) throw new Error('Expected Alice to receive a notification');
      expect(targetNotif.isRead).toBe(false);

      expect(db.markNotificationRead(targetNotif.id, userA.id)).toBe(true);
      expect(db.getUserNotifications(userA.id).find((n) => n.id === targetNotif.id)?.isRead).toBe(true);

      expect(db.markNotificationUnread(targetNotif.id, userA.id)).toBe(true);
      expect(db.getUserNotifications(userA.id).find((n) => n.id === targetNotif.id)?.isRead).toBe(false);

      const bobNotifs = db.getUserNotifications(userB.id);
      expect(bobNotifs.some((n) => n.title === 'Personal Offer')).toBe(false);

      const campaigns = db.getNotificationCampaigns();
      expect(campaigns.length).toBe(2);
      const stats = db.getNotificationStats();
      expect(stats.campaignsCount).toBe(2);
      expect(stats.unreadCount).toBeGreaterThanOrEqual(2);
    });
  });

  it('triggers automatic story notifications (post, like, reaction, reply) and live follower alerts', () => {
    runInDatabaseContext(() => {
      const creator = ensureTestUser({
        userId: 'usr_creator_1',
        email: 'creator@example.com',
        userName: 'Creator One',
      });
      const follower = ensureTestUser({
        userId: 'usr_follower_1',
        email: 'follower@example.com',
        userName: 'Follower One',
      });

      db.toggleFollow(follower.id, creator.id, follower.name, creator.name);

      const story = db.createStory({
        userId: creator.id,
        userName: creator.name,
        mediaUrl: '/uploads/story.jpg',
        mediaType: 'image',
        caption: 'Behind the scenes',
      });
      expect(db.getUserNotifications(follower.id).some((n) => n.type === 'story' && n.title === 'New Story Posted!')).toBe(true);

      db.toggleStoryLike(story.id, follower.id);
      expect(db.getUserNotifications(creator.id).some((n) => n.type === 'story' && n.title === 'Story Liked!')).toBe(true);

      db.reactToStory(story.id, follower.id, '🔥', follower.name);
      expect(db.getUserNotifications(creator.id).some((n) => n.type === 'story' && n.title === 'New Story Reaction!')).toBe(true);

      db.replyToStory(story.id, follower.id, 'Awesome shot!', follower.name);
      expect(db.getUserNotifications(creator.id).some((n) => n.type === 'story' && n.title === 'New Story Reply!')).toBe(true);

      const live = db.startLiveSession({
        hostId: creator.id,
        hostName: creator.name,
        title: 'Q&A Live Session',
        videoId: 'vid_live_1',
      });
      expect(live.notifiedFollowers).toContain(follower.id);
      expect(db.getActiveLiveSessions().length).toBe(1);
      expect(db.getUserNotifications(follower.id).some((n) => n.type === 'live')).toBe(true);

      const ended = db.endLiveSession(live.session.id, creator.id);
      expect(ended?.isLive).toBe(false);
      expect(db.getActiveLiveSessions().length).toBe(0);
    });
  });

  it('registers/unregisters push tokens and reports unconfigured FCM honestly without fake credentials', async () => {
    const prevJson = process.env['FIREBASE_SERVICE_ACCOUNT_JSON'];
    const prevKey = process.env['FIREBASE_PRIVATE_KEY'];
    delete process.env['FIREBASE_SERVICE_ACCOUNT_JSON'];
    delete process.env['FIREBASE_PRIVATE_KEY'];

    try {
      const cfg = getPushConfigStatus();
      expect(cfg.serverPushConfigured).toBe(false);

      await runInDatabaseContext(async () => {
        const user = ensureTestUser({
          userId: 'usr_push_1',
          email: 'push@example.com',
          userName: 'Push User',
        });
        const tok = db.registerPushToken({
          userId: user.id,
          token: 'real_token_format_example_1234567890_abcdef',
          platform: 'android',
          deviceLabel: 'Test Phone',
        });
        expect(db.getUserPushTokens(user.id).length).toBe(1);

        const pushRes = await dispatchFcmPush(db.getUserPushTokens(user.id), {
          title: 'Hello',
          body: 'Test message',
        });
        expect(pushRes.configured).toBe(false);
        expect(pushRes.status).toBe('not_configured');
        expect(pushRes.sent).toBe(0);

        expect(db.unregisterPushToken(tok.id, user.id)).toBe(true);
        expect(db.getUserPushTokens(user.id).length).toBe(0);
      });
    } finally {
      if (prevJson !== undefined) process.env['FIREBASE_SERVICE_ACCOUNT_JSON'] = prevJson;
      if (prevKey !== undefined) process.env['FIREBASE_PRIVATE_KEY'] = prevKey;
    }
  });
});
