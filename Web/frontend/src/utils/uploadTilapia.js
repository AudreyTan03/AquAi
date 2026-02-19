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
 * Uploads tilapia image, sends to Roboflow for prediction,
 * uploads annotated image to Firebase, inserts record in Supabase
 */
export const processTilapiaImage = async (file) => {
  try {
    // 1️⃣ Convert file to base64
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
    });

    // 2️⃣ Send to Roboflow
    const rfRes = await fetch(
      "https://serverless.roboflow.com/aquaponics-esbi4/workflows/tilapia-skin-defect-detection",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: "ev6ADBU7kj3gMX5mdznG",
          inputs: { image: { type: "base64", value: base64 } },
        }),
      },
    );

    const rfJson = await rfRes.json();
    console.log("Roboflow tilapia response:", rfJson);

    const outputs = Array.isArray(rfJson.outputs) ? rfJson.outputs : [];
    const firstOutput = outputs[0] || {};

    // Tilapia: predictions are under "prediction.predictions"
    const predictions = firstOutput.prediction?.predictions ?? [];

    // Annotated image base64 (optional)
    const annotatedB64 = firstOutput.bounding_box_visualization?.value ?? null;

    // Count fish health
    let healthy = 0;
    let bacterialAeromonas = 0;
    let streptococcus = 0;
    let tilv = 0;

    predictions.forEach((p) => {
      const cls = (p.class || "").toLowerCase();
      if (cls.includes("healthy")) healthy++;
      else if (cls.includes("bacterial aeromonas")) bacterialAeromonas++;
      else if (cls.includes("streptococcus")) streptococcus++;
      else if (cls.includes("tilv")) tilv++;
    });

    // 4️⃣ Upload annotated image to Firebase
    const filename = `tilapia_${formatFilenameTimestamp()}.jpg`;
    const storageRef = ref(storage, `tilapia/${filename}`);
    const bytes = Uint8Array.from(atob(annotatedB64 || base64), (c) =>
      c.charCodeAt(0),
    );

    await uploadBytes(storageRef, bytes, { contentType: "image/jpeg" });
    const imageUrl = await getDownloadURL(storageRef);

    // 5️⃣ Insert into Supabase
    await supabase.from("tilapia_detections").insert({
      healthy_fish: healthy,
      bacterial_aeromonas_disease: bacterialAeromonas,
      streptococcus: streptococcus,
      tilv: tilv,
      status: "pending",
      image_url: imageUrl,
      raw_json: predictions,
    });

    return {
      filename,
      imageUrl,
      counts: { healthy, bacterialAeromonas, streptococcus, tilv },
      predictions,
    };
  } catch (err) {
    console.error("Error in processTilapiaImage:", err);
    throw err;
  }
};
