import React from "react";

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const pct = (v, min, max) => ((clamp(v, min, max) - min) / (max - min)) * 100;

export default function HealthRangeBar({
  value = null,
  min = 0,
  max = 100,

  // NEW: for ammonia-style rules
  badAbove = null,   // e.g. 100 means >=100 is bad
  badBelow = null,   // optional

  // OLD (still supported for other sensors)
  healthyMin = null,
  healthyMax = null,

  unit = "",
  showStatus = false,
}) {
  const p = value == null ? 0 : pct(value, min, max);

  // Decide the green zone (ok window)
  let okStartPct = 0;
  let okEndPct = 100;

  // If using threshold mode (ammonia)
  if (badAbove != null || badBelow != null) {
    okStartPct = badBelow != null ? pct(badBelow, min, max) : 0;
    okEndPct = badAbove != null ? pct(badAbove, min, max) : 100;
  } else {
    // Fallback: healthy window mode
    okStartPct = healthyMin != null ? pct(healthyMin, min, max) : 0;
    okEndPct = healthyMax != null ? pct(healthyMax, min, max) : 100;
  }

  const okHeight = Math.max(0, okEndPct - okStartPct);

  // Status logic
  let status = "—";
  if (value != null) {
    if (badAbove != null && value >= badAbove) status = "High";
    else if (badBelow != null && value <= badBelow) status = "Low";
    else if (badAbove != null || badBelow != null) status = "Good";
    else {
      // classic min/max healthy window
      if (healthyMin != null && value < healthyMin) status = "Low";
      else if (healthyMax != null && value > healthyMax) status = "High";
      else status = "Healthy";
    }
  }

  return (
    <div className="healthbar" role="img" aria-label="Health range indicator">
      <div className="healthbar-track" aria-hidden="true">
        <div
          className="healthbar-ok"
          style={{ bottom: `${okStartPct}%`, height: `${okHeight}%` }}
        />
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