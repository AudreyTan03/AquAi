import { useState, useEffect, useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ReferenceArea,
  ReferenceLine,
} from "recharts";
import "../css/charts.css";
import { ref, get } from "firebase/database";
import { database } from "../config/firebase";

/* ---------- UI helpers ---------- */
const numberFmt = (v) => (Number.isFinite(v) ? v.toLocaleString() : "—");

/* Custom tooltip with clean layout */
function CleanTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  const items = payload
    .filter((p) => p.value != null)
    .map((p) => ({
      name: p.name,
      value:
        p.dataKey === "tempC"
          ? `${Number(p.value).toFixed(1)} °C`
          : p.dataKey === "ph"
          ? Number(p.value).toFixed(2)
          : `${Math.round(p.value)} ppm`,
      color: p.color,
    }));

  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip__date">{label}</div>
      <div className="chart-tooltip__items">
        {items.map((it) => (
          <div className="chart-tooltip__row" key={it.name}>
            <span className="dot" style={{ background: it.color }} />
            <span className="name">{it.name}</span>
            <span className="value">{it.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* Minimal legend (inline pills) */
function PillLegend({ payload }) {
  if (!payload) return null;
  return (
    <div className="pill-legend">
      {payload.map((entry) => (
        <span key={entry.value} className="pill">
          <span className="dot" style={{ background: entry.color }} />
          {entry.value}
        </span>
      ))}
    </div>
  );
}

export default function Charts() {
  const [dailyAverages, setDailyAverages] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [useMockData, setUseMockData] = useState(false);
  const [timeRange, setTimeRange] = useState("all"); // weekly | monthly | all

  const generateMockData = (days = 30) => {
    const out = [];
    const now = new Date();
    for (let i = days; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const ph = Math.max(6, Math.min(8.8, 7 + Math.sin(i * 0.22) * 0.7 + (Math.random() * 0.3 - 0.15)));
      const tds = Math.max(150, Math.min(900, 450 + Math.sin(i * 0.25) * 180 + (Math.random() * 100 - 50)));
      const tempC = Math.max(22, Math.min(33, 27 + Math.sin(i * 0.18) * 2.8 + (Math.random() * 1.2 - 0.6)));
      out.push({
        date: d,
        displayDate: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        ph,
        tds,
        tempC,
      });
    }
    return out.sort((a, b) => a.date - b.date);
  };

  useEffect(() => {
    if (useMockData) {
      setIsLoading(false);
      return;
    }
    const fetchData = async () => {
      try {
        setIsLoading(true);
        const logsRef = ref(database, "logs");
        const snapshot = await get(logsRef);
        if (!snapshot.exists()) {
          setDailyAverages({});
          setUseMockData(true);
          return;
        }
        const logs = snapshot.val();
        const avg = {};
        Object.keys(logs).forEach((dateKey) => {
          let sPH = 0, nPH = 0, sT = 0, nT = 0, sC = 0, nC = 0;
          Object.values(logs[dateKey]).forEach((entry) => {
            const p = entry?.processed ?? entry;
            const ph = Number(p?.phValue ?? p?.ph ?? p?.pH);
            if (Number.isFinite(ph)) { sPH += ph; nPH++; }
            const tds = Number(p?.tdsPPM ?? p?.tds ?? p?.TDS);
            if (Number.isFinite(tds)) { sT += tds; nT++; }
            const temp = Number(p?.waterTempC ?? p?.tempC ?? p?.temperatureC ?? p?.temperature);
            if (Number.isFinite(temp)) { sC += temp; nC++; }
          });
          if (nPH || nT || nC) {
            const d = new Date(dateKey);
            avg[dateKey] = {
              date: d,
              displayDate: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
              ph: nPH ? sPH / nPH : null,
              tds: nT ? sT / nT : null,
              tempC: nC ? sC / nC : null,
            };
          }
        });
        if (Object.keys(avg).length === 0) setUseMockData(true);
        setDailyAverages(avg);
      } catch {
        setUseMockData(true);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, [useMockData]);

  const rawChartData = useMemo(() => {
    if (useMockData) return generateMockData();
    return Object.values(dailyAverages).sort((a, b) => a.date - b.date);
  }, [dailyAverages, useMockData]);

  const chartData = useMemo(() => {
    const now = new Date();
    if (timeRange === "weekly") {
      const w = new Date(now);
      w.setDate(now.getDate() - 7);
      return rawChartData.filter((x) => x.date >= w);
    }
    if (timeRange === "monthly") {
      const m = new Date(now);
      m.setMonth(now.getMonth() - 1);
      return rawChartData.filter((x) => x.date >= m);
    }
    return rawChartData;
  }, [rawChartData, timeRange]);

  const averages = useMemo(() => {
    if (!chartData.length) return { avgPH: 0, avgTDS: 0, avgTempC: 0 };
    let sPH = 0, nPH = 0, sT = 0, nT = 0, sC = 0, nC = 0;
    chartData.forEach((x) => {
      if (Number.isFinite(x.ph)) { sPH += x.ph; nPH++; }
      if (Number.isFinite(x.tds)) { sT += x.tds; nT++; }
      if (Number.isFinite(x.tempC)) { sC += x.tempC; nC++; }
    });
    return {
      avgPH: nPH ? sPH / nPH : 0,
      avgTDS: nT ? sT / nT : 0,
      avgTempC: nC ? sC / nC : 0,
    };
  }, [chartData]);

  if (isLoading && !useMockData) {
    return (
      <div className="chart-loader">
        <div className="spinner-lg" />
        <p>Loading water data…</p>
      </div>
    );
  }

  /* Styling tokens (match your green system) */
  const colors = {
    tds: "#3b82f6",        // blue
    tdsFill: "url(#comboTds)",
    ph: "#10b981",         // emerald
    phFill: "url(#comboPh)",
    temp: "#f59e0b",       // amber
    grid: "#e5e7eb",
    axis: "#6b7280",
    rangePH: "rgba(16,185,129,0.10)",     // pH ideal band
    rangeTemp: "rgba(245,158,11,0.08)",   // Temp ideal band
  };

  /* Suggested “ideal” ranges (adjust to your agronomy): */
  const idealPH = [6.5, 7.5];
  const idealTemp = [24, 30]; // °C

  return (
    <>
      {/* Controls */}
      <div className="chart-controls">
        <div className="chart-controls-inner">
          <div className="chart-controls-inner-md">
            <div className="time-range-picker">
              <span className="time-range-label">Time Range:</span>
              <div className="time-range-buttons">
                {["weekly", "monthly", "all"].map((range) => (
                  <button
                    key={range}
                    onClick={() => setTimeRange(range)}
                    className={timeRange === range ? "active" : ""}
                  >
                    {range.charAt(0).toUpperCase() + range.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div className="mock-toggle">
              <button
                onClick={() => setUseMockData((v) => !v)}
                className={useMockData ? "mock-active" : "mock-inactive"}
              >
                {useMockData ? "Show Real Data" : "Show Mock Data"}
              </button>

              {useMockData && (
                <div className="demo-mode">
                  <span className="demo-ping">
                    <span className="ping-animate" />
                    <span className="ping-dot" />
                  </span>
                  Demo Mode (Mock Data)
                </div>
              )}
            </div>
          </div>
        </div>
      </div>


      {/* Chart Card */}
      <div className="chart-card">
        <div className="bg">
          <div className="chart-card__header">
            <h2 className="chart-labels">Combined Water Parameters</h2>
            <div className="chart-summary">
              <span>Avg pH: <strong>{averages.avgPH ? averages.avgPH.toFixed(2) : "—"}</strong></span>
              <span>Avg TDS: <strong>{averages.avgTDS ? Math.round(averages.avgTDS) : "—"} ppm</strong></span>
              <span>Avg Temp: <strong>{averages.avgTempC ? averages.avgTempC.toFixed(1) : "—"} °C</strong></span>
            </div>
          </div>

          <div className="chart-card__body">
            <div style={{ height: 420 }}>
              <ResponsiveContainer width="99%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 36, left: 36, bottom: 28 }}>
                  {/* Gradients */}
                  <defs>
                    <linearGradient id="comboTds" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={colors.tds} stopOpacity={0.65} />
                      <stop offset="95%" stopColor={colors.tds} stopOpacity={0.08} />
                    </linearGradient>
                    <linearGradient id="comboPh" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={colors.ph} stopOpacity={0.65} />
                      <stop offset="95%" stopColor={colors.ph} stopOpacity={0.08} />
                    </linearGradient>
                  </defs>

                  {/* Grid / Axes */}
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={colors.grid} />
                  <XAxis
                    dataKey="displayDate"
                    tick={{ fontSize: 12, fill: colors.axis }}
                    tickMargin={10}
                    axisLine={{ stroke: colors.grid }}
                    tickFormatter={(v) => v.split(",")[0]} // "Aug 12, 2025" -> "Aug 12"
                    minTickGap={20}
                  />
                  <YAxis
                    yAxisId="left"
                    domain={[0, "auto"]}
                    tick={{ fontSize: 12, fill: colors.axis }}
                    axisLine={{ stroke: colors.grid }}
                    label={{ value: "TDS / Temp", angle: -90, position: "insideLeft", style: { fontSize: 12, fill: colors.axis } }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 14]}
                    allowDecimals={true}
                    tick={{ fontSize: 12, fill: colors.axis }}
                    axisLine={{ stroke: colors.grid }}
                    label={{ value: "pH", angle: 90, position: "insideRight", style: { fontSize: 12, fill: colors.axis } }}
                  />

                  {/* Ideal ranges */}
                  <ReferenceArea yAxisId="right" y1={idealPH[0]} y2={idealPH[1]} fill={colors.rangePH} stroke="none" />
                  <ReferenceArea yAxisId="left" y1={idealTemp[0]} y2={idealTemp[1]} fill={colors.rangeTemp} stroke="none" />

                  <Tooltip content={<CleanTooltip />} />
                  <Legend content={<PillLegend />} verticalAlign="top" />

                  {/* Series */}
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="tds"
                    name="TDS (ppm)"
                    fill={colors.tdsFill}
                    stroke={colors.tds}
                    strokeWidth={2}
                    isAnimationActive
                  />
                  <Area
                    yAxisId="right"
                    type="monotone"
                    dataKey="ph"
                    name="pH"
                    fill={colors.phFill}
                    stroke={colors.ph}
                    strokeWidth={2}
                    isAnimationActive
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="tempC"
                    name="Temp (°C)"
                    stroke={colors.temp}
                    strokeWidth={2.2}
                    dot={false}
                    isAnimationActive
                  />

                  {/* Averages */}
                  {averages.avgTDS > 0 && (
                    <ReferenceLine
                      yAxisId="left"
                      y={averages.avgTDS}
                      stroke={colors.tds}
                      strokeDasharray="4 4"
                      label={{ value: `Avg TDS ${Math.round(averages.avgTDS)} ppm`, fill: colors.tds, position: "left", fontSize: 12 }}
                    />
                  )}
                  {averages.avgPH > 0 && (
                    <ReferenceLine
                      yAxisId="right"
                      y={averages.avgPH}
                      stroke={colors.ph}
                      strokeDasharray="4 4"
                      label={{ value: `Avg pH ${averages.avgPH.toFixed(2)}`, fill: colors.ph, position: "right", fontSize: 12 }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
