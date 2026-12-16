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

window.FloodFirebase = {
  auth,
  database,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  ref,
  set,
  onValue,
  serverTimestamp
};

console.log("SMART FLOOD: Firebase module initialized");
