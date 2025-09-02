import React, { useEffect, useMemo, useState } from "react";
import Calendar from "react-calendar";
import "react-calendar/dist/Calendar.css";
import { ref, get } from "firebase/database";
import { format, isSameDay } from "date-fns";
import { database } from "../config/firebase";
import Sidebar from "../components/Sidebar";
import "../css/calendar-view.css";

// Reusable async function to fetch and average water data for a given date
async function fetchAveragesForDate(dateString) {
  const dbRef = ref(database, "water_data");
  const snapshot = await get(dbRef);

  if (!snapshot.exists()) return null;

  const logs = snapshot.val();
  const filteredKeys = Object.keys(logs).filter((key) => key.startsWith(dateString));

  if (filteredKeys.length === 0) return null;

  let sumWaterTemp = 0;
  let sumWaterPH = 0;
  let sumTDS = 0;
  let count = 0;

  filteredKeys.forEach((key) => {
    const entry = logs[key];

    sumWaterTemp += Number(entry.water_temp) || 0;
    sumWaterPH += Number(entry.water_pH) || 0;
    sumTDS += Number(entry.TDS) || 0;
    count++;
  });

  if (count === 0) return null;

  return {
    avgWaterTemp: sumWaterTemp / count,
    avgPH: sumWaterPH / count,
    avgTDS: sumTDS / count,
  };
}

const CalendarView = () => {
  const [selectedDate, setSelectedDate] = useState(new Date("2025-08-12"));
  const [dailyAverages, setDailyAverages] = useState({});
  const [loading, setLoading] = useState(true);

  // Sidebar state
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const toggleSidebar = () => setIsSidebarOpen((s) => !s);

  useEffect(() => {
    async function loadData() {
      setLoading(true);

      try {
        const targetDate = format(selectedDate, "yyyy-MM-dd");
        const averages = await fetchAveragesForDate(targetDate);

        setDailyAverages({
          [targetDate]: averages || {},
        });
      } catch (error) {
        console.error("Error fetching averages:", error);
        setDailyAverages({});
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [selectedDate]);

  const selectedKey = useMemo(() => format(selectedDate, "yyyy-MM-dd"), [selectedDate]);
  const selectedData = dailyAverages[selectedKey];

  const getWaterLabelClass = (label) => {
    if (!label) return "badge";
    const k = String(label).toLowerCase();
    if (k.includes("high")) return "badge badge-warn";
    if (k.includes("low")) return "badge badge-info";
    if (k.includes("normal") || k.includes("ok")) return "badge badge-good";
    return "badge";
  };

  const tileClassName = ({ date, view }) => {
    if (view !== "month") return;
    const key = format(date, "yyyy-MM-dd");
    const d = dailyAverages[key];
    const classes = [];

    if (d) {
      // Optional: add some styling logic if you want, or leave blank
    }
    if (isSameDay(date, selectedDate)) classes.push("tile-selected");
    return classes.join(" ");
  };

  const tileContent = ({ date, view }) => {
    if (view !== "month") return null;
    const key = format(date, "yyyy-MM-dd");
    const data = dailyAverages[key];
    if (!data) return null;

    return (
      <div className="tile-metrics">
        <span className="chip">pH {data.avgPH?.toFixed(2) ?? "N/A"}</span>
        <span className="chip">TDS {data.avgTDS?.toFixed(1) ?? "N/A"}</span>
        <span className="chip">Temp {data.avgWaterTemp?.toFixed(1) ?? "N/A"}</span>
      </div>
    );
  };

  return (
    <div className="calendar-body">
      {/* Sidebar */}
      <Sidebar isOpen={isSidebarOpen} toggleSidebar={toggleSidebar} />

      {/* Main content */}
      <div className={`cal-layout ${isSidebarOpen ? "ml-[280px]" : "ml-[80px]"}`}>
        <section className="card">
          <header className="card-header">
            <div>
              <h2 className="title">Sensor Logs Calendar</h2>
              <p className="subtitle">Daily averages (pH, TDS, water temp)</p>
            </div>
            <div className="legend">
              <span className="dot dot-good" /> Normal
              <span className="dot dot-info" /> Low
              <span className="dot dot-warn" /> High
            </div>
          </header>

          <div className="cal-grid">
            <div className="cal-wrap">
              {loading ? (
                <div className="loading">Loading…</div>
              ) : (
                <Calendar
                  onChange={setSelectedDate}
                  value={selectedDate}
                  tileClassName={tileClassName}
                  tileContent={tileContent}
                  prev2Label={null}
                  next2Label={null}
                  calendarType="gregory"
                />
              )}
            </div>

            <aside className="details">
              <h3 className="details-title">{format(selectedDate, "MMMM d, yyyy")}</h3>

              {loading ? (
                <p className="muted">Fetching data…</p>
              ) : selectedData && Object.keys(selectedData).length > 0 ? (
                <div className="notes">
                  <div className="note-row">
                    <span className="note-label">Average pH</span>
                    <span className="note-value">{selectedData.avgPH.toFixed(2)}</span>
                  </div>
                  <div className="note-row">
                    <span className="note-label">Average TDS</span>
                    <span className="note-value">{selectedData.avgTDS.toFixed(1)}</span>
                  </div>
                  <div className="note-row">
                    <span className="note-label">Average Water Temp</span>
                    <span className="note-value">{selectedData.avgWaterTemp.toFixed(1)}</span>
                  </div>
                </div>
              ) : (
                <p className="muted">No data recorded for this day.</p>
              )}
            </aside>
          </div>
        </section>
      </div>
    </div>
  );
};

export default CalendarView;
