
import {
  getMessaging,
  getToken,
  isSupported,
  onMessage
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging.js';

import {
  getFunctions,
  httpsCallable
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-functions.js';

import {
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';

// Public VAPID Key จาก Firebase Console
const VAPID_PUBLIC_KEY = 'PASTE_PUBLIC_VAPID_KEY_HERE';

const base = new URL('./', import.meta.url);

// สร้างปุ่มแจ้งเตือน
const panel = document.createElement('div');
panel.className = 'push-panel';

const button = document.createElement('button');
button.type = 'button';
button.className = 'btn btn-outline full';
button.textContent = 'เปิดแจ้งเตือนเข้า iPhone / iPad';
button.disabled = true;

const status = document.createElement('p');
status.className = 'footnote';
status.setAttribute('role', 'status');
status.textContent = 'กำลังตรวจสอบ Firebase...';

panel.append(button, status);

const target = document.querySelector('.controls-panel');

if (target) {
  target.append(panel);
} else {
  document.body.append(panel);
}

// สถานะระบบ
let auth = null;
let currentUser = null;
let messaging = null;
let busy = false;

// รอ Firebase Bridge
try {
  for (let i = 0; i < 100 && !window.FloodFirebase; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  if (!window.FloodFirebase?.auth) {
    throw new Error('ไม่พบ Firebase Authentication Bridge');
  }

  auth = window.FloodFirebase.auth;

  onAuthStateChanged(auth, user => {
    currentUser = user;
    button.disabled = !user || busy;

    status.textContent = user
      ? 'เข้าสู่ระบบแล้ว พร้อมเปิดแจ้งเตือน'
      : 'กรุณาเข้าสู่ระบบก่อน';
  });

} catch (error) {
  status.textContent = 'Firebase Error: ' + error.message;
}

// ลงทะเบียนเมื่อกดปุ่ม
button.addEventListener('click', async () => {
  if (busy) return;

  try {
    if (!currentUser) {
      throw new Error('กรุณาเข้าสู่ระบบก่อน');
    }

    if (VAPID_PUBLIC_KEY.startsWith('PASTE_')) {
      throw new Error('กรุณาใส่ Public VAPID Key จริง');
    }

    if (!('Notification' in window) ||
        !('serviceWorker' in navigator)) {
      throw new Error('เบราว์เซอร์ไม่รองรับ Web Push');
    }

    busy = true;
    button.disabled = true;

    if (Notification.permission === 'denied') {
      throw new Error('คุณปิดสิทธิ์แจ้งเตือนไว้ กรุณาเปิดในการตั้งค่าเบราว์เซอร์');
    }

    if (Notification.permission !== 'granted') {
      const permission = await Notification.requestPermission();

      if (permission !== 'granted') {
        throw new Error('ยังไม่ได้อนุญาตการแจ้งเตือน');
      }
    }

    status.textContent = 'กำลังตรวจสอบ Firebase Messaging...';

    if (!(await isSupported())) {
      throw new Error('อุปกรณ์นี้ไม่รองรับ Firebase Messaging');
    }

    messaging = getMessaging(auth.app);

    status.textContent = 'กำลังเตรียม Service Worker...';

    const reg = await navigator.serviceWorker.register(
      new URL('firebase-messaging-sw.js', base),
      { scope: base.pathname }
    );

    await navigator.serviceWorker.ready;

    status.textContent = 'กำลังสร้าง FCM Token...';

    const token = await getToken(messaging, {
      vapidKey: VAPID_PUBLIC_KEY,
      serviceWorkerRegistration: reg
    });

    if (!token) {
      throw new Error('ไม่สามารถสร้าง FCM Token ได้');
    }

    if (!auth.currentUser ||
        auth.currentUser.uid !== currentUser.uid) {
      throw new Error('สถานะ Login เปลี่ยน กรุณาลองใหม่');
    }

    status.textContent = 'กำลังลงทะเบียนอุปกรณ์...';

    const registerPush = httpsCallable(
      getFunctions(auth.app, 'asia-southeast1'),
      'registerPush'
    );

    await registerPush({ token });

    // รับข้อความขณะเปิดหน้าเว็บ
    onMessage(messaging, payload => {
      status.textContent =
        payload.notification?.body ||
        payload.data?.body ||
        'ได้รับแจ้งเตือน';
    });

    status.textContent = 'ลงทะเบียนรับแจ้งเตือนสำเร็จแล้ว';

  } catch (error) {
    console.error('Push error:', error);

    status.textContent =
      'เปิดไม่สำเร็จ: ' +
      (error.message || error.code || 'Unknown error');

  } finally {
    busy = false;
    button.disabled = !currentUser;
  }
});
