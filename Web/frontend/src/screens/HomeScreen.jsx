import React, { useEffect, useState } from "react";
import { ref, onValue } from "firebase/database";
import { database } from "../config/firebase";
import Sidebar from "../components/Sidebar";
import "../css/dashboard.css";
import Charts from "../components/Charts";
import HealthRangeBar from "../components/HealthRangeBar";

import TilapiaScreen from "./TilapiaScreen";
import PlantScreen from "./PlantScreen";
import AquariumHealth from "../components/AquariumHealth";
import FeedingTime from "../components/FeedingTime";

const HomeScreen = () => {
  const [data, setData] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [pred, setPred] = useState({ ph: null, tds: null, temp: null });

  // Detection results state
  const [tilapiaDetection, setTilapiaDetection] = useState({
    diagnosis: null,
    size: null,
  });
  const [plantDetection, setPlantDetection] = useState({ health: null });

const [plantDetectionSummary, setPlantDetectionSummary] = useState(() => {
  const saved = localStorage.getItem("plantDetectionSummary");
  return saved ? JSON.parse(saved) : [null];
});


const [tilapiaDetectionSummary, setTilapiaDetectionSummary] = useState(() => {
  // Try to load from localStorage initially, fallback to null
  const saved = localStorage.getItem("tilapiaDetectionSummary");
  return saved ? JSON.parse(saved) : null;
});


  const toggleSidebar = () => setIsSidebarOpen((s) => !s);

  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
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

  const predictPlus15m = (records, pickY) => {
    const pts = [];
    for (const r of records) {
      const y = num(pickY(r.entry));
      if (Number.isFinite(r.t) && Number.isFinite(y)) pts.push([r.t, y]);
    }
    if (pts.length < 3) return null;

    pts.sort((a, b) => a[0] - b[0]);
    const t0 = pts[0][0];
    const xs = pts.map(([t]) => (t - t0) / 3600000);
    const ys = pts.map(([, y]) => y);

    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const xbar = mean(xs),
      ybar = mean(ys);
    let nume = 0,
      deno = 0;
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

  useEffect(() => {
    const waterDataRef = ref(database, "water_data");
    const unsub = onValue(waterDataRef, (snapshot) => {
      if (!snapshot.exists()) {
        setData(null);
        setPred({ ph: null, tds: null, temp: null });
        return;
      }
      const allData = snapshot.val();

      const recs = Object.entries(allData)
        .map(([key, entry]) => ({ t: getTimeMs(key, entry), entry }))
        .filter((r) => Number.isFinite(r.t))
        .sort((a, b) => a.t - b.t);

      if (!recs.length) {
        setData(null);
        setPred({ ph: null, tds: null, temp: null });
        return;
      }

      const latestEntry = recs[recs.length - 1].entry;
      setData(latestEntry);
   
      const windowed = recs.slice(-50);
      const pPh = predictPlus15m(
        windowed,
        (e) => e?.water_pH ?? e?.ph ?? e?.pH
      );
      const pTds = predictPlus15m(
        windowed,
        (e) => e?.tdsPPM ?? e?.TDS ?? e?.tds
      );
      const pTmp = predictPlus15m(
        windowed,
        (e) => e?.water_temp ?? e?.tempC ?? e?.temperature ?? e?.temperatureC
      );

      setPred({
        ph: Number.isFinite(pPh) ? pPh : null,
        tds: Number.isFinite(pTds) ? pTds : null,
        temp: Number.isFinite(pTmp) ? pTmp : null,
      });
    });
    return () => unsub();
  }, []);

  const phVal = num(data?.water_pH ?? data?.ph);
  const tdsVal = num(data?.tdsPPM ?? data?.TDS);
  const tempVal = num(data?.water_temp ?? data?.tempC ?? data?.temperature);

  
  const tilapia_realtime = data?.tilapia_size;  
  const phStatus   = statusOf(phVal, 6.5, 8.5);
  const tdsStatus  = statusOf(tdsVal, 300, 600);
  const tempStatus = statusOf(tempVal, 24, 30);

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
                TDS={tdsVal}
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

                  {/* Status line under the title */}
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

              {/* TDS */}
              <div
                className={`card metric-card card--light status-${statusClass(tdsStatus)}`}
                style={{ borderLeft: `6px solid ${statusColor(tdsStatus)}` }}
                aria-live="polite"
              >
                <div className="metric-left">

                  <div className="metric-head">
                    <h4>TDS</h4>
                  </div>

                  {/* Status line under the title */}
                  <div className={`status-text ${statusClass(tdsStatus)}`}>
                    {tdsStatus === "healthy" ? "Healthy" : tdsStatus === "high" ? "High" : tdsStatus === "low" ? "Low" : "—"}
                  </div>

                  <p className={`metric-value ${statusClass(tdsStatus)}`}>
                    {tdsVal ?? "-"} <span className="unit">ppm</span>
                  </p>
                  {pred.tds != null && (
                    <div className="prediction">
                      <span className="label">Next 15 min:</span>
                      <strong>{pred.tds.toFixed(0)} ppm</strong>
                    </div>
                  )}
                </div>
                <div className="range-right">
                  <HealthRangeBar
                    value={tdsVal}
                    min={0}
                    max={1000}
                    healthyMin={300}
                    healthyMax={600}
                    unit=" ppm"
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
                    <h4>Water Temp</h4>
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