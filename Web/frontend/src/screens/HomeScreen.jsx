import React, { useEffect, useState } from "react";
import { supabase } from "../config/supabase";
import Sidebar from "../components/Sidebar";
import "../css/dashboard.css";
import Charts from "../components/Charts";
import HealthRangeBar from "../components/HealthRangeBar";
import { ref, onValue } from "firebase/database";

import TilapiaScreen from "./TilapiaScreen";
import PlantScreen from "./PlantScreen";
import AquariumHealth from "../components/AquariumHealth";
import FeedingTime from "../components/FeedingTime";

const TANK_DEPTH_CM = 40; // 🔧 set your tank's usable depth here for % conversion

const HomeScreen = () => {
  const [data, setData] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  // Predictions: pH, temp, ammonia, water level
  const [pred, setPred] = useState({ ph: null, temp: null, ammonia: null, level: null });

  // Detection (unchanged)
  const [tilapiaDetection, setTilapiaDetection] = useState({ diagnosis: null, size: null });
  const [plantDetection, setPlantDetection] = useState({ health: null });

  const [plantDetectionSummary, setPlantDetectionSummary] = useState(() => {
    const saved = localStorage.getItem("plantDetectionSummary");
    return saved ? JSON.parse(saved) : [null];
  });

  const [tilapiaDetectionSummary, setTilapiaDetectionSummary] = useState(() => {
    const saved = localStorage.getItem("tilapiaDetectionSummary");
    return saved ? JSON.parse(saved) : null;
  });

  const toggleSidebar = () => setIsSidebarOpen((s) => !s);

  // --- number helper: also handles strings like "27 °C" or "0.25 ppm"
  const num = (v) => {
    if (v == null) return null;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "string") {
      const m = v.match(/-?\d+(\.\d+)?/);
      return m ? Number(m[0]) : null;
    }
    return null;
  };

  const statusOf = (value, healthyMin, healthyMax) => {
    if (value == null) return "na";
    if (value < healthyMin) return "low";
    if (value > healthyMax) return "high";
    return "healthy";
  };

  const statusColor = (s) =>
    s === "low" ? "#ef4444" :
    s === "high" ? "#f59e0b" :
    s === "healthy" ? "#16a34a" : "#d1d5db";

  const statusClass = (s) => {
    if (s === "healthy") return "ok";
    if (s === "high") return "warn";
    if (s === "low") return "danger";
    return "muted";
  };

  // ----- time helpers -----
  const parseKeyToMs = (key) => {
    if (/^\d{10,13}$/.test(key)) {
      const n = Number(key);
      return n > 1e12 ? n : n * 1000;
    }
    const m = key.match(/^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})$/);
    if (m) {
      const [, Y, M, D, h, mi, s] = m.map(Number);
      return new Date(Y, M - 1, D, h, mi, s).getTime();
    }
    const t = Date.parse(key);
    return Number.isFinite(t) ? t : NaN;
  };
  const getTimeMs = (key, entry) => {
    const t = Number(entry?.timestamp);
    if (Number.isFinite(t)) return t > 1e12 ? t : t * 1000;
    return parseKeyToMs(key);
  };

  // simple linear 15m predictor
  const predictPlus15m = (records, pickY) => {
    const pts = [];
    for (const r of records) {
      const y = num(pickY(r.entry));
      if (Number.isFinite(r.t) && Number.isFinite(y)) pts.push([r.t, y]);
    }
    if (pts.length < 3) return null;

    pts.sort((a, b) => a[0] - b[0]);
    const t0 = pts[0][0];
    const xs = pts.map(([t]) => (t - t0) / 3600000); // hours
    const ys = pts.map(([, y]) => y);

    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const xbar = mean(xs), ybar = mean(ys);
    let nume = 0, deno = 0;
    for (let i = 0; i < xs.length; i++) {
      const dx = xs[i] - xbar;
      nume += dx * (ys[i] - ybar);
      deno += dx * dx;
    }
    const m = deno ? nume / deno : 0;
    const b = ybar - m * xbar;

    const xLatest = xs[xs.length - 1];
    const xNext = xLatest + 0.25; // +15 minutes
    return b + m * xNext;
  };

  // ---- WATER LEVEL PICKER ----
  // Supports:
  //  - % keys: water_level_percent, level_percent
  //  - cm keys: water_level_cm, level_cm, water_height_cm, height_cm
  //  - distance_cm -> converted using TANK_DEPTH_CM
  const readWaterLevel = (entry) => {
    const percent =
      num(entry?.water_level_percent ?? entry?.level_percent ?? entry?.waterLevelPercent);

    if (percent != null) {
      return { value: percent, unit: "%", pct: percent };
    }

    const cm =
      num(entry?.water_level_cm ?? entry?.level_cm ?? entry?.water_height_cm ?? entry?.height_cm)
      ??
      (Number.isFinite(num(entry?.distance_cm))
        ? Math.max(0, TANK_DEPTH_CM - num(entry?.distance_cm)) // distance -> level
        : null);

    if (cm != null) {
      const pct = TANK_DEPTH_CM ? (cm / TANK_DEPTH_CM) * 100 : null;
      return { value: cm, unit: "cm", pct };
    }

    // last fallback: generic water_level or waterLevel
    const any = num(entry?.water_level ?? entry?.waterLevel);
    if (any != null) {
      // try to infer unit: if 0–100 assume %
      if (any >= 0 && any <= 100) return { value: any, unit: "%", pct: any };
      const pct = TANK_DEPTH_CM ? (any / TANK_DEPTH_CM) * 100 : null;
      return { value: any, unit: "cm", pct };
    }

    return { value: null, unit: "%", pct: null };
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        // Fetch latest sensor log
        const { data: latestSensor, error: sensorError } = await supabase
          .from('sensor_logs')
          .select('timestamp, ph, ammonia, water_level, temperature_probe')
          .order('id', { ascending: false })
          .limit(1);

        if (sensorError) {
          console.error('Error fetching latest sensor log:', sensorError);
          setData(null);
        } else if (latestSensor && latestSensor.length > 0) {
          const entry = latestSensor[0];
          const mappedData = {
            water_pH: entry.ph,
            water_temp: entry.temperature_probe,
            ammonia: entry.ammonia,
            water_level: entry.water_level,
          };
          setData(mappedData);
        } else {
          setData(null);
        }

        // Fetch latest prediction
        const { data: latestPred, error: predError } = await supabase
          .from('predictions')
          .select('predicted_ph, predicted_ammonia, predicted_water_level, predicted_temperature_probe')
          .order('id', { ascending: false })
          .limit(1);

        if (predError) {
          console.error('Error fetching latest prediction:', predError);
          setPred({ ph: null, temp: null, ammonia: null, level: null });
        } else if (latestPred && latestPred.length > 0) {
          const predData = latestPred[0];
          setPred({
            ph: predData.predicted_ph,
            temp: predData.predicted_temperature_probe,
            ammonia: predData.predicted_ammonia,
            level: predData.predicted_water_level,
          });
        } else {
          setPred({ ph: null, temp: null, ammonia: null, level: null });
        }
      } catch (err) {
        console.error('Error fetching data:', err);
        setData(null);
        setPred({ ph: null, temp: null, ammonia: null, level: null });
      }
    };

    fetchData();
    // Set interval to fetch every 30 seconds for near real-time
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, []);

  // ---- current values (with key fallbacks) ----
  const phVal   = num(data?.water_pH ?? data?.ph ?? data?.pH);
  const tempVal = num(data?.water_temp ?? data?.tempC ?? data?.temperature ?? data?.temperatureC);
  const ammoniaVal = num(data?.ammonia ?? data?.ammoniaPPM ?? data?.NH3 ?? data?.TAN ?? data?.ammonia_tan);

  const { value: waterLevelVal, unit: waterLevelUnit, pct: waterLevelPct } = readWaterLevel(data ?? {});

  const tilapia_realtime = data?.tilapia_size;

  // healthy ranges
  const phStatus       = statusOf(phVal, 6.5, 8.5);
  const tempStatus     = statusOf(tempVal, 24, 30);
  const ammoniaStatus  = (ammoniaVal == null) ? "na" : (ammoniaVal <= 0.5 ? "healthy" : "high"); // <=0.5 ppm good
  const levelPctForStatus = waterLevelPct != null ? waterLevelPct : (TANK_DEPTH_CM && waterLevelVal != null && waterLevelUnit === "cm" ? (waterLevelVal / TANK_DEPTH_CM) * 100 : null);
  const waterLevelStatus  = levelPctForStatus == null ? "na" : statusOf(levelPctForStatus, 60, 95); // Healthy 60–95%

  // persist summaries
  useEffect(() => {
    if (tilapiaDetectionSummary) {
      localStorage.setItem("tilapiaDetectionSummary", JSON.stringify(tilapiaDetectionSummary));
    }
  }, [tilapiaDetectionSummary]);

  useEffect(() => {
    if (plantDetectionSummary) {
      localStorage.setItem("plantDetectionSummary", JSON.stringify(plantDetectionSummary));
    }
  }, [plantDetectionSummary]);

  // Range settings for Water Level card
  const waterLevelRange = waterLevelUnit === "%"
    ? { min: 0, max: 100, healthyMin: 60, healthyMax: 95, unit: " %" }
    : { min: 0, max: TANK_DEPTH_CM || 50, healthyMin: (TANK_DEPTH_CM || 50) * 0.6, healthyMax: (TANK_DEPTH_CM || 50) * 0.95, unit: " cm" };

  return (
    <div className="dashboard-body">
      <div className="dashboard-container">
        <Sidebar isOpen={isSidebarOpen} toggleSidebar={toggleSidebar} />

        <div className={`main-content ${isSidebarOpen ? "" : "compact"}`}>
          <h2 className="dashboard-title">User Dashboard</h2>

          <section className="top-row">
            <div className="top-left">
              <AquariumHealth
                water_pH={phVal}
                water_temperature={tempVal}
                // keep others unchanged; we won't inject water level to avoid changing component props
                TDS={undefined}
              />
            </div>

            <div className="top-right">
              <FeedingTime tilapia_size={tilapia_realtime} />
            </div>
          </section>

          {/* Metric cards */}
          <section className="dashboard-section">
            <div className="cards-grid">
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
                    {phStatus === "healthy" ? "Healthy" : phStatus === "high" ? "High" : phStatus === "low" ? "Low" : "—"}
                  </div>

                  <p className={`metric-value ${statusClass(phStatus)}`}>
                    {phVal ?? "-"}
                  </p>
                  {pred.ph != null && (
                    <div className="prediction">
                      <span className="label">Next 15 min:</span>
                      <strong>{pred.ph.toFixed(2)}</strong>
                    </div>
                  )}
                </div>
                <div className="range-right">
                  <HealthRangeBar
                    value={phVal}
                    min={0}
                    max={14}
                    healthyMin={6.5}
                    healthyMax={8.5}
                    showStatus={false}
                  />
                </div>
              </div>

              {/* Water Level */}
              <div
                className={`card metric-card card--light status-${statusClass(waterLevelStatus)}`}
                style={{ borderLeft: `6px solid ${statusColor(waterLevelStatus)}` }}
                aria-live="polite"
              >
                <div className="metric-left">
                  <div className="metric-head">
                    <h4>Water Level</h4>
                  </div>

                  <div className={`status-text ${statusClass(waterLevelStatus)}`}>
                    {waterLevelStatus === "healthy" ? "Healthy" : waterLevelStatus === "high" ? "High" : waterLevelStatus === "low" ? "Low" : "—"}
                  </div>

                  <p className={`metric-value ${statusClass(waterLevelStatus)}`}>
                    {waterLevelVal != null ? (
                      <>
                        {waterLevelVal} <span className="unit">{waterLevelRange.unit.trim()}</span>
                      </>
                    ) : (
                      "-" 
                    )}
                  </p>

                  {pred.level != null && (
                    <div className="prediction">
                      <span className="label">Next 15 min:</span>
                      <strong>
                        {pred.level.toFixed( waterLevelUnit === "%" ? 0 : 1 )}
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

              {/* Water Temp */}
              <div
                className={`card metric-card card--light status-${statusClass(tempStatus)}`}
                style={{ borderLeft: `6px solid ${statusColor(tempStatus)}` }}
                aria-live="polite"
              >
                <div className="metric-left">
                  <div className="metric-head">
                    <h4>Temperature</h4>
                  </div>

                  <div className={`status-text ${statusClass(tempStatus)}`}>
                    {tempStatus === "healthy" ? "Healthy" : tempStatus === "high" ? "High" : tempStatus === "low" ? "Low" : "—"}
                  </div>

                  <p className={`metric-value ${statusClass(tempStatus)}`}>
                    {tempVal ?? "-"} <span className="unit">°C</span>
                  </p>
                  {pred.temp != null && (
                    <div className="prediction">
                      <span className="label">Next 15 min:</span>
                      <strong>{pred.temp.toFixed(2)} °C</strong>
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
                className={`card metric-card card--light status-${statusClass(ammoniaStatus)}`}
                style={{ borderLeft: `6px solid ${statusColor(ammoniaStatus)}` }}
                aria-live="polite"
              >
                <div className="metric-left">
                  <div className="metric-head">
                    <h4>Ammonia</h4>
                  </div>

                  <div className={`status-text ${statusClass(ammoniaStatus)}`}>
                    {ammoniaStatus === "healthy" ? "Healthy" : ammoniaStatus === "high" ? "High" : ammoniaStatus === "low" ? "Low" : "—"}
                  </div>

                  <p className={`metric-value ${statusClass(ammoniaStatus)}`}>
                    {ammoniaVal ?? "-"} <span className="unit">ppm</span>
                  </p>
                  {pred.ammonia != null && (
                    <div className="prediction">
                      <span className="label">Next 15 min:</span>
                      <strong>{pred.ammonia.toFixed(2)} ppm</strong>
                    </div>
                  )}
                </div>

                <div className="range-right">
                  <HealthRangeBar
                    value={ammoniaVal}
                    min={0}
                    max={5}
                    healthyMin={0}
                    healthyMax={0.5}
                    unit=" ppm"
                    showStatus={false}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="summary-row">
            {/* Tilapia chip */}
            <div className={`summary-chip ${tilapiaDetectionSummary ? 'ok' : 'empty'}`} role="status">
              <div className="chip-left">
                <span className="chip-icon" aria-hidden="true">🐟</span>
                <div className="chip-title">Tilapia Detection</div>
              </div>

              {tilapiaDetectionSummary ? (
                <div className="chip-meta">
                  <span className="dot dot-ok" aria-hidden="true" />
                  <span className="chip-kv">
                    <span className="kv-label">Disease:</span>
                    <span className="kv-value">
                      {tilapiaDetectionSummary.diagnosis || "Unknown"}
                    </span>
                  </span>
                  <span className="chip-sep" aria-hidden="true">•</span>
                  <span className="chip-kv">
                    <span className="kv-label">Size:</span>
                    <span className="kv-value">
                      {tilapiaDetectionSummary.size || "N/A"}
                    </span>
                  </span>
                </div>
              ) : (
                <div className="chip-meta">
                  <span className="dot" aria-hidden="true" />
                  <span className="chip-text muted">No Tilapia Detection Yet</span>
                </div>
              )}
            </div>

            {/* Plant chip */}
            <div className={`summary-chip ${plantDetectionSummary ? 'ok' : 'empty'}`} role="status">
              <div className="chip-left">
                <span className="chip-icon" aria-hidden="true">🌿</span>
                <div className="chip-title">Plant Health</div>
              </div>

              {plantDetectionSummary ? (
                <div className="chip-meta">
                  <span className="dot dot-ok" aria-hidden="true" />
                  <span className="chip-text">
                    {plantDetectionSummary.health}
                  </span>
                </div>
              ) : (
                <div className="chip-meta">
                  <span className="dot" aria-hidden="true" />
                  <span className="chip-text muted">No Plant Detection Yet</span>
                </div>
              )}
            </div>
          </section>

          {/* Detection panels */}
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
  );
};

export default HomeScreen;
