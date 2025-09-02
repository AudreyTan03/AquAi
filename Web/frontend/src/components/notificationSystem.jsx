// components/initPushNotifications.js
import { ref, onValue } from "firebase/database";
import { database, db, messaging } from "../config/firebase";
import { collection, addDoc, serverTimestamp, setDoc, doc } from "firebase/firestore";
import { getToken } from "firebase/messaging";

export default async function InitPushNotifications(user) {
  if (!user) return;

  try {
    // 1️⃣ Ask for notification permission
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      console.warn("Notification permission denied");
      return;
    }

    // 2️⃣ Get FCM token
    const token = await getToken(messaging, {
      vapidKey: "BAGT1S_cWsEZlpvBTH288D3sOs9bd6mtE3se02MvvlPB2y_oGMYNnMlM5pgST7eJ3EixdoMl8dCJOqd_sxqEZCw"
    });

    if (token) {
      console.log("FCM Token:", token);
      await setDoc(doc(db, "users", user.uid), { fcmToken: token }, { merge: true });
    } else {
      console.warn("No FCM token retrieved");
    }
  } catch (err) {
    console.error("Error registering push notifications:", err);
  }

  // 3️⃣ Listen to realtime database for alerts
  const waterRef = ref(database, "merged_predictions");
  const unsubscribe = onValue(waterRef, async (snapshot) => {
    if (!snapshot.exists()) return;

    const data = snapshot.val();
    const latestKey = Object.keys(data).sort().pop();
    const latestData = data[latestKey];

    console.log("Latest water data:", latestData);
    const alerts = [];

    // Threshold checks
    if (latestData.predicted_water_pH < 6.5 || latestData.predicted_water_pH > 8.5) {
      alerts.push(`pH level out of range: ${latestData.predicted_water_pH}`);
    }
    if (latestData.predicted_TDS < 200 || latestData.predicted_TDS > 500) {
      alerts.push(`TDS out of range: ${latestData.predicted_TDS}`);
    }
    if (latestData.predicted_temp < 22 || latestData.predicted_temp > 30) {
      alerts.push(`Water temperature out of range: ${latestData.predicted_temp}`);
    }

    // Save & display notifications
    for (const message of alerts) {
      await addDoc(collection(db, "users", user.uid, "notifications"), {
        message,
        timestamp: serverTimestamp(),
        read: false,
      });

      if (Notification.permission === "granted") {
        new Notification("Aquaponics Alert", { body: message });
      }
    }
  });

  return unsubscribe; // So caller can clean up if needed
}
