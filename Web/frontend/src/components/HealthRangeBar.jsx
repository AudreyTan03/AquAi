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
  showStatus = false, // default OFF (no redundant status)
}) {
  const p = value == null ? 0 : pct(value, min, max);
  const okStart = pct(healthyMin, min, max);
  const okEnd = pct(healthyMax, min, max);
  const okHeight = okEnd - okStart;

  // (Optional) still available if you ever set showStatus=true
  let status = "—";
  if (value != null) {
    status = value < healthyMin ? "Low" : value > healthyMax ? "High" : "Healthy";
  }

  return (
    <div className="healthbar" role="img" aria-label="Health range indicator">
      <div className="healthbar-track" aria-hidden="true">
        {/* Healthy window */}
        <div
          className="healthbar-ok"
          style={{ bottom: `${okStart}%`, height: `${okHeight}%` }}
        />
        {/* Current marker */}
        {value != null && <div className="healthbar-thumb" style={{ bottom: `${p}%` }} />}
      </div>

      {showStatus && (
        <div className={`healthbar-status ${status.toLowerCase()}`}>
          {status} {value != null ? `• ${value}${unit}` : ""}
        </div>
      )}
    </div>
  );
}
