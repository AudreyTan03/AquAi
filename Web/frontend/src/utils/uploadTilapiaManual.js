// src/utils/uploadTilapiaManual.js
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "../config/firebase";
import { supabase } from "../config/supabase";

// Helper: format timestamp for filename
const formatFilenameTimestamp = (date = new Date()) => {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}_${hh}-${min}-${ss}`;
};

const normalizeClass = (cls) =>
  String(cls || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .trim();

/**
 * Manual upload pipeline:
 * Roboflow -> Firebase (tilapia_manual/) -> Supabase (ALWAYS insert with status="manual")
 */
export const processTilapiaManualImage = async (file) => {
  try {
    if (!file) throw new Error("No file selected");

    // Convert file to base64
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
    });

    // Send to Roboflow
    const rfRes = await fetch(
      "https://serverless.roboflow.com/aquaponics-esbi4/workflows/tilapia-skin-defect-detection",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: "ev6ADBU7kj3gMX5mdznG",
          inputs: { image: { type: "base64", value: base64 } },
        }),
      }
    );

    const rfJson = await rfRes.json();
    const outputs = Array.isArray(rfJson.outputs) ? rfJson.outputs : [];
    const firstOutput = outputs[0] || {};
    const predictions = firstOutput.prediction?.predictions ?? [];
    const annotatedB64 = firstOutput.bounding_box_visualization?.value ?? null;

    // ✅ CLASS COUNTERS
    let healthy_fish = 0;
    let unhealthy_bloated = 0;
    let unhealthy_eye_bulging = 0;
    let unhealthy_fin_damage = 0;
    let unhealthy_possibly_deceased = 0;
    let unhealthy_redness = 0;
    let unhealthy_scale_damage = 0;

    predictions.forEach((p) => {
      const cls = normalizeClass(p.class);

      if (cls.includes("bloated")) unhealthy_bloated++;
      else if (cls.includes("eye bulging")) unhealthy_eye_bulging++;
      else if (cls.includes("fin damage")) unhealthy_fin_damage++;
      else if (cls.includes("possibly deceased")) unhealthy_possibly_deceased++;
      else if (cls.includes("redness")) unhealthy_redness++;
      else if (cls.includes("scale damage")) unhealthy_scale_damage++;
      else if (cls === "healthy fish") healthy_fish++;
    });

    const totalUnhealthy =
      unhealthy_bloated +
      unhealthy_eye_bulging +
      unhealthy_fin_damage +
      unhealthy_possibly_deceased +
      unhealthy_redness +
      unhealthy_scale_damage;

    let health = "Unknown";
    if (healthy_fish > 0 && totalUnhealthy === 0) health = "Healthy";
    else if (totalUnhealthy > 0) health = "Unhealthy";

    // Upload image to Firebase (so UI can show annotated image)
    const filename = `manual_tilapia_${formatFilenameTimestamp()}.jpg`;
    const storageRef = ref(storage, `tilapia_manual/${filename}`);

    const bytes = Uint8Array.from(atob(annotatedB64 || base64), (c) =>
      c.charCodeAt(0)
    );
    await uploadBytes(storageRef, bytes, { contentType: "image/jpeg" });
    const imageUrl = await getDownloadURL(storageRef);

    // ✅ ALWAYS INSERT INTO SUPABASE (manual is manual)
    const { error: insertErr } = await supabase.from("tilapia_detections").insert({
      healthy_fish,
      unhealthy_bloated,
      unhealthy_eye_bulging,
      unhealthy_fin_damage,
      unhealthy_possibly_deceased,
      unhealthy_redness,
      unhealthy_scale_damage,
      status: "manual", // ✅ ALWAYS manual for file upload
      image_url: imageUrl,
      raw_json: predictions,
    });

    if (insertErr) {
      console.error("Supabase insert error:", insertErr);
      throw new Error(insertErr.message || "Failed to insert tilapia detection.");
    }

    const annotatedImageDataUrl = annotatedB64
      ? `data:image/jpeg;base64,${annotatedB64}`
      : null;

    return {
      filename,
      imageUrl,
      predictions,
      health,
      annotatedImage: annotatedImageDataUrl,
      totalUnhealthy,
      counts: {
        healthy_fish,
        unhealthy_bloated,
        unhealthy_eye_bulging,
        unhealthy_fin_damage,
        unhealthy_possibly_deceased,
        unhealthy_redness,
        unhealthy_scale_damage,
      },
    };
  } catch (err) {
    console.error("Error in processTilapiaManualImage:", err);
    throw err;
  }
};