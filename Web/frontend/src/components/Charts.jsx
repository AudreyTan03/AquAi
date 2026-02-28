// src/components/Charts.jsx
import { useEffect, useMemo, useRef, useState } from "react";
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
} from "recharts";
import "../css/charts.css";
import { supabase } from "../config/supabase";

/* ---------- helpers ---------- */
const num = (v) => {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const m = v.match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  }
  return null;
};

const fmtDateLabel = (d) =>
  d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const inferWaterLevel = (row) => {
  const wl = num(row?.water_level ?? row?.water_level_percent ?? row?.waterLevel);
  if (wl == null) return { value: null, unit: "%" };
  if (wl >= 0 && wl <= 100) return { value: wl, unit: "%" };
  return { value: wl, unit: "cm" };
};

const startOfBucket = (date, bucketMs) => {
  const t = date.getTime();
  return new Date(Math.floor(t / bucketMs) * bucketMs);
};

const fmtBucketLabel = (d, timeRange) => {
  if (timeRange === "weekly") {
    // hourly
    return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit" });
  }
  if (timeRange === "monthly") {
    // daily
    return d.toLocaleString("en-US", { month: "short", day: "numeric" });
  }
  // all: weekly buckets
  return d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

const aggregateSeries = (data, timeRange) => {
  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;
  const WEEK = 7 * DAY;

  const bucketMs = timeRange === "weekly" ? HOUR : timeRange === "monthly" ? DAY : WEEK;
  const map = new Map();

  for (const p of data) {
    const date = p.date instanceof Date ? p.date : new Date(p.date);
    const bucketDate = startOfBucket(date, bucketMs);
    const key = bucketDate.getTime();

    if (!map.has(key)) {
      map.set(key, {
        date: bucketDate,
        label: fmtDateLabel(bucketDate),
        displayShort: fmtBucketLabel(bucketDate, timeRange),

        sPH: 0,
        nPH: 0,
        sT: 0,
        nT: 0,
        sA: 0,
        nA: 0,
        sL: 0,
        nL: 0,

        pctHits: 0,
        lvlHits: 0,
      });
    }

    const a = map.get(key);

    if (Number.isFinite(p.ph)) {
      a.sPH += p.ph;
      a.nPH++;
    }
    if (Number.isFinite(p.tempC)) {
      a.sT += p.tempC;
      a.nT++;
    }
    if (Number.isFinite(p.ammonia)) {
      a.sA += p.ammonia;
      a.nA++;
    }
    if (Number.isFinite(p.waterLevel)) {
      a.sL += p.waterLevel;
      a.nL++;
      a.lvlHits++;
      if (p.waterLevel <= 100) a.pctHits++;
    }
  }

  return Array.from(map.values())
    .sort((x, y) => x.date - y.date)
    .map((a) => {
      const waterLevelUnit = a.lvlHits ? (a.pctHits / a.lvlHits >= 0.7 ? "%" : "cm") : "%";
      return {
        date: a.date,
        label: a.label,
        displayShort: a.displayShort,
        ph: a.nPH ? a.sPH / a.nPH : null,
        tempC: a.nT ? a.sT / a.nT : null,
        ammonia: a.nA ? a.sA / a.nA : null,
        waterLevel: a.nL ? a.sL / a.nL : null,
        waterLevelUnit,
      };
    });
};

/* ---------- tooltip + legend ---------- */
function CleanTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;

  const items = payload
    .filter((p) => p.value != null)
    .map((p) => {
      const key = p.dataKey;
      const row = p.payload || {};

      let value = p.value;
      let unit = "";

      if (key === "tempC") {
        value = Number(p.value).toFixed(1);
        unit = "°C";
      } else if (key === "ph") {
        value = Number(p.value).toFixed(2);
      } else if (key === "ammonia") {
        value = Number(p.value).toFixed(2);
        unit = "ppm";
      } else if (key === "waterLevel") {
        unit = row.waterLevelUnit || "%";
        value = unit === "%" ? `${Math.round(p.value)}` : Number(p.value).toFixed(1);
      }

      return { name: p.name, value, unit, color: p.color };
    });

  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip__date">{label}</div>
      <div className="chart-tooltip__items">
        {items.map((it) => (
          <div className="chart-tooltip__row" key={it.name}>
            <span className="dot" style={{ background: it.color }} />
            <span className="name">{it.name}</span>
            <span className="value">
              {it.value} {it.unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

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

/* ---------- component ---------- */
export default function Charts() {
  const [rows, setRows] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [timeRange, setTimeRange] = useState("all"); // weekly | monthly | all

  const channelRef = useRef(null);
  const isMountedRef = useRef(false);
  const lastSeenIdRef = useRef(null);

  // helper for header averages (old UI style)
  const avgOf = (arr, key, formatFn) => {
    if (!arr?.length) return "—";
    const vals = arr.map((x) => x[key]).filter((v) => Number.isFinite(v));
    if (!vals.length) return "—";
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return formatFn ? formatFn(avg) : avg;
  };

  // 1) Initial fetch
  useEffect(() => {
    isMountedRef.current = true;

    const fetchInitial = async () => {
      try {
        setIsLoading(true);
        const { data, error } = await supabase
          .from("sensor_logs")
          .select("id, timestamp, ph, ammonia, water_level, temperature_probe")
          .order("id", { ascending: false })
          .limit(1500);

        if (error) throw error;

        const mapped = (data || [])
          .map((r) => {
            const d = r.timestamp ? new Date(r.timestamp) : new Date();
            const wl = inferWaterLevel(r);
            return {
              id: r.id,
              date: d,
              label: fmtDateLabel(d),
              displayShort: d.toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }),
              ph: num(r.ph),
              ammonia: num(r.ammonia),
              tempC: num(r.temperature_probe),
              waterLevel: wl.value,
              waterLevelUnit: wl.unit,
            };
          })
          .sort((a, b) => a.id - b.id);

        if (!isMountedRef.current) return;

        setRows(mapped);
        lastSeenIdRef.current = mapped.length ? mapped[mapped.length - 1].id : null;
      } catch (e) {
        console.error("[Charts] initial fetch error:", e);
        if (isMountedRef.current) setRows([]);
      } finally {
        if (isMountedRef.current) setIsLoading(false);
      }
    };

    fetchInitial();

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // 2) Realtime subscription
  useEffect(() => {
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    const ch = supabase
      .channel("charts-sensor-logs")
      .on("postgres_changes", { event: "*", schema: "public", table: "sensor_logs" }, (payload) => {
        const r = payload?.new || payload?.old;
        if (!r) return;

        const id = r.id ?? null;
        if (id != null && lastSeenIdRef.current != null && id <= lastSeenIdRef.current) return;

        const d = r.timestamp ? new Date(r.timestamp) : new Date();
        const wl = inferWaterLevel(r);

        const point = {
          id: r.id ?? Date.now(),
          date: d,
          label: fmtDateLabel(d),
          displayShort: d.toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }),
          ph: num(r.ph),
          ammonia: num(r.ammonia),
          tempC: num(r.temperature_probe),
          waterLevel: wl.value,
          waterLevelUnit: wl.unit,
        };

        if (id != null) lastSeenIdRef.current = id;

        setRows((prev) => {
          const idx = prev.findIndex((x) => x.id === point.id);
          let next = idx >= 0 ? prev.map((x, i) => (i === idx ? point : x)) : [...prev, point];
          next.sort((a, b) => a.id - b.id);
          if (next.length > 2500) next = next.slice(next.length - 2500);
          return next;
        });
      })
      .subscribe();

    channelRef.current = ch;

    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, []);

  // ---- derived data ----
  const rawChartData = useMemo(() => rows, [rows]);

  const filteredRaw = useMemo(() => {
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

  // ✅ chart points are averaged buckets (not every few minutes)
  const chartData = useMemo(() => aggregateSeries(filteredRaw, timeRange), [filteredRaw, timeRange]);

  const likelyPercentLevel = useMemo(() => {
    const sample = chartData.slice(-20);
    if (!sample.length) return true;
    const pctCount = sample.filter((x) => Number.isFinite(x.waterLevel) && x.waterLevel <= 100).length;
    return pctCount / sample.length >= 0.7;
  }, [chartData]);

  // ✅ conditional return AFTER hooks
  if (isLoading) {
    return (
      <div className="chart-loader">
        <div className="spinner-lg" />
        <p>Loading water data…</p>
      </div>
    );
  }

  // Styling tokens
  const colors = {
    ph: "#10b981",
    temp: "#f59e0b",
    ammonia: "#ef4444",
    level: "#3b82f6",
    grid: "#e5e7eb",
    axis: "#6b7280",
    rangePH: "rgba(16,185,129,0.10)",
    rangeTemp: "rgba(245,158,11,0.08)",
    rangeAmmonia: "rgba(239,68,68,0.06)",
    rangeLevel: "rgba(59,130,246,0.06)",
  };

  // Ideal ranges (adjust to your system)
  const idealPH = [6.5, 8.5];
  const idealTemp = [24, 30];
  const idealAmmoniaMax = 0.5;
  const idealLevelPct = [60, 95];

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

            <div className="chart-live-badge" title="Updates in real-time">
              ● Live
            </div>
          </div>
        </div>
      </div>

      {/* Chart Card (OLD UI FEEL, NO BIG TITLE) */}
      <div className="chart-card">
        <div className="bg">
          {/* Header (compact / old style) */}
          <div className="chart-card__header old-header">
            <div className="chart-summary compact">
              <span>
                Avg pH: <strong>{avgOf(chartData, "ph", (v) => v.toFixed(2))}</strong>
              </span>
              <span>
                Avg Temp: <strong>{avgOf(chartData, "tempC", (v) => `${v.toFixed(1)} °C`)}</strong>
              </span>
              <span>
                Avg Ammonia:{" "}
                <strong>{avgOf(chartData, "ammonia", (v) => `${v.toFixed(2)} ppm`)}</strong>
              </span>
              <span>
                Avg Level:{" "}
                <strong>
                  {avgOf(chartData, "waterLevel", (v) =>
                    likelyPercentLevel ? `${Math.round(v)} %` : `${v.toFixed(1)} cm`
                  )}
                </strong>
              </span>
            </div>
          </div>

          <div className="chart-card__body">
            <div style={{ height: 440 }}>
              <ResponsiveContainer width="99%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 30, left: 30, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={colors.grid} />

                  <XAxis
                    dataKey="displayShort"
                    tick={{ fontSize: 12, fill: colors.axis }}
                    tickMargin={10}
                    axisLine={{ stroke: colors.grid }}
                    minTickGap={24}
                  />

                  {/* Temp */}
                  <YAxis
                    yAxisId="temp"
                    orientation="left"
                    domain={["auto", "auto"]}
                    tick={{ fontSize: 12, fill: colors.axis }}
                    axisLine={{ stroke: colors.grid }}
                    label={{
                      value: "Temp (°C)",
                      angle: -90,
                      position: "insideLeft",
                      style: { fontSize: 12, fill: colors.axis },
                    }}
                  />

                  {/* Ammonia */}
                  <YAxis
                    yAxisId="ammonia"
                    orientation="left"
                    domain={[0, "auto"]}
                    tick={{ fontSize: 12, fill: colors.axis }}
                    axisLine={{ stroke: colors.grid }}
                    tickFormatter={(v) => Number(v).toFixed(1)}
                    width={40}
                  />

                  {/* Water level */}
                  <YAxis
                    yAxisId="level"
                    orientation="left"
                    domain={["auto", "auto"]}
                    tick={{ fontSize: 12, fill: colors.axis }}
                    axisLine={{ stroke: colors.grid }}
                    tickFormatter={(v) => (likelyPercentLevel ? `${Math.round(v)}` : Number(v).toFixed(0))}
                    width={40}
                  />

                  {/* pH */}
                  <YAxis
                    yAxisId="ph"
                    orientation="right"
                    domain={[0, 14]}
                    allowDecimals
                    tick={{ fontSize: 12, fill: colors.axis }}
                    axisLine={{ stroke: colors.grid }}
                    label={{
                      value: "pH",
                      angle: 90,
                      position: "insideRight",
                      style: { fontSize: 12, fill: colors.axis },
                    }}
                  />

                  {/* Ideal bands */}
                  <ReferenceArea yAxisId="ph" y1={idealPH[0]} y2={idealPH[1]} fill={colors.rangePH} stroke="none" />
                  <ReferenceArea yAxisId="temp" y1={idealTemp[0]} y2={idealTemp[1]} fill={colors.rangeTemp} stroke="none" />
                  <ReferenceArea yAxisId="ammonia" y1={0} y2={idealAmmoniaMax} fill={colors.rangeAmmonia} stroke="none" />
                  {likelyPercentLevel && (
                    <ReferenceArea yAxisId="level" y1={idealLevelPct[0]} y2={idealLevelPct[1]} fill={colors.rangeLevel} stroke="none" />
                  )}

                  <Tooltip content={<CleanTooltip />} labelFormatter={(v) => v} />
                  <Legend content={<PillLegend />} verticalAlign="top" align="left" />

                  {/* Series (averaged per bucket) */}
                  <Line
                    yAxisId="temp"
                    type="monotone"
                    dataKey="tempC"
                    name="Temperature (°C)"
                    stroke={colors.temp}
                    strokeWidth={2.4}
                    dot={false}
                    isAnimationActive
                  />

                  <Line
                    yAxisId="ammonia"
                    type="monotone"
                    dataKey="ammonia"
                    name="Ammonia (ppm)"
                    stroke={colors.ammonia}
                    strokeWidth={2.2}
                    dot={false}
                    isAnimationActive
                  />

                  <Area
                    yAxisId="level"
                    type="monotone"
                    dataKey="waterLevel"
                    name={`Water Level (${likelyPercentLevel ? "%" : "cm"})`}
                    fill="rgba(59,130,246,0.18)"
                    stroke={colors.level}
                    strokeWidth={2}
                    isAnimationActive
                  />

                  <Line
                    yAxisId="ph"
                    type="monotone"
                    dataKey="ph"
                    name="pH"
                    stroke={colors.ph}
                    strokeWidth={2.2}
                    dot={false}
                    isAnimationActive
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}