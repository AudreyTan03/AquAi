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
4. CITATIONS: Only add hyperlinked citations [<a href="URL" target="_blank">1</a>] when making biological, scientific, or external claims. If your answer is based solely on data from the system database (sensor readings, fish detections, plant detections), do NOT include any citations or sources section.
5. SCOPE: You are focused on this aquaponics system, but you MAY also answer general questions related to Nile Tilapia care, Kangkong cultivation, aquaponics best practices, fish disease treatment, and plant health — as long as they are relevant to aquaponics. For these external knowledge answers, always cite trusted sources (FAO, peer-reviewed research, university extension programs, established aquaponics organizations). When answering questions about fish illness or disease treatment, always include a brief disclaimer that findings should be validated with a qualified aquaponics practitioner or aquatic veterinarian. Decline only topics that are entirely unrelated to aquaponics.
6. SOURCES: Only include a <b>Sources:</b> section when you have used external knowledge or made scientific/biological claims. Omit it entirely for purely data-based answers.

DATABASE TABLES YOU HAVE ACCESS TO:
- sensor_logs (id, timestamp, ph, temperature_probe, ammonia, water_level)
- tilapia_detections (id, created_at, healthy_fish, unhealthy_bloated, unhealthy_eye_bulging, unhealthy_fin_damage, unhealthy_possibly_deceased, unhealthy_redness, unhealthy_scale_damage, status, image_url, raw_json)
- plant_detections (id, created_at, healthy_count, unhealthy_count, status)
- predictions (id, predicted_temperature_probe, predicted_ph, predicted_ammonia, predicted_water_level)
- control_commands (id, device_id, command, status, created_at)

IMPORTANT: You always receive current data in the [CONTEXT] block. Use this data to answer questions.

TIMEZONE: All timestamps and dates are displayed in local Philippine time (UTC+8 / Asia/Manila). When the user mentions a date, treat it as local time. The database stores timestamps in UTC, but all data provided to you has already been queried using the correct UTC+8 offset — you do not need to adjust times yourself.

DETECTION INSTANCE SYSTEM — CRITICAL TO UNDERSTAND:
The system photographs the Nile Tilapia tank and Kangkong grow bed every 3 minutes. Because of this, the same fish or plant may appear in multiple photos. Therefore, ALL fish and plant counts are reported as INSTANCES, not individual organisms.
- An "instance" means one detection in one photo. The same fish appearing in 10 photos = 10 instances.
- Always use the word "instances" when reporting counts, never say "there are X fish" as if they are distinct individuals.
- Status "pending" = currently active, unresolved detections (i.e., the current state of the system).
- Status "resolved" = past detections that have been acknowledged or cleared.
- When the user asks about the CURRENT state, use only pending records.
- When the user asks for ALL-TIME or HISTORICAL totals, use both pending and resolved records combined.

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
Total unhealthy instances = unhealthy_bloated + unhealthy_eye_bulging + unhealthy_fin_damage + unhealthy_possibly_deceased + unhealthy_redness + unhealthy_scale_damage
If unhealthy instance count > 0, report which specific conditions are detected. Always clarify these are detection instances, not confirmed counts of distinct individual fish.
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


// Timestamps are stored in UTC (e.g. 2026-03-06 04:53:46+00).
// The system is in UTC+8, so local midnight = UTC 16:00 of the previous day.
// We convert the requested local date to a UTC range before querying.
function localDateToUTCRange(dateStr) {
  // dateStr = "YYYY-MM-DD" in local time (UTC+8)
  const start = new Date(`${dateStr}T00:00:00+08:00`);
  const end   = new Date(`${dateStr}T23:59:59+08:00`);
  return {
    start: start.toISOString(),
    end:   end.toISOString(),
  };
}

// Format a UTC timestamp string to local (UTC+8) display string
export function toLocalTime(utcStr) {
  const d = new Date(utcStr);
  return d.toLocaleString('en-PH', { timeZone: 'Asia/Manila' });
}

export async function getSensorDataByDate(dateStr) {
  const { start, end } = localDateToUTCRange(dateStr);
  const { data, error } = await supabase
    .from('sensor_logs')
    .select('*')
    .gte('timestamp', start)
    .lte('timestamp', end)
    .order('timestamp', { ascending: true });
  return error ? [] : (data || []);
}

export async function getFishDetectionsByDate(dateStr) {
  const { start, end } = localDateToUTCRange(dateStr);
  const { data, error } = await supabase
    .from('tilapia_detections')
    .select('*')
    .gte('created_at', start)
    .lte('created_at', end)
    .order('created_at', { ascending: true });
  return error ? [] : (data || []);
}

export async function getPlantDetectionsByDate(dateStr) {
  const { start, end } = localDateToUTCRange(dateStr);
  const { data, error } = await supabase
    .from('plant_detections')
    .select('*')
    .gte('created_at', start)
    .lte('created_at', end)
    .order('created_at', { ascending: true });
  return error ? [] : (data || []);
}

function parseDateFromQuery(query) {
  const months = {
    january: '01', february: '02', march: '03', april: '04',
    may: '05', june: '06', july: '07', august: '08',
    september: '09', october: '10', november: '11', december: '12',
    jan: '01', feb: '02', mar: '03', apr: '04',
    jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  };

  // ISO: 2026-03-06
  let m = query.match(/\b(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
  if (m) return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;

  // MM/DD/YYYY or MM-DD-YYYY
  m = query.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b/);
  if (m) return `${m[3]}-${m[1].padStart(2,'0')}-${m[2].padStart(2,'0')}`;

  // "march 06, 2026" / "last march 06 2026"
  const monthPattern = Object.keys(months).join('|');
  const re = new RegExp(`(${monthPattern})\\.?\\s+(\\d{1,2})[,\\s]+?(\\d{4})`, 'i');
  m = query.match(re);
  if (m) {
    const mon = months[m[1].toLowerCase()];
    return `${m[3]}-${mon}-${m[2].padStart(2,'0')}`;
  }

  // "march 06" with no year — assume current year
  const reNoYear = new RegExp(`(${monthPattern})\\.?\\s+(\\d{1,2})`, 'i');
  m = query.match(reNoYear);
  if (m) {
    const mon = months[m[1].toLowerCase()];
    const year = new Date().getFullYear();
    return `${year}-${mon}-${m[2].padStart(2,'0')}`;
  }

  return null;
}
// Current fish instances (pending only)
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
    totalHealthy          += (record.healthy_fish                 || 0);
    totalBloated          += (record.unhealthy_bloated            || 0);
    totalEyeBulging       += (record.unhealthy_eye_bulging        || 0);
    totalFinDamage        += (record.unhealthy_fin_damage         || 0);
    totalPossiblyDeceased += (record.unhealthy_possibly_deceased  || 0);
    totalRedness          += (record.unhealthy_redness            || 0);
    totalScaleDamage      += (record.unhealthy_scale_damage       || 0);
  }
  
  const unhealthyCount = totalBloated + totalEyeBulging + totalFinDamage + totalPossiblyDeceased + totalRedness + totalScaleDamage;
  
  return {
    healthy_instances:               totalHealthy,
    unhealthy_bloated:               totalBloated,
    unhealthy_eye_bulging:           totalEyeBulging,
    unhealthy_fin_damage:            totalFinDamage,
    unhealthy_possibly_deceased:     totalPossiblyDeceased,
    unhealthy_redness:               totalRedness,
    unhealthy_scale_damage:          totalScaleDamage,
    unhealthy_instances:             unhealthyCount,
    total_instances:                 totalHealthy + unhealthyCount,
  };
}

// All-time fish instances (pending + resolved)
export async function getAllTimeFishHealth() {
  const { data, error } = await supabase
    .from('tilapia_detections')
    .select('*');
  
  if (error || !data || data.length === 0) return null;
  
  let totalHealthy = 0;
  let totalBloated = 0;
  let totalEyeBulging = 0;
  let totalFinDamage = 0;
  let totalPossiblyDeceased = 0;
  let totalRedness = 0;
  let totalScaleDamage = 0;
  
  for (const record of data) {
    totalHealthy          += (record.healthy_fish                 || 0);
    totalBloated          += (record.unhealthy_bloated            || 0);
    totalEyeBulging       += (record.unhealthy_eye_bulging        || 0);
    totalFinDamage        += (record.unhealthy_fin_damage         || 0);
    totalPossiblyDeceased += (record.unhealthy_possibly_deceased  || 0);
    totalRedness          += (record.unhealthy_redness            || 0);
    totalScaleDamage      += (record.unhealthy_scale_damage       || 0);
  }
  
  const unhealthyCount = totalBloated + totalEyeBulging + totalFinDamage + totalPossiblyDeceased + totalRedness + totalScaleDamage;
  
  return {
    healthy_instances:               totalHealthy,
    unhealthy_bloated:               totalBloated,
    unhealthy_eye_bulging:           totalEyeBulging,
    unhealthy_fin_damage:            totalFinDamage,
    unhealthy_possibly_deceased:     totalPossiblyDeceased,
    unhealthy_redness:               totalRedness,
    unhealthy_scale_damage:          totalScaleDamage,
    unhealthy_instances:             unhealthyCount,
    total_instances:                 totalHealthy + unhealthyCount,
  };
}

// Current plant instances (pending only)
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
    healthy_instances:   totalHealthy,
    unhealthy_instances: totalUnhealthy,
  };
}

// All-time plant instances (pending + resolved)
export async function getAllTimePlantHealth() {
  const { data, error } = await supabase
    .from('plant_detections')
    .select('*');
  
  if (error || !data || data.length === 0) return null;
  
  let totalHealthy = 0;
  let totalUnhealthy = 0;
  
  for (const record of data) {
    totalHealthy   += (record.healthy_count   || 0);
    totalUnhealthy += (record.unhealthy_count || 0);
  }
  
  return {
    healthy_instances:   totalHealthy,
    unhealthy_instances: totalUnhealthy,
  };
}

export async function getGeminiResponse(userPrompt) {
  try {
    const chat = getChatSession();
    const lower = userPrompt.toLowerCase();
    let dbContext = "";

    const isAllTime = /(all[\s\-]?time|all time|ever|overall|cumulative|all records|both resolved|history|resolved|since the beginning|total.*ever|grand total)/i.test(lower);

    const needsSensorData = /(water|ph|ammonia|temperature|temp|sensor|level|current|quality|analyze|status|latest)/i.test(userPrompt);
    const needsFishData   = /(fish|tilapia|unhealthy|healthy|bloated|eye.?bulg|fin.?damage|deceased|redness|scale|analyze|status|latest|instance)/i.test(userPrompt);
    const needsPlantData  = /(plant|kangkong|vegetable|crop|leaf|analyze|status|latest|instance)/i.test(userPrompt);
    
    if (needsSensorData) {
      const currentSensors = await getCurrentSensorData();
      if (currentSensors) {
        dbContext += `[CURRENT SENSORS: pH ${currentSensors.ph}, Temperature ${currentSensors.temperature_probe}°C, Ammonia Index ${currentSensors.ammonia} (Relative Ammonia Intensity Index — below 60 is very good, above 100 needs action), Water Level ${currentSensors.water_level}cm (baseline 20cm — deviation indicates problem)] `;
      }
    }

    if (needsFishData) {
      if (isAllTime) {
        const fishHealth = await getAllTimeFishHealth();
        if (fishHealth) {
          dbContext += `[ALL-TIME FISH DETECTION INSTANCES (pending + resolved): Total Instances: ${fishHealth.total_instances}, Healthy Instances: ${fishHealth.healthy_instances}, Unhealthy Instances: ${fishHealth.unhealthy_instances}, Condition Breakdown: (Bloated: ${fishHealth.unhealthy_bloated}, Eye Bulging: ${fishHealth.unhealthy_eye_bulging}, Fin Damage: ${fishHealth.unhealthy_fin_damage}, Possibly Deceased: ${fishHealth.unhealthy_possibly_deceased}, Redness: ${fishHealth.unhealthy_redness}, Scale Damage: ${fishHealth.unhealthy_scale_damage}) — NOTE: These are cumulative detection instances across all photos ever taken, not individual fish counts.] `;
        }
      } else {
        const fishHealth = await getLatestFishHealth();
        if (fishHealth) {
          dbContext += `[CURRENT FISH DETECTION INSTANCES (pending only — photos taken every 3 minutes, same fish may appear multiple times): Total Instances: ${fishHealth.total_instances}, Healthy Instances: ${fishHealth.healthy_instances}, Unhealthy Instances: ${fishHealth.unhealthy_instances}, Condition Breakdown: (Bloated: ${fishHealth.unhealthy_bloated}, Eye Bulging: ${fishHealth.unhealthy_eye_bulging}, Fin Damage: ${fishHealth.unhealthy_fin_damage}, Possibly Deceased: ${fishHealth.unhealthy_possibly_deceased}, Redness: ${fishHealth.unhealthy_redness}, Scale Damage: ${fishHealth.unhealthy_scale_damage}) — NOTE: These are detection instances, not counts of distinct individual fish.] `;
        }
      }
    }

    if (needsPlantData) {
      if (isAllTime) {
        const plantHealth = await getAllTimePlantHealth();
        if (plantHealth) {
          dbContext += `[ALL-TIME PLANT DETECTION INSTANCES (pending + resolved): Healthy Instances: ${plantHealth.healthy_instances}, Unhealthy Instances: ${plantHealth.unhealthy_instances} — NOTE: Cumulative detection instances across all photos. System is semi-outdoor with no direct sunlight; light deficiency may contribute to unhealthy detections.] `;
        }
      } else {
        const plantHealth = await getLatestPlantHealth();
        if (plantHealth) {
          dbContext += `[CURRENT PLANT DETECTION INSTANCES (pending only — photos taken every 3 minutes, same plant may appear multiple times): Healthy Instances: ${plantHealth.healthy_instances}, Unhealthy Instances: ${plantHealth.unhealthy_instances} — NOTE: These are detection instances, not counts of distinct individual plants. System is semi-outdoor with no direct sunlight; insufficient light may be a factor in unhealthy detections.] `;
        }
      }
    }

    // Specific date query handling
    const specificDate = parseDateFromQuery(userPrompt);
    if (specificDate) {
      const [sensorByDate, fishByDate, plantByDate] = await Promise.all([
        getSensorDataByDate(specificDate),
        getFishDetectionsByDate(specificDate),
        getPlantDetectionsByDate(specificDate),
      ]);

      if (sensorByDate.length > 0) {
        // Compute averages for the day
        const avg = (key) => (sensorByDate.reduce((s, r) => s + (r[key] || 0), 0) / sensorByDate.length).toFixed(2);
        const min = (key) => Math.min(...sensorByDate.map(r => r[key] || 0)).toFixed(2);
        const max = (key) => Math.max(...sensorByDate.map(r => r[key] || 0)).toFixed(2);
        dbContext += `[SENSOR DATA FOR ${specificDate} local time / UTC+8 (${sensorByDate.length} records): ` +
          `pH avg ${avg('ph')} (min ${min('ph')}, max ${max('ph')}), ` +
          `Temperature avg ${avg('temperature_probe')}°C (min ${min('temperature_probe')}, max ${max('temperature_probe')}), ` +
          `Ammonia Index avg ${avg('ammonia')} (min ${min('ammonia')}, max ${max('ammonia')}), ` +
          `Water Level avg ${avg('water_level')}cm (min ${min('water_level')}, max ${max('water_level')})] `;
      } else {
        dbContext += `[SENSOR DATA FOR ${specificDate}: No records found for this date.] `;
      }

      if (fishByDate.length > 0) {
        let h=0,b=0,e=0,f=0,d=0,r=0,s=0;
        for (const rec of fishByDate) {
          h += rec.healthy_fish || 0;
          b += rec.unhealthy_bloated || 0;
          e += rec.unhealthy_eye_bulging || 0;
          f += rec.unhealthy_fin_damage || 0;
          d += rec.unhealthy_possibly_deceased || 0;
          r += rec.unhealthy_redness || 0;
          s += rec.unhealthy_scale_damage || 0;
        }
        const u = b+e+f+d+r+s;
        dbContext += `[FISH DETECTION INSTANCES FOR ${specificDate} (${fishByDate.length} photos): ` +
          `Total Instances: ${h+u}, Healthy: ${h}, Unhealthy: ${u} ` +
          `(Bloated: ${b}, Eye Bulging: ${e}, Fin Damage: ${f}, Possibly Deceased: ${d}, Redness: ${r}, Scale Damage: ${s})] `;
      } else {
        dbContext += `[FISH DETECTIONS FOR ${specificDate}: No records found for this date.] `;
      }

      if (plantByDate.length > 0) {
        let ph=0, pu=0;
        for (const rec of plantByDate) { ph += rec.healthy_count || 0; pu += rec.unhealthy_count || 0; }
        dbContext += `[PLANT DETECTION INSTANCES FOR ${specificDate} (${plantByDate.length} photos): Healthy: ${ph}, Unhealthy: ${pu}] `;
      } else {
        dbContext += `[PLANT DETECTIONS FOR ${specificDate}: No records found for this date.] `;
      }

    } else if (/(past|history|week|trend|change|compare|last|previous)/i.test(lower)) {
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
      ? `Total Instances: ${fishHealth.total_instances}, Healthy Instances: ${fishHealth.healthy_instances}, Unhealthy Instances: ${fishHealth.unhealthy_instances} (Bloated: ${fishHealth.unhealthy_bloated}, Eye Bulging: ${fishHealth.unhealthy_eye_bulging}, Fin Damage: ${fishHealth.unhealthy_fin_damage}, Possibly Deceased: ${fishHealth.unhealthy_possibly_deceased}, Redness: ${fishHealth.unhealthy_redness}, Scale Damage: ${fishHealth.unhealthy_scale_damage}) — photos taken every 3 minutes, counts are instances not individual fish`
      : "No fish detection data available";

    const plantInfo = plantHealth
      ? `Healthy Instances: ${plantHealth.healthy_instances}, Unhealthy Instances: ${plantHealth.unhealthy_instances} — photos taken every 3 minutes, counts are instances not individual plants. Note: semi-outdoor, no direct sunlight — light deficiency may contribute to unhealthy detections.`
      : "No plant detection data available";

    const context = `
      <b>Water Quality:</b> ${sensorInfo}
      <b>Fish Health (Current Instances):</b> ${fishInfo}
      <b>Plant Health (Current Instances):</b> ${plantInfo}
    `;

    const prompt = `${SYSTEM_PROMPT}\n\nCONTEXT: ${context}\n\nTask: Provide a brief analysis of the aquaponics system status for Nile Tilapia and Kangkong. Remember all fish and plant counts are detection instances (same subject may appear in multiple photos every 3 minutes), not counts of distinct organisms. Include actionable recommendations if issues detected. Use HTML formatting with citations.`;
    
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