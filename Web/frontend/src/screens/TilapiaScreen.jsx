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

const toNum = (v) => {
  if (v == null) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const safeJson = (v) => {
  if (!v) return null;
  if (typeof v === "object") return v;
  if (typeof v === "string") {
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  }
  return null;
};

// Pull count from either column OR raw_json (supports different shapes)
const getCount = (row, key) => {
  // 1) direct column
  const direct = toNum(row?.[key]);
  if (direct > 0) return direct;

  // 2) raw_json object/string
  const j = safeJson(row?.raw_json);
  if (!j) return 0;

  // common shapes:
  // a) { unhealthy_possibly_deceased: 1 }
  if (toNum(j?.[key]) > 0) return toNum(j?.[key]);

  // b) { counts: { unhealthy_possibly_deceased: 1 } }
  if (toNum(j?.counts?.[key]) > 0) return toNum(j?.counts?.[key]);

  // c) { result: { unhealthy_possibly_deceased: 1 } }
  if (toNum(j?.result?.[key]) > 0) return toNum(j?.result?.[key]);

  // d) { predictions: [{ class: "unhealthy_possibly_deceased", count: 1 }, ...] }
  const preds = Array.isArray(j?.predictions) ? j.predictions : null;
  if (preds) {
    const hit = preds.find((p) => normalizeClass(p?.class) === normalizeClass(key));
    if (hit) return toNum(hit?.count ?? hit?.confidence ?? 1);
  }

  return 0;
};

export default function TilapiaScreen({ onResult }) {
  const [latestImageUrl, setLatestImageUrl] = useState(null);
  const [latestWhen, setLatestWhen] = useState("—");
  const [error, setError] = useState(null);
  const [chatbotOpenSignal, setChatbotOpenSignal] = useState(null);

  const [logs, setLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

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
    getCount(row, "unhealthy_bloated") +
    getCount(row, "unhealthy_eye_bulging") +
    getCount(row, "unhealthy_fin_damage") +
    getCount(row, "unhealthy_possibly_deceased") +
    getCount(row, "unhealthy_redness") +
    getCount(row, "unhealthy_scale_damage");

  const buildDiagnosis = (row) => {
    const parts = [];
    if (getCount(row, "unhealthy_bloated") > 0) parts.push("Bloated");
    if (getCount(row, "unhealthy_eye_bulging") > 0) parts.push("Eye Bulging");
    if (getCount(row, "unhealthy_fin_damage") > 0) parts.push("Fin Damage");
    if (getCount(row, "unhealthy_possibly_deceased") > 0) parts.push("Possibly Deceased");
    if (getCount(row, "unhealthy_redness") > 0) parts.push("Redness");
    if (getCount(row, "unhealthy_scale_damage") > 0) parts.push("Scale Damage");
    return parts.length ? parts.join(" + ") : "Healthy";
  };

  const pill = (isHealthy) => (
    <span className={`t-pill ${isHealthy ? "ok" : "bad"}`}>
      {isHealthy ? "Healthy" : "Unhealthy"}
    </span>
  );

  const fetchDetections = useCallback(async () => {
    try {
      setLoadingLogs(true);
      setError(null);

      const { data: latestData, error: latestErr } = await supabase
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
        .limit(200);

      if (sbErr) {
        console.error("Supabase tilapia_detections error:", sbErr);
        setError(sbErr.message || "Failed to load tilapia detections.");
        setLogs([]);
        if (onResult) onResult(null);
        return;
      }

      const rows = Array.isArray(data) ? data : [];

      const filtered = rows
        .filter((r) => normalizeClass(r.status) !== "manual")
        .filter((r) => normalizeClass(r.status) !== "resolved")
        .filter((r) => sumUnhealthy(r) > 0)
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

  const markResolved = async (rowId) => {
    try {
      setError(null);
      const id = String(rowId);

      setLogs((prev) => prev.filter((l) => String(l.id) !== id));

      const { error: sbErr, count } = await supabase
        .from("tilapia_detections")
        .update({ status: "resolved" }, { count: "exact" })
        .eq("id", id);

      if (sbErr) {
        console.error("Supabase resolve error:", sbErr);
        setError(sbErr.message || "Failed to mark resolved.");
        fetchDetections();
        return;
      }

      if (!count) {
        const { data: check, error: checkErr } = await supabase
          .from("tilapia_detections")
          .select("id,status,created_at")
          .eq("id", id)
          .maybeSingle();

        if (checkErr) {
          console.error("Resolve verify read error:", checkErr);
          setError("Mark Resolved failed (no rows updated). This is usually an RLS permission issue.");
        } else {
          setError(
            `Mark Resolved failed (no rows updated). Current status is "${check?.status ?? "null"}". This is usually an RLS permission/ownership issue for older rows.`
          );
        }

        fetchDetections();
        return;
      }

      fetchDetections();
    } catch (e) {
      console.error(e);
      setError("Failed to mark resolved.");
      fetchDetections();
    }
  };

  const clearAllOpenUnhealthy = async () => {
    try {
      setError(null);

      const ids = logs.map((l) => String(l.id)).filter(Boolean);
      if (!ids.length) {
        fetchDetections();
        if (onResult) onResult(null);
        return;
      }

      setLogs([]);

      const { error: sbErr, count } = await supabase
        .from("tilapia_detections")
        .update({ status: "resolved" }, { count: "exact" })
        .in("id", ids);

      if (sbErr) {
        console.error("Supabase clear logs error:", sbErr);
        setError(sbErr.message || "Failed to clear logs.");
        fetchDetections();
        return;
      }

      if (!count) {
        setError("Clear failed (no rows updated). This is usually an RLS permission/ownership issue.");
        fetchDetections();
        return;
      }

      fetchDetections();
      if (onResult) onResult(null);
    } catch (e) {
      console.error(e);
      setError("Failed to clear logs.");
      fetchDetections();
    }
  };

  const openChatForRow = (row) => {
    const raw = row?.raw || {};
    const breakdown = [
      `Healthy Fish: ${toNum(raw.healthy_fish)}`,
      `Bloated: ${getCount(raw, "unhealthy_bloated")}`,
      `Eye Bulging: ${getCount(raw, "unhealthy_eye_bulging")}`,
      `Fin Damage: ${getCount(raw, "unhealthy_fin_damage")}`,
      `Possibly Deceased: ${getCount(raw, "unhealthy_possibly_deceased")}`,
      `Redness: ${getCount(raw, "unhealthy_redness")}`,
      `Scale Damage: ${getCount(raw, "unhealthy_scale_damage")}`,
    ].join("\n");

    const prompt = `
Analyze this tilapia capture log and give recommended actions.

Capture:
- Date/Time: ${row.when}
- Health: ${row.unhealthy ? "Unhealthy" : "Healthy"}
- Diagnosis: ${row.diagnosis}
- Supabase ID: ${row.id}

Detection Breakdown:
${breakdown}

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
    return "Only UNHEALTHY detections will show here.";
  }, [loadingLogs]);

  return (
    <>
      <ChatbotModal openSignal={chatbotOpenSignal} />

      <div className="tilapia-wrap">
        <div className="tilapia-top tilapia-split">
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

          <div className="tilapia-card">
            <div className="tilapia-card-head">
              <div className="tilapia-card-title">
                <div className="tilapia-h">File Upload</div>
              </div>
            </div>

            <TilapiaManualUploadPanel />
          </div>
        </div>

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
                          <img src={row.imageUrl} alt="tilapia detection" className="t-thumb" loading="lazy" />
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
                          <button className="t-btn t-btn-solid" type="button" onClick={() => markResolved(row.id)}>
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