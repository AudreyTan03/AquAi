import React from "react";

export default function InAppToasts({ items = [] }) {
  return (
    <div style={styles.wrap} aria-live="polite" aria-atomic="true">
      {items.map((n) => (
        <div
          key={n.id}
          style={{
            ...styles.toast,
            ...(n.type === "warn"
              ? styles.warn
              : n.type === "ok"
              ? styles.ok
              : styles.info),
          }}
          onClick={() => n.onClose?.(n.id)}
          role="status"
        >
          <div style={styles.row}>
            <span style={styles.icon}>
              {n.type === "warn" ? "⚠️" : n.type === "ok" ? "✅" : "📡"}
            </span>
            <span style={styles.message}>{n.message}</span>
          </div>
          {/* <div style={styles.hint}>Click to dismiss</div> */}
        </div>
      ))}
    </div>
  );
}

const styles = {
  wrap: {
    position: "fixed",
    top: 16,
    right: 16,
    zIndex: 2147483647,
    pointerEvents: "none",
    display: "flex",
    flexDirection: "column",
    gap: 12,
    width: 340,
    maxWidth: "90vw",
  },

  toast: {
    pointerEvents: "auto",
    padding: "14px 16px",
    borderRadius: 14,
    fontSize: 14,
    lineHeight: 1.35,
    background: "#fff",
    border: "1px solid rgba(0,0,0,0.08)",
    boxShadow: "0 12px 30px rgba(0,0,0,0.14)",
    cursor: "pointer",

    /* animation */
    animation: "toastIn 0.35s ease-out",
  },

  row: {
    display: "flex",
    gap: 10,
    alignItems: "flex-start",
  },

  icon: {
    fontSize: 18,
    lineHeight: "18px",
  },

  message: {
    flex: 1,
  },

  hint: {
    marginTop: 6,
    fontSize: 11,
    color: "#6b7280",
  },

  info: {
    borderLeft: "6px solid #3b82f6",
  },

  warn: {
    borderLeft: "6px solid #f59e0b",
  },

  ok: {
    borderLeft: "6px solid #16a34a",
  },
};
