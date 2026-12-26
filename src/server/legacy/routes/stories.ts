// @ts-nocheck
import { Router, Response } from '../shims/express';
import multer from '../shims/multer';
import path from 'pathe';
import fs from '../shims/fs';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db';
import {
  AuthenticatedRequest,
  authenticate,
  optionalAuth,
  getTrustedBaseUrl,
  normalizeMediaBaseUrl,
} from '../middleware/auth';
import { validateSafeAssetUrl, validateRemoteMediaUrl } from '../services/urlSafety';
import {
  MAX_UPLOAD_FILE_BYTES,
  sanitizeUploadFilename,
  validateUploadFile,
} from '../services/uploadSafety';
import { STORY_RING_GRADIENT } from '@/legacy-app/types';

const router = Router();
const UPLOADS_DIR = path.resolve('/tmp', 'mastibase-uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const safeName = sanitizeUploadFilename(file.originalname || 'story.jpg', 'story');
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_FILE_BYTES },
  fileFilter: (_req, file, cb) => {
    const check = validateUploadFile(file);
    if (!check.ok) return cb(new Error(check.error || 'Unsupported story media file type'));
    cb(null, true);
  },
});

const getBaseUrl = (req: AuthenticatedRequest): string => {
  return getTrustedBaseUrl(req) || '';
};

const normalizeStoryUrls = (story: any, baseUrl: string) => {
  if (!story) return story;
  return {
    ...story,
    mediaUrl: story.mediaUrl ? normalizeMediaBaseUrl(story.mediaUrl, baseUrl) : '',
    thumbnailUrl: story.thumbnailUrl ? normalizeMediaBaseUrl(story.thumbnailUrl, baseUrl) : undefined,
    ringColors: Array.isArray(story.ringColors) && story.ringColors.length > 0 ? story.ringColors : [...STORY_RING_GRADIENT],
  };
};

const normalizeGroupUrls = (group: any, baseUrl: string) => ({
  ...group,
  ringColors: Array.isArray(group.ringColors) && group.ringColors.length > 0 ? group.ringColors : [...STORY_RING_GRADIENT],
  stories: Array.isArray(group.stories) ? group.stories.map((s: any) => normalizeStoryUrls(s, baseUrl)) : [],
});

const resolveViewerId = (req: AuthenticatedRequest): string | undefined => {
  if (req.user?.id) return req.user.id;
  const q = typeof req.query?.viewerId === 'string' ? req.query.viewerId.trim() : '';
  const h = typeof req.headers?.['x-user-id'] === 'string' ? req.headers['x-user-id'].trim() : '';
  return q || h || undefined;
};

const acceptStoryUpload = (req: any, res: any, next: any) => {
  const ct = String(req.headers?.['content-type'] || '').toLowerCase();
  if (!ct.includes('multipart/form-data')) return next();
  return upload.any()(req, res, (err: any) => {
    if (err) {
      return res.status(400).json({
        success: false,
        error: err?.message || 'Story media upload failed',
      });
    }
    return next();
  });
};

// GET /api/v1/stories (or /feed) - Grouped active stories with Instagram-style pink-orange DP ring metadata
router.get(['/', '/feed', '/active'], optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const baseUrl = getBaseUrl(req);
    const viewerId = resolveViewerId(req);
    const groups = db.getStoryGroups(viewerId).map((g: any) => normalizeGroupUrls(g, baseUrl));
    const stories = db.getActiveStories(viewerId).map((s: any) => normalizeStoryUrls(s, baseUrl));

    return res.status(200).json({
      success: true,
      totalUsers: groups.length,
      totalStories: stories.length,
      ringStyle: {
        type: 'instagram-gradient',
        colorName: 'pink-orange',
        colors: [...STORY_RING_GRADIENT],
        cssGradient: 'linear-gradient(45deg, #ec4899, #f43f5e, #f97316, #fb923c)',
      },
      data: groups,
      groups,
      stories,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch stories' });
  }
});

// GET /api/v1/stories/user/:identifier - Active stories for a single user
router.get('/user/:identifier', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const baseUrl = getBaseUrl(req);
    const viewerId = resolveViewerId(req);
    const identifier = String(req.params.identifier || '').trim();
    if (!identifier) {
      return res.status(400).json({ success: false, error: 'User identifier is required' });
    }
    const result = db.getUserStories(identifier, viewerId);
    return res.status(200).json({
      success: true,
      hasActiveStory: result.hasActiveStory,
      hasUnviewed: result.hasUnviewed,
      ringColor: result.hasUnviewed ? 'pink-orange' : 'viewed',
      ringColors: [...STORY_RING_GRADIENT],
      totalStories: result.stories.length,
      user: result.user,
      stories: result.stories.map((s: any) => normalizeStoryUrls(s, baseUrl)),
      data: result.stories.map((s: any) => normalizeStoryUrls(s, baseUrl)),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch user stories' });
  }
});

// GET /api/v1/stories/:storyId - Single active story
router.get('/:storyId', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const baseUrl = getBaseUrl(req);
    const viewerId = resolveViewerId(req);
    const story = db.getStoryById(String(req.params.storyId || ''), viewerId);
    if (!story) {
      return res.status(404).json({ success: false, error: 'Story not found or expired' });
    }
    const normalized = normalizeStoryUrls(story, baseUrl);
    return res.status(200).json({
      success: true,
      data: normalized,
      story: normalized,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch story' });
  }
});

// POST /api/v1/stories (or /upload) - Save a new story on MastiBase (multipart file OR JSON mediaUrl)
router.post(['/', '/upload', '/create'], authenticate, acceptStoryUpload, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const body = req.body || {};
    const baseUrl = getBaseUrl(req);

    // Optional target user override ONLY for admin / API key owner delegating on behalf of a Masti Video user
    let ownerUser = actor;
    const requestedOwner = String(body.userId || body.email || body.userEmail || '').trim();
    if (requestedOwner && actor.role === 'admin' && requestedOwner !== actor.id) {
      const found = db.findUserByIdentifier(requestedOwner) || db.findUserByEmail(requestedOwner);
      if (found) {
        ownerUser = found;
      } else if (body.userEmail || body.userName) {
        ownerUser = db.ensureAppUser({
          userId: body.userId,
          email: body.userEmail || body.email,
          name: body.userName,
          avatarUrl: body.userAvatar || body.avatarUrl,
        }) || actor;
      }
    }

    const uploadedFiles: any[] = Array.isArray((req as any).files)
      ? (req as any).files
      : (req as any).file
        ? [(req as any).file]
        : [];
    const uploadedFile = uploadedFiles[0];

    let mediaUrl = '';
    let storedName: string | undefined;
    let mediaType: 'image' | 'video' = String(body.mediaType || '').toLowerCase() === 'video' ? 'video' : 'image';
    let thumbnailUrl: string | undefined = typeof body.thumbnailUrl === 'string' && body.thumbnailUrl.trim() ? body.thumbnailUrl.trim() : undefined;

    if (uploadedFile) {
      const mime = String(uploadedFile.mimetype || '').toLowerCase();
      const origExt = String(uploadedFile.filename || uploadedFile.originalname || '').toLowerCase();
      if (mime.startsWith('video/') || /\.(mp4|mov|webm|m4v|3gp|mkv)$/.test(origExt)) {
        mediaType = 'video';
      } else if (mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/.test(origExt)) {
        mediaType = 'image';
      } else {
        return res.status(400).json({ success: false, error: 'Story must be an image or video file' });
      }
      storedName = uploadedFile.filename;
      mediaUrl = `/uploads/${encodeURIComponent(storedName)}`;
    } else if (typeof body.mediaUrl === 'string' && body.mediaUrl.trim()) {
      const rawUrl = body.mediaUrl.trim();
      if (rawUrl.startsWith('/uploads/')) {
        mediaUrl = rawUrl;
        storedName = decodeURIComponent(rawUrl.replace(/^\/uploads\//, '').split('?')[0]);
      } else if (rawUrl.startsWith('data:image/') || rawUrl.startsWith('data:video/')) {
        if (rawUrl.length > 10 * 1024 * 1024) {
          return res.status(413).json({ success: false, error: 'Data URL story media is too large' });
        }
        mediaUrl = rawUrl;
        if (rawUrl.startsWith('data:video/')) mediaType = 'video';
      } else {
        const assetCheck = validateSafeAssetUrl(rawUrl);
        if (!assetCheck.ok) {
          const remoteCheck = await validateRemoteMediaUrl(rawUrl);
          if (!remoteCheck.ok) {
            return res.status(400).json({ success: false, error: remoteCheck.error || 'Invalid story media URL' });
          }
          mediaUrl = remoteCheck.url;
          if (!body.mediaType && remoteCheck.mimeType?.startsWith('video/')) mediaType = 'video';
        } else {
          mediaUrl = rawUrl;
        }
      }
      if (!body.mediaType && /\.(mp4|mov|webm|m4v|3gp|mkv)(\?|#|$)/i.test(mediaUrl)) {
        mediaType = 'video';
      }
    } else {
      return res.status(400).json({
        success: false,
        error: 'Story media is required (send multipart "file" or JSON "mediaUrl").',
      });
    }

    if (thumbnailUrl && !thumbnailUrl.startsWith('/uploads/')) {
      const thumbCheck = validateSafeAssetUrl(thumbnailUrl);
      if (!thumbCheck.ok) thumbnailUrl = undefined;
    }

    const durationRaw = Number(body.durationSec ?? body.duration ?? (mediaType === 'video' ? 15 : 5));
    const durationSec = Number.isFinite(durationRaw) ? Math.max(2, Math.min(60, Math.round(durationRaw))) : (mediaType === 'video' ? 15 : 5);
    const expiresRaw = Number(body.expiresInHours ?? 24);
    const expiresInHours = Number.isFinite(expiresRaw) ? Math.max(1, Math.min(168, expiresRaw)) : 24;

    const story = db.createStory({
      userId: ownerUser.id,
      userName: String(body.userName || ownerUser.name || 'Masti Creator').trim().slice(0, 80),
      userUsername: ownerUser.username || (ownerUser.email ? ownerUser.email.split('@')[0] : undefined),
      userEmail: ownerUser.email,
      userAvatar: String(body.userAvatar || body.avatarUrl || (ownerUser as any).avatarUrl || '').trim(),
      isVerified: Boolean(ownerUser.isVerified),
      mediaUrl,
      thumbnailUrl,
      storedName,
      mediaType,
      caption: typeof body.caption === 'string' ? body.caption.trim().slice(0, 300) : '',
      textOverlay: typeof body.textOverlay === 'string' ? body.textOverlay.trim().slice(0, 120) : '',
      backgroundColor: typeof body.backgroundColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(body.backgroundColor.trim())
        ? body.backgroundColor.trim()
        : undefined,
      durationSec,
      expiresInHours,
    });

    const normalized = normalizeStoryUrls(story, baseUrl);
    return res.status(201).json({
      success: true,
      message: 'Story saved on MastiBase successfully!',
      hasActiveStory: true,
      ringColors: [...STORY_RING_GRADIENT],
      data: normalized,
      story: normalized,
    });
  } catch (err: any) {
    return res.status(Number(err?.statusCode) || 400).json({
      success: false,
      error: err?.message || 'Failed to save story',
    });
  }
});

// POST /api/v1/stories/:storyId/view - Record a view on a story
router.post('/:storyId/view', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const viewerId = req.user?.id || String(body.viewerId || body.userId || req.headers['x-user-id'] || '').trim();
    if (!viewerId) {
      return res.status(400).json({ success: false, error: 'viewerId is required' });
    }
    const viewerName = req.user?.name || (typeof body.viewerName === 'string' ? body.viewerName.trim() : undefined);
    const viewerAvatar = (req.user as any)?.avatarUrl || (typeof body.viewerAvatar === 'string' ? body.viewerAvatar.trim() : undefined);
    const result = db.markStoryViewed(String(req.params.storyId || ''), viewerId, viewerName, viewerAvatar);
    if (!result) {
      return res.status(404).json({ success: false, error: 'Story not found or expired' });
    }
    return res.status(200).json({
      success: true,
      data: result,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to mark story viewed' });
  }
});

// GET /api/v1/stories/:storyId/insights (or /viewers) - Facebook/Instagram-style Viewers & Insights summary
router.get(['/:storyId/insights', '/:storyId/viewers'], optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const insights = db.getStoryInsights(String(req.params.storyId || ''));
    if (!insights) {
      return res.status(404).json({ success: false, error: 'Story not found or expired' });
    }
    return res.status(200).json({
      success: true,
      data: insights,
      ...insights,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to load story insights' });
  }
});

// POST /api/v1/stories/:storyId/react - Add/toggle emoji reaction on a story
router.post('/:storyId/react', authenticate, (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const emoji = String(req.body?.emoji || '❤️').trim().slice(0, 8) || '❤️';
    const result = db.reactToStory(
      String(req.params.storyId || ''),
      actor.id,
      emoji,
      actor.name,
      (actor as any)?.avatarUrl
    );
    if (!result) {
      return res.status(404).json({ success: false, error: 'Story not found or expired' });
    }
    return res.status(200).json({
      success: true,
      data: result,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to react to story' });
  }
});

// POST /api/v1/stories/:storyId/reply - Save a reply on a story
router.post('/:storyId/reply', authenticate, (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const text = String(req.body?.text || req.body?.reply || req.body?.message || '').trim();
    if (!text) {
      return res.status(400).json({ success: false, error: 'Reply text is required' });
    }
    const result = db.replyToStory(
      String(req.params.storyId || ''),
      actor.id,
      text,
      actor.name,
      (actor as any)?.avatarUrl
    );
    if (!result) {
      return res.status(404).json({ success: false, error: 'Story not found or expired' });
    }
    return res.status(201).json({
      success: true,
      data: result,
      ...result,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to save story reply' });
  }
});

// POST /api/v1/stories/:storyId/share - Increment story shares count
router.post('/:storyId/share', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = db.shareStory(String(req.params.storyId || ''));
    if (!result) {
      return res.status(404).json({ success: false, error: 'Story not found or expired' });
    }
    return res.status(200).json({
      success: true,
      data: result,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to share story' });
  }
});

// POST /api/v1/stories/:storyId/sticker-interaction - Track poll/emoji/link sticker interactions on a story
router.post('/:storyId/sticker-interaction', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = db.recordStoryStickerInteraction(String(req.params.storyId || ''));
    if (!result) {
      return res.status(404).json({ success: false, error: 'Story not found or expired' });
    }
    return res.status(200).json({
      success: true,
      data: result,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to record sticker interaction' });
  }
});

// POST /api/v1/stories/:storyId/like - Toggle like/heart on a story
router.post('/:storyId/like', authenticate, (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const result = db.toggleStoryLike(String(req.params.storyId || ''), actor.id);
    if (!result) {
      return res.status(404).json({ success: false, error: 'Story not found or expired' });
    }
    return res.status(200).json({
      success: true,
      data: result,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to like story' });
  }
});

// DELETE /api/v1/stories/:storyId - Delete a story (owner or admin only)
router.delete('/:storyId', authenticate, (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const deleted = db.deleteStory(String(req.params.storyId || ''), actor);
    if (!deleted.found) {
      return res.status(404).json({ success: false, error: 'Story not found' });
    }
    if (!deleted.allowed) {
      return res.status(403).json({ success: false, error: 'You can only delete your own story' });
    }
    return res.status(200).json({
      success: true,
      message: 'Story deleted successfully',
      deletedId: req.params.storyId,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to delete story' });
  }
});

export default router;
