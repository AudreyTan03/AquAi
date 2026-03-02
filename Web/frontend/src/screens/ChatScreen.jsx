// src/screens/ChatScreen.jsx
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaTimes } from "react-icons/fa";
import { getGeminiResponse, analyzeRealTimeData } from "../utils/geminiService";
import "../css/Chatbot.css";

const QUICK_PROMPTS = [
  "Analyze latest water quality levels",
  "What is kangkong?",
  "How to care for tilapia?",
  "Best way to grow kangkong?",
];

const Typing = () => (
  <span className="typing">
    <span></span><span></span><span></span>
  </span>
);

const ChatScreen = () => {
  const navigate = useNavigate();

  const [messages, setMessages] = useState([
    { role: "bot", text: "Good evening! I’m Pishda. How can I help?" },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const listRef = useRef(null);
  const inputRef = useRef(null);

  const push = (role, text) => setMessages((p) => [...p, { role, text }]);

  const replaceThinking = (text) => {
    setMessages((prev) => {
      const arr = [...prev];
      const idx = arr.findIndex((m) => m.text === "__thinking__");
      if (idx !== -1) arr[idx] = { role: "bot", text: text || "..." };
      return arr;
    });
  };

  const sendText = async (text, { silentUser = false } = {}) => {
    if (!text?.trim() || loading) return;

    if (!silentUser) push("user", text);
    setInput("");
    setLoading(true);
    push("bot", "__thinking__");

    try {
      let reply;
      const lowerText = text.toLowerCase();

      if (lowerText.includes("analyze latest water quality levels")) {
        reply = await analyzeRealTimeData();
      } else {
        reply = await getGeminiResponse(text);
      }

      replaceThinking(reply);
    } catch (err) {
      console.error(err);
      replaceThinking("Hmm, something went wrong. Try again.");
    } finally {
      setLoading(false);
      requestAnimationFrame(() => inputRef.current?.focus?.());
    }
  };

  const sendMessage = async (preset) => {
    const text = typeof preset === "string" ? preset : input;
    return sendText(text);
  };

  // ✅ auto scroll
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  return (
    <div className="chat-page chat-page-anim">
      <div className="chat-page-card chat-page-card-anim">
        {/* ✅ Header with ALWAYS-visible X */}
        <header className="cb-header chat-page-header">
          <div className="cb-app">
            <img
              src="/chatbot.png"
              className="cb-avatar"
              alt="Avatar"
              style={{ width: "30px", height: "30px", borderRadius: "12px", objectFit: "cover" }}
            />
            <div className="cb-meta">
              <div className="cb-title">Pishda</div>
              <div className="cb-sub">Online</div>
            </div>
          </div>

          <button
            className="cb-close-mobile"
            onClick={() => navigate(-1)}
            aria-label="Close chat"
            title="Close"
          >
            <FaTimes />
          </button>
        </header>

        <div className="cb-hero">
          <div className="cb-greeting">
            <div className="cb-greet-title">Good evening</div>
            <div className="cb-greet-sub">Can I help you with anything?</div>
          </div>

          <div className="cb-chips">
            {QUICK_PROMPTS.slice(0, 3).map((p) => (
              <button key={p} className="cb-chip" onClick={() => sendMessage(p)} title={p}>
                {p}
              </button>
            ))}
          </div>
        </div>

        <main className="cb-messages" ref={listRef}>
          {messages.map((m, i) => (
            <div key={i} className={`cb-row ${m.role}`}>
              {m.role === "bot" && (
                <img
                  src="/chatbot.png"
                  className="cb-mini-avatar"
                  alt="Bot"
                  style={{ objectFit: "cover" }}
                />
              )}

              <div className={`cb-bubble ${m.role}`}>
                {m.text === "__thinking__" ? (
                  <Typing />
                ) : (
                  <div className="cb-html-content" dangerouslySetInnerHTML={{ __html: m.text }} />
                )}
              </div>
            </div>
          ))}
        </main>

        <footer className="cb-inputbar">
          <div className="cb-input-wrap">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Reply to Pishda"
              onKeyDown={(e) => e.key === "Enter" && sendMessage()}
            />
            <button className="send-btn" onClick={() => sendMessage()} disabled={loading}>
              Send
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default ChatScreen;