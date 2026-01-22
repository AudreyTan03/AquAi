// components/initPushNotifications.js
import { ref, onValue, off } from "firebase/database";
import { database, db, messaging } from "../config/firebase";
import { collection, addDoc, serverTimestamp, setDoc, doc } from "firebase/firestore";
import { getToken } from "firebase/messaging";

// small helper for number parsing
const num = (v) => {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const m = v.match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  }
  return null;
};

// basic dedupe (prevents re-notifying same exact message within X ms)
const shouldNotify = (key, ttlMs = 60_000) => {
  const now = Date.now();
  const last = Number(localStorage.getItem(key) || 0);
  if (now - last < ttlMs) return false;
  localStorage.setItem(key, String(now));
  return true;
};

// compare “meaningful change”
const changedEnough = (prev, next, epsilon = 0.01) => {
  const a = num(prev);
  const b = num(next);
  if (a == null || b == null) return false;
  return Math.abs(a - b) >= epsilon;
};

export default async function InitPushNotifications(user) {
  if (!user) return;

  // 1) Permission
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      console.warn("Notification permission denied");
      return;
    }
  } catch (e) {
    console.warn("Notification permission error:", e);
    return;
  }

  // 2) Token (FCM)
  try {
    const token = await getToken(messaging, {
      vapidKey: "BAGT1S_cWsEZlpvBTH288D3sOs9bd6mtE3se02MvvlPB2y_oGMYNnMlM5pgST7eJ3EixdoMl8dCJOqd_sxqEZCw",
    });

    if (token) {
      await setDoc(doc(db, "users", user.uid), { fcmToken: token }, { merge: true });
      console.log("FCM token saved");
    } else {
      console.warn("No FCM token retrieved");
    }
  } catch (err) {
    console.error("Error registering push notifications:", err);
  }

  // 3) Realtime listeners (THIS is the “call db when changes happen” part)
  // Pick ONE node that truly changes when “water or something” changes.
  // If you already merge everything, keep merged_predictions.
  const waterRef = ref(database, "merged_predictions");

  let prev = null;

  const unsubscribe = onValue(waterRef, async (snapshot) => {
    if (!snapshot.exists()) return;

    const data = snapshot.val();

    // get newest entry
    const latestKey = Object.keys(data).sort().pop();
    const latest = data[latestKey];
    if (!latest) return;

    // ---- CHANGE DETECTION ----
    // only trigger change-type notifications if values actually changed
    const ph = num(latest.predicted_water_pH ?? latest.predicted_ph ?? latest.ph);
    const tds = num(latest.predicted_TDS ?? latest.tds ?? latest.TDS);
    const temp = num(latest.predicted_temp ?? latest.predicted_temperature_probe ?? latest.temp);
    const wl = num(latest.predicted_water_level ?? latest.water_level ?? latest.level);

    const changes = [];
    if (prev) {
      if (changedEnough(prev.ph, ph, 0.05)) changes.push(`pH changed: ${prev.ph} → ${ph}`);
      if (changedEnough(prev.tds, tds, 5)) changes.push(`TDS changed: ${prev.tds} → ${tds}`);
      if (changedEnough(prev.temp, temp, 0.2)) changes.push(`Temp changed: ${prev.temp} → ${temp} °C`);
      if (changedEnough(prev.wl, wl, 1)) changes.push(`Water level changed: ${prev.wl} → ${wl}`);
    }

    // ---- THRESHOLD ALERTS (your original logic, improved with “crossing”) ----
    const alerts = [];

    const phOut = ph != null && (ph < 6.5 || ph > 8.5);
    const tdsOut = tds != null && (tds < 200 || tds > 500);
    const tempOut = temp != null && (temp < 22 || temp > 30);

    // trigger only on crossing boundaries (prevents spam)
    const prevPhOut = prev?.ph != null && (prev.ph < 6.5 || prev.ph > 8.5);
    const prevTdsOut = prev?.tds != null && (prev.tds < 200 || prev.tds > 500);
    const prevTempOut = prev?.temp != null && (prev.temp < 22 || prev.temp > 30);

    if (phOut && !prevPhOut) alerts.push(`⚠️ pH out of range: ${ph}`);
    if (tdsOut && !prevTdsOut) alerts.push(`⚠️ TDS out of range: ${tds}`);
    if (tempOut && !prevTempOut) alerts.push(`⚠️ Water temp out of range: ${temp} °C`);

    // optionally: notify when it returns to normal
    if (!phOut && prevPhOut) alerts.push(`✅ pH back to normal: ${ph}`);
    if (!tdsOut && prevTdsOut) alerts.push(`✅ TDS back to normal: ${tds}`);
    if (!tempOut && prevTempOut) alerts.push(`✅ Water temp back to normal: ${temp} °C`);

    // store latest for next comparison
    prev = { ph, tds, temp, wl };

    // ---- Send notifications (Firestore + Browser Notification) ----
    const allMessages = [...alerts, ...changes];

    for (const message of allMessages) {
      // dedupe by message text for 60s
      const dedupeKey = `notif:${user.uid}:${message}`;
      if (!shouldNotify(dedupeKey, 60_000)) continue;

      await addDoc(collection(db, "users", user.uid, "notifications"), {
        message,
        timestamp: serverTimestamp(),
        read: false,
        source: "realtime_db",
        latestKey,
      });

      if (Notification.permission === "granted") {
        new Notification("Aquaponics Alert", { body: message });
      }
    }
  });

  // return cleanup function
  return () => {
    off(waterRef);
    unsubscribe();
  };
}
