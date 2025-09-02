import React, { useState, useMemo } from "react";
import { getGeminiResponse, analyzeRealTimeData } from "../utils/geminiService";
import "../css/Chatbot.css";

const QUICK_PROMPTS = [
  "Analyze latest water quality levels",
  "What is kangkong?",
  "How to care for tilapia?",
  "Best way to grow kangkong?"
];

const Typing = () => (
  <span className="typing">
    <span></span><span></span><span></span>
  </span>
);

const ChatbotModal = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const openedFirstTime = useMemo(
    () => isOpen && messages.length === 0,
    [isOpen, messages.length]
  );

  const toggleModal = () => {
    const next = !isOpen;
    setIsOpen(next);
    if (next && messages.length === 0) {
      setMessages([
        { role: "bot", text: "Good evening! I’m Pishda. How can I help?" }
      ]);
    }
  };

  const push = (role, text) => setMessages((p) => [...p, { role, text }]);

  const sendMessage = async (preset) => {
    const text = typeof preset === "string" ? preset : input;
    if (!text.trim() || loading) return;

    push("user", text); // Show as user message
    setInput("");
    setLoading(true);
    push("bot", "__thinking__"); // Bot is "thinking"

    try {
      let reply;

      if (text.toLowerCase().includes("analyze latest water quality levels")) {
        // Run the special real-time analysis function
        reply = await analyzeRealTimeData();
      } else {
        // Normal AI request
        reply = await getGeminiResponse(text);
      }

      // Replace thinking bubble with bot's reply
      setMessages((prev) => {
        const arr = [...prev];
        const idx = arr.findIndex((m) => m.text === "__thinking__");
        if (idx !== -1) arr[idx] = { role: "bot", text: reply || "…" };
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

  return (
    <>
      <button className="chatbot-fab" onClick={toggleModal} aria-label="Open assistant">💬</button>

      {isOpen && (
        <div className="chatbot-shell">
          <div className="chatbot-card">

            <header className="cb-header">
              <div className="cb-app">
                <div className="cb-avatar" aria-hidden="true"></div>
                <div className="cb-meta">
                  <div className="cb-title">Pishda</div>
                  <div className="cb-sub">Online</div>
                </div>
              </div>
              <button className="cb-close" onClick={toggleModal} aria-label="Close">✕</button>
            </header>

            <div className="cb-hero">
              <div className="cb-greeting">
                <div className="cb-greet-title">Good evening</div>
                <div className="cb-greet-sub">Can I help you with anything?</div>
              </div>

              <div className="cb-chips">
                {QUICK_PROMPTS.slice(0, 2).map((p) => (
                  <button key={p} className="cb-chip" onClick={() => sendMessage(p)}>{p}</button>
                ))}
                <button className="cb-refresh" onClick={() => {}}>↻ Refresh prompts</button>
              </div>
            </div>

            <main className="cb-messages">
              {messages.map((m, i) => (
                <div key={i} className={`cb-row ${m.role}`}>
                  {m.role === "bot" && <div className="cb-mini-avatar" aria-hidden="true"></div>}
                  <div className={`cb-bubble ${m.role}`}>
                    {m.text === "__thinking__" ? <Typing /> : m.text}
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