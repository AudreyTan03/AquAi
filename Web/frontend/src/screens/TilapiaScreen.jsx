import React, { useEffect, useState } from "react";
import { tilapiaDetection } from "../utils/roboflowService";
import "../css/tilapiascreen.css";

export default function TilapiaScreen({ onResult }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressUnknown, setProgressUnknown] = useState(false);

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

  const handleUpload = async () => {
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

      const imageUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(selectedFile);
      });

      const detectionResult = await tilapiaDetection(imageUrl);
      console.log("Tilapia detection API result:", detectionResult);
      setResult(detectionResult);

      if (onResult) {
        onResult({
          diagnosis:
            detectionResult?.diagnosis ||
            detectionResult?.predictions?.[0]?.class ||
            "Unknown",
          size:
            detectionResult?.size ||
            detectionResult?.predictions?.[0]?.size ||
            "N/A",
        });
      }

      setProgressUnknown(false);
      setProgress(100);
    } catch (err) {
      console.error(err);
      setError("Error detecting tilapia.");
      setProgressUnknown(false);
      setProgress(0);
    } finally {
      clearInterval(tick);
      setLoading(false);
    }
  };

  return (
    <div className="tilapia-embed">
      <div className="tilapia-card">
        <h1 className="tilapia-title">Tilapia Detection</h1>
        <div className="tilapia-grid">
          <div className="tilapia-left">
            <div
              className={`dropzone ${isDragging ? "is-dragover" : ""}`}
              onDragOver={onDragOver}
              onDragEnter={onDragEnter}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
            >
              <p className="drop-hint">Drag & drop your PNG/JPG here</p>
              <p className="drop-sub">or</p>

              <input
                id="tilapia-file"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="file-input"
              />
              <label className="file-input-label" htmlFor="tilapia-file">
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
              onClick={handleUpload}
              disabled={loading}
            >
              {loading ? "Processing…" : "Upload & Detect"}
            </button>

            {(loading || progress > 0) && (
              <div className="progress" role="progressbar">
                <div
                  className="progress-bar"
                  style={{ "--val": progressUnknown ? 0 : progress / 100 }}
                />
              </div>
            )}

            {error && <p className="error-msg">{error}</p>}
          </div>

          <aside className="tilapia-right">
            {result ? (
              <section className="result-section">
                <h2>Detection Result</h2>
                <p>
                  <strong>Diagnosis:</strong> {result.diagnosis}
                </p>
                <p>
                  <strong>Size:</strong> {result.size}
                </p>
                {result.annotatedImage && (
                  <img
                    className="annotated-img"
                    src={result.annotatedImage}
                    alt="Annotated Detection"
                  />
                )}
              </section>
            ) : (
              <div className="result-empty">
                <h3>Waiting..</h3>
                <p className="muted">
                  Upload an image on the left and your detection will appear here.
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}