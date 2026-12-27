import { getApps, getApp } from 'firebase/app';
import { getMessaging, getToken, onMessage, isSupported, type MessagePayload } from 'firebase/messaging';

export const WEB_PUSH_VAPID_KEY: string =
  (import.meta.env['VITE_FIREBASE_VAPID_KEY'] as string | undefined)?.trim() || '';

export interface WebPushEnableResult {
  ok: boolean;
  token?: string;
  permission?: NotificationPermission;
  error?: string;
  missingConfig?: boolean;
}

export function isWebPushEnvConfigured(): boolean {
  return Boolean(WEB_PUSH_VAPID_KEY);
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestAndGetFcmWebToken(): Promise<WebPushEnableResult> {
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Web Push is only available in a browser.' };
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, error: 'This browser does not support Web Push notifications.' };
  }
  if (!WEB_PUSH_VAPID_KEY) {
    return {
      ok: false,
      missingConfig: true,
      error:
        'VITE_FIREBASE_VAPID_KEY is not configured yet. Copy your Web Push certificate key pair from Firebase Console -> Project Settings -> Cloud Messaging and add it to Secrets.',
    };
  }

  const supported = await isSupported().catch(() => false);
  if (!supported) {
    return {
      ok: false,
      error: 'Firebase Cloud Messaging is not supported in this browser/context (requires HTTPS or localhost).',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      error:
        permission === 'denied'
          ? 'Browser notification permission is blocked. Please allow notifications in your browser site settings.'
          : 'Notification permission request was dismissed.',
    };
  }

  try {
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/',
    });
    await navigator.serviceWorker.ready;

    const app = getApps().length ? getApp() : null;
    if (!app) {
      return { ok: false, error: 'Firebase app is not initialized yet.' };
    }

    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey: WEB_PUSH_VAPID_KEY,
      serviceWorkerRegistration: registration,
    });

    if (!token) {
      return {
        ok: false,
        permission,
        error: 'Firebase did not return an FCM registration token. Check your VAPID key and HTTPS origin.',
      };
    }

    return { ok: true, token, permission };
  } catch (err: any) {
    return {
      ok: false,
      permission,
      error: err?.message || 'Failed to register Web Push with Firebase Cloud Messaging.',
    };
  }
}

export async function subscribeForegroundMessages(
  handler: (payload: MessagePayload) => void
): Promise<() => void> {
  if (typeof window === 'undefined') return () => {};
  const supported = await isSupported().catch(() => false);
  if (!supported) return () => {};
  const app = getApps().length ? getApp() : null;
  if (!app) return () => {};
  try {
    const messaging = getMessaging(app);
    return onMessage(messaging, handler);
  } catch {
    return () => {};
  }
}
