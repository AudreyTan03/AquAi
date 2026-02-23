// src/screens/TilapiaScreen.jsx
import React, { useEffect, useState, useCallback } from "react";
import { ref, listAll, getDownloadURL } from "firebase/storage";
import { storage } from "../config/firebase";
import ChatbotModal from "../components/Chatbot";
import { Bot } from "lucide-react";
import TilapiaManualUploadPanel from "../components/TilapiaManualUploadPanel";

export default function TilapiaScreen({ onResult }) {
  const [latestImageUrl, setLatestImageUrl] = useState(null);
  const [latestFilename, setLatestFilename] = useState(null);
  const [error, setError] = useState(null);

  const [chatbotOpenSignal, setChatbotOpenSignal] = useState(null);

  const [logs, setLogs] = useState(() => {
    const saved = localStorage.getItem("tilapiaLogs");
    try {
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const extractTimestamp = (filename) => {
    const match = filename.match(
      /tilapia_(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2}-\d{2})/
    );
    if (!match) return 0;
    const date = match[1];
    const time = match[2].replace(/-/g, ":");
    return new Date(`${date} ${time}`).getTime();
  };

  const formatWhen = (filename) => {
    const match = filename?.match(
      /tilapia_(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2}-\d{2})/
    );
    if (!match) return "—";
    const date = match[1];
    const time = match[2].replace(/-/g, ":");
    return `${date} ${time}`;
  };

  const saveLogs = (next) => {
    setLogs(next);
    localStorage.setItem("tilapiaLogs", JSON.stringify(next));
  };

  const deleteLog = (id) => {
    const next = logs.filter((l) => l.id !== id);
    saveLogs(next);

    const latestRemaining = next[0];
    if (onResult) {
      onResult(
        latestRemaining
          ? { diagnosis: latestRemaining.diagnosis, size: "—" }
          : null
      );
    }
  };

  // ✅ ONLY fetchLatestImage can add logs
  const addLogIfNew = useCallback(
    (imageUrl, filename) => {
      if (!filename) return;

      const exists = logs.some((l) => l.filename === filename);
      if (exists) return;

      const diagnosis = "Pending";
      const unhealthy = true;

      const newLog = {
        id: `${Date.now()}_${Math.random().toString(16).slice(2)}`,
        when: formatWhen(filename),
        filename,
        imageUrl,
        unhealthy,
        diagnosis,
      };

      const next = [newLog, ...logs].slice(0, 25);
      saveLogs(next);

      if (onResult) onResult({ diagnosis, size: "—" });
    },
    [logs, onResult]
  );

  const fetchLatestImage = useCallback(async () => {
    try {
      const folderRef = ref(storage, "tilapia");
      const response = await listAll(folderRef);

      if (!response.items.length) {
        setLatestImageUrl(null);
        setLatestFilename(null);
        setError("No images found in storage.");
        return;
      }

      const latestFileRef = response.items
        .slice()
        .sort((a, b) => extractTimestamp(b.name) - extractTimestamp(a.name))[0];

      const url = await getDownloadURL(latestFileRef);

      setLatestImageUrl(url);
      setLatestFilename(latestFileRef.name);
      setError(null);

      // ✅ logs come from realtime ONLY
      addLogIfNew(url, latestFileRef.name);
    } catch (err) {
      console.error(err);
      setLatestImageUrl(null);
      setLatestFilename(null);
      setError("Failed to fetch latest image.");
    }
  }, [addLogIfNew]);

  useEffect(() => {
    fetchLatestImage();
    const interval = setInterval(fetchLatestImage, 30000);
    return () => clearInterval(interval);
  }, [fetchLatestImage]);

  const pill = (ok) => (
    <span className={`t-pill ${ok ? "ok" : "bad"}`}>
      {ok ? "Healthy" : "Unhealthy"}
    </span>
  );

  const openChatForRow = (row) => {
    const prompt = `
Analyze this tilapia capture log and give recommended actions.

Capture:
- Filename: ${row.filename}
- Date/Time: ${row.when}
- Health: ${row.unhealthy ? "Unhealthy" : "Healthy"}
- Diagnosis: ${row.diagnosis}

Provide:
1) likely issue + quick explanation
2) immediate actions (today)
3) monitoring checklist (next 24-48 hrs)
4) questions if data is missing
`.trim();

    setChatbotOpenSignal({ open: true, prompt, nonce: Date.now() });
  };

  return (
    <>
      <ChatbotModal openSignal={chatbotOpenSignal} />

      <div className="tilapia-wrap">
        {/* ✅ Split top into 2 halves */}
        <div className="tilapia-top tilapia-split">
          {/* LEFT: realtime latest capture */}
          <div className="tilapia-card">
            <div className="tilapia-card-head">
              <div className="tilapia-card-title">
                <div className="tilapia-h">Latest Capture</div>
                <div className="tilapia-sub">
                  {latestFilename ? formatWhen(latestFilename) : "—"}
                </div>
              </div>

              <button
                className="t-btn t-btn-ghost"
                onClick={fetchLatestImage}
                type="button"
              >
                Refresh
              </button>
            </div>

            {error && <p className="error-msg">{error}</p>}

            {latestImageUrl ? (
              <div className="tilapia-img-wrap">
                <img
                  src={latestImageUrl}
                  alt="Latest Tilapia Capture"
                  className="tilapia-latest-img tilapia-latest-img--compact"
                  loading="lazy"
                />
              </div>
            ) : (
              <p className="muted">Fetching latest image…</p>
            )}
          </div>

          {/* RIGHT: upload only (manual) */}
          <div className="tilapia-card">
            <div className="tilapia-card-head">
              <div className="tilapia-card-title">
                <div className="tilapia-h">File Upload</div>
                <div className="tilapia-sub">Upload only (not logged)</div>
              </div>
            </div>

            <TilapiaManualUploadPanel />
          </div>
        </div>

        {/* Logs */}
        <div className="tilapia-logs-card">
          <div className="tilapia-logs-head">
            <div>
              <div className="tilapia-h">Tilapia Logs</div>
              <div className="tilapia-sub">
                Picture • Health • Diagnosis • Resolved
              </div>
            </div>

            <div className="tilapia-logs-actions">
              <button
                className="t-btn t-btn-ghost"
                type="button"
                onClick={() => {
                  localStorage.removeItem("tilapiaLogs");
                  setLogs([]);
                  if (onResult) onResult(null);
                }}
              >
                Clear
              </button>
            </div>
          </div>

          {logs.length === 0 ? (
            <div className="tilapia-empty">
              <div className="tilapia-empty-title">No logs yet</div>
              <div className="tilapia-empty-sub">
                Only realtime captures will auto-log here.
              </div>
            </div>
          ) : (
            <div className="tilapia-table-wrap">
              <table className="tilapia-table">
                <thead>
                  <tr>
                    <th>Picture</th>
                    <th>Unhealthy</th>
                    <th>Diagnosis</th>
                    <th>Resolved</th>
                  </tr>
                </thead>

                <tbody>
                  {logs.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="t-pic-cell">
                          <img
                            src={row.imageUrl}
                            alt={row.filename}
                            className="t-thumb"
                            loading="lazy"
                          />
                          <div className="t-pic-meta">
                            <div className="t-when">{row.when}</div>
                            <div className="t-file">{row.filename}</div>
                          </div>
                        </div>
                      </td>

                      <td>{pill(!row.unhealthy)}</td>

                      <td>
                        <span
                          className={`t-dx ${row.diagnosis !== "Pending" ? "filled" : ""}`}
                        >
                          {row.diagnosis}
                        </span>
                      </td>

                      <td>
                        <div className="t-actions">
                          <button
                            className="t-btn t-btn-solid"
                            type="button"
                            onClick={() => deleteLog(row.id)}
                          >
                            Mark Resolved
                          </button>

                          <button
                            className="t-ai"
                            type="button"
                            aria-label="Ask AI"
                            data-tip="Ask AI"
                            onClick={() => openChatForRow(row)}
                          >
                            <Bot size={16} strokeWidth={2.2} className="t-ai-icon" />
                          </button>
                        </div>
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