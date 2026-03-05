// src/screens/PlantScreen.jsx
import React, { useEffect, useState, useCallback, useMemo } from "react";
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

  // ✅ FIXED: Mark resolved (detect 0 rows updated + optimistic UI + rollback)
  const markResolved = async (row) => {
    try {
      setError(null);

      if (!row?.sbId) {
        setError("Missing Supabase ID (sbId) for this log row.");
        return;
      }

      const sbId = String(row.sbId);

      // optimistic remove
      const prevLogs = logs;
      const next = logs.filter((l) => String(l.sbId) !== sbId && l.id !== row.id);
      saveLogs(next);

      const { error: sbErr, count } = await supabase
        .from("plant_detections")
        .update({ status: "resolved" }, { count: "exact" })
        .eq("id", sbId);

      if (sbErr) {
        console.error("Supabase resolve error:", sbErr);
        setError(sbErr.message || "Failed to mark resolved.");
        saveLogs(prevLogs);
        return;
      }

      if (!count) {
        const { data: check, error: checkErr } = await supabase
          .from("plant_detections")
          .select("id,status,created_at")
          .eq("id", sbId)
          .maybeSingle();

        if (checkErr) {
          console.error("Resolve verify read error:", checkErr);
          setError(
            "Mark Resolved failed (no rows updated). This is usually an RLS permission issue."
          );
        } else {
          setError(
            `Mark Resolved failed (no rows updated). Current status is "${check?.status ?? "null"}". This is usually an RLS permission/ownership issue for some rows.`
          );
        }

        saveLogs(prevLogs);
        return;
      }

      const latestRemaining = next[0];
      if (onResult) {
        onResult(latestRemaining ? { health: latestRemaining.health } : null);
      }
    } catch (e) {
      console.error(e);
      setError("Failed to mark resolved.");
    }
  };

  // ✅ Clear only what you're showing (safe)
  const clearAllOpenUnhealthy = async () => {
    try {
      setError(null);

      const ids = logs.map((l) => String(l.sbId)).filter(Boolean);
      if (!ids.length) {
        localStorage.removeItem("plantLogs");
        setLogs([]);
        if (onResult) onResult(null);
        return;
      }

      const prev = logs;
      localStorage.removeItem("plantLogs");
      setLogs([]);

      const { error: sbErr, count } = await supabase
        .from("plant_detections")
        .update({ status: "resolved" }, { count: "exact" })
        .in("id", ids);

      if (sbErr) {
        console.error("Supabase clear error:", sbErr);
        setError(sbErr.message || "Failed to clear logs.");
        saveLogs(prev);
        return;
      }

      if (!count) {
        setError(
          "Clear failed (no rows updated). This is usually an RLS permission/ownership issue."
        );
        saveLogs(prev);
        return;
      }

      if (onResult) onResult(null);
    } catch (e) {
      console.error(e);
      setError("Failed to clear logs.");
    }
  };

  // ✅ Add log only if Supabase says unhealthy + NOT manual + NOT resolved
  const addLogIfNew = useCallback(
    (imageUrl, filename, sbRow) => {
      if (!filename || !sbRow) return;

      const status = norm(sbRow.status);
      const unhealthyCount = Number(sbRow.unhealthy_count ?? 0);

      if (status === "manual") return;
      if (status === "resolved") return;
      if (unhealthyCount <= 0) return;

      setLogs((prev) => {
        const exists = prev.some((l) => l.sbId === sbRow.id || l.filename === filename);
        if (exists) return prev;

        const newLog = {
          id: `${Date.now()}_${Math.random().toString(16).slice(2)}`,
          sbId: sbRow.id,
          when: formatWhen(filename),
          filename,
          imageUrl,
          health: "Unhealthy",
          // keep a few useful fields for AI prompt
          sb: {
            status: sbRow.status ?? null,
            healthy_count: sbRow.healthy_count ?? null,
            unhealthy_count: sbRow.unhealthy_count ?? null,
            created_at: sbRow.created_at ?? null,
            image_url: sbRow.image_url ?? null,
            // don't store raw_json huge in localStorage
          },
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
  const fetchSupabaseRowForLatest = async (imageUrl, filename) => {
    // 1) Best: match by filename (if you have column)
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

    // 2) Fallback: match by exact image_url
    const { data: byUrl, error: urlErr } = await supabase
      .from("plant_detections")
      .select("id, healthy_count, unhealthy_count, status, created_at, image_url")
      .eq("image_url", imageUrl)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!urlErr && byUrl) return byUrl;

    // 3) Last fallback: latest non-manual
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

  // ✅ Ask AI (old vibe) + with Supabase context
  const openChatForRow = async (row) => {
    try {
      setError(null);

      const sbId = row?.sbId ? String(row.sbId) : null;

      // prefer cached sb info
      let sb = row?.sb || null;

      // if not cached, fetch a small row for better prompt
      if (!sb && sbId) {
        const { data, error: sbErr } = await supabase
          .from("plant_detections")
          .select("id,status,created_at,healthy_count,unhealthy_count,image_url,filename")
          .eq("id", sbId)
          .maybeSingle();

        if (!sbErr && data) sb = data;
      }

      const prompt = `
Analyze this plant health log for my Aquaponics system and give recommended actions.

Capture:
- Supabase ID: ${sbId || "N/A"}
- Filename: ${row.filename || "N/A"}
- Date/Time: ${row.when}
- Current Health Status: ${row.health}
- Image URL: ${row.imageUrl || sb?.image_url || "N/A"}

Detection Summary (from Supabase):
- status: ${sb?.status ?? "N/A"}
- healthy_count: ${sb?.healthy_count ?? "N/A"}
- unhealthy_count: ${sb?.unhealthy_count ?? "N/A"}

Provide:
1) likely issue + quick explanation (nutrients: Nitrogen, Iron, Potassium, etc.)
2) immediate actions (today) for water flow / lighting / nutrients
3) monitoring checklist (next 24-48 hrs)
4) impact on Tilapia + what to watch
5) questions if data is missing
`.trim();

      setChatbotOpenSignal({ open: true, prompt, nonce: Date.now() });
    } catch (e) {
      console.error(e);
      setError("Failed to open Ask AI.");
    }
  };

  const emptyMsg = useMemo(() => {
    return "Only realtime captures that are UNHEALTHY will auto-log here.";
  }, []);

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

            <button className="t-btn t-btn-ghost" type="button" onClick={clearAllOpenUnhealthy}>
              Clear
            </button>
          </div>

          {logs.length === 0 ? (
            <div className="tilapia-empty">
              <div className="tilapia-empty-title">No logs yet</div>
              <div className="tilapia-empty-sub">{emptyMsg}</div>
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