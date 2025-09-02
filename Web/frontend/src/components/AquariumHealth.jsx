import React, { useState, useEffect } from 'react';
import '../css/aquariumhealth.css';

const AquariumHealth = ({ water_pH, water_temperature, TDS }) => {
  const [healthStatus, setHealthStatus] = useState(null);

  const calcScore = (value, min, max, rangeBefore, rangeAfter) => {
    if (value >= min && value <= max) return 1;
    else if (value < min && value >= min - rangeBefore) {
      return (value - (min - rangeBefore)) / rangeBefore;
    } else if (value > max && value <= max + rangeAfter) {
      return 1 - (value - max) / rangeAfter;
    }
    return 0;
  };

  useEffect(() => {
    if (
      water_pH === undefined ||
      water_temperature === undefined ||
      TDS === undefined
    ) {
      setHealthStatus(null);
      return;
    }

    const pHScore = calcScore(water_pH, 6.5, 8.5, 0.5, 0.5);
    const tempScore = calcScore(water_temperature, 22, 30, 2, 2);
    const TDSScore = calcScore(TDS, 200, 500, 50, 50);

    const healthScore = pHScore * 0.4 + tempScore * 0.35 + TDSScore * 0.25;

    setHealthStatus({
      score: healthScore.toFixed(2),
      emoji: healthScore >= 0.8 ? '😊' : '⚠️',
      isHealthy: healthScore >= 0.8
    });
  }, [water_pH, water_temperature, TDS]);

  if (!healthStatus) {
    return (
      <div className="aq-card aq-card--wide aq-skeleton">
        <div className="aq-card-head">
          <div className="aq-title">Aquarium Health Status</div>
          <div className="aq-badge">Waiting for data…</div>
        </div>
        <div className="aq-score-skeleton" />
      </div>
    );
  }

  const { isHealthy, emoji, score } = healthStatus;

  return (
    <div
      className={`aq-card aq-card--wide ${isHealthy ? 'status-healthy' : 'status-unhealthy'}`}
      role="status"
      aria-live="polite"
    >
      <div className="aq-card-head">
        <div className="aq-title">Aquarium Health Status</div>
        <div className={`aq-status-badge ${isHealthy ? 'healthy' : 'unhealthy'}`}>
          {isHealthy ? '✅ Healthy' : '⚠️ Unhealthy'}
        </div>
      </div>

      <div className="aq-score-row">
        <div className="aq-score">{score}</div>
        <div className="aq-score-sub">
          <div className="aq-label">Overall score</div>
          <div className="aq-emoji" aria-hidden="true">{emoji}</div>
        </div>
      </div>

      {!isHealthy && (
        <div className="aq-warning-text">
          Some water parameters are out of the ideal range. Please check sensors.
        </div>
      )}
    </div>
  );
};

export default AquariumHealth;
