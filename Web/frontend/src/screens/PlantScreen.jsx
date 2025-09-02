import React, { useEffect, useRef, useState } from "react";
import { plantHealthDetection } from "../utils/roboflowService";
import "../css/tilapiascreen.css";

export default function PlantScreen({ onResult }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Drag & drop + progress (optional)
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressUnknown, setProgressUnknown] = useState(false);

  const canvasRef = useRef(null);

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

      const detectionResult = await plantHealthDetection(imageUrl);
      setResult(detectionResult);

      // Call onResult only if detectionResult has valid predictions
      if (
        onResult &&
        detectionResult.predictions &&
        detectionResult.predictions.length > 0
      ) {
        const topPrediction = detectionResult.predictions[0];
        onResult({ health: topPrediction.class || "Unknown" });
      }

      setProgressUnknown(false);
      setProgress(100);
    } catch (err) {
      console.error(err);
      setError("Error detecting plant health.");
      setProgressUnknown(false);
      setProgress(0);
    } finally {
      clearInterval(tick);
      setLoading(false);
    }
  };

  // Draw boxes on canvas if no annotated image is returned
  useEffect(() => {
    if (!result || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const img = new Image();

    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;

      ctx.drawImage(img, 0, 0);

      (result.predictions || []).forEach((pred) => {
        const { x, y, width, height, class: label, confidence } = pred;
        const left = x - width / 2;
        const top = y - height / 2;

        const isHealthy =
          (label || "").toLowerCase().includes("healthy") &&
          !(label || "").toLowerCase().includes("unhealthy");

        ctx.strokeStyle = isHealthy ? "#16a34a" : "#ef4444";
        ctx.lineWidth = 3;
        ctx.strokeRect(left, top, width, height);

        const text = `${label} (${(confidence * 100).toFixed(1)}%)`;
        ctx.font = "20px Arial";
        const textWidth = ctx.measureText(text).width;

        ctx.fillStyle = isHealthy ? "#16a34a" : "#ef4444";
        ctx.fillRect(left, top - 25, textWidth + 10, 25);

        ctx.fillStyle = "#fff";
        ctx.fillText(text, left + 5, top - 7);
      });
    };

    img.src =
      result.imageUrl || (result.annotatedImage ? result.annotatedImage : "");
  }, [result]);

  return (
    <div className="plant-embed">
      <div className="plant-card">
        <h1 className="plant-title">Plant Health Detection</h1>

        <div className="plant-grid">
          {/* LEFT: dropzone / controls */}
          <div className="plant-left">
            <div
              className={`dropzone ${isDragging ? "is-dragover" : ""}`}
              onDragOver={onDragOver}
              onDragEnter={onDragEnter}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              onDragOverCapture={onDragOver}
              onDropCapture={onDrop}
            >
              <p className="drop-hint">Drag & drop your PNG/JPG here</p>
              <p className="drop-sub">or</p>

              <input
                id="plant-file"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="file-input"
              />
              <label className="file-input-label" htmlFor="plant-file">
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
              <div
                className="progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={
                  progressUnknown ? undefined : Math.round(progress)
                }
                data-unknown={progressUnknown ? "true" : "false"}
              >
                <div
                  className="progress-bar"
                  style={{ "--val": progressUnknown ? 0 : progress / 100 }}
                />
              </div>
            )}

            {error && <p className="error-msg">{error}</p>}
          </div>

          {/* RIGHT: placeholder or results */}
          <aside className="plant-right">
            {result ? (
              <section className="result-section">
                <h2>Detection Result</h2>
                <canvas
                  ref={canvasRef}
                  style={{ width: "100%", height: "auto" }}
                />
              </section>
            ) : (
              <div className="result-empty">
                <h3>Waiting..</h3>
                <p className="muted">
                  Upload an image on the left and your detection will appear
                  here.
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
