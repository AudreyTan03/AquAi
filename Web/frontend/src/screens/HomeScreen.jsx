// src/screens/HomeScreen.jsx
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../config/supabase";
import Sidebar from "../components/Sidebar";
import "../css/dashboard.css";
import Charts from "../components/Charts";
import HealthRangeBar from "../components/HealthRangeBar";
import { useRealtimeAquaponics } from "../hooks/useRealtimeAquaponics";
import InAppToasts from "../components/InAppToasts";
import TilapiaScreen from "./TilapiaScreen";
import PlantScreen from "./PlantScreen";

const TANK_DEPTH_CM       = 40;
const WATER_LEVEL_BASELINE = 20;
const WATER_LEVEL_TOL      = 1;
const AMMONIA_BAD_ABOVE    = 100;
const AMMONIA_BAR_MAX      = 150;
const WATER_CHANGE_TABLE   = "control_commands";
const WATER_CHANGE_COMMAND = "partial_water_change";
const WATER_CHANGE_POLL_MS = 30000;

const HomeScreen = () => {
  const [data,   setData]   = useState(null);
  const [pred,   setPred]   = useState({ ph: null, temp: null, ammonia: null, level: null });
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const [plantDetectionSummary, setPlantDetectionSummary] = useState(() => {
    try { const s = localStorage.getItem("plantDetectionSummary"); return s ? JSON.parse(s) : null; } catch { return null; }
  });
  const [tilapiaDetectionSummary, setTilapiaDetectionSummary] = useState(() => {
    try { const s = localStorage.getItem("tilapiaDetectionSummary"); return s ? JSON.parse(s) : null; } catch { return null; }
  });

  const [waterChangeLogs, setWaterChangeLogs] = useState([]);
  const [loadingWaterLogs, setLoadingWaterLogs] = useState(true);
  const [waterLogsError,   setWaterLogsError]   = useState(null);

  const toggleSidebar = () => setIsSidebarOpen(s => !s);
  const { uiNotifs }  = useRealtimeAquaponics("sensors");

  /* ── helpers ── */
  const num = v => {
    if (v == null) return null;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "string") { const m = v.match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; }
    return null;
  };
  const statusOf         = (v, lo, hi) => v == null ? "na" : v < lo ? "low" : v > hi ? "high" : "healthy";
  const statusOfBaseline = (v, base, tol = 0) => v == null ? "na" : Math.abs(v - base) <= tol ? "healthy" : "bad";
  const statusColor = s => s==="low"?"#ef4444":s==="high"?"#f59e0b":s==="bad"?"#ef4444":s==="healthy"?"#16a34a":"#d1d5db";
  const statusClass = s => ({ healthy:"ok", high:"warn", low:"danger", bad:"danger" }[s] ?? "muted");

  const formatWhen = iso => {
    if (!iso) return "—";
    try { return new Date(iso).toLocaleString("en-US",{month:"short",day:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}); }
    catch { return "—"; }
  };
  const formatAgo = iso => {
    if (!iso) return "";
    try {
      const diff = Date.now() - new Date(iso).getTime();
      const m = Math.floor(diff/60000), h = Math.floor(diff/3600000), d = Math.floor(diff/86400000);
      if (m<1) return "just now"; if (m<60) return `${m}m ago`; if (h<24) return `${h}h ago`;
      if (d<7) return `${d}d ago`; return formatWhen(iso);
    } catch { return ""; }
  };

  const readWaterLevel = entry => {
    const pct = num(entry?.water_level_percent??entry?.level_percent??entry?.waterLevelPercent);
    if (pct!=null) return {value:pct,unit:"cm",pct};
    const cm = num(entry?.water_level_cm??entry?.level_cm??entry?.water_height_cm??entry?.height_cm)
      ?? (Number.isFinite(num(entry?.distance_cm)) ? Math.max(0,TANK_DEPTH_CM-num(entry.distance_cm)) : null);
    if (cm!=null) return {value:cm,unit:"cm",pct:TANK_DEPTH_CM?(cm/TANK_DEPTH_CM)*100:null};
    const any = num(entry?.water_level??entry?.waterLevel);
    if (any!=null) {
      if (any>=0&&any<=100) return {value:any,unit:"%",pct:any};
      return {value:any,unit:"cm",pct:TANK_DEPTH_CM?(any/TANK_DEPTH_CM)*100:null};
    }
    return {value:null,unit:"cm",pct:null};
  };

  /* ── sensor + predictions polling ── */
  useEffect(() => {
    const go = async () => {
      try {
        const {data:s} = await supabase.from("sensor_logs")
          .select("timestamp,ph,ammonia,water_level,temperature_probe").order("id",{ascending:false}).limit(1);
        if (s?.length>0) {
          const e=s[0];
          setData({water_pH:e.ph,water_temp:e.temperature_probe,ammonia:e.ammonia,water_level:e.water_level,timestamp:e.timestamp});
        } else setData(null);

        const {data:p} = await supabase.from("predictions")
          .select("predicted_ph,predicted_ammonia,predicted_water_level,predicted_temperature_probe").order("id",{ascending:false}).limit(1);
        if (p?.length>0) {
          const x=p[0];
          setPred({ph:x.predicted_ph,temp:x.predicted_temperature_probe,ammonia:x.predicted_ammonia,level:x.predicted_water_level});
        } else setPred({ph:null,temp:null,ammonia:null,level:null});
      } catch { setData(null); setPred({ph:null,temp:null,ammonia:null,level:null}); }
    };
    go(); const iv=setInterval(go,30000); return ()=>clearInterval(iv);
  },[]);

  /* ── water logs polling ── */
  useEffect(() => {
    let alive=true;
    const go = async () => {
      if(alive){setLoadingWaterLogs(true);setWaterLogsError(null);}
      try {
        const {data:rows,error} = await supabase.from(WATER_CHANGE_TABLE)
          .select("id,device_id,command,status,created_at")
          .eq("command",WATER_CHANGE_COMMAND)
          .order("created_at",{ascending:false}).limit(25);
        if(!alive)return;
        if(error){setWaterChangeLogs([]);setWaterLogsError(error.message||"Failed to load logs.");}
        else{setWaterChangeLogs(rows??[]);setWaterLogsError(null);}
      } catch(e){
        if(alive){setWaterChangeLogs([]);setWaterLogsError("Unexpected error loading logs.");}
      } finally{if(alive)setLoadingWaterLogs(false);}
    };
    go(); const t=setInterval(go,WATER_CHANGE_POLL_MS); return()=>{alive=false;clearInterval(t);};
  },[]);

  const phVal      = num(data?.water_pH??data?.ph??data?.pH);
  const tempVal    = num(data?.water_temp??data?.tempC??data?.temperature??data?.temperatureC);
  const ammoniaVal = num(data?.ammonia??data?.ammoniaPPM??data?.NH3??data?.TAN??data?.ammonia_tan);
  const {value:waterLevelVal,unit:waterLevelUnit} = readWaterLevel(data??{});

  const predPhNum      = num(pred.ph);
  const predTempNum    = num(pred.temp);
  const predAmmoniaNum = num(pred.ammonia);
  const predLevelNum   = num(pred.level);

  const phStatus          = statusOf(phVal,6.5,8.5);
  const tempStatus        = statusOf(tempVal,24,30);
  const ammoniaStatus     = ammoniaVal==null?"na":ammoniaVal>=AMMONIA_BAD_ABOVE?"high":"healthy";
  const waterLevelStatus  = statusOfBaseline(waterLevelVal,WATER_LEVEL_BASELINE,WATER_LEVEL_TOL);

  const waterLevelRange = {
    min:0, max:waterLevelUnit==="cm"?100:(TANK_DEPTH_CM||40),
    healthyMin:WATER_LEVEL_BASELINE-WATER_LEVEL_TOL,
    healthyMax:WATER_LEVEL_BASELINE+WATER_LEVEL_TOL,
    unit:" cm",
  };

  useEffect(()=>{if(tilapiaDetectionSummary)localStorage.setItem("tilapiaDetectionSummary",JSON.stringify(tilapiaDetectionSummary));},[tilapiaDetectionSummary]);
  useEffect(()=>{if(plantDetectionSummary)localStorage.setItem("plantDetectionSummary",JSON.stringify(plantDetectionSummary));},[plantDetectionSummary]);

  const waterLogsView = useMemo(()=>(waterChangeLogs||[]).map(r=>{
    const done=String(r?.status||"").toLowerCase()==="done";
    const title=(r?.command?String(r.command).replace(/_/g," "):"Water Change").replace(/\b\w/g,c=>c.toUpperCase());
    return {id:r?.id??r?.created_at, when:r?.created_at??null, title, note:r?.device_id?`Device: ${r.device_id}`:"", done};
  }),[waterChangeLogs]);

  const doneCount    = waterLogsView.filter(r=>r.done).length;
  const pendingCount = waterLogsView.filter(r=>!r.done).length;
  const lastLog      = waterLogsView[0];

  const MetricCard = ({label, status, value, unit, predValue, predUnit, barProps}) => (
    <div className="card metric-card card--light" style={{borderLeft:`6px solid ${statusColor(status)}`}}>
      <div className="metric-left">
        <div className="metric-head"><h4>{label}</h4></div>
        <div className={`status-text ${statusClass(status)}`}>
          {status==="healthy"?"Healthy":status==="high"?"High":status==="low"?"Low":status==="bad"?"Bad":status==="good"?"Good":"—"}
        </div>
        <p className={`metric-value ${statusClass(status)}`}>
          {value!=null?<>{value}{unit&&<span className="unit"> {unit}</span>}</>:"-"}
        </p>
        {predValue!=null&&(
          <div className="prediction">
            <span className="label">Next 1 min:</span>
            <strong>{predValue} {predUnit}</strong>
          </div>
        )}
      </div>
      <div className="range-right"><HealthRangeBar {...barProps} showStatus={false}/></div>
    </div>
  );

  return (
    <>
      <InAppToasts items={uiNotifs||[]}/>
      <div className="dashboard-body">
        <div className="dashboard-container">
          <Sidebar isOpen={isSidebarOpen} toggleSidebar={toggleSidebar}/>
          <div className={`main-content ${isSidebarOpen?"":"compact"}`}>
            <h2 className="dashboard-title">User Dashboard</h2>

            <section className="dashboard-section">
              {/*
                LAYOUT:
                  [left col = 2×2 metric cards] | [right col = tall WC logs card]
              */}
              <div className="ml-grid">

                {/* ── LEFT: 2×2 metric cards ── */}
                <div className="ml-metrics">
                  {/* pH */}
                  <div className="card metric-card card--light" style={{borderLeft:`6px solid ${statusColor(phStatus)}`}}>
                    <div className="metric-left">
                      <div className="metric-head"><h4>pH</h4></div>
                      <div className={`status-text ${statusClass(phStatus)}`}>
                        {phStatus==="healthy"?"Healthy":phStatus==="high"?"High":phStatus==="low"?"Low":"—"}
                      </div>
                      <p className={`metric-value ${statusClass(phStatus)}`}>{phVal??"-"}</p>
                      {predPhNum!=null&&<div className="prediction"><span className="label">Next 1 min:</span><strong>{predPhNum.toFixed(2)}</strong></div>}
                    </div>
                    <div className="range-right"><HealthRangeBar value={phVal} min={0} max={14} healthyMin={6.5} healthyMax={8.5} showStatus={false}/></div>
                  </div>

                  {/* Water Level */}
                  <div className="card metric-card card--light" style={{borderLeft:`6px solid ${statusColor(waterLevelStatus)}`}}>
                    <div className="metric-left">
                      <div className="metric-head"><h4>Water Level</h4></div>
                      <div className={`status-text ${statusClass(waterLevelStatus)}`}>
                        {waterLevelStatus==="healthy"?"Healthy":waterLevelStatus==="bad"?"Bad":"—"}
                      </div>
                      <p className={`metric-value ${statusClass(waterLevelStatus)}`}>
                        {waterLevelVal!=null?<>{waterLevelVal}<span className="unit"> {waterLevelRange.unit.trim()}</span></>:"-"}
                      </p>
                      {predLevelNum!=null&&<div className="prediction"><span className="label">Next 1 min:</span><strong>{predLevelNum.toFixed(waterLevelUnit==="cm"?0:1)}{waterLevelRange.unit}</strong></div>}
                    </div>
                    <div className="range-right"><HealthRangeBar value={waterLevelVal} min={waterLevelRange.min} max={waterLevelRange.max} healthyMin={waterLevelRange.healthyMin} healthyMax={waterLevelRange.healthyMax} unit={waterLevelRange.unit} showStatus={false}/></div>
                  </div>

                  {/* Temperature */}
                  <div className="card metric-card card--light" style={{borderLeft:`6px solid ${statusColor(tempStatus)}`}}>
                    <div className="metric-left">
                      <div className="metric-head"><h4>Temperature</h4></div>
                      <div className={`status-text ${statusClass(tempStatus)}`}>
                        {tempStatus==="healthy"?"Healthy":tempStatus==="high"?"High":tempStatus==="low"?"Low":"—"}
                      </div>
                      <p className={`metric-value ${statusClass(tempStatus)}`}>{tempVal??"-"}<span className="unit"> °C</span></p>
                      {predTempNum!=null&&<div className="prediction"><span className="label">Next 1 min:</span><strong>{predTempNum.toFixed(2)} °C</strong></div>}
                    </div>
                    <div className="range-right"><HealthRangeBar value={tempVal} min={15} max={40} healthyMin={24} healthyMax={30} unit=" °C" showStatus={false}/></div>
                  </div>

                  {/* Ammonia */}
                  <div className="card metric-card card--light" style={{borderLeft:`6px solid ${statusColor(ammoniaStatus)}`}}>
                    <div className="metric-left">
                      <div className="metric-head"><h4>Ammonia</h4></div>
                      <div className={`status-text ${statusClass(ammoniaStatus)}`}>
                        {ammoniaStatus==="healthy"?"Good":ammoniaStatus==="high"?"Bad":"—"}
                      </div>
                      <p className={`metric-value ${statusClass(ammoniaStatus)}`}>{ammoniaVal??"-"}<span className="unit"> RAII</span></p>
                      {predAmmoniaNum!=null&&<div className="prediction"><span className="label">Next 1 min:</span><strong>{predAmmoniaNum.toFixed(2)} RAII</strong></div>}
                    </div>
                    <div className="range-right"><HealthRangeBar value={ammoniaVal} min={0} max={AMMONIA_BAR_MAX} badAbove={AMMONIA_BAD_ABOVE} unit=" RAII" showStatus={false}/></div>
                  </div>
                </div>{/* end ml-metrics */}

                {/* ── RIGHT: Tall Water Change Logs card ── */}
                <aside className="wc-card">

                  {/* Header */}
                  <div className="wc-header">
                    <div className="wc-header-row">
                      <div className="wc-icon-wrap">
                        {/* droplet icon */}
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>
                        </svg>
                      </div>
                      <div style={{flex:1}}>
                        <div className="wc-title">Water Change Logs</div>
                        <div className="wc-sub">Maintenance history · auto-syncs every 30s</div>
                      </div>
                      <div className={`wc-live ${loadingWaterLogs?"wc-live--sync":""}`}>
                        <span className="wc-live-dot"/>
                        <span>{loadingWaterLogs?"Syncing…":"Live"}</span>
                      </div>
                    </div>

                    {/* Stats strip */}
                    {!waterLogsError&&(
                      <div className="wc-stats">
                        <div className="wc-stat">
                          <span className="wc-stat-n">{waterLogsView.length}</span>
                          <span className="wc-stat-l">Records</span>
                        </div>
                        <span className="wc-stat-sep"/>
                        <div className="wc-stat">
                          <span className="wc-stat-n" style={{color:"#16a34a"}}>{doneCount}</span>
                          <span className="wc-stat-l">Done</span>
                        </div>
                        <span className="wc-stat-sep"/>
                        <div className="wc-stat">
                          <span className="wc-stat-n" style={{color:"#f59e0b"}}>{pendingCount}</span>
                          <span className="wc-stat-l">Pending</span>
                        </div>
                        {lastLog&&(
                          <>
                            <span className="wc-stat-sep"/>
                            <div className="wc-stat">
                              <span className="wc-stat-n" style={{fontSize:".72rem",color:"#64748b"}}>{formatAgo(lastLog.when)}</span>
                              <span className="wc-stat-l">Last entry</span>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="wc-rule"/>

                  {/* Body */}
                  <div className="wc-body">

                    {/* Error */}
                    {waterLogsError&&(
                      <div className="wc-error">
                        <span className="wc-error-icon">⚠</span>
                        <div>
                          <div style={{fontWeight:800,marginBottom:3}}>Could not load logs</div>
                          <div className="wc-hint">{waterLogsError}</div>
                          <div className="wc-hint" style={{marginTop:3}}>Table: <b>{WATER_CHANGE_TABLE}</b> · Filter: <b>{WATER_CHANGE_COMMAND}</b></div>
                        </div>
                      </div>
                    )}

                    {/* Loading skeleton */}
                    {loadingWaterLogs&&!waterLogsError&&(
                      <div className="wc-skeletons">
                        {[0,1,2,3,4].map(i=>(
                          <div key={i} className="wc-skel-row" style={{animationDelay:`${i*80}ms`}}>
                            <div className="wc-skel-dot"/>
                            <div className="wc-skel-lines">
                              <div className="wc-skel-line" style={{width:"45%"}}/>
                              <div className="wc-skel-line" style={{width:"70%"}}/>
                            </div>
                            <div className="wc-skel-chip"/>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Empty */}
                    {!loadingWaterLogs&&!waterLogsError&&waterLogsView.length===0&&(
                      <div className="wc-empty">
                        <svg className="wc-empty-icon" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>
                        </svg>
                        <div className="wc-empty-title">No logs yet</div>
                        <div className="wc-empty-sub">Waiting for <b>{WATER_CHANGE_COMMAND}</b> rows.</div>
                      </div>
                    )}

                    {/* Log rows */}
                    {!loadingWaterLogs&&!waterLogsError&&waterLogsView.length>0&&(
                      <div className="wc-list" role="list">
                        {waterLogsView.map((row,idx)=>(
                          <div key={row.id} className={`wc-row ${row.done?"wc-row--done":"wc-row--pending"}`} role="listitem">

                            {/* Timeline */}
                            <div className="wc-tl">
                              <span className={`wc-tl-dot ${row.done?"wc-tl-dot--ok":"wc-tl-dot--idle"}`}/>
                              {idx<waterLogsView.length-1&&<span className="wc-tl-line"/>}
                            </div>

                            {/* Info */}
                            <div className="wc-row-body">
                              <div className="wc-row-top">
                                <span className="wc-row-title">{row.title}</span>
                                <span className={`wc-badge ${row.done?"wc-badge--done":"wc-badge--pending"}`}>
                                  {row.done?(
                                    <><svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="2,6 5,9 10,3"/></svg>Done</>
                                  ):(
                                    <><svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="6" r="3.5"/></svg>Pending</>
                                  )}
                                </span>
                              </div>
                              {row.note&&<div className="wc-row-note">{row.note}</div>}
                              <div className="wc-row-meta">
                                <span className="wc-row-when">{formatWhen(row.when)}</span>
                                <span className="wc-row-ago">{formatAgo(row.when)}</span>
                              </div>
                            </div>

                          </div>
                        ))}
                      </div>
                    )}

                  </div>{/* end wc-body */}

                  {/* Footer */}
                  {!waterLogsError&&waterLogsView.length>0&&(
                    <div className="wc-footer">
                      Showing {waterLogsView.length} most recent · <b>{WATER_CHANGE_TABLE}</b>
                    </div>
                  )}

                </aside>
              </div>{/* end ml-grid */}
            </section>

            <section className="calendar-section tilapia-gap">
              <h3 className="text-black">Tilapia Detection</h3>
              <TilapiaScreen onResult={setTilapiaDetectionSummary}/>
            </section>

            <section className="calendar-section tilapia-gap">
              <h3 className="text-black">Plant Health Detection</h3>
              <PlantScreen onResult={setPlantDetectionSummary}/>
            </section>

            <Charts/>
          </div>
        </div>
      </div>
    </>
  );
};

export default HomeScreen;