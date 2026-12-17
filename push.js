import { getMessaging, getToken, isSupported, onMessage } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-functions.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';

// ใส่เฉพาะ public VAPID key จาก Firebase Console ไม่ใช่ private key
const VAPID_PUBLIC_KEY = 'PASTE_PUBLIC_VAPID_KEY_HERE';
const base = new URL('./', import.meta.url);
const panel = document.createElement('div');
const button = document.createElement('button');
button.type = 'button'; button.className = 'btn btn-outline full';
button.textContent = 'เปิดแจ้งเตือนเข้า iPhone / iPad';
const status = document.createElement('p'); status.className = 'footnote'; status.setAttribute('role','status');
status.textContent = 'เข้าสู่ระบบ Firebase ก่อนเปิดแจ้งเตือน';
panel.append(button, status);
(document.querySelector('.controls-panel') || document.body).append(panel);
button.disabled = true;
let auth;
// รอ firebase-bridge.js เริ่มทำงาน
for (let i = 0; i < 100 && !window.FloodFirebase; i++) await new Promise(r => setTimeout(r, 100));
if (!window.FloodFirebase) { status.textContent = 'ไม่พบ Firebase bridge'; }
else {
  auth = window.FloodFirebase.auth;
  onAuthStateChanged(auth, user => {
    button.disabled = !user;
    status.textContent = user ? 'พร้อมเปิดแจ้งเตือน' : 'กรุณาเข้าสู่ระบบก่อน';
  });
  button.addEventListener('click', async () => {
    try {
      if (VAPID_PUBLIC_KEY.startsWith('PASTE_')) throw new Error('ยังไม่ได้ใส่ public VAPID key ใน push.js');
      if (!('Notification' in window) || !('serviceWorker' in navigator)) throw new Error('อุปกรณ์นี้ไม่รองรับ เปิดจากไอคอนหน้าจอโฮมบน iOS/iPadOS 16.4 ขึ้นไป');
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('ยังไม่ได้อนุญาตการแจ้งเตือน');
      if (!(await isSupported())) throw new Error('เบราว์เซอร์ไม่รองรับ Firebase Messaging');
      const reg = await navigator.serviceWorker.register(new URL('firebase-messaging-sw.js', base), {scope: base.pathname});
      if (!reg.active) await new Promise((resolve, reject) => {
        const worker = reg.installing || reg.waiting;
        if (!worker) { reject(new Error('Service worker ยังไม่พร้อม')); return; }
        const check = () => { if (worker.state === 'activated') resolve(); else if (worker.state === 'redundant') reject(new Error('Service worker ล้มเหลว')); };
        worker.addEventListener('statechange', check); check();
      });
      const messaging = getMessaging(auth.app);
      const token = await getToken(messaging, {vapidKey: VAPID_PUBLIC_KEY, serviceWorkerRegistration: reg});
      if (!token) throw new Error('ไม่ได้รับ token');
      await httpsCallable(getFunctions(auth.app, 'asia-southeast1'), 'registerPush')({token});
      onMessage(messaging, p => { status.textContent = p.notification?.body || 'ได้รับแจ้งเตือน'; });
      status.textContent = 'ลงทะเบียนรับแจ้งเตือนแล้ว';
    } catch (e) { status.textContent = 'เปิดไม่สำเร็จ: ' + (e.message || e.code); }
  });
}
