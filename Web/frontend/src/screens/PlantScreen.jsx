import React, { useEffect, useState, useCallback } from "react";
import { ref, listAll, getDownloadURL } from "firebase/storage";
import { storage } from "../config/firebase";

export default function PlantScreen() {
  const [latestImageUrl, setLatestImageUrl] = useState(null);
  const [error, setError] = useState(null);

  // Filename example: plant_2025-11-20_19-06-59.jpg
  const extractTimestamp = (filename) => {
    const match = filename.match(/plant_(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2}-\d{2})/);
    if (!match) return 0;

    const date = match[1];
    const time = match[2].replace(/-/g, ":");
    return new Date(`${date} ${time}`).getTime(); // return number for sorting
  };

  const fetchLatestImage = useCallback(async () => {
    try {
      const folderRef = ref(storage, "plant");
      const response = await listAll(folderRef);

      if (!response.items.length) {
        setLatestImageUrl(null);
        setError("No plant images found in Storage.");
        return;
      }

      // Sort newest-first by timestamp parsed from filename
      const newest = response.items.sort((a, b) => {
        return extractTimestamp(b.name) - extractTimestamp(a.name);
      })[0];

      const url = await getDownloadURL(newest);
      setLatestImageUrl(url);
      setError(null);
    } catch (err) {
      console.error(err);
      setLatestImageUrl(null);
      setError("Failed to fetch latest plant image.");
    }
  }, []);

  useEffect(() => {
    fetchLatestImage();
    const interval = setInterval(fetchLatestImage, 30000); // auto-refresh
    return () => clearInterval(interval);
  }, [fetchLatestImage]);

  return (
    <div className="plant-embed">
      <div className="plant-card">
        {/* <h1 className="plant-title">Latest Plant Image</h1> */}

        {error && <p className="error-msg">{error}</p>}

        {latestImageUrl ? (
          <img
            src={latestImageUrl}
            alt="Latest Plant Capture"
            className="plant-latest-img"
            loading="lazy"
          />
        ) : (
          <p className="muted">Fetching latest image…</p>
        )}
      </div>
    </div>
  );
}
