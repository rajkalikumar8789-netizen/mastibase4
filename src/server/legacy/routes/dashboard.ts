// @ts-nocheck
import { Router, Response } from '../shims/express';
import { db } from '../db';
import {
  AuthenticatedRequest,
  authenticate,
  canAdminDelegate,
  getTrustedBaseUrl,
} from '../middleware/auth';

const router = Router();

const parseDays = (raw: unknown): number => {
  const n = Number(raw);
  return [7, 30, 90].includes(n) ? n : 30;
};

// GET /api/v1/dashboard/me - Signed-in user's own Instagram-style Professional Dashboard
router.get('/me', authenticate, (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const days = parseDays(req.query?.days);
    const baseUrl = getTrustedBaseUrl(req) || '';
    const dashboard = db.getCreatorDashboard(actor.id, days, baseUrl);
    if (!dashboard) {
      return res.status(404).json({ success: false, error: 'Dashboard data not found for this user' });
    }
    return res.status(200).json({
      success: true,
      data: dashboard,
      ...dashboard,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to load dashboard' });
  }
});

// GET /api/v1/dashboard/:identifier - Individual user's Professional Dashboard (owner, admin, or API-key delegated)
router.get('/:identifier', authenticate, (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const identifier = String(req.params.identifier || '').trim();
    if (!identifier) {
      return res.status(400).json({ success: false, error: 'User identifier is required' });
    }

    const resolvedTarget = db.resolveCanonicalUserId(identifier);
    const isOwner =
      actor.id === resolvedTarget ||
      (Boolean(actor.firebaseUid) && actor.firebaseUid === identifier) ||
      Boolean(actor.email && actor.email.toLowerCase() === identifier.toLowerCase());

    if (!isOwner && actor.role !== 'admin' && !canAdminDelegate(req)) {
      return res.status(403).json({
        success: false,
        error: 'You can only view your own Professional Dashboard.',
      });
    }

    const days = parseDays(req.query?.days);
    const baseUrl = getTrustedBaseUrl(req) || '';
    const dashboard = db.getCreatorDashboard(identifier, days, baseUrl);
    if (!dashboard) {
      return res.status(404).json({ success: false, error: 'User dashboard not found' });
    }

    return res.status(200).json({
      success: true,
      data: dashboard,
      ...dashboard,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to load dashboard' });
  }
});

export default router;
