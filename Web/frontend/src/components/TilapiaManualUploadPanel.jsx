// src/components/TilapiaManualUploadPanel.jsx
import React, { useEffect, useRef, useState, useMemo } from "react";
import { processTilapiaManualImage } from "../utils/uploadTilapiaManual";
import "../css/tilapiaUploadPanel.css";

const normalizeClass = (cls) =>
  String(cls || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .trim();

export default function TilapiaManualUploadPanel() {
  const fileInputRef = useRef(null);

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [progress, setProgress] = useState(0);
  const [progressUnknown, setProgressUnknown] = useState(false);

  const [result, setResult] = useState(null);

  useEffect(() => {
    const prevent = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  const clearAll = () => {
    setSelectedFile(null);
    setResult(null);
    setError(null);
    setProgress(0);
    setProgressUnknown(false);

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFiles = (files) => {
    if (!files || !files.length) return;
    const f = files[0];

    if (!f.type?.startsWith("image/")) {
      setError("Please select an image file.");
      setSelectedFile(null);
      setResult(null);
      setProgress(0);
      setProgressUnknown(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setSelectedFile(f);
    setResult(null);
    setError(null);
    setProgress(0);
    setProgressUnknown(false);
  };

  const handleFileChange = (e) => handleFiles(e.target.files);

  const onDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const onDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const onDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const onDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setError("Please select an image first.");
      return;
    }

    let tick;
    try {
      setLoading(true);
      setError(null);
      setResult(null);
      setProgress(0);
      setProgressUnknown(true);

      tick = setInterval(() => {
        setProgress((p) => Math.min(90, p + Math.random() * 10));
      }, 120);

      const res = await processTilapiaManualImage(selectedFile);

      // ✅ store only what the util ACTUALLY returns
      setResult({
        health: res.health, // Healthy/Unhealthy/Unknown
        annotatedImage: res.annotatedImage || res.imageUrl || null,
        filename: res.filename,
        imageUrl: res.imageUrl,
        predictions: Array.isArray(res.predictions) ? res.predictions : [],
      });

      setProgressUnknown(false);
      setProgress(100);

      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      console.error(err);
      setError(
        err?.message
          ? `Upload/Detection failed: ${err.message}`
          : "Upload/Detection failed. Check console for details."
      );
      setProgressUnknown(false);
      setProgress(0);
    } finally {
      clearInterval(tick);
      setLoading(false);
    }
  };

  // ✅ derive counts from predictions (matches your new classes)
  const counts = useMemo(() => {
    const p = result?.predictions || [];
    const c = {
      healthy_fish: 0,
      unhealthy_bloated: 0,
      unhealthy_eye_bulging: 0,
      unhealthy_fin_damage: 0,
      unhealthy_possibly_deceased: 0,
      unhealthy_redness: 0,
      unhealthy_scale_damage: 0,
      unknown: 0,
    };

    p.forEach((x) => {
      const cls = normalizeClass(x.class);

      if (cls === "healthy fish") c.healthy_fish += 1;
      else if (cls.includes("bloated")) c.unhealthy_bloated += 1;
      else if (cls.includes("eye bulging")) c.unhealthy_eye_bulging += 1;
      else if (cls.includes("fin damage")) c.unhealthy_fin_damage += 1;
      else if (cls.includes("possibly deceased")) c.unhealthy_possibly_deceased += 1;
      else if (cls.includes("redness")) c.unhealthy_redness += 1;
      else if (cls.includes("scale damage")) c.unhealthy_scale_damage += 1;
      else c.unknown += 1;
    });

    return c;
  }, [result]);

  const totalUnhealthy =
    (counts?.unhealthy_bloated ?? 0) +
    (counts?.unhealthy_eye_bulging ?? 0) +
    (counts?.unhealthy_fin_damage ?? 0) +
    (counts?.unhealthy_possibly_deceased ?? 0) +
    (counts?.unhealthy_redness ?? 0) +
    (counts?.unhealthy_scale_damage ?? 0);

  return (
    <div className="t-upload-panel">
      <div
        className={`dropzone ${isDragging ? "is-dragover" : ""}`}
        onDragOver={onDragOver}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <p className="drop-hint">Drop files here</p>
        <p className="drop-sub">or</p>

        <input
          ref={fileInputRef}
          id="tilapia-manual-file"
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="file-input"
          disabled={loading}
        />
        <label className="file-input-label" htmlFor="tilapia-manual-file">
          Choose Image
        </label>

        {selectedFile && (
          <small className="muted">
            Selected: {selectedFile.name} ·{" "}
            {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
          </small>
        )}
      </div>

      <div className="upload-actions">
        <button className="upload-btn" onClick={handleUpload} disabled={loading}>
          {loading ? "Processing…" : "Upload & Detect"}
        </button>

        {(selectedFile || result || error) && (
          <button
            className="upload-btn upload-btn--ghost"
            type="button"
            onClick={clearAll}
            disabled={loading}
          >
            Clear
          </button>
        )}
      </div>

      {(loading || progress > 0) && (
        <div className="progress" role="progressbar" data-unknown={progressUnknown}>
          <div
            className="progress-bar"
            style={{ "--val": progressUnknown ? 0 : progress / 100 }}
          />
        </div>
      )}

      {error && <p className="error-msg">{error}</p>}

      {result ? (
        <div className="upload-result">
          <div className="upload-result-title">Detection Result</div>

          <div className="upload-result-grid">
            <div className="upload-metric">
              <span className="upload-label">Health</span>
              <span className="upload-value">{result.health}</span>
            </div>

            <div className="upload-metric">
              <span className="upload-label">Total Unhealthy</span>
              <span className="upload-value">{totalUnhealthy}</span>
            </div>
          </div>

          <div className="upload-result-grid" style={{ marginTop: 10 }}>
            <div className="upload-metric">
              <span className="upload-label">Healthy Fish</span>
              <span className="upload-value">{counts.healthy_fish}</span>
            </div>

            <div className="upload-metric">
              <span className="upload-label">Bloated</span>
              <span className="upload-value">{counts.unhealthy_bloated}</span>
            </div>

            <div className="upload-metric">
              <span className="upload-label">Eye Bulging</span>
              <span className="upload-value">{counts.unhealthy_eye_bulging}</span>
            </div>

            <div className="upload-metric">
              <span className="upload-label">Fin Damage</span>
              <span className="upload-value">{counts.unhealthy_fin_damage}</span>
            </div>
          </div>

          <div className="upload-result-grid" style={{ marginTop: 10 }}>
            <div className="upload-metric">
              <span className="upload-label">Possibly Deceased</span>
              <span className="upload-value">{counts.unhealthy_possibly_deceased}</span>
            </div>

            <div className="upload-metric">
              <span className="upload-label">Redness</span>
              <span className="upload-value">{counts.unhealthy_redness}</span>
            </div>

            <div className="upload-metric">
              <span className="upload-label">Scale Damage</span>
              <span className="upload-value">{counts.unhealthy_scale_damage}</span>
            </div>
          </div>

          {result.annotatedImage && (
            <img
              className="upload-annotated"
              src={result.annotatedImage}
              alt="Annotated Detection"
            />
          )}
        </div>
      ) : null}
    </div>
  );
}