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

const chooseDisease = ({ bacterialAeromonas, streptococcus, tilv }) => {
  const entries = [
    { key: "TiLV", val: tilv },
    { key: "Streptococcus", val: streptococcus },
    { key: "Bacterial Aeromonas", val: bacterialAeromonas },
  ].sort((a, b) => b.val - a.val);

  return entries[0].val > 0 ? entries[0].key : null;
};

/**
 * Manual upload pipeline:
 * Roboflow -> Firebase (tilapia_manual/) -> Supabase
 * Returns: counts + health + disease + annotatedImage
 */
export const processTilapiaManualImage = async (file) => {
  try {
    if (!file) throw new Error("No file selected");

    // 1) Convert file to base64
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result.split(",")[1]); // base64 only
      reader.onerror = reject;
    });

    // 2) Send to Roboflow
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
    console.log("Roboflow tilapia MANUAL response:", rfJson);

    const outputs = Array.isArray(rfJson.outputs) ? rfJson.outputs : [];
    const firstOutput = outputs[0] || {};

    // Predictions
    const predictions = firstOutput.prediction?.predictions ?? [];

    // Annotated image base64 (optional)
    const annotatedB64 = firstOutput.bounding_box_visualization?.value ?? null;

    // 3) Count fish health/disease (more robust class matching)
    let healthy = 0;
    let bacterialAeromonas = 0;
    let streptococcus = 0;
    let tilv = 0;

    predictions.forEach((p) => {
      const cls = normalizeClass(p.class);

      // ✅ adjust keywords to be resilient
      if (cls.includes("healthy")) healthy++;
      else if (cls.includes("aeromonas")) bacterialAeromonas++;
      else if (cls.includes("streptococcus") || cls.includes("strep")) streptococcus++;
      else if (cls.includes("tilv") || cls.includes("tilapia lake virus")) tilv++;
    });

    const counts = { healthy, bacterialAeromonas, streptococcus, tilv };

    // ✅ HEALTH + DISEASE RULES (IMPORTANT)
    const disease = chooseDisease(counts);

    let health = "Unknown";
    let diagnosis = "No detection";

    const totalDetections = healthy + bacterialAeromonas + streptococcus + tilv;

    if (totalDetections === 0) {
      // Roboflow returned no usable detections (or class mismatch)
      health = "Unknown";
      diagnosis = "No detection";
    } else if (disease) {
      health = "Unhealthy";
      diagnosis = disease;
    } else if (healthy > 0) {
      health = "Healthy";
      diagnosis = "Healthy";
    } else {
      // detections exist but none matched your known labels
      health = "Unknown";
      diagnosis = "Unknown";
    }

    // 4) Upload annotated image to Firebase (DIFFERENT FOLDER)
    const filename = `manual_tilapia_${formatFilenameTimestamp()}.jpg`;
    const storageRef = ref(storage, `tilapia_manual/${filename}`);

    const bytes = Uint8Array.from(atob(annotatedB64 || base64), (c) =>
      c.charCodeAt(0)
    );

    await uploadBytes(storageRef, bytes, { contentType: "image/jpeg" });
    const imageUrl = await getDownloadURL(storageRef);

    // 5) Insert into Supabase
    // (still same table, but flagged manual)
    await supabase.from("tilapia_detections").insert({
      healthy_fish: healthy,
      bacterial_aeromonas_disease: bacterialAeromonas,
      streptococcus: streptococcus,
      tilv: tilv,
      status: "manual",
      image_url: imageUrl,
      raw_json: predictions,
      // optional if your table has these columns; if not, remove them:
      // health,
      // diagnosis,
    });

    const annotatedImageDataUrl = annotatedB64
      ? `data:image/jpeg;base64,${annotatedB64}`
      : null;

    return {
      filename,
      imageUrl,
      counts,
      predictions,
      health,      // "Healthy" | "Unhealthy" | "Unknown"
      disease,     // "TiLV" | "Streptococcus" | "Bacterial Aeromonas" | null
      diagnosis,   // for display
      annotatedImage: annotatedImageDataUrl,
    };
  } catch (err) {
    console.error("Error in processTilapiaManualImage:", err);
    throw err;
  }
};