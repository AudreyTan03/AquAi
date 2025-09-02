import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "../config/firebase";


/**
 * Registers a new user and creates a profile document in Firestore.
 * @param {string} email - The user's email.
 * @param {string} password - The user's password.
 * @param {string} username - The user's chosen username.
 * @returns {Promise<UserCredential>}
 */
export const registerUser = async (email, password, username) => {
  try {
    const userCredential = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );
    const user = userCredential.user;

    // Create a user profile document in Cloud Firestore
    await setDoc(doc(db, "users", user.uid), {
      uid: user.uid,
      username: username,
      email: user.email,
      createdAt: new Date(),
    });

    await sendEmailVerification(user);

    return userCredential;
  } catch (error) {
    // Handle specific errors if needed, e.g., 'auth/email-already-in-use'
    console.error("Error during registration:", error);
    throw error;
  }
};

/**
 * Signs in a user with their email and password.
 * @param {string} email - The user's email.
 * @param {string} password - The user's password.
 * @returns {Promise<UserCredential>}
 */
export const loginUser = async (email, password) => {
  const userCredential = await signInWithEmailAndPassword(auth, email, password);
  if (!userCredential.user.emailVerified) {
    throw new Error("Please verify your email before logging in.");
  }
  return userCredential;
};

export const logoutUser = () => {
  return signOut(auth);
};
