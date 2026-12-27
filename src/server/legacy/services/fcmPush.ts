import crypto from 'node:crypto';
import type { PushDeviceToken } from '@/legacy-app/types';

export interface FcmServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export interface PushConfigStatus {
  webPushConfigured: boolean;
  serverPushConfigured: boolean;
  projectId: string | null;
  credentialSource: 'service_account_json' | 'env_vars' | 'none';
  missingEnvKeys: string[];
}

export interface PushSendPayload {
  title: string;
  body: string;
  imageUrl?: string;
  type?: string;
  notificationId?: string;
  campaignId?: string;
  mediaId?: string;
  actionUrl?: string;
  data?: Record<string, string>;
}

export interface PushDispatchResult {
  configured: boolean;
  attempted: number;
  sent: number;
  failed: number;
  status: 'sent' | 'partial' | 'failed' | 'not_configured' | 'no_tokens';
  invalidTokens: string[];
  message: string;
}

let cachedAccessToken: { token: string; expiresAt: number; clientEmail: string } | null = null;

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function normalizePrivateKey(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/\\n/g, '\n').trim();
}

export function getFcmServiceAccount(): {
  account: FcmServiceAccount | null;
  source: 'service_account_json' | 'env_vars' | 'none';
} {
  const rawJson = process.env['FIREBASE_SERVICE_ACCOUNT_JSON']?.trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      const projectId = String(parsed.project_id || parsed.projectId || '').trim();
      const clientEmail = String(parsed.client_email || parsed.clientEmail || '').trim();
      const privateKey = normalizePrivateKey(parsed.private_key || parsed.privateKey);
      if (projectId && clientEmail && privateKey.includes('PRIVATE KEY')) {
        return { account: { projectId, clientEmail, privateKey }, source: 'service_account_json' };
      }
    } catch {
      // Invalid JSON — report as unconfigured rather than throwing or logging secrets
    }
  }

  const projectId = process.env['FIREBASE_PROJECT_ID']?.trim() || '';
  const clientEmail = process.env['FIREBASE_CLIENT_EMAIL']?.trim() || '';
  const privateKey = normalizePrivateKey(process.env['FIREBASE_PRIVATE_KEY']);
  if (projectId && clientEmail && privateKey.includes('PRIVATE KEY')) {
    return { account: { projectId, clientEmail, privateKey }, source: 'env_vars' };
  }

  return { account: null, source: 'none' };
}

export function getPushConfigStatus(): PushConfigStatus {
  const { account, source } = getFcmServiceAccount();
  const hasVapidKey = Boolean(
    process.env['VITE_FIREBASE_VAPID_KEY']?.trim() ||
    process.env['FIREBASE_VAPID_KEY']?.trim()
  );
  const missingEnvKeys: string[] = [];

  if (!hasVapidKey) {
    missingEnvKeys.push('VITE_FIREBASE_VAPID_KEY');
  }
  if (!account) {
    missingEnvKeys.push(
      'FIREBASE_SERVICE_ACCOUNT_JSON (or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY)'
    );
  }

  return {
    webPushConfigured: hasVapidKey,
    serverPushConfigured: Boolean(account),
    projectId: account?.projectId || process.env['FIREBASE_PROJECT_ID']?.trim() || process.env['VITE_FIREBASE_PROJECT_ID']?.trim() || null,
    credentialSource: source,
    missingEnvKeys,
  };
}

async function getGoogleAccessToken(account: FcmServiceAccount): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    cachedAccessToken &&
    cachedAccessToken.clientEmail === account.clientEmail &&
    cachedAccessToken.expiresAt > nowSec + 60
  ) {
    return cachedAccessToken.token;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: account.clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsignedJwt = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(account.privateKey));
  const assertion = `${unsignedJwt}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '');
    throw new Error(`OAuth2 token exchange failed (${tokenRes.status}): ${errText.slice(0, 180)}`);
  }

  const tokenJson = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!tokenJson.access_token) {
    throw new Error('OAuth2 token response missing access_token');
  }

  cachedAccessToken = {
    token: tokenJson.access_token,
    expiresAt: nowSec + Number(tokenJson.expires_in || 3600),
    clientEmail: account.clientEmail,
  };
  return tokenJson.access_token;
}

function isAbsoluteHttpUrl(value?: string): boolean {
  if (!value) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function dispatchFcmPush(
  tokens: PushDeviceToken[],
  payload: PushSendPayload,
  baseUrl?: string
): Promise<PushDispatchResult> {
  const { account } = getFcmServiceAccount();
  if (!account) {
    return {
      configured: false,
      attempted: 0,
      sent: 0,
      failed: 0,
      status: 'not_configured',
      invalidTokens: [],
      message:
        'Firebase server push credentials not configured. Add FIREBASE_SERVICE_ACCOUNT_JSON (or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY) to Secrets.',
    };
  }

  const uniqueActiveTokens = Array.from(
    new Map(
      tokens
        .filter((t) => t && t.enabled && typeof t.token === 'string' && t.token.trim().length > 10)
        .map((t) => [t.token.trim(), t])
    ).values()
  );

  if (uniqueActiveTokens.length === 0) {
    return {
      configured: true,
      attempted: 0,
      sent: 0,
      failed: 0,
      status: 'no_tokens',
      invalidTokens: [],
      message: 'No active Web or Android FCM device tokens registered for the selected recipient(s).',
    };
  }

  let absoluteImageUrl: string | undefined;
  if (payload.imageUrl) {
    if (isAbsoluteHttpUrl(payload.imageUrl)) {
      absoluteImageUrl = payload.imageUrl;
    } else if (payload.imageUrl.startsWith('/') && baseUrl && isAbsoluteHttpUrl(baseUrl)) {
      absoluteImageUrl = `${baseUrl.replace(/\/+$/, '')}${payload.imageUrl}`;
    }
  }

  let accessToken: string;
  try {
    accessToken = await getGoogleAccessToken(account);
  } catch (err: any) {
    return {
      configured: true,
      attempted: uniqueActiveTokens.length,
      sent: 0,
      failed: uniqueActiveTokens.length,
      status: 'failed',
      invalidTokens: [],
      message: err?.message || 'Could not authenticate with Google OAuth2 for FCM HTTP v1.',
    };
  }

  const absoluteIconUrl =
    baseUrl && isAbsoluteHttpUrl(baseUrl)
      ? `${baseUrl.replace(/\/+$/, '')}/notification-icon.png`
      : '/notification-icon.png';

  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.projectId)}/messages:send`;
  const dataPayload: Record<string, string> = {
    type: String(payload.type || 'admin'),
    title: String(payload.title || 'MastiBase'),
    body: String(payload.body || ''),
    iconUrl: absoluteIconUrl,
    ...(payload.notificationId ? { notificationId: String(payload.notificationId) } : {}),
    ...(payload.campaignId ? { campaignId: String(payload.campaignId) } : {}),
    ...(payload.mediaId ? { mediaId: String(payload.mediaId) } : {}),
    ...(payload.actionUrl ? { actionUrl: String(payload.actionUrl) } : {}),
    ...(absoluteImageUrl ? { imageUrl: absoluteImageUrl } : {}),
    ...(payload.data || {}),
  };

  let sent = 0;
  let failed = 0;
  const invalidTokens: string[] = [];

  // Process in bounded batches of 15 to avoid overwhelming outbound connections
  const BATCH_SIZE = 15;
  for (let i = 0; i < uniqueActiveTokens.length; i += BATCH_SIZE) {
    const batch = uniqueActiveTokens.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (device) => {
        const messageBody: Record<string, unknown> = {
          token: device.token.trim(),
          notification: {
            title: payload.title,
            body: payload.body,
            ...(absoluteImageUrl ? { image: absoluteImageUrl } : {}),
          },
          data: dataPayload,
          android: {
            priority: 'high',
            notification: {
              channel_id: 'mastibase_notifications',
              sound: 'default',
              ...(absoluteImageUrl ? { image: absoluteImageUrl } : {}),
            },
          },
          webpush: {
            headers: {
              Urgency: 'high',
            },
            notification: {
              title: payload.title,
              body: payload.body,
              icon: absoluteIconUrl,
              badge: absoluteIconUrl,
              ...(absoluteImageUrl ? { image: absoluteImageUrl } : {}),
            },
            ...(payload.actionUrl && isAbsoluteHttpUrl(payload.actionUrl)
              ? { fcm_options: { link: payload.actionUrl } }
              : {}),
          },
        };

        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ message: messageBody }),
          });
          if (res.ok) {
            sent += 1;
            return;
          }
          failed += 1;
          const errJson = (await res.json().catch(() => null)) as any;
          const fcmCode =
            errJson?.error?.details?.find((d: any) => d?.errorCode)?.errorCode ||
            errJson?.error?.status ||
            '';
          if (
            fcmCode === 'UNREGISTERED' ||
            fcmCode === 'SENDER_ID_MISMATCH' ||
            (res.status === 404 && String(errJson?.error?.message || '').toLowerCase().includes('not found'))
          ) {
            invalidTokens.push(device.token.trim());
          }
        } catch {
          failed += 1;
        }
      })
    );
  }

  const status: PushDispatchResult['status'] =
    sent === uniqueActiveTokens.length
      ? 'sent'
      : sent > 0
      ? 'partial'
      : 'failed';

  return {
    configured: true,
    attempted: uniqueActiveTokens.length,
    sent,
    failed,
    status,
    invalidTokens,
    message: `Push sent to ${sent}/${uniqueActiveTokens.length} device(s)${
      failed > 0 ? ` (${failed} failed)` : ''
    }${invalidTokens.length > 0 ? `, cleaned ${invalidTokens.length} expired token(s)` : ''}.`,
  };
}
