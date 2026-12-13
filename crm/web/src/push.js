// Brauzer push obunasi (qayta aloqa eslatmalari uchun)
import { api } from './lib.js';

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function registerSW() {
  if (!('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.register('/sw.js'); } catch { return null; }
}

const b64ToUint8 = b64 => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};

// ask=true bo'lsa ruxsat so'raydi; aks holda faqat ruxsat bor bo'lsa obunani yangilaydi
export async function enablePush(ask = false) {
  if (!pushSupported()) throw new Error('Bu brauzer push bildirishnomalarni qo‘llamaydi');
  let perm = Notification.permission;
  if (perm === 'default' && ask) perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    if (ask) throw new Error(perm === 'denied' ? 'Bildirishnomalar bloklangan — brauzer sozlamalaridan ruxsat bering' : 'Ruxsat berilmadi');
    return false;
  }
  const reg = (await registerSW()) && (await navigator.serviceWorker.ready);
  if (!reg) throw new Error('Service worker ishga tushmadi');
  const { key } = await api('/push/key');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(key) });
  await api('/push/subscribe', { method: 'POST', body: sub.toJSON() });
  return true;
}

export async function disablePush() {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {}); await sub.unsubscribe(); }
}
