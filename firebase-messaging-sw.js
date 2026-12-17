importScripts('https://www.gstatic.com/firebasejs/13.5.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging-compat.js');
firebase.initializeApp({
  apiKey: 'AIzaSyCzeizCTY6Uh0gWms0oygCYQNboy04HUTE',
  authDomain: 'smart-flood-alert-2a4f8.firebaseapp.com',
  projectId: 'smart-flood-alert-2a4f8',
  messagingSenderId: '747002381662',
  appId: '1:747002381662:web:7f57f9d5b1f84506957bcf'
});
firebase.messaging(); // notification payload displays automatically in background
