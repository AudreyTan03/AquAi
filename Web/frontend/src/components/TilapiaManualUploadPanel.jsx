// src/components/TilapiaManualUploadPanel.jsx
import React, { useEffect, useState } from "react";
import { uploadTilapiaManualImage } from "../utils/uploadTilapiaManual";
import { tilapiaDetection } from "../utils/roboflowService";
import "../css/tilapiaUploadPanel.css";

export default function TilapiaManualUploadPanel() {
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [progress, setProgress] = useState(0);
  const [progressUnknown, setProgressUnknown] = useState(false);

  // ✅ detection result (same as your old TilapiaScreen upload)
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

  const fileToBase64 = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result); // dataURL
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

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

      // ✅ 1) detect (same as before)
      const imageBase64 = await fileToBase64(selectedFile);
      const detectionResult = await tilapiaDetection(imageBase64);
      setResult(detectionResult);

      // ✅ 2) upload to tilapia_manual/ (does NOT affect logs)
      // If you don't want to upload at all, you can delete this line.
      await uploadTilapiaManualImage(selectedFile);

      setProgressUnknown(false);
      setProgress(100);

      // optional: clear file selection after success
      setSelectedFile(null);
    } catch (err) {
      console.error(err);
      setError("Upload/Detection failed. Check console for details.");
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

      <button className="upload-btn" onClick={handleUpload} disabled={loading}>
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

      {/* ✅ Result UI (like your old right panel, but inside upload card) */}
      {result ? (
        <div className="upload-result">
          <div className="upload-result-title">Detection Result</div>
          <div className="upload-result-grid">
            <div className="upload-metric">
              <span className="upload-label">Diagnosis</span>
              <span className="upload-value">{result.diagnosis}</span>
            </div>

            <div className="upload-metric">
              <span className="upload-label">Size</span>
              <span className="upload-value">{result.size}</span>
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