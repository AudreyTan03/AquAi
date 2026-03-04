// src/screens/PlantScreen.jsx
import React, { useEffect, useState, useCallback } from "react";
import { ref, listAll, getDownloadURL } from "firebase/storage";
import { storage } from "../config/firebase";
import { supabase } from "../config/supabase";
import ChatbotModal from "../components/Chatbot";
import { Bot } from "lucide-react";
import PlantManualUploadPanel from "../components/PlantManualUploadPanel";

const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .trim();

export default function PlantScreen({ onResult }) {
  const [latestImageUrl, setLatestImageUrl] = useState(null);
  const [latestFilename, setLatestFilename] = useState(null);
  const [error, setError] = useState(null);
  const [chatbotOpenSignal, setChatbotOpenSignal] = useState(null);

  // local UI logs (each row linked to Supabase id via sbId)
  const [logs, setLogs] = useState(() => {
    const saved = localStorage.getItem("plantLogs");
    try {
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // filename example: plant_2026-02-05_22-27-35.jpg
  const extractTimestamp = (filename) => {
    const match = filename?.match(/plant_(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2}-\d{2})/);
    if (!match) return 0;
    const date = match[1];
    const time = match[2].replace(/-/g, ":");
    return new Date(`${date} ${time}`).getTime();
  };

  const formatWhen = (filename) => {
    const match = filename?.match(/plant_(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2}-\d{2})/);
    if (!match) return "—";
    return `${match[1]} ${match[2].replace(/-/g, ":")}`;
  };

  const saveLogs = (next) => {
    setLogs(next);
    localStorage.setItem("plantLogs", JSON.stringify(next));
  };

  // ✅ Mark resolved: updates Supabase status for THAT sbId
  const markResolved = async (row) => {
    try {
      setError(null);

      if (!row?.sbId) {
        setError("Missing Supabase ID (sbId) for this log row.");
        return;
      }

      const { data, error: sbErr } = await supabase
        .from("plant_detections")
        .update({ status: "resolved" })
        .eq("id", row.sbId)
        .select("id,status")
        .maybeSingle();

      if (sbErr) {
        console.error("Supabase resolve error:", sbErr);
        setError(sbErr.message || "Failed to mark resolved.");
        return;
      }

      // sanity check
      if (!data || norm(data.status) !== "resolved") {
        console.warn("Resolve update returned:", data);
      }

      // remove from local UI table
      const next = logs.filter((l) => l.id !== row.id);
      saveLogs(next);

      const latestRemaining = next[0];
      if (onResult) {
        onResult(latestRemaining ? { health: latestRemaining.health } : null);
      }
    } catch (e) {
      console.error(e);
      setError("Failed to mark resolved.");
    }
  };

  // ✅ Add log only if Supabase says unhealthy + NOT manual + NOT resolved
  const addLogIfNew = useCallback(
    (imageUrl, filename, sbRow) => {
      if (!filename || !sbRow) return;

      const status = norm(sbRow.status);
      const unhealthyCount = Number(sbRow.unhealthy_count ?? 0);

      // never log manual uploads
      if (status === "manual") return;

      // don't log resolved / healthy
      if (status === "resolved") return;
      if (unhealthyCount <= 0) return;

      setLogs((prev) => {
        const exists = prev.some(
          (l) => l.sbId === sbRow.id || l.filename === filename
        );
        if (exists) return prev;

        const newLog = {
          id: `${Date.now()}_${Math.random().toString(16).slice(2)}`,
          sbId: sbRow.id, // ✅ reliable supabase pk
          when: formatWhen(filename),
          filename,
          imageUrl,
          health: "Unhealthy",
        };

        const next = [newLog, ...prev].slice(0, 25);
        localStorage.setItem("plantLogs", JSON.stringify(next));

        if (onResult) onResult({ health: "Unhealthy" });
        return next;
      });
    },
    [onResult]
  );

  // ✅ Fetch matching Supabase row for this capture
  // IMPORTANT: Matching by image_url can fail due to Firebase token changes.
  // Best fix is to store filename in Supabase and match by filename.
  // If you don't have filename column yet, this fallback tries by raw_json time order.
  const fetchSupabaseRowForLatest = async (imageUrl, filename) => {
    // 1) Best: match by filename (if you have column)
    // If you don't have filename column, this will just error and we fall back.
    try {
      const { data, error } = await supabase
        .from("plant_detections")
        .select("id, healthy_count, unhealthy_count, status, created_at, image_url, filename")
        .eq("filename", filename)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && data) return data;
    } catch {
      // ignore
    }

    // 2) Fallback: match by exact image_url (may fail if tokenized changes)
    const { data: byUrl, error: urlErr } = await supabase
      .from("plant_detections")
      .select("id, healthy_count, unhealthy_count, status, created_at, image_url")
      .eq("image_url", imageUrl)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!urlErr && byUrl) return byUrl;

    // 3) Last fallback: just get latest non-manual detection row
    const { data: latest, error: lastErr } = await supabase
      .from("plant_detections")
      .select("id, healthy_count, unhealthy_count, status, created_at, image_url")
      .neq("status", "manual")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastErr) {
      console.error("Supabase fallback error:", lastErr);
      return null;
    }
    return latest ?? null;
  };

  const fetchLatestImage = useCallback(async () => {
    try {
      const folderRef = ref(storage, "plant"); // ✅ realtime only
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

      const sbRow = await fetchSupabaseRowForLatest(url, latest.name);
      if (!sbRow) return;

      addLogIfNew(url, latest.name, sbRow);
    } catch (err) {
      console.error(err);
      setLatestImageUrl(null);
      setLatestFilename(null);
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
1) Potential nutrient deficiencies (e.g., Nitrogen, Iron).
2) Immediate adjustments to water flow or lighting.
3) Impact on Tilapia in the tank.
`.trim();

    setChatbotOpenSignal({ open: true, prompt, nonce: Date.now() });
  };

  return (
    <>
      <ChatbotModal openSignal={chatbotOpenSignal} />

      <div className="tilapia-wrap">
        <div className="tilapia-top tilapia-split">
          {/* LEFT: realtime latest capture */}
          <div className="tilapia-card">
            <div className="tilapia-card-head">
              <div>
                <div className="tilapia-h">Latest Plant Capture</div>
                <div className="tilapia-sub">
                  {latestFilename ? formatWhen(latestFilename) : "No recent images"}
                </div>
              </div>

              <button className="t-btn t-btn-ghost" onClick={fetchLatestImage} type="button">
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
                  loading="lazy"
                />
              </div>
            ) : (
              <p className="muted">Fetching latest image…</p>
            )}
          </div>

          {/* RIGHT: manual upload */}
          <div className="tilapia-card">
            <div className="tilapia-card-head">
              <div className="tilapia-card-title">
                <div className="tilapia-h">File Upload</div>
                <div className="tilapia-sub">Upload only (not logged)</div>
              </div>
            </div>

            <PlantManualUploadPanel onResult={onResult} />
          </div>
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
              type="button"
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
                Only realtime captures that are UNHEALTHY will auto-log here.
              </div>
            </div>
          ) : (
            <div className="tilapia-table-wrap">
              <table className="tilapia-table">
                <thead>
                  <tr>
                    <th>Picture</th>
                    <th>Status</th>
                    <th>Resolved</th>
                  </tr>
                </thead>

                <tbody>
                  {logs.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="t-pic-cell">
                          <img src={row.imageUrl} alt={row.filename} className="t-thumb" />
                          <div className="t-pic-meta">
                            <div className="t-when">{row.when}</div>
                            <div className="t-file">{row.filename}</div>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className="t-pill bad">{row.health}</span>
                      </td>

                      <td>
                        <div className="t-actions">
                          <button
                            className="t-btn t-btn-solid"
                            type="button"
                            onClick={() => markResolved(row)}
                          >
                            Mark Resolved
                          </button>

                          <button className="t-ai" type="button" onClick={() => openChatForRow(row)}>
                            <Bot size={16} strokeWidth={2.2} />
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