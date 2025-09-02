// Import firebase scripts
importScripts("https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js");


// Your Firebase config
firebase.initializeApp({

  apiKey: "AIzaSyC5740wLs74F-QEeHupK5SbRZeCZbFSdWg",
  authDomain: "pishda-eb06b.firebaseapp.com",
  databaseURL: "https://pishda-eb06b-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "pishda-eb06b",
  storageBucket: "pishda-eb06b.firebasestorage.app",
  messagingSenderId: "229368113900",
  appId: "1:229368113900:web:82077b7db9c9c930e253c9",
  measurementId: "G-74QS7BJ5SV"

});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log("Background message received:", payload);
  self.registration.showNotification(payload.notification.title, {
    body: payload.notification.body,
    icon: "/logo192.png"
  });
});
