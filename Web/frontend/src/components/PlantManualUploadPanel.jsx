// src/components/PlantManualUploadPanel.jsx
import React, { useEffect, useState } from "react";
import { uploadPlantManualImage } from "../utils/uploadPlantManual";
import { plantHealthDetection } from "../utils/roboflowService";
import "../css/tilapiaUploadPanel.css"; // reuse your upload panel CSS

export default function PlantManualUploadPanel({ onResult }) {
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [progress, setProgress] = useState(0);
  const [progressUnknown, setProgressUnknown] = useState(false);

  // optional UI result preview (like your tilapia upload result UI)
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

  const handleFiles = (files) => {
    if (!files || !files.length) return;
    const f = files[0];
    setSelectedFile(f);
    setError(null);
    setResult(null);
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

  const toBase64 = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleUploadAndDetect = async () => {
    if (!selectedFile) {
      setError("Please select an image first.");
      return;
    }

    let tick;
    try {
      setLoading(true);
      setError(null);
      setProgress(0);
      setProgressUnknown(true);

      tick = setInterval(() => {
        setProgress((p) => Math.min(90, p + Math.random() * 10));
      }, 120);

      // ✅ Upload to plant_manual/ (NOT logged)
      const uploadRes = await uploadPlantManualImage(selectedFile);

      // ✅ Detect plant health (use URL workflow)
      const detectRes = await plantHealthDetection(uploadRes.imageUrl);

      // You can decide what "health" means based on predictions
      const health =
        detectRes?.predictions?.length > 0 ? "Unhealthy" : "Healthy";

      const final = {
        health,
        annotatedImage: detectRes.annotatedImage,
        imageUrl: uploadRes.imageUrl,
      };

      setResult(final);

      if (onResult) onResult({ health });

      setProgressUnknown(false);
      setProgress(100);

      // optional: clear selected file after success
      // setSelectedFile(null);
    } catch (err) {
      console.error(err);
      setError("Failed to upload/detect plant image.");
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
          id="plant-manual-file"
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="file-input"
          disabled={loading}
        />
        <label className="file-input-label" htmlFor="plant-manual-file">
          Choose Image
        </label>

        {selectedFile && (
          <small className="muted">
            Selected: {selectedFile.name} ·{" "}
            {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
          </small>
        )}
      </div>

      <button
        className="upload-btn"
        onClick={handleUploadAndDetect}
        disabled={loading}
      >
        {loading ? "Processing…" : "Upload & Detect"}
      </button>

      {(loading || progress > 0) && (
        <div
          className="progress"
          role="progressbar"
          data-unknown={progressUnknown}
        >
          <div
            className="progress-bar"
            style={{ "--val": progressUnknown ? 0 : progress / 100 }}
          />
        </div>
      )}

      {error && <p className="error-msg">{error}</p>}

      {/* Optional result UI */}
      {result && (
        <div className="upload-result">
          <div className="upload-result-title">Detection Result</div>

          <div className="upload-result-grid">
            <div className="upload-metric">
              <div className="upload-label">Health</div>
              <div className="upload-value">{result.health}</div>
            </div>
          </div>

          {result.annotatedImage && (
            <img
              className="upload-annotated"
              src={result.annotatedImage}
              alt="Annotated Plant Detection"
            />
          )}
        </div>
      )}
    </div>
  );
}