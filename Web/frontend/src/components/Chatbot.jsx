// src/components/chatbot.jsx
import React, { useEffect, useState } from "react";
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

const ChatbotModal = ({ openSignal }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const toggleModal = () => {
    const next = !isOpen;
    setIsOpen(next);

    if (next && messages.length === 0) {
      setMessages([{ role: "bot", text: "Good evening! I’m Pishda. How can I help?" }]);
    }
  };

  const push = (role, text) => setMessages((p) => [...p, { role, text }]);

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

      setMessages((prev) => {
        const arr = [...prev];
        const idx = arr.findIndex((m) => m.text === "__thinking__");
        if (idx !== -1) arr[idx] = { role: "bot", text: reply || "..." };
        return arr;
      });
    } catch (err) {
      console.error(err);
      setMessages((prev) => {
        const arr = [...prev];
        const idx = arr.findIndex((m) => m.text === "__thinking__");
        if (idx !== -1) arr[idx] = { role: "bot", text: "Hmm, something went wrong. Try again." };
        return arr;
      });
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = async (preset) => {
    const text = typeof preset === "string" ? preset : input;
    return sendText(text);
  };

  useEffect(() => {
    document.body.style.overflow = "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  useEffect(() => {
    if (!openSignal?.open || !openSignal?.prompt) return;

    setIsOpen(true);
    setMessages((prev) => {
      if (prev.length) return prev;
      return [{ role: "bot", text: "Good evening! I’m Pishda. How can I help?" }];
    });

    const t = setTimeout(() => {
      sendText(openSignal.prompt);
    }, 120);

    return () => clearTimeout(t);
  }, [openSignal?.nonce]); // keep this

  return (
    <>
      <button className="chatbot-fab" onClick={toggleModal} aria-label="Open assistant">
        <img
          src="/chatbot.png"
          alt="Pishda"
          style={{ width: "100%", height: "100%", borderRadius: "18px", objectFit: "cover" }}
        />
      </button>

      {isOpen && (
        <div className="chatbot-shell">
          <div className="chatbot-card">
            <header className="cb-header">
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

              <button className="cb-close" onClick={toggleModal} aria-label="Close">
                ✕
              </button>
            </header>

            {/* ✅ smaller + sticky hero */}
            <div className="cb-hero">
              <div className="cb-greeting">
                <div className="cb-greet-title">Good evening</div>
                <div className="cb-greet-sub">Can I help you with anything?</div>
              </div>

              <div className="cb-chips">
                {QUICK_PROMPTS.slice(0, 2).map((p) => (
                  <button
                    key={p}
                    className="cb-chip"
                    onClick={() => sendMessage(p)}
                    title={p}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <main className="cb-messages">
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
                      <div
                        className="cb-html-content"
                        dangerouslySetInnerHTML={{ __html: m.text }}
                      />
                    )}
                  </div>
                </div>
              ))}
            </main>

            <footer className="cb-inputbar">
              <div className="cb-input-wrap">
                <input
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
      )}
    </>
  );
};

export default ChatbotModal;