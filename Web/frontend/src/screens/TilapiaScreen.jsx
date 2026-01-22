import React, { useEffect, useState } from "react";
import { ref, listAll, getDownloadURL } from "firebase/storage";
import { storage } from "../config/firebase";

export default function TilapiaScreen() {
  const [latestImageUrl, setLatestImageUrl] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchLatestImage();

    // auto-refresh every 30 seconds
    const interval = setInterval(fetchLatestImage, 30000);
    return () => clearInterval(interval);
  }, []);

  const fetchLatestImage = async () => {
    try {
      // This uses your Firebase storage initialized in firebase.js
      const folderRef = ref(storage, "tilapia");

      const response = await listAll(folderRef);

      if (!response.items.length) {
        setError("No images found in storage.");
        return;
      }

      // Sort images by timestamp from filename
      const latestFileRef = response.items.sort((a, b) => {
        return extractTimestamp(b.name) - extractTimestamp(a.name);
      })[0];

      const url = await getDownloadURL(latestFileRef);
      setLatestImageUrl(url);
      setError(null);
    } catch (err) {
      console.error(err);
      setError("Failed to fetch latest image.");
    }
  };

  const extractTimestamp = (filename) => {
    // filename example: tilapia_2025-11-20_19-06-59.jpg
    const match = filename.match(
      /tilapia_(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2}-\d{2})/
    );

    if (!match) return 0;

    const date = match[1];
    const time = match[2].replace(/-/g, ":");

    return new Date(`${date} ${time}`);
  };

  return (
    <div className="tilapia-embed">
      <div className="tilapia-card">
        <h1 className="tilapia-title">Latest Tilapia Image</h1>

        {error && <p className="error-msg">{error}</p>}

        {latestImageUrl ? (
          <img
            src={latestImageUrl}
            alt="Latest Tilapia Capture"
            className="tilapia-latest-img"
            style={{ width: "100%", borderRadius: "12px" }}
          />
        ) : (
          <p className="muted">Fetching latest image…</p>
        )}
      </div>
    </div>
  );
}
