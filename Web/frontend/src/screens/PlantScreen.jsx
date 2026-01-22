import React, { useEffect, useState } from "react";
import { ref, listAll, getDownloadURL } from "firebase/storage";
import { storage } from "../config/firebase";

export default function PlantScreen() {
  const [latestImageUrl, setLatestImageUrl] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchLatestImage();

    const interval = setInterval(fetchLatestImage, 30000); // auto-refresh
    return () => clearInterval(interval);
  }, []);

  const fetchLatestImage = async () => {
    try {
      // 🔥 camera2 folder
      const folderRef = ref(storage, "plant");

      const response = await listAll(folderRef);

      if (!response.items.length) {
        setError("No plant images found in Storage.");
        return;
      }

      // Sort descending by timestamp in filename
      const newest = response.items.sort((a, b) => {
        const tA = extractTimestamp(a.name);
        const tB = extractTimestamp(b.name);
        return tB - tA;
      })[0];

      const url = await getDownloadURL(newest);
      setLatestImageUrl(url);
      setError(null);
    } catch (err) {
      console.error(err);
      setError("Failed to fetch latest plant image.");
    }
  };

  // Filename example: plant_2025-11-20_19-06-59.jpg
  const extractTimestamp = (filename) => {
    const parts = filename.split("_");
    if (parts.length < 3) return 0;

    return new Date(
      `${parts[1]} ${parts[2].replace(".jpg", "").replace(/-/g, ":")}`,
    );
  };

  return (
    <div className="plant-embed">
      <div className="plant-card">
        <h1 className="plant-title">Latest Plant Image</h1>

        {error && <p className="error-msg">{error}</p>}

        {latestImageUrl ? (
          <img
            src={latestImageUrl}
            alt="Latest Plant Capture"
            className="plant-latest-img"
            style={{ width: "100%", borderRadius: "12px" }}
          />
        ) : (
          <p className="muted">Fetching latest image…</p>
        )}
      </div>
    </div>
  );
}
