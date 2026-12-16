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

let currentUser = null;

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  console.log(
    user ? "SMART FLOOD: Firebase signed in" : "SMART FLOOD: Not signed in"
  );
});

// Only ask for credentials on a computer that supports WebHID.
// Never put the email or password directly in this public source file.
if (navigator.hid) {
  const email = window.prompt("กรอกอีเมลบัญชี Mac สำหรับส่งข้อมูล Firebase");

  if (email) {
    const password = window.prompt("กรอกรหัสผ่านบัญชี Mac");

    if (password) {
      signInWithEmailAndPassword(auth, email.trim(), password)
        .then(() => console.log("SMART FLOOD: Mac login successful"))
        .catch((error) => console.error("Firebase login failed:", error.code));
    }
  }
}

window.addEventListener("smartflood:sensor-update", async (event) => {
  const data = event.detail;

  if (!currentUser || !data) return;

  if (
    !Number.isFinite(data.rain) ||
    !Number.isFinite(data.water) ||
    !Number.isFinite(data.rainLevel) ||
    !Number.isFinite(data.waterLevel)
  ) {
    console.warn("SMART FLOOD: Invalid sensor data; not uploaded");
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

window.FloodFirebase = {
  auth,
  database
};
console.log("SMART FLOOD: Firebase bridge ready");
