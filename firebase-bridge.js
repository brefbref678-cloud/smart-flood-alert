import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import {
  getDatabase,
  ref,
  set,
  onValue,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyCzeizCTY6Uh0gWms0oygCYQNboy04HUTE",
  authDomain: "smart-flood-alert-2a4f8.firebaseapp.com",
  databaseURL: "https://smart-flood-alert-2a4f8-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "smart-flood-alert-2a4f8",
  storageBucket: "smart-flood-alert-2a4f8.firebasestorage.app",
  messagingSenderId: "747002381662",
  appId: "1:747002381662:web:7f57f9d5b1f84506957bcf"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const database = getDatabase(app);

const isMac = !!navigator.hid;

// เปิดให้ push.js ใช้ Firebase App ตัวเดียวกัน
window.FloodFirebase = {
  app,
  auth,
  database
};

let currentUser = null;
let unsubscribeData = null;

function startLogin() {
  const accountName = isMac ? "Mac" : "iPhone";

  const email = window.prompt(
    `กรอกอีเมลบัญชี ${accountName} สำหรับ Firebase`
  );

  if (!email) return;

  const password = window.prompt(
    `กรอกรหัสผ่านบัญชี ${accountName}`
  );

  if (!password) return;

  signInWithEmailAndPassword(auth, email.trim(), password)
    .then(() => {
      console.log(`SMART FLOOD: ${accountName} login successful`);
    })
    .catch((error) => {
      console.error("Firebase login failed:", error.code);
      alert("เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบบัญชีและรหัสผ่าน");
    });
}

onAuthStateChanged(auth, (user) => {
  currentUser = user;

  if (unsubscribeData) {
    unsubscribeData();
    unsubscribeData = null;
  }

  if (!user) {
    console.log("SMART FLOOD: Not signed in");
    return;
  }

  console.log("SMART FLOOD: Firebase signed in");

  // iPhone: receive live sensor data
  if (!isMac) {
    unsubscribeData = onValue(
      ref(database, "sensorData"),
      (snapshot) => {
        const data = snapshot.val();

        if (!data) {
          console.warn("SMART FLOOD: No sensor data");
          return;
        }

        window.dispatchEvent(
          new CustomEvent("smartflood:remote-data", {
            detail: data
          })
        );

        console.log("SMART FLOOD: Live data received");
      },
      (error) => {
        console.error("Firebase read failed:", error.code);
      }
    );
  }
});

// Mac and iPhone sign in using their own accounts
startLogin();

// Mac: upload actual GoGo Board readings
window.addEventListener("smartflood:sensor-update", async (event) => {
  const data = event.detail;

  if (!isMac || !currentUser || !data) return;

  if (
    !Number.isFinite(data.rain) ||
    !Number.isFinite(data.water) ||
    !Number.isFinite(data.rainLevel) ||
    !Number.isFinite(data.waterLevel)
  ) {
    console.warn("SMART FLOOD: Invalid sensor data");
    return;
  }

  try {
    await set(ref(database, "sensorData"), {
      rain: data.rain,
      water: data.water,
      temperature: data.temperature,
      humidity: data.humidity,
      rainLevel: data.rainLevel,
      waterLevel: data.waterLevel,
      updatedAt: serverTimestamp(),
      source: "GOGO_BOARD_7_LIVE"
    });

    console.log("SMART FLOOD: Live sensor data uploaded");
  } catch (error) {
    console.error("SMART FLOOD: Upload failed:", error.code);
  }
});

console.log("SMART FLOOD: Firebase bridge ready");
