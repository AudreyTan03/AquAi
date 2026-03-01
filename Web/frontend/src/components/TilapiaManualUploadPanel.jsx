// src/components/TilapiaManualUploadPanel.jsx
import React, { useEffect, useRef, useState } from "react";
import { processTilapiaManualImage } from "../utils/uploadTilapiaManual";
import "../css/tilapiaUploadPanel.css";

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

      setResult({
        health: res.health,           // Healthy/Unhealthy/Unknown
        disease: res.disease,         // disease label or null
        diagnosis: res.diagnosis,     // display text
        size: "—",
        counts: res.counts,
        annotatedImage: res.annotatedImage || res.imageUrl || null,
        filename: res.filename,
        imageUrl: res.imageUrl,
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
          <div className="progress-bar" style={{ "--val": progressUnknown ? 0 : progress / 100 }} />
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
              <span className="upload-label">Disease</span>
              <span className="upload-value">{result.disease || "—"}</span>
            </div>
          </div>

          <div className="upload-result-grid" style={{ marginTop: 10 }}>
            <div className="upload-metric">
              <span className="upload-label">Healthy</span>
              <span className="upload-value">{result.counts?.healthy ?? 0}</span>
            </div>
            <div className="upload-metric">
              <span className="upload-label">Aeromonas</span>
              <span className="upload-value">{result.counts?.bacterialAeromonas ?? 0}</span>
            </div>
            <div className="upload-metric">
              <span className="upload-label">Streptococcus</span>
              <span className="upload-value">{result.counts?.streptococcus ?? 0}</span>
            </div>
            <div className="upload-metric">
              <span className="upload-label">TiLV</span>
              <span className="upload-value">{result.counts?.tilv ?? 0}</span>
            </div>
          </div>

          {result.annotatedImage && (
            <img className="upload-annotated" src={result.annotatedImage} alt="Annotated Detection" />
          )}
        </div>
      ) : null}
    </div>
  );
}