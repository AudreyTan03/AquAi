// src/screens/PlantScreen.jsx
import React, { useEffect, useState, useCallback } from "react";
import { ref, listAll, getDownloadURL } from "firebase/storage";
import { storage } from "../config/firebase";
import ChatbotModal from "../components/Chatbot";
import { Bot } from "lucide-react";
import { processPlantImage } from "../utils/uploadPlant";

export default function PlantScreen({ onResult }) {
  const [latestImageUrl, setLatestImageUrl] = useState(null);
  const [latestFilename, setLatestFilename] = useState(null);
  const [error, setError] = useState(null);
  const [chatbotOpenSignal, setChatbotOpenSignal] = useState(null);

  const [logs, setLogs] = useState(() => {
    const saved = localStorage.getItem("plantLogs");
    try {
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const extractTimestamp = (filename) => {
    const match = filename?.match(
      /plant_(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2}-\d{2})/,
    );
    if (!match) return 0;
    const date = match[1];
    const time = match[2].replace(/-/g, ":");
    return new Date(`${date} ${time}`).getTime();
  };

  const formatWhen = (filename) => {
    const match = filename?.match(
      /plant_(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2}-\d{2})/,
    );
    if (!match) return "—";
    return `${match[1]} ${match[2].replace(/-/g, ":")}`;
  };

  const saveLogs = (next) => {
    setLogs(next);
    localStorage.setItem("plantLogs", JSON.stringify(next));
  };

  const toggleResolved = (id) => {
    const next = logs.map((l) =>
      l.id === id
        ? {
            ...l,
            resolved: !l.resolved,
            resolvedAt: !l.resolved ? Date.now() : null,
          }
        : l,
    );
    saveLogs(next);

    const latestUnresolved = next.find((x) => !x.resolved);
    if (onResult) {
      onResult(latestUnresolved ? { health: latestUnresolved.health } : null);
    }
  };

  const addLogIfNew = useCallback(
    (imageUrl, filename) => {
      if (!filename) return;
      const exists = logs.some((l) => l.filename === filename);
      if (exists) return;

      const health = "Healthy"; // Placeholder - can be updated via your AI detection

      const newLog = {
        id: `${Date.now()}_${Math.random().toString(16).slice(2)}`,
        when: formatWhen(filename),
        filename,
        imageUrl,
        health,
        resolved: false,
        resolvedAt: null,
      };

      const next = [newLog, ...logs].slice(0, 25);
      saveLogs(next);

      if (onResult) onResult({ health });
    },
    [logs, onResult],
  );

  const fetchLatestImage = useCallback(async () => {
    try {
      const folderRef = ref(storage, "plant");
      const response = await listAll(folderRef);

      if (!response.items.length) {
        setLatestImageUrl(null);
        setLatestFilename(null);
        setError("No plant images found in Storage.");
        return;
      }

      const latest = response.items
        .slice()
        .sort((a, b) => extractTimestamp(b.name) - extractTimestamp(a.name))[0];

      const url = await getDownloadURL(latest);
      setLatestImageUrl(url);
      setLatestFilename(latest.name);
      setError(null);

      addLogIfNew(url, latest.name);
    } catch (err) {
      console.error(err);
      setError("Failed to fetch latest plant image.");
    }
  }, [addLogIfNew]);

  useEffect(() => {
    fetchLatestImage();
    const interval = setInterval(fetchLatestImage, 30000);
    return () => clearInterval(interval);
  }, [fetchLatestImage]);

  const openChatForRow = (row) => {
    const prompt = `
Analyze this plant health log for my Aquaponics system and give recommended actions.

Capture:
- Filename: ${row.filename}
- Date/Time: ${row.when}
- Current Health Status: ${row.health}

Provide:
1) Potential nutrient deficiencies (e.g., Nitrogen, Iron) based on visual health.
2) Immediate adjustments to water flow or lighting.
3) How this might affect the Tilapia in the tank.
`.trim();
    setChatbotOpenSignal({ open: true, prompt, nonce: Date.now() });
  };

  const handleUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setError(null);

    try {
      const result = await processPlantImage(file);

      // Add to frontend log
      addLogIfNew(result.imageUrl, result.filename, result.health);
      console.log("Upload successful:", result);
    } catch (err) {
      console.error("Upload failed:", err);
      setError("Upload failed");
    }
  };

  return (
    <>
      <ChatbotModal openSignal={chatbotOpenSignal} />

      <div className="tilapia-wrap">
        <div className="t-upload-wrapper">
          <label className="t-btn t-btn-solid" htmlFor="plant-upload">
            Upload Plant Image
          </label>
          <input
            id="plant-upload"
            type="file"
            accept="image/*"
            onChange={handleUpload}
            style={{ display: "none" }}
          />
        </div>
        {/* Latest Image */}
        <div className="tilapia-card">
          <div className="tilapia-card-head">
            <div>
              <div className="tilapia-h">Latest Plant Capture</div>
              <div className="tilapia-sub">
                {latestFilename
                  ? formatWhen(latestFilename)
                  : "No recent images"}
              </div>
            </div>
            <button className="t-btn t-btn-ghost" onClick={fetchLatestImage}>
              Refresh
            </button>
          </div>

          {error && <p className="error-msg">{error}</p>}
          {latestImageUrl ? (
            <div className="tilapia-img-wrap">
              <img
                src={latestImageUrl}
                alt="Latest Plant"
                className="tilapia-latest-img tilapia-latest-img--compact"
              />
            </div>
          ) : (
            <p className="muted">Fetching latest image...</p>
          )}
        </div>

        {/* Logs Table */}
        <div className="tilapia-logs-card">
          <div className="tilapia-logs-head">
            <div>
              <div className="tilapia-h">Plant Health Logs</div>
              <div className="tilapia-sub">Picture • Status • Resolved</div>
            </div>
            <button
              className="t-btn t-btn-ghost"
              onClick={() => {
                localStorage.removeItem("plantLogs");
                setLogs([]);
                if (onResult) onResult(null);
              }}
            >
              Clear
            </button>
          </div>

          {logs.length === 0 ? (
            <div className="tilapia-empty">
              <div className="tilapia-empty-title">No logs yet</div>
              <div className="tilapia-empty-sub">
                New plant images will auto-log here.
              </div>
            </div>
          ) : (
            <div className="tilapia-table-wrap">
              <table className="tilapia-table">
                <thead>
                  <tr>
                    <th>Picture</th>
                    <th>Health</th>
                    <th>Resolved</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((row) => (
                    <tr
                      key={row.id}
                      className={row.resolved ? "is-resolved" : ""}
                    >
                      <td>
                        <div className="t-pic-cell">
                          <img
                            src={row.imageUrl}
                            alt={row.filename}
                            className="t-thumb"
                          />
                          <div className="t-pic-meta">
                            <div className="t-when">{row.when}</div>
                            <div className="t-file">{row.filename}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`t-pill ${row.health === "Healthy" ? "ok" : "bad"}`}
                        >
                          {row.health}
                        </span>
                      </td>
                      <td>
                        <div className="t-actions">
                          <button
                            className={`t-btn ${row.resolved ? "t-btn-ghost" : "t-btn-solid"}`}
                            onClick={() => toggleResolved(row.id)}
                          >
                            {row.resolved ? "Undo" : "Mark Resolved"}
                          </button>
                          <button
                            className="t-ai"
                            data-tip="Ask AI"
                            onClick={() => openChatForRow(row)}
                          >
                            <Bot
                              size={16}
                              strokeWidth={2.2}
                              className="t-ai-icon"
                            />
                          </button>
                        </div>
                        {row.resolvedAt && (
                          <div className="t-resolved-at">
                            {new Date(row.resolvedAt).toLocaleString()}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
