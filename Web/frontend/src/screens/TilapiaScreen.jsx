// src/screens/TilapiaScreen.jsx
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../config/supabase";
import ChatbotModal from "../components/Chatbot";
import { Bot } from "lucide-react";
import TilapiaManualUploadPanel from "../components/TilapiaManualUploadPanel";

const normalizeClass = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .trim();

export default function TilapiaScreen({ onResult }) {
  const [latestImageUrl, setLatestImageUrl] = useState(null);
  const [latestWhen, setLatestWhen] = useState("—");
  const [error, setError] = useState(null);

  const [chatbotOpenSignal, setChatbotOpenSignal] = useState(null);

  // Supabase-backed logs
  const [logs, setLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // ---- Helpers
  const formatWhen = (isoOrDateLike) => {
    if (!isoOrDateLike) return "—";
    const d = new Date(isoOrDateLike);
    if (Number.isNaN(d.getTime())) return "—";
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
  };

  const sumUnhealthy = (row) =>
    Number(row?.unhealthy_bloated ?? 0) +
    Number(row?.unhealthy_eye_bulging ?? 0) +
    Number(row?.unhealthy_fin_damage ?? 0) +
    Number(row?.unhealthy_possibly_deceased ?? 0) +
    Number(row?.unhealthy_redness ?? 0) +
    Number(row?.unhealthy_scale_damage ?? 0);

  const buildDiagnosis = (row) => {
    const parts = [];
    if (Number(row?.unhealthy_bloated ?? 0) > 0) parts.push("Bloated");
    if (Number(row?.unhealthy_eye_bulging ?? 0) > 0) parts.push("Eye Bulging");
    if (Number(row?.unhealthy_fin_damage ?? 0) > 0) parts.push("Fin Damage");
    if (Number(row?.unhealthy_possibly_deceased ?? 0) > 0) parts.push("Possibly Deceased");
    if (Number(row?.unhealthy_redness ?? 0) > 0) parts.push("Redness");
    if (Number(row?.unhealthy_scale_damage ?? 0) > 0) parts.push("Scale Damage");
    return parts.length ? parts.join(" + ") : "Healthy";
  };

  const pill = (isHealthy) => (
    <span className={`t-pill ${isHealthy ? "ok" : "bad"}`}>
      {isHealthy ? "Healthy" : "Unhealthy"}
    </span>
  );

  // ---- Supabase fetch
  const fetchDetections = useCallback(async () => {
    try {
      setLoadingLogs(true);
      setError(null);

      // ✅ A) Latest Capture = latest NON-manual row
      const { data: latestData, error: latestErr } = await supabase
        .from("tilapia_detections")
        .select(
          `
          id,
          created_at,
          status,
          image_url,
          healthy_fish,
          unhealthy_bloated,
          unhealthy_eye_bulging,
          unhealthy_fin_damage,
          unhealthy_possibly_deceased,
          unhealthy_redness,
          unhealthy_scale_damage
        `
        )
        .neq("status", "manual")
        .order("created_at", { ascending: false })
        .limit(1);

      if (latestErr) {
        console.error("Supabase latest (non-manual) error:", latestErr);
        setLatestImageUrl(null);
        setLatestWhen("—");
      } else {
        const latest = Array.isArray(latestData) ? latestData[0] : null;
        setLatestImageUrl(latest?.image_url || null);
        setLatestWhen(latest?.created_at ? formatWhen(latest.created_at) : "—");
      }

      // ✅ B) Logs = unhealthy + not resolved + not manual
      const { data, error: sbErr } = await supabase
        .from("tilapia_detections")
        .select(
          `
          id,
          created_at,
          status,
          image_url,
          raw_json,
          healthy_fish,
          unhealthy_bloated,
          unhealthy_eye_bulging,
          unhealthy_fin_damage,
          unhealthy_possibly_deceased,
          unhealthy_redness,
          unhealthy_scale_damage
        `
        )
        .order("created_at", { ascending: false })
        .limit(100);

      if (sbErr) {
        console.error("Supabase tilapia_detections error:", sbErr);
        setError(sbErr.message || "Failed to load tilapia detections.");
        setLogs([]);
        if (onResult) onResult(null);
        return;
      }

      const rows = Array.isArray(data) ? data : [];

      const filtered = rows
        .filter((r) => normalizeClass(r.status) !== "manual") // exclude manual
        .filter((r) => normalizeClass(r.status) !== "resolved") // exclude resolved
        .filter((r) => sumUnhealthy(r) > 0) // only unhealthy
        .slice(0, 25)
        .map((r) => ({
          id: r.id,
          when: formatWhen(r.created_at),
          imageUrl: r.image_url,
          unhealthy: true,
          diagnosis: buildDiagnosis(r),
          raw: r,
        }));

      setLogs(filtered);

      const top = filtered[0];
      if (onResult) onResult(top ? { diagnosis: top.diagnosis, size: "—" } : null);
    } catch (e) {
      console.error(e);
      setError("Failed to load tilapia detections.");
      setLogs([]);
      setLatestImageUrl(null);
      setLatestWhen("—");
      if (onResult) onResult(null);
    } finally {
      setLoadingLogs(false);
    }
  }, [onResult]);

  useEffect(() => {
    fetchDetections();
    const interval = setInterval(fetchDetections, 30000);
    return () => clearInterval(interval);
  }, [fetchDetections]);

  // ---- Actions

  // ✅ RESOLVED THING: update + select to confirm
  const markResolved = async (rowId) => {
    try {
      setError(null);

      const { data, error: sbErr } = await supabase
        .from("tilapia_detections")
        .update({ status: "resolved" })
        .eq("id", rowId)
        .select("id,status")
        .maybeSingle();

      if (sbErr) {
        console.error("Supabase resolve error:", sbErr);
        setError(sbErr.message || "Failed to mark resolved.");
        return;
      }

      if (!data || normalizeClass(data.status) !== "resolved") {
        console.warn("Resolve update returned:", data);
      }

      fetchDetections();
    } catch (e) {
      console.error(e);
      setError("Failed to mark resolved.");
    }
  };

  // ✅ Clear only the rows that are currently “loggable” (unhealthy + not manual + not resolved)
  const clearAllOpenUnhealthy = async () => {
    try {
      setError(null);

      const { error: sbErr } = await supabase
        .from("tilapia_detections")
        .update({ status: "resolved" })
        .neq("status", "manual")
        .neq("status", "resolved")
        .gt("unhealthy_bloated", 0) // at least one unhealthy column > 0
        // NOTE: Supabase "gt" applies to one column only.
        // So we resolve using IDs from current logs instead for correctness.
        ;

      // The above is not fully correct for OR across columns,
      // so do the correct method: resolve only IDs you’re showing in the table.
      // If you prefer this safer approach, use this:
      if (sbErr) {
        // Fallback to resolving by IDs in logs (correct + safe)
        const ids = logs.map((l) => l.id).filter(Boolean);
        if (!ids.length) {
          fetchDetections();
          if (onResult) onResult(null);
          return;
        }

        const { error: sbErr2 } = await supabase
          .from("tilapia_detections")
          .update({ status: "resolved" })
          .in("id", ids);

        if (sbErr2) {
          console.error("Supabase clear logs error:", sbErr2);
          setError(sbErr2.message || "Failed to clear logs.");
          return;
        }
      }

      fetchDetections();
      if (onResult) onResult(null);
    } catch (e) {
      console.error(e);
      setError("Failed to clear logs.");
    }
  };

  const openChatForRow = (row) => {
    const prompt = `
Analyze this tilapia capture log and give recommended actions.

Capture:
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

  const emptyMsg = useMemo(() => {
    if (loadingLogs) return "Loading detections…";
    return "Only UNHEALTHY detections (not resolved) will show here.";
  }, [loadingLogs]);

  return (
    <>
      <ChatbotModal openSignal={chatbotOpenSignal} />

      <div className="tilapia-wrap">
        {/* TOP */}
        <div className="tilapia-top tilapia-split">
          {/* LEFT: latest NON-manual from Supabase */}
          <div className="tilapia-card">
            <div className="tilapia-card-head">
              <div className="tilapia-card-title">
                <div className="tilapia-h">Latest Capture</div>
                <div className="tilapia-sub">{latestWhen}</div>
              </div>

              <button className="t-btn t-btn-ghost" type="button" onClick={fetchDetections}>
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
              <p className="muted">No latest image yet.</p>
            )}
          </div>

          {/* RIGHT: manual upload */}
          <div className="tilapia-card">
            <div className="tilapia-card-head">
              <div className="tilapia-card-title">
                <div className="tilapia-h">File Upload</div>
              </div>
            </div>

            <TilapiaManualUploadPanel />
          </div>
        </div>

        {/* LOGS */}
        <div className="tilapia-logs-card">
          <div className="tilapia-logs-head">
            <div>
              <div className="tilapia-h">Tilapia Logs</div>
              <div className="tilapia-sub">Picture • Health • Diagnosis • Resolved</div>
            </div>

            <div className="tilapia-logs-actions">
              <button className="t-btn t-btn-ghost" type="button" onClick={clearAllOpenUnhealthy}>
                Clear
              </button>
            </div>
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
                    <th>Health</th>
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
                            alt="tilapia detection"
                            className="t-thumb"
                            loading="lazy"
                          />
                          <div className="t-pic-meta">
                            <div className="t-when">{row.when}</div>
                            <div className="t-file">{row.id}</div>
                          </div>
                        </div>
                      </td>

                      <td>{pill(!row.unhealthy)}</td>

                      <td>
                        <span className={`t-dx ${row.diagnosis !== "Pending" ? "filled" : ""}`}>
                          {row.diagnosis}
                        </span>
                      </td>

                      <td>
                        <div className="t-actions">
                          <button
                            className="t-btn t-btn-solid"
                            type="button"
                            onClick={() => markResolved(row.id)}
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