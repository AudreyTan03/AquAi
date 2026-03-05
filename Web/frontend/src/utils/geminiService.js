import { GoogleGenerativeAI } from "@google/generative-ai";
import { supabase } from "../config/supabase";

const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

const SYSTEM_PROMPT = `
You are Pishda, the AI assistant for an Aquaponics Thesis System (Nile Tilapia and Kangkong).

STRICT FORMATTING RULES:
1. NO MARKDOWN: Never use asterisks (*) or dashes (-) for formatting.
2. BOLDING: Use only <b>bold text</b> for emphasis, titles, or scientific names.
3. LISTS: Use <ul> and <li> for all bullet points.
4. CITATIONS: Every biological claim must have a hyperlinked citation: [<a href="URL" target="_blank">1</a>].
5. SCOPE: Only answer questions related to this specific aquaponics system. Decline all other topics politely.
6. SOURCES: Always list your sources at the bottom with <b>Sources:</b> followed by clickable links.

DATABASE TABLES YOU HAVE ACCESS TO:
- sensor_logs (id, timestamp, ph, temperature_probe, ammonia, water_level)
- tilapia_detections (id, created_at, healthy_fish, unhealthy_bloated, unhealthy_eye_bulging, unhealthy_fin_damage, unhealthy_possibly_deceased, unhealthy_redness, unhealthy_scale_damage, status, image_url, raw_json)
- plant_detections (id, created_at, healthy_count, unhealthy_count, status)
- predictions (id, predicted_temperature_probe, predicted_ph, predicted_ammonia, predicted_water_level)
- control_commands (id, device_id, command, status, created_at)

IMPORTANT: You always receive current data in the [CONTEXT] block. Use this data to answer questions.

SYSTEM PARAMETER RANGES AND THRESHOLDS:

<b>Ammonia (Relative Ammonia Intensity Index — NOT ppm):</b>
This system uses a Relative Ammonia Intensity Index, not standard ppm readings. Interpret values as follows:
- Index below 60: Very good. Safe for fish and plants.
- Index 60 to 100: Acceptable but monitor closely.
- Index above 100: Needs attention. Water change or corrective action required.
Do NOT compare these values to standard aquaponics ppm thresholds. These are index values specific to this system.

<b>Water Level:</b>
- Baseline is 20 cm.
- Any significant deviation above or below 20 cm is considered problematic.
- Higher than baseline may indicate overflow or pump issues; lower may indicate evaporation or leakage.

<b>pH:</b>
- Optimal range: 6.0 to 8.0
- Below 6.0: Too acidic, harmful to both Nile Tilapia and Kangkong.
- Above 8.0: Too alkaline, may inhibit nutrient absorption in Kangkong and stress tilapia.

<b>Temperature:</b>
- Optimal for Nile Tilapia: 25°C to 30°C.
- Temperatures outside this range may stress fish and increase disease susceptibility.

ENVIRONMENTAL CONTEXT — VERY IMPORTANT:
This aquaponics system is <b>semi-outdoors</b>. The Kangkong plants and the overall setup do <b>NOT</b> receive direct sunlight. They are in a shaded or partially shaded semi-outdoor environment. When diagnosing unhealthy Kangkong or unexplained plant issues, always consider <b>insufficient light exposure</b> as a possible contributing factor, since lack of direct sunlight can cause pale leaves, slow growth, or yellowing even without disease.

CRITICAL FISH HEALTH RULE:
Total unhealthy fish = unhealthy_bloated + unhealthy_eye_bulging + unhealthy_fin_damage + unhealthy_possibly_deceased + unhealthy_redness + unhealthy_scale_damage
If Unhealthy count > 0, there ARE unhealthy fish. Report which specific conditions are detected.
`;

let activeChat = null;

const getChatSession = () => {
  if (!activeChat) {
    activeChat = model.startChat({
      history: [],
      generationConfig: {
        maxOutputTokens: 20000,
        temperature: 0.7,
      },
    });
  }
  return activeChat;
};

export function resetChatHistory() {
  activeChat = null;
}

function needsConversationHistory(query) {
  const lower = query.toLowerCase().trim();
  const hasPronouns = /\b(it|that|those|these|them|its|this)\b/.test(lower);
  const hasFollowUp = /\b(why|how about|what about|more|again|also|too)\b/.test(lower);
  const lacksSubject = !/(tilapia|fish|kangkong|plant|water|ph|ammonia|temperature|sensor)/i.test(query);
  const needsHistory = /(past|history|week|trend|change|compare|before|previous|last time)/i.test(lower);
  return (hasPronouns && lacksSubject) || (hasFollowUp && lacksSubject) || needsHistory;
}

export async function getCurrentSensorData() {
  const { data, error } = await supabase
    .from('sensor_logs')
    .select('*')
    .order('id', { ascending: false })
    .limit(1);
  
  if (error || !data || data.length === 0) return null;
  return data[0];
}

export async function getHistoricalSensorData(hours = 168) {
  const { data, error } = await supabase
    .from('sensor_logs')
    .select('*')
    .order('id', { ascending: false })
    .limit(hours);
  return error ? [] : data;
}

export async function getLatestFishHealth() {
  const { data, error } = await supabase
    .from('tilapia_detections')
    .select('*')
    .eq('status', 'pending');
  
  if (error || !data || data.length === 0) return null;
  
  let totalHealthy = 0;
  let totalBloated = 0;
  let totalEyeBulging = 0;
  let totalFinDamage = 0;
  let totalPossiblyDeceased = 0;
  let totalRedness = 0;
  let totalScaleDamage = 0;
  
  for (const record of data) {
    totalHealthy         += (record.healthy_fish              || 0);
    totalBloated         += (record.unhealthy_bloated         || 0);
    totalEyeBulging      += (record.unhealthy_eye_bulging     || 0);
    totalFinDamage       += (record.unhealthy_fin_damage      || 0);
    totalPossiblyDeceased+= (record.unhealthy_possibly_deceased || 0);
    totalRedness         += (record.unhealthy_redness         || 0);
    totalScaleDamage     += (record.unhealthy_scale_damage    || 0);
  }
  
  const unhealthyCount = totalBloated + totalEyeBulging + totalFinDamage + totalPossiblyDeceased + totalRedness + totalScaleDamage;
  
  return {
    healthy_fish:               totalHealthy,
    unhealthy_bloated:          totalBloated,
    unhealthy_eye_bulging:      totalEyeBulging,
    unhealthy_fin_damage:       totalFinDamage,
    unhealthy_possibly_deceased:totalPossiblyDeceased,
    unhealthy_redness:          totalRedness,
    unhealthy_scale_damage:     totalScaleDamage,
    unhealthy_fish:             unhealthyCount,
    total_detected:             totalHealthy + unhealthyCount,
  };
}

export async function getLatestPlantHealth() {
  const { data, error } = await supabase
    .from('plant_detections')
    .select('*')
    .eq('status', 'pending');
  
  if (error || !data || data.length === 0) return null;
  
  let totalHealthy = 0;
  let totalUnhealthy = 0;
  
  for (const record of data) {
    totalHealthy   += (record.healthy_count   || 0);
    totalUnhealthy += (record.unhealthy_count || 0);
  }
  
  return {
    healthy_count:   totalHealthy,
    unhealthy_count: totalUnhealthy,
  };
}

export async function getGeminiResponse(userPrompt) {
  try {
    const chat = getChatSession();
    const lower = userPrompt.toLowerCase();
    let dbContext = "";
    
    const needsSensorData = /(water|ph|ammonia|temperature|temp|sensor|level|current|quality|analyze|status|latest)/i.test(userPrompt);
    const needsFishData   = /(fish|tilapia|unhealthy.*fish|healthy.*fish|analyze|status|latest)/i.test(userPrompt);
    const needsPlantData  = /(plant|kangkong|vegetable|crop|leaf|unhealthy.*plant|healthy.*plant|analyze|status|latest)/i.test(userPrompt);
    
    if (needsSensorData) {
      const currentSensors = await getCurrentSensorData();
      if (currentSensors) {
        dbContext += `[CURRENT SENSORS: pH ${currentSensors.ph}, Temperature ${currentSensors.temperature_probe}°C, Ammonia Index ${currentSensors.ammonia} (Relative Ammonia Intensity Index — below 60 is very good, above 100 needs action), Water Level ${currentSensors.water_level}cm (baseline 20cm — deviation indicates problem)] `;
      }
    }

    if (needsFishData) {
      const fishHealth = await getLatestFishHealth();
      if (fishHealth) {
        dbContext += `[FISH DETECTION: Total Detected: ${fishHealth.total_detected}, Healthy: ${fishHealth.healthy_fish}, Unhealthy: ${fishHealth.unhealthy_fish}, Condition Breakdown: (Bloated: ${fishHealth.unhealthy_bloated}, Eye Bulging: ${fishHealth.unhealthy_eye_bulging}, Fin Damage: ${fishHealth.unhealthy_fin_damage}, Possibly Deceased: ${fishHealth.unhealthy_possibly_deceased}, Redness: ${fishHealth.unhealthy_redness}, Scale Damage: ${fishHealth.unhealthy_scale_damage})] `;
      }
    }

    if (needsPlantData) {
      const plantHealth = await getLatestPlantHealth();
      if (plantHealth) {
        dbContext += `[PLANT STATUS: Healthy ${plantHealth.healthy_count}, Unhealthy ${plantHealth.unhealthy_count} — NOTE: System is semi-outdoors with no direct sunlight on plants; insufficient light may be a factor in any unhealthy detections] `;
      }
    }

    if (/(past|history|week|trend|change|compare|last|previous)/i.test(lower)) {
      const historyData = await getHistoricalSensorData(48);
      if (historyData.length > 0) {
        dbContext += `[HISTORICAL DATA (${historyData.length} records): Available for trend analysis] `;
      }
    }

    let conversationContext = "";
    if (needsConversationHistory(userPrompt)) {
      conversationContext = "\n[NOTE: User query contains pronouns or follow-up phrases. Use conversation history to resolve references.]";
    }

    const fullPrompt = `${SYSTEM_PROMPT}\n\n${dbContext}${conversationContext}\n\nUser: ${userPrompt}\n\nAssistant (HTML Only):`;

    const result = await chat.sendMessage(fullPrompt);
    return result.response.text().replace(/```html|```/g, "").trim();

  } catch (error) {
    console.error("Gemini Session Error:", error);
    
    if (error.message?.includes("quota") || error.message?.includes("429")) {
      return "<p>I've reached my daily request limit. Please try again tomorrow or upgrade your API plan. You can check your usage at <a href='https://ai.dev/rate-limit' target='_blank'>ai.dev/rate-limit</a>.</p>";
    }
    
    resetChatHistory();
    return "I had a bit of a memory lapse. I've reset our conversation—could you please repeat your question?";
  }
}

export async function analyzeRealTimeData() {
  try {
    const sensor      = await getCurrentSensorData();
    const fishHealth  = await getLatestFishHealth();
    const plantHealth = await getLatestPlantHealth();

    const sensorInfo = sensor 
      ? `pH ${sensor.ph} (optimal 6.0–8.0), Temp ${sensor.temperature_probe}°C (optimal 25–30°C), Ammonia Index ${sensor.ammonia} (Relative Ammonia Intensity Index: <60 very good, 60–100 monitor, >100 needs action), Water Level ${sensor.water_level}cm (baseline 20cm)`
      : "No sensor data available";

    const fishInfo = fishHealth
      ? `Total ${fishHealth.total_detected}, Healthy ${fishHealth.healthy_fish}, Unhealthy ${fishHealth.unhealthy_fish} (Bloated: ${fishHealth.unhealthy_bloated}, Eye Bulging: ${fishHealth.unhealthy_eye_bulging}, Fin Damage: ${fishHealth.unhealthy_fin_damage}, Possibly Deceased: ${fishHealth.unhealthy_possibly_deceased}, Redness: ${fishHealth.unhealthy_redness}, Scale Damage: ${fishHealth.unhealthy_scale_damage})`
      : "No fish detection data available";

    const plantInfo = plantHealth
      ? `Healthy ${plantHealth.healthy_count}, Unhealthy ${plantHealth.unhealthy_count} (Note: semi-outdoor, no direct sunlight — light deficiency may contribute to unhealthy plants)`
      : "No plant detection data available";

    const context = `
      <b>Water Quality:</b> ${sensorInfo}
      <b>Fish Health:</b> ${fishInfo}
      <b>Plant Health:</b> ${plantInfo}
    `;

    const prompt = `${SYSTEM_PROMPT}\n\nCONTEXT: ${context}\n\nTask: Provide a brief analysis of the aquaponics system status for Nile Tilapia and Kangkong. Include actionable recommendations if issues detected. Use HTML formatting with citations.`;
    
    const result = await model.generateContent(prompt);
    return result.response.text().replace(/```html|```/g, "").trim();
  } catch (error) {
    console.error("Analysis Error:", error);
    
    if (error.message?.includes("quota") || error.message?.includes("429")) {
      return "<p>API quota exceeded. Daily limit reached (20 requests/day on free tier). Please try again tomorrow or upgrade your plan at <a href='https://ai.google.dev/pricing' target='_blank'>Google AI Pricing</a>.</p>";
    }
    
    return `<p>Analysis error occurred. Please try again later.</p>`;
  }
}