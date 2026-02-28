// src/utils/uploadPlantManual.js
import { storage } from "../config/firebase";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

export async function uploadPlantManualImage(file) {
  if (!file) throw new Error("No file selected");

  const safeName = (file.name || "image.jpg").replace(/\s+/g, "_");
  const filename = `manual_${Date.now()}_${safeName}`;

  // ✅ uploads to a different folder so it won't affect logs/latest (which uses "plant/")
  const storageRef = ref(storage, `plant_manual/${filename}`);

  await uploadBytes(storageRef, file);
  const imageUrl = await getDownloadURL(storageRef);

  return { filename, imageUrl };
}