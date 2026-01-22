// src/hooks/useRealtimeAquaponics.js
import { useEffect, useRef, useState } from "react";
import { supabase } from "../config/supabase";

const num = (v) => {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const m = v.match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  }
  return null;
};

const formatToastFromSensors = (row) => {
  const ph = num(row?.ph);
  const temp = num(row?.temperature_probe ?? row?.temperature ?? row?.temp);
  const ammonia = num(row?.ammonia);
  const level = num(row?.water_level ?? row?.water_level_percent ?? row?.waterLevel);

  const parts = [];
  if (ph != null) parts.push(`pH level goes ${ph.toFixed(2)}`);
  if (temp != null) parts.push(`Temperature goes ${temp.toFixed(1)}°C`);
  if (ammonia != null) parts.push(`Ammonia goes ${ammonia.toFixed(2)} ppm`);
  if (level != null) parts.push(`Water level goes ${level.toFixed(0)}`);

  if (!parts.length) return null;
  return `📡 ${parts.join(" • ")}`;
};

/**
 * Keeps same API:
 *   const { uiNotifs } = useRealtimeAquaponics("sensors");
 * so you don't touch HomeScreen.
 */
export function useRealtimeAquaponics(_path = "sensors") {
  const [uiNotifs, setUiNotifs] = useState([]);

  const channelRef = useRef(null);
  const subscribedRef = useRef(false);

  const lastSeenIdRef = useRef(null); // to skip refresh + dedupe
  const hadErrorRef = useRef(false);

  const pushToast = (message, type = "info") => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setUiNotifs((arr) => [{ id, message, type, ts: Date.now() }, ...arr].slice(0, 6));
    setTimeout(() => {
      setUiNotifs((arr) => arr.filter((x) => x.id !== id));
    }, 7000);
  };

  useEffect(() => {
    // Avoid double subscribe in React StrictMode (dev)
    if (subscribedRef.current) return;
    subscribedRef.current = true;

    let cancelled = false;

    const run = async () => {
      try {
        // 1) Fetch latest id once so refresh doesn't toast
        const { data: latest, error } = await supabase
          .from("sensor_logs")
          .select("id")
          .order("id", { ascending: false })
          .limit(1);

        if (error) {
          console.error("[Supabase Realtime] initial fetch error:", error);
          lastSeenIdRef.current = null;
        } else {
          lastSeenIdRef.current = latest?.[0]?.id ?? null;
          console.log("[Supabase Realtime] initial latest id (skip):", lastSeenIdRef.current);
        }

        if (cancelled) return;

        // 2) Subscribe (listen to INSERT + UPDATE just in case your writer uses updates)
        const ch = supabase
          .channel("aquaponics-sensor-logs", {
            config: {
              broadcast: { self: false },
              presence: { key: "" },
            },
          })
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "sensor_logs" },
            (payload) => {
              const row = payload?.new;
              if (!row) return;

              // If there is an id, dedupe / skip first row
              if (row.id != null) {
                if (lastSeenIdRef.current != null && row.id === lastSeenIdRef.current) return;
                lastSeenIdRef.current = row.id;
              }

              const msg = formatToastFromSensors(row);
              if (msg) pushToast(msg, "info");
            }
          )
          .subscribe((status, err) => {
            console.log("[Supabase Realtime] status:", status, err || "");

            if (status === "SUBSCRIBED") {
              // Great — reset error lock
              hadErrorRef.current = false;
              return;
            }

            // Surface the real reason in toast (instead of generic)
            if ((status === "CHANNEL_ERROR" || status === "TIMED_OUT") && !hadErrorRef.current) {
              hadErrorRef.current = true;

              // Most useful message
              const msg =
                err?.message ||
                err?.reason ||
                (status === "TIMED_OUT"
                  ? "Timed out (network/firewall/extension blocking websocket)"
                  : "Channel error (check anon key / websocket / publication)");

              pushToast(`❌ Supabase Realtime: ${msg}`, "warn");
            }
          });

        channelRef.current = ch;
      } catch (e) {
        console.error("[Supabase Realtime] fatal error:", e);
        if (!hadErrorRef.current) {
          hadErrorRef.current = true;
          pushToast(`❌ Supabase error: ${e?.message || "Unknown error"}`, "warn");
        }
      }
    };

    run();

    return () => {
      cancelled = true;
      subscribedRef.current = false;
      hadErrorRef.current = false;
      lastSeenIdRef.current = null;

      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, []);

  return { uiNotifs };
}
