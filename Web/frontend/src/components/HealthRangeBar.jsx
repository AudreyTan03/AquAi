import React from "react";

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const pct = (v, min, max) => ((clamp(v, min, max) - min) / (max - min)) * 100;

export default function HealthRangeBar({
  value = null,
  min = 0,
  max = 100,
  healthyMin,
  healthyMax,
  unit = "",
  showStatus = true,
}) {
  const p = value == null ? 0 : pct(value, min, max);
  const okStart = pct(healthyMin, min, max);
  const okEnd = pct(healthyMax, min, max);
  const okHeight = okEnd - okStart;

  let status = "—";
  if (value != null) status = value < healthyMin ? "Low" : value > healthyMax ? "High" : "Healthy";

  return (
    <div className="healthbar">
      <div className="healthbar-track">
        {/* healthy window */}
        <div className="healthbar-ok" style={{ bottom: `${okStart}%`, height: `${okHeight}%` }} />
        {/* current marker */}
        {value != null && <div className="healthbar-thumb" style={{ bottom: `${p}%` }} />}
      </div>

      <div className="healthbar-labels">
        <span>Healthy</span>
        <span>Not healthy</span>
      </div>

      {showStatus && (
        <div className={`healthbar-status ${status.toLowerCase()}`}>
          {status} {value != null ? `• ${value}${unit}` : ""}
        </div>
      )}
    </div>
  );
}
