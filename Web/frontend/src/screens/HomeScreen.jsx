// src/screens/HomeScreen.jsx
import React, { useEffect, useState } from "react";
import { supabase } from "../config/supabase";
import Sidebar from "../components/Sidebar";
import "../css/dashboard.css";
import Charts from "../components/Charts";
import HealthRangeBar from "../components/HealthRangeBar";

import { useRealtimeAquaponics } from "../hooks/useRealtimeAquaponics";
import InAppToasts from "../components/InAppToasts";

import TilapiaScreen from "./TilapiaScreen";
import PlantScreen from "./PlantScreen";
import AquariumHealth from "../components/AquariumHealth";
// import FeedingTime from "../components/FeedingTime";

const TANK_DEPTH_CM = 40;

const HomeScreen = () => {
  const [data, setData] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [pred, setPred] = useState({ ph: null, temp: null, ammonia: null, level: null });

  const [plantDetectionSummary, setPlantDetectionSummary] = useState(() => {
    const saved = localStorage.getItem("plantDetectionSummary");
    return saved ? JSON.parse(saved) : null;
  });

  const [tilapiaDetectionSummary, setTilapiaDetectionSummary] = useState(() => {
    const saved = localStorage.getItem("tilapiaDetectionSummary");
    return saved ? JSON.parse(saved) : null;
  });

  const toggleSidebar = () => setIsSidebarOpen((s) => !s);

  // ✅ LISTEN TO REAL RTDB NODE FROM YOUR SCREENSHOT
  const { uiNotifs } = useRealtimeAquaponics("sensors");

  // --- helper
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

  const readWaterLevel = (entry) => {
    const percent = num(entry?.water_level_percent ?? entry?.level_percent ?? entry?.waterLevelPercent);
    if (percent != null) return { value: percent, unit: "%", pct: percent };

    const cm =
      num(entry?.water_level_cm ?? entry?.level_cm ?? entry?.water_height_cm ?? entry?.height_cm)
      ??
      (Number.isFinite(num(entry?.distance_cm))
        ? Math.max(0, TANK_DEPTH_CM - num(entry?.distance_cm))
        : null);

    if (cm != null) {
      const pct = TANK_DEPTH_CM ? (cm / TANK_DEPTH_CM) * 100 : null;
      return { value: cm, unit: "cm", pct };
    }

    const any = num(entry?.water_level ?? entry?.waterLevel);
    if (any != null) {
      if (any >= 0 && any <= 100) return { value: any, unit: "%", pct: any };
      const pct = TANK_DEPTH_CM ? (any / TANK_DEPTH_CM) * 100 : null;
      return { value: any, unit: "cm", pct };
    }

    return { value: null, unit: "%", pct: null };
  };

  // ✅ Supabase polling (unchanged)
  useEffect(() => {
    const fetchData = async () => {
      try {
        const { data: latestSensor, error: sensorError } = await supabase
          .from("sensor_logs")
          .select("timestamp, ph, ammonia, water_level, temperature_probe")
          .order("id", { ascending: false })
          .limit(1);

        if (sensorError) {
          console.error("Error fetching latest sensor log:", sensorError);
          setData(null);
        } else if (latestSensor && latestSensor.length > 0) {
          const entry = latestSensor[0];
          setData({
            water_pH: entry.ph,
            water_temp: entry.temperature_probe,
            ammonia: entry.ammonia,
            water_level: entry.water_level,
          });
        } else {
          setData(null);
        }

        const { data: latestPred, error: predError } = await supabase
          .from("predictions")
          .select("predicted_ph, predicted_ammonia, predicted_water_level, predicted_temperature_probe")
          .order("id", { ascending: false })
          .limit(1);

        if (predError) {
          console.error("Error fetching latest prediction:", predError);
          setPred({ ph: null, temp: null, ammonia: null, level: null });
        } else if (latestPred && latestPred.length > 0) {
          const p = latestPred[0];
          setPred({
            ph: p.predicted_ph,
            temp: p.predicted_temperature_probe,
            ammonia: p.predicted_ammonia,
            level: p.predicted_water_level,
          });
        } else {
          setPred({ ph: null, temp: null, ammonia: null, level: null });
        }
      } catch (err) {
        console.error("Error fetching data:", err);
        setData(null);
        setPred({ ph: null, temp: null, ammonia: null, level: null });
      }
    };

    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, []);

  const phVal = num(data?.water_pH ?? data?.ph ?? data?.pH);
  const tempVal = num(data?.water_temp ?? data?.tempC ?? data?.temperature ?? data?.temperatureC);
  const ammoniaVal = num(data?.ammonia ?? data?.ammoniaPPM ?? data?.NH3 ?? data?.TAN ?? data?.ammonia_tan);

  const { value: waterLevelVal, unit: waterLevelUnit, pct: waterLevelPct } = readWaterLevel(data ?? {});
  const tilapia_realtime = data?.tilapia_size;

  const predPhNum = num(pred.ph);
  const predTempNum = num(pred.temp);
  const predAmmoniaNum = num(pred.ammonia);
  const predLevelNum = num(pred.level);

  const phStatus = statusOf(phVal, 6.5, 8.5);
  const tempStatus = statusOf(tempVal, 24, 30);
  const ammoniaStatus = ammoniaVal == null ? "na" : ammoniaVal <= 0.5 ? "healthy" : "high";

  const levelPctForStatus =
    waterLevelPct != null
      ? waterLevelPct
      : (TANK_DEPTH_CM && waterLevelVal != null && waterLevelUnit === "cm"
        ? (waterLevelVal / TANK_DEPTH_CM) * 100
        : null);

  const waterLevelStatus = levelPctForStatus == null ? "na" : statusOf(levelPctForStatus, 60, 95);

  useEffect(() => {
    if (tilapiaDetectionSummary) localStorage.setItem("tilapiaDetectionSummary", JSON.stringify(tilapiaDetectionSummary));
  }, [tilapiaDetectionSummary]);

  useEffect(() => {
    if (plantDetectionSummary) localStorage.setItem("plantDetectionSummary", JSON.stringify(plantDetectionSummary));
  }, [plantDetectionSummary]);

  const waterLevelRange =
    waterLevelUnit === "cm"
      ? { min: 0, max: 100, healthyMin: 60, healthyMax: 95, unit: " cm" }
      : { min: 0, max: TANK_DEPTH_CM || 50, healthyMin: (TANK_DEPTH_CM || 50) * 0.6, healthyMax: (TANK_DEPTH_CM || 50) * 0.95, unit: " cm" };

  return (
    <>
      {/* ✅ Real-time toasts only */}
      <InAppToasts items={uiNotifs || []} />

      <div className="dashboard-body">
        <div className="dashboard-container">
          <Sidebar isOpen={isSidebarOpen} toggleSidebar={toggleSidebar} />

          <div className={`main-content ${isSidebarOpen ? "" : "compact"}`}>
            <h2 className="dashboard-title">User Dashboard</h2>

            <section className="top-row">
              <div className="top-left">
                <AquariumHealth water_pH={phVal} water_temperature={tempVal} TDS={undefined} />
              </div>
              <div className="top-right">
                {/* <FeedingTime tilapia_size={tilapia_realtime} /> */}
              </div>
            </section>

            <section className="dashboard-section">
              <div className="cards-grid">
                {/* pH */}
                <div className="card metric-card card--light" style={{ borderLeft: `6px solid ${statusColor(phStatus)}` }}>
                  <div className="metric-left">
                    <div className="metric-head"><h4>pH</h4></div>
                    <div className={`status-text ${statusClass(phStatus)}`}>
                      {phStatus === "healthy" ? "Healthy" : phStatus === "high" ? "High" : phStatus === "low" ? "Low" : "—"}
                    </div>
                    <p className={`metric-value ${statusClass(phStatus)}`}>{phVal ?? "-"}</p>
                    {predPhNum != null && (
                      <div className="prediction">
                        <span className="label">Next 1 min:</span>
                        <strong>{predPhNum.toFixed(2)}</strong>
                      </div>
                    )}
                  </div>
                  <div className="range-right">
                    <HealthRangeBar value={phVal} min={0} max={14} healthyMin={6.5} healthyMax={8.5} showStatus={false} />
                  </div>
                </div>

                {/* Water Level */}
                <div className={`card metric-card card--light status-${statusClass(waterLevelStatus)}`} style={{ borderLeft: `6px solid ${statusColor(waterLevelStatus)}` }}>
                  <div className="metric-left">
                    <div className="metric-head"><h4>Water Level</h4></div>
                    <div className={`status-text ${statusClass(waterLevelStatus)}`}>
                      {waterLevelStatus === "healthy" ? "Healthy" : waterLevelStatus === "high" ? "High" : waterLevelStatus === "low" ? "Low" : "—"}
                    </div>
                    <p className={`metric-value ${statusClass(waterLevelStatus)}`}>
                      {waterLevelVal != null ? (
                        <>
                          {waterLevelVal} <span className="unit">{waterLevelRange.unit.trim()}</span>
                        </>
                      ) : "-"}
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
                <div className={`card metric-card card--light status-${statusClass(tempStatus)}`} style={{ borderLeft: `6px solid ${statusColor(tempStatus)}` }}>
                  <div className="metric-left">
                    <div className="metric-head"><h4>Temperature</h4></div>
                    <div className={`status-text ${statusClass(tempStatus)}`}>
                      {tempStatus === "healthy" ? "Healthy" : tempStatus === "high" ? "High" : tempStatus === "low" ? "Low" : "—"}
                    </div>
                    <p className={`metric-value ${statusClass(tempStatus)}`}>
                      {tempVal ?? "-"} <span className="unit">°C</span>
                    </p>
                    {predTempNum != null && (
                      <div className="prediction">
                        <span className="label">Next 1 min:</span>
                        <strong>{predTempNum.toFixed(2)} °C</strong>
                      </div>
                    )}
                  </div>
                  <div className="range-right">
                    <HealthRangeBar value={tempVal} min={15} max={40} healthyMin={24} healthyMax={30} unit=" °C" showStatus={false} />
                  </div>
                </div>

                {/* Ammonia */}
                <div className={`card metric-card card--light status-${statusClass(ammoniaStatus)}`} style={{ borderLeft: `6px solid ${statusColor(ammoniaStatus)}` }}>
                  <div className="metric-left">
                    <div className="metric-head"><h4>Ammonia</h4></div>
                    <div className={`status-text ${statusClass(ammoniaStatus)}`}>
                      {ammoniaStatus === "healthy" ? "Healthy" : ammoniaStatus === "high" ? "High" : "—"}
                    </div>
                    <p className={`metric-value ${statusClass(ammoniaStatus)}`}>
                      {ammoniaVal ?? "-"} <span className="unit">ppm</span>
                    </p>
                    {predAmmoniaNum != null && (
                      <div className="prediction">
                        <span className="label">Next 1 min:</span>
                        <strong>{predAmmoniaNum.toFixed(2)} ppm</strong>
                      </div>
                    )}
                  </div>
                  <div className="range-right">
                    <HealthRangeBar value={ammoniaVal} min={0} max={5} healthyMin={0} healthyMax={0.5} unit=" ppm" showStatus={false} />
                  </div>
                </div>
              </div>
            </section>

            <section className="summary-row">
              <div className={`summary-chip ${tilapiaDetectionSummary ? "ok" : "empty"}`} role="status">
                <div className="chip-left">
                  <span className="chip-icon" aria-hidden="true">🐟</span>
                  <div className="chip-title">Tilapia Detection</div>
                </div>
                {tilapiaDetectionSummary ? (
                  <div className="chip-meta">
                    <span className="dot dot-ok" aria-hidden="true" />
                    <span className="chip-kv">
                      <span className="kv-label">Disease:</span>
                      <span className="kv-value">{tilapiaDetectionSummary.diagnosis || "Unknown"}</span>
                    </span>
                    <span className="chip-sep" aria-hidden="true">•</span>
                    <span className="chip-kv">
                      <span className="kv-label">Size:</span>
                      <span className="kv-value">{tilapiaDetectionSummary.size || "N/A"}</span>
                    </span>
                  </div>
                ) : (
                  <div className="chip-meta">
                    <span className="dot" aria-hidden="true" />
                    <span className="chip-text muted">No Tilapia Detection Yet</span>
                  </div>
                )}
              </div>

              <div className={`summary-chip ${plantDetectionSummary ? "ok" : "empty"}`} role="status">
                <div className="chip-left">
                  <span className="chip-icon" aria-hidden="true">🌿</span>
                  <div className="chip-title">Plant Health</div>
                </div>
                {plantDetectionSummary ? (
                  <div className="chip-meta">
                    <span className="dot dot-ok" aria-hidden="true" />
                    <span className="chip-text">{plantDetectionSummary.health}</span>
                  </div>
                ) : (
                  <div className="chip-meta">
                    <span className="dot" aria-hidden="true" />
                    <span className="chip-text muted">No Plant Detection Yet</span>
                  </div>
                )}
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
