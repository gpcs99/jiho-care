// firebase-messaging-sw.js
importScripts('https://www.gstatic.com/firebasejs/10.7.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyDSdxlIvExSEMPNRI_X3Cn17jUaMDjoT4w",
  authDomain: "jiho-care-board.firebaseapp.com",
  projectId: "jiho-care-board",
  storageBucket: "jiho-care-board.firebasestorage.app",
  messagingSenderId: "155432167369",
  appId: "1:155432167369:web:41d259c6d742843c432a18",
  measurementId: "G-LN6YV77FEV"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] 백그라운드 메시지 수신:', payload);
  const notificationTitle = payload.notification.title;
  const notificationOptions = {
    body: payload.notification.body,
    icon: '/icon.png' // 필요시 알림 아이콘 경로
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});