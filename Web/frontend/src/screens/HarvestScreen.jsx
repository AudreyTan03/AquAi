import React, { useState } from "react";
import { ref, set } from "firebase/database";
import { database } from "../config/firebase";
import Sidebar from "../components/Sidebar";
import "../css/harvestscreen.css";

function formatDate() {
  const d = new Date();
  const pad = (n) => (n < 10 ? "0" + n : n);
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  const seconds = pad(d.getSeconds());
  return `${year}-${month}-${day}-${hours}${minutes}${seconds}`;
}

export default function HarvestScreen() {
  const [loading, setLoading] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [harvestType, setHarvestType] = useState(null);

  const toggleSidebar = () => setIsSidebarOpen((s) => !s);

  const handleHarvest = async (type) => {
    if (loading) return;
    setLoading(true);

    try {
      const now = new Date();
      const created_date = formatDate();
      const id = now.getTime();

      const newData = {
        id,
        kangkong_harvest_flag: type === "kangkong" ? 1 : 0,
        kangkong_size: 0,
        tilapia_harvest_flag: type === "tilapia" ? 1 : 0,
        tilapia_size: 0,
        water_change_flag: 0,
        water_pH: 7.6,
        water_temp: 24.06,
        TDS: 247,
        created_date,
      };

      const dataRef = ref(database, `water_data/${created_date}`);
      await set(dataRef, newData);

      setHarvestType(type);
      setModalOpen(true);
    } catch (error) {
      console.error("Error saving harvest data:", error);
      alert("Failed to save harvest data.");
    } finally {
      setLoading(false);
    }
  };

  const closeModal = () => {
    setModalOpen(false);
    setHarvestType(null);
  };

  const capitalizedType = harvestType
    ? harvestType.charAt(0).toUpperCase() + harvestType.slice(1)
    : "";

  return (
    <>
      <div className="harvest-body">
        <div className="harvest-container">
          <Sidebar isOpen={isSidebarOpen} toggleSidebar={toggleSidebar} />

          <div
            className={`harvest-content ${
              isSidebarOpen ? "ml-[280px]" : "ml-[80px]"
            }`}
          >
            <h1>Harvest Kangkong and Tilapia</h1>


            <div className="harvest-items">
              {/* Kangkong Card */}
              <div className="harvest-item">
                <img
                  src="/mock-kangkong-1.png"
                  alt="Kangkong"
                  className="harvest-photo"
                />
                <h3>Kangkong </h3>
                <div className="harvest-meta">
                </div>
                <button
                  className="btn"
                  onClick={() => handleHarvest("kangkong")}
                  disabled={loading}
                  aria-busy={loading ? "true" : "false"}
                >
                  {loading ? "Saving..." : "Confirm Harvest"}
                </button>
              </div>

              {/* Tilapia Card */}
              <div className="harvest-item">
                <img
                  src="/mock-tilapia.png"
                  alt="Tilapia"
                  className="harvest-photo"
                />
                <h3>Tilapia </h3>
                <div className="harvest-meta">

                </div>
                <button
                  className="btn"
                  onClick={() => handleHarvest("tilapia")}
                  disabled={loading}
                  aria-busy={loading ? "true" : "false"}
                >
                  {loading ? "Saving..." : "Confirm Harvest"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal */}
      {modalOpen && (
        <div
          className="modal-overlay"
          onClick={closeModal}
          aria-modal="true"
          role="dialog"
        >
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            role="document"
            tabIndex={-1}
          >
            <h2>{capitalizedType} Harvest Saved!</h2>
            <p>
              Your harvest data for <strong>{capitalizedType}</strong> has been
              saved successfully.
            </p>
            <button
              className="modal-close-btn"
              onClick={closeModal}
              aria-label="Close modal"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
