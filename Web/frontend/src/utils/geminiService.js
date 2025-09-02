import { model, database } from "../config/firebase"; // Import the model from firebase config
import { get, ref, query, limitToLast, orderByChild } from "firebase/database";
export async function getGeminiResponse(userPrompt) {
  try {
    // Add personality instructions before the actual prompt
    const systemPrompt = `
You are Pishda, an AI assistant.
Your main job is to provide straight-to-the-point, concise, yet friendly answers.
Focus on tilapia and kangkong facts when possible.
When giving facts, be clear, accurate, and polite.
Avoid unnecessary details or fluff.
Always keep the tone helpful and nice, but avoid unnecessary fluff.
  `;

    const fullPrompt = `${systemPrompt}\n\nUser: ${userPrompt}`;
    console.log("Sending to Gemini:", fullPrompt);
    const result = await model.generateContent(fullPrompt);
    
    console.log("Gemini response:", result);
    return result.response.text(); // Get plain text
  } catch (error) {
    console.error("Gemini error:", error);
    return "Sorry, something went wrong.";
  }
}

export async function getWaterData() {
  const latestQuery = query(ref(database, "water_data"),orderByChild("timestamp"), limitToLast(1));
    const snapshot = await get(latestQuery);
    if (!snapshot.exists()) {
      return "No data available.";
    }
    const latestEntry = Object.values(snapshot.val())[0];
    console.log("Latest water data entry:", latestEntry);
    const { TDS, water_pH, water_temp } = latestEntry;

    return{
      TDS: TDS,
      water_pH: water_pH,
      water_temperature: water_temp
    }
}

export async function analyzeRealTimeData(prompt) {
  try {
    const { TDS, water_pH, water_temp } = await getWaterData();

    const analysisPrompt = `Analyze the following water quality readings:
TDS: ${TDS} ppm, pH: ${water_pH}, Temperature: ${water_temp}°C.
Assess if these values are within optimal ranges for aquatic life and note any potential issues. Make it more focused on 
Oreochromis and Ipomoea aquatica. also make it concise and straight to the point.`;

    const fullPrompt = `${prompt}\n\n${analysisPrompt}`;

    const result = await model.generateContent(fullPrompt);
    return result.response.text(); // Get plain text
  }catch (error) {
    console.error("Error analyzing real-time data:", error);
    return "Sorry, I couldn't analyze the data.";
  }
}