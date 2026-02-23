// src/utils/uploadTilapiaManual.js
import { storage } from "../config/firebase";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

export async function uploadTilapiaManualImage(file) {
  if (!file) throw new Error("No file selected");

  const safeName = (file.name || "image.jpg").replace(/\s+/g, "_");
  const filename = `manual_${Date.now()}_${safeName}`;

  // ✅ uploads to a different folder so it won't affect logs/latest
  const storageRef = ref(storage, `tilapia_manual/${filename}`);

  await uploadBytes(storageRef, file);
  const imageUrl = await getDownloadURL(storageRef);

  return { filename, imageUrl };
}