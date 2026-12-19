// Recibe los avisos cuando la app está cerrada
importScripts("config.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

if (self.FIREBASE_CONFIG && !String(self.FIREBASE_CONFIG.apiKey).startsWith("PEGA")) {
  firebase.initializeApp(self.FIREBASE_CONFIG);
  firebase.messaging(); // los avisos con "notification" se muestran solos
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.FCM_MSG && event.notification.data.FCM_MSG.notification && event.notification.data.FCM_MSG.notification.click_action) || self.registration.scope;
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ("focus" in c) return c.focus(); }
      return clients.openWindow(link);
    })
  );
});
