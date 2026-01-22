// // src/config/ensureAuth.js
// import { auth } from "./firebase";
// import { onAuthStateChanged, signInAnonymously } from "firebase/auth";

// export function ensureAuth() {
//   return new Promise((resolve, reject) => {
//     const unsub = onAuthStateChanged(auth, async (user) => {
//       try {
//         if (user) {
//           console.log("[AUTH] ready:", user.uid, "anon:", user.isAnonymous);
//           unsub();
//           resolve(user);
//           return;
//         }

//         // ✅ If no user, sign in anonymously
//         const cred = await signInAnonymously(auth);
//         console.log("[AUTH] signed in:", cred.user.uid, "anon:", cred.user.isAnonymous);

//         unsub();
//         resolve(cred.user);
//       } catch (err) {
//         console.error("[AUTH] ensureAuth failed:", err);
//         unsub();
//         reject(err);
//       }
//     });
//   });
// }
