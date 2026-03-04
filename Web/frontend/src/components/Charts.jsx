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

/* ---------- bucket helpers ---------- */

const startOfISOWeek = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  d.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
  return d;
};

const startOfMonth = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(1);
  return d;
};

const weekRangeLabel = (mondayDate) => {
  const sun = new Date(mondayDate);
  sun.setDate(sun.getDate() + 6);
  const fmt = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${fmt(mondayDate)} – ${fmt(sun)}`;
};

// FIX: use short abbreviated labels so they never overlap on the x-axis
// Weekly  → "Feb 3"
// Monthly/All → "Dec '25", "Jan '26", "Feb '26", "Mar '26"
const shortTick = (bucketDate, timeRange) => {
  if (timeRange === "weekly")
    return bucketDate.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const mon = bucketDate.toLocaleDateString("en-US", { month: "short" });
  const yr  = String(bucketDate.getFullYear()).slice(2);
  return `${mon} '${yr}`;
};

/* ---------- aggregation ---------- */
const aggregateSeries = (data, timeRange) => {
  const map = new Map();

  for (const p of data) {
    const date = p.date instanceof Date ? p.date : new Date(p.date);
    const bucketDate =
      timeRange === "weekly" ? startOfISOWeek(date) : startOfMonth(date);
    const key = bucketDate.getTime();

    if (!map.has(key)) {
      map.set(key, {
        date: bucketDate,
        label:
          timeRange === "weekly"
            ? weekRangeLabel(bucketDate)
            : bucketDate.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        displayShort: shortTick(bucketDate, timeRange),
        sPH: 0, nPH: 0,
        sT:  0, nT:  0,
        sA:  0, nA:  0,
        sL:  0, nL:  0,
        pctHits: 0, lvlHits: 0,
      });
    }

    const a = map.get(key);
    if (Number.isFinite(p.ph))          { a.sPH += p.ph;        a.nPH++; }
    if (Number.isFinite(p.tempC))       { a.sT  += p.tempC;     a.nT++;  }
    if (Number.isFinite(p.ammonia))     { a.sA  += p.ammonia;   a.nA++;  }
    if (Number.isFinite(p.waterLevel))  {
      a.sL += p.waterLevel; a.nL++;
      a.lvlHits++;
      if (p.waterLevel <= 100) a.pctHits++;
    }
  }

  return Array.from(map.values())
    .sort((x, y) => x.date - y.date)
    .map((a) => ({
      date:           a.date,
      label:          a.label,
      displayShort:   a.displayShort,
      ph:             a.nPH ? a.sPH / a.nPH : null,
      tempC:          a.nT  ? a.sT  / a.nT  : null,
      ammonia:        a.nA  ? a.sA  / a.nA  : null,
      waterLevel:     a.nL  ? a.sL  / a.nL  : null,
      waterLevelUnit: a.lvlHits
        ? (a.pctHits / a.lvlHits >= 0.7 ? "%" : "cm")
        : "%",
    }));
};

/* ---------- tooltip ---------- */
function CleanTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;

  const items = payload
    .filter((p) => p.value != null)
    .map((p) => {
      const row  = p.payload || {};
      let value  = p.value;
      let unit   = "";

      if      (p.dataKey === "tempC")      { value = Number(p.value).toFixed(1);  unit = "°C";  }
      else if (p.dataKey === "ph")         { value = Number(p.value).toFixed(2);               }
      else if (p.dataKey === "ammonia")    { value = Number(p.value).toFixed(2);  unit = "ppm"; }
      else if (p.dataKey === "waterLevel") {
        unit  = row.waterLevelUnit || "%";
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
            <span className="value">{it.value} {it.unit}</span>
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

/* ---------- fetch ---------- */

// Full window: Dec 1 2025 – Mar 31 2026
const DATE_START = new Date(2025, 11,  1,  0,  0,  0);  // Dec  1 2025
const DATE_END   = new Date(2026,  2, 31, 23, 59, 59);  // Mar 31 2026

const PAGE_SIZE = 1000;

async function fetchAllRows() {
  let all  = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from("sensor_logs")
      .select("id, timestamp, ph, ammonia, water_level, temperature_probe")
      .gte("timestamp", DATE_START.toISOString())
      .lte("timestamp", DATE_END.toISOString())
      .order("timestamp", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    if (!data?.length) break;

    all  = all.concat(data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
    if (all.length >= 100_000) break;
  }

  return all;
}

const mapRow = (r) => {
  const d  = r.timestamp ? new Date(r.timestamp) : new Date();
  const wl = inferWaterLevel(r);
  return {
    id:             r.id,
    date:           d,
    label:          fmtDateLabel(d),
    displayShort:   d.toLocaleString("en-US", {
      month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
    }),
    ph:             num(r.ph),
    ammonia:        num(r.ammonia),
    tempC:          num(r.temperature_probe),
    waterLevel:     wl.value,
    waterLevelUnit: wl.unit,
  };
};

/* ---------- component ---------- */
export default function Charts() {
  const [rows,      setRows]      = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [timeRange, setTimeRange] = useState("monthly");

  const channelRef    = useRef(null);
  const isMountedRef  = useRef(false);
  const lastSeenIdRef = useRef(null);

  const avgOf = (arr, key, formatFn) => {
    if (!arr?.length) return "—";
    const vals = arr.map((x) => x[key]).filter((v) => Number.isFinite(v));
    if (!vals.length) return "—";
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return formatFn ? formatFn(avg) : avg;
  };

  /* ---- 1) initial paginated fetch ---- */
  useEffect(() => {
    isMountedRef.current = true;

    (async () => {
      try {
        setIsLoading(true);
        const raw    = await fetchAllRows();
        const mapped = raw.map(mapRow).sort((a, b) => a.id - b.id);

        if (!isMountedRef.current) return;
        setRows(mapped);
        lastSeenIdRef.current = mapped.length ? mapped[mapped.length - 1].id : null;
      } catch (e) {
        console.error("[Charts] fetch error:", e);
        if (isMountedRef.current) setRows([]);
      } finally {
        if (isMountedRef.current) setIsLoading(false);
      }
    })();

    return () => { isMountedRef.current = false; };
  }, []);

  /* ---- 2) realtime ---- */
  useEffect(() => {
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    const ch = supabase
      .channel("charts-sensor-logs")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sensor_logs" },
        (payload) => {
          const r  = payload?.new || payload?.old;
          if (!r) return;

          const id = r.id ?? null;
          if (id != null && lastSeenIdRef.current != null && id <= lastSeenIdRef.current) return;

          const d = r.timestamp ? new Date(r.timestamp) : new Date();
          if (d < DATE_START || d > DATE_END) return;

          const point = mapRow(r);
          if (id != null) lastSeenIdRef.current = id;

          setRows((prev) => {
            const idx  = prev.findIndex((x) => x.id === point.id);
            let next   = idx >= 0
              ? prev.map((x, i) => (i === idx ? point : x))
              : [...prev, point];
            next.sort((a, b) => a.id - b.id);
            if (next.length > 110_000) next = next.slice(next.length - 110_000);
            return next;
          });
        }
      )
      .subscribe();

    channelRef.current = ch;
    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, []);

  /* ---- derived / bucketed ---- */
  const chartData = useMemo(
    () => aggregateSeries(rows, timeRange),
    [rows, timeRange]
  );

  const likelyPercentLevel = useMemo(() => {
    const sample    = chartData.slice(-20);
    if (!sample.length) return true;
    const pctCount  = sample.filter(
      (x) => Number.isFinite(x.waterLevel) && x.waterLevel <= 100
    ).length;
    return pctCount / sample.length >= 0.7;
  }, [chartData]);

  if (isLoading) {
    return (
      <div className="chart-loader">
        <div className="spinner-lg" />
        <p>Loading sensor data…</p>
      </div>
    );
  }

  const colors = {
    ph:      "#0ea5a0",
    temp:    "#f59e0b",
    ammonia: "#ef4444",
    level:   "#3b82f6",
    axis:    "#92a89e",
    grid:    "#eaeeec",
  };

  const idealPH       = [6.5, 8.5];
  const idealLevelPct = [60, 95];

  return (
    <>
      <div className="chart-controls">
        <div className="chart-controls-inner">
          <div className="chart-controls-inner-md">
            <div className="time-range-picker">
              <span className="time-range-label">View by:</span>
              <div className="time-range-buttons">
                {[
                  { key: "weekly",  label: "Weekly"  },
                  { key: "monthly", label: "Monthly" },
                  { key: "all",     label: "All"     },
                ].map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => setTimeRange(key)}
                    className={timeRange === key ? "active" : ""}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="chart-live-badge" title="Updates in real-time">● Live</div>
          </div>
        </div>
      </div>

      <div className="chart-card">
        <div className="bg">
          <div className="chart-card__header old-header">
            <div className="chart-summary compact">
              <span>Avg pH: <strong>{avgOf(chartData, "ph", (v) => v.toFixed(2))}</strong></span>
              <span>Avg Temp: <strong>{avgOf(chartData, "tempC", (v) => `${v.toFixed(1)} °C`)}</strong></span>
              <span>Avg Ammonia: <strong>{avgOf(chartData, "ammonia", (v) => `${v.toFixed(2)} ppm`)}</strong></span>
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
            <div style={{ width: "100%", height: "clamp(260px, 45vw, 460px)" }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={chartData}
                  margin={{ top: 16, right: 24, left: 0, bottom: 16 }}
                >
                  <defs>
                    <linearGradient id="gradLevel" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%"   stopColor="#3b82f6" stopOpacity={0.30} />
                      <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradPH" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%"   stopColor="#0ea5a0" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#0ea5a0" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>

                  <CartesianGrid
                    strokeDasharray="0"
                    vertical={false}
                    stroke={colors.grid}
                    strokeWidth={1}
                  />

                  {/* Force every bucket label to render — no suppression */}
                  <XAxis
                    dataKey="displayShort"
                    tick={{ fontSize: 11, fill: colors.axis, fontFamily: "DM Mono, monospace" }}
                    tickMargin={10}
                    axisLine={{ stroke: colors.grid }}
                    tickLine={false}
                    minTickGap={timeRange === "weekly" ? 28 : 0}
                    interval={timeRange === "weekly" ? "preserveStartEnd" : 0}
                  />

                  <YAxis
                    yAxisId="temp"
                    orientation="left"
                    domain={["auto", "auto"]}
                    tick={{ fontSize: 10, fill: colors.axis, fontFamily: "DM Mono, monospace" }}
                    axisLine={false}
                    tickLine={false}
                    width={38}
                    label={{
                      value: "Temp (°C)",
                      angle: -90,
                      position: "insideLeft",
                      offset: 10,
                      style: { fontSize: 10, fill: colors.axis },
                    }}
                  />

                  <YAxis
                    yAxisId="ammonia"
                    orientation="left"
                    domain={[0, "auto"]}
                    hide
                  />

                  {/* FIX: added tickCount so the right axis shows meaningful distinct values */}
                  <YAxis
                    yAxisId="level"
                    orientation="right"
                    domain={["auto", "auto"]}
                    tick={{ fontSize: 10, fill: colors.axis, fontFamily: "DM Mono, monospace" }}
                    axisLine={false}
                    tickLine={false}
                    width={40}
                    tickCount={5}
                    tickFormatter={(v) =>
                      likelyPercentLevel ? `${Math.round(v)}%` : `${Number(v).toFixed(0)}`
                    }
                  />

                  <YAxis
                    yAxisId="ph"
                    orientation="right"
                    domain={[0, 14]}
                    hide
                  />

                  <ReferenceArea
                    yAxisId="ph"
                    y1={idealPH[0]} y2={idealPH[1]}
                    fill="rgba(14,165,160,0.07)"
                    stroke="rgba(14,165,160,0.40)"
                    strokeDasharray="5 4"
                    strokeWidth={1}
                  />
                  <ReferenceArea
                    yAxisId="level"
                    y1={idealLevelPct[0]} y2={idealLevelPct[1]}
                    fill="rgba(59,130,246,0.06)"
                    stroke="rgba(59,130,246,0.38)"
                    strokeDasharray="5 4"
                    strokeWidth={1}
                  />

                  <Tooltip
                    content={<CleanTooltip />}
                    labelFormatter={(v) => v}
                    cursor={{ stroke: "rgba(59,130,246,0.28)", strokeDasharray: "5 4", strokeWidth: 1.5 }}
                  />
                  <Legend content={<PillLegend />} verticalAlign="top" align="left" />

                  <Area
                    yAxisId="level"
                    type="natural"
                    dataKey="waterLevel"
                    name={`Water Level (${likelyPercentLevel ? "%" : "cm"})`}
                    stroke={colors.level}
                    strokeWidth={2.2}
                    fill="url(#gradLevel)"
                    isAnimationActive
                    animationDuration={900}
                    dot={false}
                    activeDot={{ r: 5, strokeWidth: 2 }}
                  />

                  <Area
                    yAxisId="ph"
                    type="natural"
                    dataKey="ph"
                    name="pH"
                    stroke={colors.ph}
                    strokeWidth={2.2}
                    fill="url(#gradPH)"
                    isAnimationActive
                    animationDuration={1000}
                    animationBegin={100}
                    dot={false}
                    activeDot={{ r: 5, strokeWidth: 2 }}
                  />

                  <Line
                    yAxisId="temp"
                    type="natural"
                    dataKey="tempC"
                    name="Temperature (°C)"
                    stroke={colors.temp}
                    strokeWidth={1.8}
                    dot={false}
                    isAnimationActive
                    animationDuration={1100}
                    animationBegin={200}
                    activeDot={{ r: 4, strokeWidth: 2 }}
                  />

                  <Line
                    yAxisId="ammonia"
                    type="natural"
                    dataKey="ammonia"
                    name="Ammonia (ppm)"
                    stroke={colors.ammonia}
                    strokeWidth={1.8}
                    dot={false}
                    isAnimationActive
                    animationDuration={1100}
                    animationBegin={300}
                    activeDot={{ r: 4, strokeWidth: 2 }}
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