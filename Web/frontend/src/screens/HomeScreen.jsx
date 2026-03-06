import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../config/supabase";
import Sidebar from "../components/Sidebar";
import "../css/dashboard.css";
import Charts from "../components/Charts";
import HealthRangeBar from "../components/HealthRangeBar";
import { useRealtimeAquaponics } from "../hooks/useRealtimeAquaponics";
import InAppToasts from "../components/InAppToasts";
import TilapiaScreen from "./TilapiaScreen";
import PlantScreen from "./PlantScreen";

const TANK_DEPTH_CM = 40;
const WATER_LEVEL_BASELINE = 20;
const WATER_LEVEL_TOL = 5;
const AMMONIA_BAD_ABOVE = 100;
const AMMONIA_BAR_MAX = 150;

// UPDATED: pH standard
const PH_MIN = 6;
const PH_MAX = 9;

const WATER_CHANGE_TABLE = "control_commands";
const WATER_CHANGE_COMMAND = "partial_water_change";
const WATER_CHANGE_POLL_MS = 30000;

const HomeScreen = () => {
  const [data, setData] = useState(null);
  const [pred, setPred] = useState({
    ph: null,
    temp: null,
    ammonia: null,
    level: null,
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const [plantDetectionSummary, setPlantDetectionSummary] = useState(() => {
    try {
      const s = localStorage.getItem("plantDetectionSummary");
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });

  const [tilapiaDetectionSummary, setTilapiaDetectionSummary] = useState(() => {
    try {
      const s = localStorage.getItem("tilapiaDetectionSummary");
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });

  // Water change logs state
  const [waterChangeLogs, setWaterChangeLogs] = useState([]);
  const [waterLogsError, setWaterLogsError] = useState(null);

  // IMPORTANT: separate "initial loading" vs "background syncing"
  const [waterLogsInitialLoading, setWaterLogsInitialLoading] = useState(true);
  const [waterLogsSyncing, setWaterLogsSyncing] = useState(false);

  // Delete UX
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null); // {id, title}

  const toggleSidebar = () => setIsSidebarOpen((s) => !s);
  const { uiNotifs } = useRealtimeAquaponics("sensors");

  /* ── helpers ── */
  const num = (v) => {
    if (v == null) return null;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "string") {
      const m = v.match(/-?\d+(\.\d+)?/);
      return m ? Number(m[0]) : null;
    }
    return null;
  };

  const statusOf = (v, lo, hi) =>
    v == null ? "na" : v < lo ? "low" : v > hi ? "high" : "healthy";

  const statusOfBaseline = (v, base, tol = 0) =>
    v == null ? "na" : Math.abs(v - base) <= tol ? "healthy" : "bad";

  const statusColor = (s) =>
    s === "low"
      ? "#ef4444"
      : s === "high"
      ? "#f59e0b"
      : s === "bad"
      ? "#ef4444"
      : s === "healthy"
      ? "#16a34a"
      : "#d1d5db";

  const statusClass = (s) =>
    ({ healthy: "ok", high: "warn", low: "danger", bad: "danger" }[s] ?? "muted");

  const formatWhen = (iso) => {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "—";
    }
  };

  const formatAgo = (iso) => {
    if (!iso) return "";
    try {
      const diff = Date.now() - new Date(iso).getTime();
      const m = Math.floor(diff / 60000);
      const h = Math.floor(diff / 3600000);
      const d = Math.floor(diff / 86400000);

      if (m < 1) return "just now";
      if (m < 60) return `${m}m ago`;
      if (h < 24) return `${h}h ago`;
      if (d < 7) return `${d}d ago`;
      return formatWhen(iso);
    } catch {
      return "";
    }
  };

  const readWaterLevel = (entry) => {
    const pctValue = num(
      entry?.water_level_percent ??
        entry?.level_percent ??
        entry?.waterLevelPercent
    );
    if (pctValue != null) return { value: pctValue, unit: "%", pct: pctValue };

    const cm =
      num(
        entry?.water_level_cm ??
          entry?.level_cm ??
          entry?.water_height_cm ??
          entry?.height_cm
      ) ??
      (Number.isFinite(num(entry?.distance_cm))
        ? Math.max(0, TANK_DEPTH_CM - num(entry.distance_cm))
        : null);

    if (cm != null) {
      return {
        value: cm,
        unit: "cm",
        pct: TANK_DEPTH_CM ? (cm / TANK_DEPTH_CM) * 100 : null,
      };
    }

    const any = num(entry?.water_level ?? entry?.waterLevel);
    if (any != null) {
      if (any >= 0 && any <= 100) return { value: any, unit: "%", pct: any };
      return {
        value: any,
        unit: "cm",
        pct: TANK_DEPTH_CM ? (any / TANK_DEPTH_CM) * 100 : null,
      };
    }

    return { value: null, unit: "cm", pct: null };
  };

  /* ── sensor + predictions polling ── */
  useEffect(() => {
    const go = async () => {
      try {
        const { data: s } = await supabase
          .from("sensor_logs")
          .select("timestamp,ph,ammonia,water_level,temperature_probe")
          .order("id", { ascending: false })
          .limit(1);

        if (s?.length > 0) {
          const e = s[0];
          setData({
            water_pH: e.ph,
            water_temp: e.temperature_probe,
            ammonia: e.ammonia,
            water_level: e.water_level,
            timestamp: e.timestamp,
          });
        } else {
          setData(null);
        }

        const { data: p } = await supabase
          .from("predictions")
          .select(
            "predicted_ph,predicted_ammonia,predicted_water_level,predicted_temperature_probe"
          )
          .order("id", { ascending: false })
          .limit(1);

        if (p?.length > 0) {
          const x = p[0];
          setPred({
            ph: x.predicted_ph,
            temp: x.predicted_temperature_probe,
            ammonia: x.predicted_ammonia,
            level: x.predicted_water_level,
          });
        } else {
          setPred({ ph: null, temp: null, ammonia: null, level: null });
        }
      } catch {
        setData(null);
        setPred({ ph: null, temp: null, ammonia: null, level: null });
      }
    };

    go();
    const iv = setInterval(go, 30000);
    return () => clearInterval(iv);
  }, []);

  /* ── water logs: non-flicker polling ── */
  const lastFetchAtRef = useRef(0);

  useEffect(() => {
    let alive = true;

    const fetchLogs = async ({ initial = false } = {}) => {
      if (!alive) return;

      const now = Date.now();
      if (!initial && now - lastFetchAtRef.current < 800) return;
      lastFetchAtRef.current = now;

      if (initial) setWaterLogsInitialLoading(true);
      else setWaterLogsSyncing(true);

      setWaterLogsError(null);

      try {
        const { data: rows, error } = await supabase
          .from(WATER_CHANGE_TABLE)
          .select("id,device_id,command,status,created_at")
          .eq("command", WATER_CHANGE_COMMAND)
          .order("created_at", { ascending: false })
          .limit(25);

        if (!alive) return;

        if (error) {
          setWaterLogsError(error.message || "Failed to load logs.");
        } else {
          const next = rows ?? [];
          setWaterChangeLogs((prev) => {
            const prevKey = JSON.stringify(
              prev.map((r) => [r.id, r.status, r.created_at])
            );
            const nextKey = JSON.stringify(
              next.map((r) => [r.id, r.status, r.created_at])
            );
            return prevKey === nextKey ? prev : next;
          });
          setWaterLogsError(null);
        }
      } catch {
        if (!alive) return;
        setWaterLogsError("Unexpected error loading logs.");
      } finally {
        if (!alive) return;
        if (initial) setWaterLogsInitialLoading(false);
        setWaterLogsSyncing(false);
      }
    };

    fetchLogs({ initial: true });
    const t = setInterval(
      () => fetchLogs({ initial: false }),
      WATER_CHANGE_POLL_MS
    );

    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  /* ── optional realtime ── */
  useEffect(() => {
    const channel = supabase
      .channel("wc-logs")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: WATER_CHANGE_TABLE },
        (payload) => {
          const row = payload?.new || payload?.old;
          if (!row) return;
          if (row.command !== WATER_CHANGE_COMMAND) return;

          setWaterChangeLogs((prev) => {
            const copy = [...prev];

            if (payload.eventType === "DELETE") {
              return copy.filter((r) => r.id !== payload.old?.id);
            }

            const idx = copy.findIndex((r) => r.id === row.id);
            if (idx >= 0) {
              copy[idx] = { ...copy[idx], ...row };
            } else {
              copy.unshift(row);
            }

            copy.sort(
              (a, b) =>
                new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            );
            return copy.slice(0, 25);
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  /* ── delete row (optimistic) ── */
  const deleteWaterLog = async (id) => {
    if (!id) return;

    setDeletingId(id);

    let snapshot = null;
    setWaterChangeLogs((prev) => {
      snapshot = prev;
      return prev.filter((r) => r.id !== id);
    });

    try {
      const { error } = await supabase
        .from(WATER_CHANGE_TABLE)
        .delete()
        .eq("id", id);

      if (error) {
        if (snapshot) setWaterChangeLogs(snapshot);
        setWaterLogsError(error.message || "Failed to delete row.");
      }
    } catch {
      if (snapshot) setWaterChangeLogs(snapshot);
      setWaterLogsError("Unexpected error deleting row.");
    } finally {
      setDeletingId(null);
    }
  };

  const phVal = num(data?.water_pH ?? data?.ph ?? data?.pH);
  const tempVal = num(
    data?.water_temp ?? data?.tempC ?? data?.temperature ?? data?.temperatureC
  );
  const ammoniaVal = num(
    data?.ammonia ?? data?.ammoniaPPM ?? data?.NH3 ?? data?.TAN ?? data?.ammonia_tan
  );
  const { value: waterLevelVal, unit: waterLevelUnit } = readWaterLevel(data ?? {});

  const predPhNum = num(pred.ph);
  const predTempNum = num(pred.temp);
  const predAmmoniaNum = num(pred.ammonia);
  const predLevelNum = num(pred.level);

  // UPDATED: pH uses 6 to 9
  const phStatus = statusOf(phVal, PH_MIN, PH_MAX);
  const tempStatus = statusOf(tempVal, 24, 30);
  const ammoniaStatus =
    ammoniaVal == null
      ? "na"
      : ammoniaVal >= AMMONIA_BAD_ABOVE
      ? "high"
      : "healthy";
  const waterLevelStatus = statusOfBaseline(
    waterLevelVal,
    WATER_LEVEL_BASELINE,
    WATER_LEVEL_TOL
  );

  const waterLevelRange = {
    min: 0,
    max: waterLevelUnit === "%" ? 100 : TANK_DEPTH_CM || 40,
    healthyMin: WATER_LEVEL_BASELINE - WATER_LEVEL_TOL,
    healthyMax: WATER_LEVEL_BASELINE + WATER_LEVEL_TOL,
    unit: waterLevelUnit === "%" ? " %" : " cm",
  };

  useEffect(() => {
    if (tilapiaDetectionSummary) {
      localStorage.setItem(
        "tilapiaDetectionSummary",
        JSON.stringify(tilapiaDetectionSummary)
      );
    }
  }, [tilapiaDetectionSummary]);

  useEffect(() => {
    if (plantDetectionSummary) {
      localStorage.setItem(
        "plantDetectionSummary",
        JSON.stringify(plantDetectionSummary)
      );
    }
  }, [plantDetectionSummary]);

  const waterLogsView = useMemo(() => {
    return (waterChangeLogs || []).map((r) => {
      const done = String(r?.status || "").toLowerCase() === "done";
      const title = (r?.command
        ? String(r.command).replace(/_/g, " ")
        : "Water Change"
      ).replace(/\b\w/g, (c) => c.toUpperCase());

      return {
        id: r?.id,
        when: r?.created_at ?? null,
        title,
        note: r?.device_id ? `Device: ${r.device_id}` : "",
        done,
        raw: r,
      };
    });
  }, [waterChangeLogs]);

  const doneCount = waterLogsView.filter((r) => r.done).length;
  const pendingCount = waterLogsView.filter((r) => !r.done).length;
  const lastLog = waterLogsView[0];

  return (
    <>
      <InAppToasts items={uiNotifs || []} />

      {confirmDelete && (
        <div className="wc-modal-backdrop" role="dialog" aria-modal="true">
          <div className="wc-modal">
            <div className="wc-modal-title">Delete this log?</div>
            <div className="wc-modal-sub">
              This will permanently remove <b>{confirmDelete.title}</b>.
            </div>
            <div className="wc-modal-actions">
              <button
                className="wc-btn wc-btn-ghost"
                onClick={() => setConfirmDelete(null)}
                disabled={deletingId != null}
              >
                Cancel
              </button>
              <button
                className="wc-btn wc-btn-danger"
                onClick={() => {
                  const id = confirmDelete.id;
                  setConfirmDelete(null);
                  deleteWaterLog(id);
                }}
                disabled={deletingId != null}
              >
                {deletingId === confirmDelete.id ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="dashboard-body">
        <div className="dashboard-container">
          <Sidebar isOpen={isSidebarOpen} toggleSidebar={toggleSidebar} />

          <div className={`main-content ${isSidebarOpen ? "" : "compact"}`}>
            <h2 className="dashboard-title">User Dashboard</h2>

            <section className="dashboard-section">
              <div className="ml-grid">
                <div className="ml-metrics">
                  {/* pH */}
                  <div
                    className="card metric-card card--light"
                    style={{ borderLeft: `6px solid ${statusColor(phStatus)}` }}
                  >
                    <div className="metric-left">
                      <div className="metric-head">
                        <h4>pH</h4>
                      </div>

                      <div className={`status-text ${statusClass(phStatus)}`}>
                        {phStatus === "healthy"
                          ? "Healthy"
                          : phStatus === "high"
                          ? "High"
                          : phStatus === "low"
                          ? "Low"
                          : "—"}
                      </div>

                      <p className={`metric-value ${statusClass(phStatus)}`}>
                        {phVal ?? "-"}
                      </p>

                      {predPhNum != null && (
                        <div className="prediction">
                          <span className="label">Next 1 min:</span>
                          <strong>{predPhNum.toFixed(2)}</strong>
                        </div>
                      )}
                    </div>

                    <div className="range-right">
                      <HealthRangeBar
                        value={phVal}
                        min={0}
                        max={14}
                        healthyMin={PH_MIN}
                        healthyMax={PH_MAX}
                        showStatus={false}
                      />
                    </div>
                  </div>

                  {/* Water Level */}
                  <div
                    className="card metric-card card--light"
                    style={{
                      borderLeft: `6px solid ${statusColor(waterLevelStatus)}`,
                    }}
                  >
                    <div className="metric-left">
                      <div className="metric-head">
                        <h4>Water Level</h4>
                      </div>

                      <div className={`status-text ${statusClass(waterLevelStatus)}`}>
                        {waterLevelStatus === "healthy"
                          ? "Healthy"
                          : waterLevelStatus === "bad"
                          ? "Bad"
                          : "—"}
                      </div>

                      <p className={`metric-value ${statusClass(waterLevelStatus)}`}>
                        {waterLevelVal != null ? (
                          <>
                            {waterLevelVal}
                            <span className="unit">
                              {" "}
                              {waterLevelRange.unit.trim()}
                            </span>
                          </>
                        ) : (
                          "-"
                        )}
                      </p>

                      {predLevelNum != null && (
                        <div className="prediction">
                          <span className="label">Next 1 min:</span>
                          <strong>
                            {predLevelNum.toFixed(waterLevelUnit === "cm" ? 0 : 1)}
                            {waterLevelRange.unit}
                          </strong>
                        </div>
                      )}
                    </div>

                    <div className="range-right">
                      <HealthRangeBar
                        value={waterLevelVal}
                        min={waterLevelRange.min}
                        max={waterLevelRange.max}
                        healthyMin={waterLevelRange.healthyMin}
                        healthyMax={waterLevelRange.healthyMax}
                        unit={waterLevelRange.unit}
                        showStatus={false}
                      />
                    </div>
                  </div>

                  {/* Temperature */}
                  <div
                    className="card metric-card card--light"
                    style={{ borderLeft: `6px solid ${statusColor(tempStatus)}` }}
                  >
                    <div className="metric-left">
                      <div className="metric-head">
                        <h4>Temperature</h4>
                      </div>

                      <div className={`status-text ${statusClass(tempStatus)}`}>
                        {tempStatus === "healthy"
                          ? "Healthy"
                          : tempStatus === "high"
                          ? "High"
                          : tempStatus === "low"
                          ? "Low"
                          : "—"}
                      </div>

                      <p className={`metric-value ${statusClass(tempStatus)}`}>
                        {tempVal ?? "-"}
                        <span className="unit"> °C</span>
                      </p>

                      {predTempNum != null && (
                        <div className="prediction">
                          <span className="label">Next 1 min:</span>
                          <strong>{predTempNum.toFixed(2)} °C</strong>
                        </div>
                      )}
                    </div>

                    <div className="range-right">
                      <HealthRangeBar
                        value={tempVal}
                        min={15}
                        max={40}
                        healthyMin={24}
                        healthyMax={30}
                        unit=" °C"
                        showStatus={false}
                      />
                    </div>
                  </div>

                  {/* Ammonia */}
                  <div
                    className="card metric-card card--light"
                    style={{
                      borderLeft: `6px solid ${statusColor(ammoniaStatus)}`,
                    }}
                  >
                    <div className="metric-left">
                      <div className="metric-head">
                        <h4>Ammonia</h4>
                      </div>

                      <div className={`status-text ${statusClass(ammoniaStatus)}`}>
                        {ammoniaStatus === "healthy"
                          ? "Good"
                          : ammoniaStatus === "high"
                          ? "Bad"
                          : "—"}
                      </div>

                      <p className={`metric-value ${statusClass(ammoniaStatus)}`}>
                        {ammoniaVal ?? "-"}
                        <span className="unit"> RAII</span>
                      </p>

                      {predAmmoniaNum != null && (
                        <div className="prediction">
                          <span className="label">Next 1 min:</span>
                          <strong>{predAmmoniaNum.toFixed(2)} RAII</strong>
                        </div>
                      )}
                    </div>

                    <div className="range-right">
                      <HealthRangeBar
                        value={ammoniaVal}
                        min={0}
                        max={AMMONIA_BAR_MAX}
                        badAbove={AMMONIA_BAD_ABOVE}
                        unit=" RAII"
                        showStatus={false}
                      />
                    </div>
                  </div>
                </div>

                {/* Water Change Logs */}
                <aside className="wc-card">
                  <div className="wc-header">
                    <div className="wc-header-row">
                      <div className="wc-icon-wrap">
                        <svg
                          width="17"
                          height="17"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                        </svg>
                      </div>

                      <div style={{ flex: 1 }}>
                        <div className="wc-title">Water Change Logs</div>
                        <div className="wc-sub">Maintenance history</div>
                      </div>

                      <div className={`wc-live ${waterLogsSyncing ? "wc-live--sync" : ""}`}>
                        <span className="wc-live-dot" />
                        <span>{waterLogsSyncing ? "Syncing…" : "Live"}</span>
                      </div>
                    </div>

                    {!waterLogsError && (
                      <div className="wc-stats">
                        <div className="wc-stat">
                          <span className="wc-stat-n">{waterLogsView.length}</span>
                          <span className="wc-stat-l">Records</span>
                        </div>

                        <span className="wc-stat-sep" />

                        <div className="wc-stat">
                          <span className="wc-stat-n" style={{ color: "#16a34a" }}>
                            {doneCount}
                          </span>
                          <span className="wc-stat-l">Done</span>
                        </div>

                        <span className="wc-stat-sep" />

                        <div className="wc-stat">
                          <span className="wc-stat-n" style={{ color: "#f59e0b" }}>
                            {pendingCount}
                          </span>
                          <span className="wc-stat-l">Pending</span>
                        </div>

                        {lastLog && (
                          <>
                            <span className="wc-stat-sep" />
                            <div className="wc-stat">
                              <span
                                className="wc-stat-n"
                                style={{ fontSize: ".72rem", color: "#64748b" }}
                              >
                                {formatAgo(lastLog.when)}
                              </span>
                              <span className="wc-stat-l">Last entry</span>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="wc-rule" />

                  <div className="wc-body">
                    {waterLogsError && (
                      <div className="wc-error">
                        <span className="wc-error-icon">⚠</span>
                        <div>
                          <div style={{ fontWeight: 800, marginBottom: 3 }}>
                            Could not load logs
                          </div>
                          <div className="wc-hint">{waterLogsError}</div>
                          <div className="wc-hint" style={{ marginTop: 3 }}>
                            Table: <b>{WATER_CHANGE_TABLE}</b> · Filter:{" "}
                            <b>{WATER_CHANGE_COMMAND}</b>
                          </div>
                        </div>
                      </div>
                    )}

                    {waterLogsInitialLoading && !waterLogsError && (
                      <div className="wc-skeletons">
                        {[0, 1, 2, 3, 4].map((i) => (
                          <div
                            key={i}
                            className="wc-skel-row"
                            style={{ animationDelay: `${i * 80}ms` }}
                          >
                            <div className="wc-skel-dot" />
                            <div className="wc-skel-lines">
                              <div className="wc-skel-line" style={{ width: "45%" }} />
                              <div className="wc-skel-line" style={{ width: "70%" }} />
                            </div>
                            <div className="wc-skel-chip" />
                          </div>
                        ))}
                      </div>
                    )}

                    {!waterLogsInitialLoading &&
                      !waterLogsError &&
                      waterLogsView.length === 0 && (
                        <div className="wc-empty">
                          <svg
                            className="wc-empty-icon"
                            width="32"
                            height="32"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                          </svg>
                          <div className="wc-empty-title">No logs yet</div>
                          <div className="wc-empty-sub">
                            Waiting for <b>{WATER_CHANGE_COMMAND}</b> rows.
                          </div>
                        </div>
                      )}

                    {!waterLogsInitialLoading &&
                      !waterLogsError &&
                      waterLogsView.length > 0 && (
                        <div className="wc-list" role="list">
                          {waterLogsView.map((row, idx) => (
                            <div
                              key={row.id}
                              className={`wc-row ${
                                row.done ? "wc-row--done" : "wc-row--pending"
                              }`}
                              role="listitem"
                            >
                              <div className="wc-tl">
                                <span
                                  className={`wc-tl-dot ${
                                    row.done ? "wc-tl-dot--ok" : "wc-tl-dot--idle"
                                  }`}
                                />
                                {idx < waterLogsView.length - 1 && (
                                  <span className="wc-tl-line" />
                                )}
                              </div>

                              <div className="wc-row-body">
                                <div className="wc-row-top">
                                  <span className="wc-row-title">{row.title}</span>

                                  <div className="wc-row-actions">
                                    <span
                                      className={`wc-badge ${
                                        row.done
                                          ? "wc-badge--done"
                                          : "wc-badge--pending"
                                      }`}
                                    >
                                      {row.done ? (
                                        <>
                                          <svg
                                            width="9"
                                            height="9"
                                            viewBox="0 0 12 12"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2.4"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                          >
                                            <polyline points="2,6 5,9 10,3" />
                                          </svg>
                                          Done
                                        </>
                                      ) : (
                                        <>
                                          <svg
                                            width="9"
                                            height="9"
                                            viewBox="0 0 12 12"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2.2"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                          >
                                            <circle cx="6" cy="6" r="3.5" />
                                          </svg>
                                          Pending
                                        </>
                                      )}
                                    </span>

                                    <button
                                      className="wc-del"
                                      type="button"
                                      title="Delete log"
                                      onClick={() =>
                                        setConfirmDelete({
                                          id: row.id,
                                          title: row.title,
                                        })
                                      }
                                      disabled={deletingId === row.id}
                                    >
                                      {deletingId === row.id ? "…" : "🗑"}
                                    </button>
                                  </div>
                                </div>

                                {row.note && <div className="wc-row-note">{row.note}</div>}

                                <div className="wc-row-meta">
                                  <span className="wc-row-when">
                                    {formatWhen(row.when)}
                                  </span>
                                  <span className="wc-row-ago">
                                    {formatAgo(row.when)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                  </div>

                  {!waterLogsError && waterLogsView.length > 0 && (
                    <div className="wc-footer">
                      Showing {waterLogsView.length} most recent ·{" "}
                      <b>{WATER_CHANGE_TABLE}</b>
                    </div>
                  )}
                </aside>
              </div>
            </section>

            <section className="calendar-section tilapia-gap">
              <h3 className="text-black">Tilapia Detection</h3>
              <TilapiaScreen onResult={setTilapiaDetectionSummary} />
            </section>

            <section className="calendar-section tilapia-gap">
              <h3 className="text-black">Plant Health Detection</h3>
              <PlantScreen onResult={setPlantDetectionSummary} />
            </section>

            <Charts />
          </div>
        </div>
      </div>
    </>
  );
};

export default HomeScreen;