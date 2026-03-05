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

// ✅ Water level baseline rule
const WATER_LEVEL_BASELINE = 20; // baseline (target)
const WATER_LEVEL_TOL = 1; // within ±1 is "Healthy"; outside is "Bad"

// ✅ Ammonia rule (your custom)
const AMMONIA_BAD_ABOVE = 100; // >=100 is BAD/HIGH
const AMMONIA_BAR_MAX = 150;   // max scale for the bar so 80 is not stuck at the top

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

  // ✅ baseline status (single target => Healthy only near baseline, otherwise Bad)
  const statusOfBaseline = (value, baseline, tol = 0) => {
    if (value == null) return "na";
    return Math.abs(value - baseline) <= tol ? "healthy" : "bad";
  };

  const statusColor = (s) =>
    s === "low" ? "#ef4444" :
    s === "high" ? "#f59e0b" :
    s === "bad" ? "#ef4444" :
    s === "healthy" ? "#16a34a" : "#d1d5db";

  const statusClass = (s) => {
    if (s === "healthy") return "ok";
    if (s === "high") return "warn";
    if (s === "low") return "danger";
    if (s === "bad") return "danger";
    return "muted";
  };

  const readWaterLevel = (entry) => {
    const percent = num(entry?.water_level_percent ?? entry?.level_percent ?? entry?.waterLevelPercent);
    if (percent != null) return { value: percent, unit: "cm", pct: percent };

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

    return { value: null, unit: "cm", pct: null };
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

  const { value: waterLevelVal, unit: waterLevelUnit } = readWaterLevel(data ?? {});
  const tilapia_realtime = data?.tilapia_size;

  const predPhNum = num(pred.ph);
  const predTempNum = num(pred.temp);
  const predAmmoniaNum = num(pred.ammonia);
  const predLevelNum = num(pred.level);

  const phStatus = statusOf(phVal, 6.5, 8.5);
  const tempStatus = statusOf(tempVal, 24, 30);

  // ✅ YOUR ammonia rule:
  // - below 100 => healthy
  // - >=100 => high
  const ammoniaStatus =
    ammoniaVal == null ? "na" : ammoniaVal >= AMMONIA_BAD_ABOVE ? "high" : "healthy";

  // ✅ Water level status based on BASELINE=20 (Healthy only near 20, otherwise Bad)
  const waterLevelBaseline = WATER_LEVEL_BASELINE; // applies to current unit ("cm" or "%")
  const waterLevelStatus = statusOfBaseline(waterLevelVal, waterLevelBaseline, WATER_LEVEL_TOL);

  useEffect(() => {
    if (tilapiaDetectionSummary) localStorage.setItem("tilapiaDetectionSummary", JSON.stringify(tilapiaDetectionSummary));
  }, [tilapiaDetectionSummary]);

  useEffect(() => {
    if (plantDetectionSummary) localStorage.setItem("plantDetectionSummary", JSON.stringify(plantDetectionSummary));
  }, [plantDetectionSummary]);

  // ✅ Range config for HealthRangeBar
  // - If your water level is %, keep 0..100
  // - If cm, keep 0..TANK_DEPTH_CM
  const waterLevelRange =
    waterLevelUnit === "cm"
      ? {
          min: 0,
          max: 100,
          healthyMin: waterLevelBaseline - WATER_LEVEL_TOL,
          healthyMax: waterLevelBaseline + WATER_LEVEL_TOL,
          unit: " cm",
        }
      : {
          min: 0,
          max: TANK_DEPTH_CM || 40,
          healthyMin: waterLevelBaseline - WATER_LEVEL_TOL,
          healthyMax: waterLevelBaseline + WATER_LEVEL_TOL,
          unit: " cm",
        };

  return (
    <>
      {/* ✅ Real-time toasts only */}
      <InAppToasts items={uiNotifs || []} />

      <div className="dashboard-body">
        <div className="dashboard-container">
          <Sidebar isOpen={isSidebarOpen} toggleSidebar={toggleSidebar} />

          <div className={`main-content ${isSidebarOpen ? "" : "compact"}`}>
            <h2 className="dashboard-title">User Dashboard</h2>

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
                <div
                  className={`card metric-card card--light status-${statusClass(waterLevelStatus)}`}
                  style={{ borderLeft: `6px solid ${statusColor(waterLevelStatus)}` }}
                >
                  <div className="metric-left">
                    <div className="metric-head"><h4>Water Level</h4></div>

                    {/* ✅ Instead of High/Low => Bad if above OR below 20 (baseline) */}
                    <div className={`status-text ${statusClass(waterLevelStatus)}`}>
                      {waterLevelStatus === "healthy" ? "Healthy" : waterLevelStatus === "bad" ? "Bad" : "—"}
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
                      {ammoniaStatus === "healthy" ? "Good" : ammoniaStatus === "high" ? "Bad" : "—"}
                    </div>
                    <p className={`metric-value ${statusClass(ammoniaStatus)}`}>
                      {ammoniaVal ?? "-"} <span className="unit">RAII</span>
                    </p>
                    {predAmmoniaNum != null && (
                      <div className="prediction">
                        <span className="label">Next 1 min:</span>
                        <strong>{predAmmoniaNum.toFixed(2)} RAII</strong>
                      </div>
                    )}
                  </div>
                  <div className="range-right">
                    {/* ✅ Green zone is everything below 100; >=100 is "Bad" */}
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