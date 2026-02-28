import React, { useMemo } from "react";
import "../css/aquariumLedger.css";

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const pct = (v, min, max) => ((clamp(v, min, max) - min) / (max - min)) * 100;

function statusOf(value, healthyMin, healthyMax) {
  if (value == null) return "na";
  if (value < healthyMin) return "low";
  if (value > healthyMax) return "high";
  return "healthy";
}

function StatusPill({ status }) {
  const label =
    status === "healthy" ? "Healthy" : status === "high" ? "High" : status === "low" ? "Low" : "—";
  return <span className={`al-pill ${status}`}>{label}</span>;
}

function LedgerRow({
  label,
  value,
  unit = "",
  min,
  max,
  healthyMin,
  healthyMax,
  decimals = 2,
  rightNote,
}) {
  const status = statusOf(value, healthyMin, healthyMax);

  const valueText =
    value == null || Number.isNaN(value)
      ? "—"
      : `${Number(value).toFixed(decimals)}${unit}`;

  const p = value == null ? null : pct(value, min, max);
  const okStart = pct(healthyMin, min, max);
  const okEnd = pct(healthyMax, min, max);

  return (
    <div className={`al-row ${status}`}>
      <div className="al-row-left">
        <div className="al-label">{label}</div>
        <div className="al-meta">
          <StatusPill status={status} />
          <div className="al-value">{valueText}</div>
          {rightNote ? <div className="al-note">{rightNote}</div> : null}
        </div>
      </div>

      <div className="al-bar" role="img" aria-label={`${label} dotted meter`}>
        {/* dotted track */}
        <div className="al-track" aria-hidden="true" />

        {/* healthy zone */}
        <div
          className="al-okzone"
          style={{ left: `${okStart}%`, width: `${Math.max(0, okEnd - okStart)}%` }}
          aria-hidden="true"
        />

        {/* knob */}
        {p != null && (
          <div className="al-knob" style={{ left: `${p}%` }} aria-hidden="true" />
        )}
      </div>
    </div>
  );
}

export default function AquariumLedger({
  phVal,
  tempVal,
  ammoniaVal,
  waterLevelVal,
  waterLevelRange,
  predPh,
  predTemp,
  predAmmonia,
  predLevel,
  waterLevelUnitText,
}) {
  const wl = useMemo(() => {
    const min = waterLevelRange?.min ?? 0;
    const max = waterLevelRange?.max ?? 100;
    const healthyMin = waterLevelRange?.healthyMin ?? 60;
    const healthyMax = waterLevelRange?.healthyMax ?? 95;
    const unit = waterLevelUnitText ?? (waterLevelRange?.unit ?? "");
    return { min, max, healthyMin, healthyMax, unit };
  }, [waterLevelRange, waterLevelUnitText]);

  return (
    <div className="aquarium-ledger">
      <div className="al-head">
        <div>
          <div className="al-title">Aquarium Health Status</div>
          <div className="al-sub">Dotted ledger meters • live values</div>
        </div>
        <div className="al-badge">Live</div>
      </div>

      <div className="al-rows">
        <LedgerRow
          label="pH"
          value={phVal}
          unit=""
          min={0}
          max={14}
          healthyMin={6.5}
          healthyMax={8.5}
          decimals={2}
          rightNote={predPh != null ? `Next 1 min: ${Number(predPh).toFixed(2)}` : null}
        />

        <LedgerRow
          label="Ammonia"
          value={ammoniaVal}
          unit=" ppm"
          min={0}
          max={5}
          healthyMin={0}
          healthyMax={0.5}
          decimals={2}
          rightNote={predAmmonia != null ? `Next 1 min: ${Number(predAmmonia).toFixed(2)} ppm` : null}
        />

        <LedgerRow
          label="Water Level"
          value={waterLevelVal}
          unit={wl.unit}
          min={wl.min}
          max={wl.max}
          healthyMin={wl.healthyMin}
          healthyMax={wl.healthyMax}
          decimals={wl.unit?.includes("%") ? 1 : 0}
          rightNote={
            predLevel != null
              ? `Next 1 min: ${Number(predLevel).toFixed(wl.unit?.includes("%") ? 1 : 0)}${wl.unit}`
              : null
          }
        />

        <LedgerRow
          label="Temperature"
          value={tempVal}
          unit=" °C"
          min={15}
          max={40}
          healthyMin={24}
          healthyMax={30}
          decimals={2}
          rightNote={predTemp != null ? `Next 1 min: ${Number(predTemp).toFixed(2)} °C` : null}
        />
      </div>
    </div>
  );
}