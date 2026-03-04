// src/utils/uploadPlantManual.js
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

/**
 * Manual plant pipeline (SAME AS processPlantImage):
 * - Convert file -> base64
 * - Send to Roboflow
 * - Count Healthy vs Unhealthy
 * - Upload annotated image to Firebase BUT in plant_manual/
 * - Insert record in Supabase (flagged as manual)
 */
export const processPlantManualImage = async (file) => {
  try {
    if (!file) throw new Error("No file selected");

    // 1️⃣ Convert file to base64 for Roboflow
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result.split(",")[1]); // remove header
      reader.onerror = reject;
    });

    // 2️⃣ Send to Roboflow
    const rfRes = await fetch(
      "https://serverless.roboflow.com/infer/workflows/aquaponics-esbi4/custom-workflow-3",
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
    console.log("Roboflow PLANT MANUAL response:", rfJson);

    // 3️⃣ Extract predictions safely
    const outputs = rfJson.outputs ?? [];
    const firstOutput = outputs[0] ?? {};
    const predictionsArray = firstOutput?.predictions?.predictions ?? [];

    // 4️⃣ Count Healthy vs Unhealthy (✅ FIX: check 'unhealthy' first)
    let healthy = 0;
    let unhealthy = 0;

    predictionsArray.forEach((p) => {
      const label = String(p.class || "").trim().toLowerCase();

      if (label === "unhealthy plant") unhealthy += 1;
      else if (label === "healthy plant") healthy += 1;
    });

    // Derived health label
    const total = healthy + unhealthy;
    const health = total === 0 ? "Unknown" : unhealthy > 0 ? "Unhealthy" : "Healthy";

    console.log("Plant count check:", { healthy, unhealthy, health });
    // (If you prefer majority-rule, use: healthy >= unhealthy ? "Healthy" : "Unhealthy")

    // 5️⃣ Upload annotated image to Firebase (plant_manual/)
    const annotatedB64 = firstOutput?.bounding_box_visualization?.value ?? null;
    const filename = `manual_plant_${formatFilenameTimestamp()}.jpg`;
    const storageRef = ref(storage, `plant_manual/${filename}`);

    const bytes = Uint8Array.from(atob(annotatedB64 || base64), (c) =>
      c.charCodeAt(0)
    );

    await uploadBytes(storageRef, bytes, { contentType: "image/jpeg" });
    const imageUrl = await getDownloadURL(storageRef);

    // for UI preview (img src)
    const annotatedImageDataUrl = annotatedB64
      ? `data:image/jpeg;base64,${annotatedB64}`
      : null;

    // 6️⃣ Save data to Supabase (flag manual + ✅ store filename)
    const { error: sbErr } = await supabase.from("plant_detections").insert({
      filename, // ✅ requires the filename column you added
      unhealthy_count: unhealthy,
      healthy_count: healthy,
      status: "manual",
      image_url: imageUrl,
      raw_json: predictionsArray,
    });

    if (sbErr) {
      console.error("Supabase insert error (plant manual):", sbErr);
    }

    return {
      filename,
      imageUrl,
      health,
      counts: { unhealthy, healthy },
      predictions: predictionsArray,
      annotatedImage: annotatedImageDataUrl,
    };
  } catch (err) {
    console.error("Error in processPlantManualImage:", err);
    throw err;
  }
};