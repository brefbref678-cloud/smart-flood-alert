import {
  getMessaging,
  getToken,
  isSupported,
  onMessage
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging.js';

import {
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';

// ======================================
// CONFIGURATION
// ======================================

const VAPID_PUBLIC_KEY =
  'BE8sTzd1FUqsCcL-gyctbUFRcRg6q6MnvFknPh5NZyoJUFHkTSHC6JWW-7_y_sl3E2pOS4XksxW6zFQbpaFhzjU';

const API_BASE =
  'https://smart-flood-api.brefbref567.workers.dev';

const base = new URL('./', import.meta.url);

// ======================================
// CREATE UI
// ======================================

const panel = document.createElement('div');
panel.className = 'push-panel';

const button = document.createElement('button');
button.type = 'button';
button.className = 'btn btn-outline full';
button.textContent = 'เปิดแจ้งเตือนเข้า iPhone / iPad';
button.disabled = true;

const testButton = document.createElement('button');
testButton.type = 'button';
testButton.className = 'btn btn-outline full';
testButton.textContent = 'ทดสอบส่งแจ้งเตือน';
testButton.disabled = true;

const status = document.createElement('p');
status.className = 'footnote';
status.setAttribute('role', 'status');
status.textContent = 'กำลังตรวจสอบ Firebase...';

panel.append(button, testButton, status);

const target = document.querySelector('.controls-panel');

if (target) {
  target.append(panel);
} else {
  document.body.append(panel);
}

// ======================================
// VARIABLES
// ======================================

let auth = null;
let app = null;
let currentUser = null;
let messaging = null;
let messageUnsubscribe = null;
let busy = false;

// ======================================
// FIREBASE BRIDGE
// ======================================

try {
  for (let i = 0; i < 100 && !window.FloodFirebase; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  if (!window.FloodFirebase?.auth || !window.FloodFirebase?.app) {
    throw new Error('ไม่พบ Firebase App หรือ Authentication Bridge');
  }

  auth = window.FloodFirebase.auth;
  app = window.FloodFirebase.app;

  onAuthStateChanged(auth, user => {
    currentUser = user;

    button.disabled = !user || busy;
    testButton.disabled = !user || busy;

    if (!busy) {
      status.textContent = user
        ? 'เข้าสู่ระบบแล้ว พร้อมใช้งานระบบแจ้งเตือน'
        : 'กรุณาเข้าสู่ระบบก่อน';
    }
  });

} catch (error) {
  console.error('Firebase Bridge Error:', error);
  status.textContent = 'Firebase Error: ' + error.message;
}

// ======================================
// FOREGROUND MESSAGES
// ======================================

function setupForegroundMessages() {
  if (messaging && !messageUnsubscribe) {
    messageUnsubscribe = onMessage(messaging, payload => {
      const body =
        payload.notification?.body ||
        payload.data?.body ||
        'ได้รับแจ้งเตือนใหม่';

      status.textContent = body;

      console.log(
        'SMART FLOOD: Foreground message received',
        payload
      );
    });
  }
}

// ======================================
// REGISTER DEVICE
// ======================================

button.addEventListener('click', async () => {
  if (busy) return;

  try {
    if (!auth || !app || !currentUser) {
      throw new Error('กรุณาเข้าสู่ระบบก่อน');
    }

    busy = true;
    button.disabled = true;
    testButton.disabled = true;

    if (!('Notification' in window)) {
      throw new Error('เบราว์เซอร์ไม่รองรับ Notifications');
    }

    if (!('serviceWorker' in navigator)) {
      throw new Error('เบราว์เซอร์ไม่รองรับ Service Worker');
    }

    if (Notification.permission === 'denied') {
      throw new Error(
        'คุณปิดสิทธิ์แจ้งเตือนไว้ กรุณาเปิด Notifications ในการตั้งค่า'
      );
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

    messaging = getMessaging(app);
    setupForegroundMessages();

    status.textContent = 'กำลังเตรียม Service Worker...';

    const registration = await navigator.serviceWorker.register(
      new URL('firebase-messaging-sw.js', base),
      { scope: base.pathname }
    );

    await navigator.serviceWorker.ready;

    status.textContent = 'กำลังสร้าง FCM Token...';

    const token = await getToken(messaging, {
      vapidKey: VAPID_PUBLIC_KEY,
      serviceWorkerRegistration: registration
    });

    if (!token) {
      throw new Error('ไม่สามารถสร้าง FCM Token ได้');
    }

    if (
      !auth.currentUser ||
      auth.currentUser.uid !== currentUser.uid
    ) {
      throw new Error('สถานะ Login เปลี่ยน กรุณาลองใหม่');
    }

    status.textContent = 'กำลังยืนยันตัวตน...';

    const idToken = await auth.currentUser.getIdToken();

    status.textContent = 'กำลังลงทะเบียนอุปกรณ์กับเซิร์ฟเวอร์...';

    const response = await fetch(`${API_BASE}/register-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`
      },
      body: JSON.stringify({ token })
    });

    const result = await response.json();

    if (!response.ok || result.ok !== true) {
      throw new Error(
        result.error || result.message || `Server Error ${response.status}`
      );
    }

    status.textContent =
      'ลงทะเบียนอุปกรณ์รับแจ้งเตือนสำเร็จแล้ว';

    console.log('SMART FLOOD: Push token registered successfully');

  } catch (error) {
    console.error('SMART FLOOD Push Error:', error);

    status.textContent =
      'เปิดไม่สำเร็จ: ' +
      (error.message || error.code || 'Unknown error');

  } finally {
    busy = false;
    button.disabled = !currentUser;
    testButton.disabled = !currentUser;
  }
});

// ======================================
// TEST PUSH NOTIFICATION
// ======================================

testButton.addEventListener('click', async () => {
  if (busy) return;

  try {
    if (!auth?.currentUser) {
      throw new Error('กรุณาเข้าสู่ระบบก่อน');
    }

    busy = true;
    button.disabled = true;
    testButton.disabled = true;

    status.textContent = 'กำลังเตรียมส่งข้อความทดสอบ...';

    const idToken = await auth.currentUser.getIdToken();

    const response = await fetch(`${API_BASE}/test-push`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${idToken}`
      }
    });

    const result = await response.json();

    if (!response.ok || result.ok !== true) {
      throw new Error(
        result.error || result.message || `Server Error ${response.status}`
      );
    }

    status.textContent =
      'ส่งข้อความทดสอบสำเร็จแล้ว กรุณาตรวจสอบการแจ้งเตือนบนอุปกรณ์';

    console.log('SMART FLOOD: Test notification sent', result);

  } catch (error) {
    console.error('SMART FLOOD Test Push Error:', error);

    status.textContent =
      'ทดสอบไม่สำเร็จ: ' +
      (error.message || error.code || 'Unknown error');

  } finally {
    busy = false;
    button.disabled = !currentUser;
    testButton.disabled = !currentUser;
  }
});

// ======================================
// READY
// ======================================

console.log('SMART FLOOD: Push module ready');
