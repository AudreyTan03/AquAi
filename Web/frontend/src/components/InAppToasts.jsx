// src/components/InAppToasts.jsx
import React from "react";
import "../css/inapp-toasts.css";

const TONE = {
  info: { label: "Info", icon: "📡", cls: "toast--info" },
  warn: { label: "Warning", icon: "⚠️", cls: "toast--warn" },
  ok: { label: "Healthy", icon: "✅", cls: "toast--ok" },
};

const stripLeadingEmoji = (text) =>
  String(text || "")
    .replace(/^\s*([\p{Extended_Pictographic}\uFE0F\u200D]+)\s*/u, "")
    .trim();

const splitBullets = (msg) => {
  const s = String(msg || "").trim();
  const parts = s
    .split(/\n|•/g)
    .map((p) => stripLeadingEmoji(p.trim()))
    .filter(Boolean);
  return parts;
};

export default function InAppToasts({ items = [] }) {
  return (
    <div className="toasts" aria-live="polite" aria-atomic="true">
      {items.map((n) => {
        const tone = TONE[n.type] || TONE.info;
        const title = n.title || "Monitoring update";

        const parts = splitBullets(n.message);
        const shown = parts.length > 1 ? parts.slice(0, 4) : parts;
        const hidden = Math.max(0, parts.length - shown.length);

        return (
          <div
            key={n.id}
            className={`toast ${tone.cls}`}
            role="status"
            onClick={() => n.onClose?.(n.id)}
          >
            <div className="toast__bar" />

            <div className="toast__body">
              <div className="toast__top">
                <div className="toast__badge" aria-hidden="true">
                  <span className="toast__icon">{tone.icon}</span>
                </div>

                <div className="toast__text">
                  <div className="toast__titleRow">
                    <div className="toast__title">{title}</div>
                    <span className="toast__pill">{tone.label}</span>
                  </div>

                  <div className="toast__message">
                    {shown.length <= 1 ? (
                      <span>{shown[0] || ""}</span>
                    ) : (
                      <>
                        <ul className="toast__list">
                          {shown.map((p, i) => (
                            <li key={i} className="toast__item">
                              <span className="toast__dot" aria-hidden="true" />
                              <span className="toast__line">{p}</span>
                            </li>
                          ))}
                        </ul>
                        {hidden > 0 && <div className="toast__more">+ {hidden} more…</div>}
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  className="toast__close"
                  aria-label="Dismiss"
                  onClick={(e) => {
                    e.stopPropagation();
                    n.onClose?.(n.id);
                  }}
                >
                  ✕
                </button>
              </div>

              <div className="toast__footer">Click to dismiss</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}