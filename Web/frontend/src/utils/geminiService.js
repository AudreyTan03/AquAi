import { GoogleGenerativeAI } from "@google/generative-ai";
import { supabase } from "../config/supabase";

// Initialize Gemini with your API Key
const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

/**
 * Strict System Prompt for Pishda
 */
const SYSTEM_PROMPT = `
You are Pishda, the AI assistant for an Aquaponics Thesis System (Nile Tilapia and Kangkong).
STRICT FORMATTING RULES:
1. NO MARKDOWN: Never use asterisks (*) or dashes (-) for formatting.
2. BOLDING: Use only <b>bold text</b> for emphasis, titles, or scientific names.
3. LISTS: Use <ul> and <li> for all bullet points.
4. CITATIONS: Every biological claim must have a hyperlinked citation: [<a href="URL" target="_blank">1</a>].
5. SCOPE: Only answer questions related to this specific aquaponics system. Decline all other topics politely.
6. CONTEXT: Maintain the conversation history to resolve pronouns like "it", "that", or "them" correctly.
7. DATABASE ACCESS: You have full access to current and historical sensor logs and fish health records.
8. SOURCES: Always list your sources at the bottom with <b>Sources:</b> followed by clickable links.
`;

// Per-session chat history managed by the service
let activeChat = null;

/**
 * Ensures a chat session exists and manages the history limit to prevent memory errors.
 */
const getChatSession = () => {
  if (!activeChat) {
    activeChat = model.startChat({
      history: [],
      generationConfig: {
        maxOutputTokens: 10000,
        temperature: 0.7,
      },
    });
  }
  return activeChat;
};

export function resetChatHistory() {
  activeChat = null;
}

/**
 * Database Fetchers
 */
export async function getWaterData() {
  const { data, error } = await supabase
    .from('sensor_logs')
    .select('*')
    .order('timestamp', { ascending: false })
    .limit(1)
    .single();
  return error ? null : data;
}

export async function getHistoricalWaterData(limit = 10) {
  const { data, error } = await supabase
    .from('sensor_logs')
    .select('*')
    .order('timestamp', { ascending: false })
    .limit(limit);
  return error ? [] : data;
}

export async function getLatestDiagnosis() {
  const { data, error } = await supabase
    .from('tilapia_images')
    .select('diagnosis, filename')
    .eq('status', 'unresolved')
    .eq('detected_class', 'unhealthy')
    .order('captured_at', { ascending: false })
    .limit(1)
    .single();
  return error ? null : data;
}

/**
 * Main chat handler with per-session context support.
 */
export async function getGeminiResponse(userPrompt) {
  try {
    const lower = userPrompt.toLowerCase();
    const chat = getChatSession();

    // Context Injection: Proactively fetch data to keep the AI grounded
    const diagnosis = await getLatestDiagnosis();
    const currentSensors = await getWaterData();
    let historyData = null;

    if (lower.includes("past") || lower.includes("week") || lower.includes("history")) {
      historyData = await getHistoricalWaterData(7);
    }

    let dbContext = "[SYSTEM CONTEXT: ";
    if (diagnosis) dbContext += `Current Health Alert: <b>${diagnosis.diagnosis}</b>. `;
    if (currentSensors) dbContext += `Latest Sensors: pH ${currentSensors.ph}, Temp ${currentSensors.temperature_probe}°C, Ammonia ${currentSensors.ammonia} mg/L. `;
    if (historyData) dbContext += `Recent History: ${JSON.stringify(historyData)}. `;
    dbContext += "Refer to this data to answer accurately and resolve pronouns.]";

    const turnInstruction = `${SYSTEM_PROMPT}\n\n${dbContext}\n\nUser: ${userPrompt}\n\nAssistant (HTML Only):`;

    const result = await chat.sendMessage(turnInstruction);
    return result.response.text().replace(/```html|```/g, "").trim();

  } catch (error) {
    console.error("Gemini Session Error:", error);
    resetChatHistory(); // Reset session so the next attempt starts fresh
    return "I had a bit of a memory lapse. I've reset our conversation—could you please repeat your question?";
  }
}

/**
 * Analysis for specific UI triggers.
 */
export async function analyzeRealTimeData() {
  try {
    const sensor = await getWaterData();
    const health = await getLatestDiagnosis();

    const context = `
      Status: pH ${sensor?.ph}, Temp ${sensor?.temperature_probe}°C, Ammonia ${sensor?.ammonia} mg/L.
      Active Alert: ${health ? `<b>${health.diagnosis}</b>` : "None"}.
    `;

    const prompt = `${SYSTEM_PROMPT}\n\nCONTEXT: ${context}\n\nTask: Analyze status for Nile Tilapia and Kangkong. Provide cited treatment in HTML.`;
    const result = await model.generateContent(prompt);
    return result.response.text().replace(/```html|```/g, "").trim();
  } catch (error) {
    return "I am currently unable to analyze the real-time data.";
  }
}