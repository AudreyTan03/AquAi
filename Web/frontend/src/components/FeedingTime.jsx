// import React, { useMemo, useState, useEffect } from 'react';
// import '../css/feedingtime.css';

// function formatTime(date) {
//   let hours = date.getHours();
//   const minutes = date.getMinutes();
//   const ampm = hours >= 12 ? 'PM' : 'AM';
//   hours = hours % 12 || 12;
//   const minStr = minutes.toString().padStart(2, '0');
//   return `${hours}:${minStr} ${ampm}`;
// }

// const FeedingTime = ({ tilapia_size }) => {
//   // Map tilapia size to feeding count (unchanged)
//   const feedingCount = tilapia_size === 0 ? 4 : tilapia_size === 1 ? 3 : 2;

//   // Calculate feeding times once per tilapia_size (unchanged)
//   const feedingTimes = useMemo(() => {
//     const start = new Date();
//     start.setHours(7, 0, 0, 0);  // 7:00 AM
//     const end = new Date();
//     end.setHours(16, 0, 0, 0);   // 4:00 PM

//     const totalMs = end - start;
//     const interval = feedingCount > 1 ? totalMs / (feedingCount - 1) : 0;

//     const times = [];
//     for (let i = 0; i < feedingCount; i++) {
//       const feedingTime = new Date(start.getTime() + interval * i);
//       times.push(feedingTime);
//     }
//     return times;
//   }, [feedingCount]);

//   const [now, setNow] = useState(new Date());

//   useEffect(() => {
//     const timer = setInterval(() => setNow(new Date()), 30000);
//     return () => clearInterval(timer);
//   }, []);

//   const nextIndex = feedingTimes.findIndex((time) => time > now);

//   let currentFeeding = null;
//   let followingFeeding = null;
//   if (nextIndex === -1) {
//     currentFeeding = null;
//     followingFeeding = null;
//   } else if (nextIndex === feedingTimes.length - 1) {
//     currentFeeding = feedingTimes[nextIndex];
//   } else {
//     currentFeeding = feedingTimes[nextIndex];
//     followingFeeding = feedingTimes[nextIndex + 1];
//   }

//   const sizeLabel = tilapia_size === 0 ? 'Small' : tilapia_size === 1 ? 'Medium' : 'Large';

//   return (
//     <div className="feed-card" role="region" aria-label="Feeding schedule">
//       <div className="feed-head">
//         <h2 className="feed-title">Feeding Schedule</h2>
//         <span className="feed-pill">
//           Tilapia: <strong>{sizeLabel}</strong>
//         </span>
//       </div>

//       <div className="feed-meta">
//         <div className="feed-meta-item">
//           <span className="meta-label">Number of feedings</span>
//           <span className="meta-value">{feedingCount}</span>
//         </div>
//         <div className="feed-meta-item">
//           <span className="meta-label">Window</span>
//           <span className="meta-value">7:00 AM – 4:00 PM</span>
//         </div>
//       </div>

//       <div className="feed-divider" />

//       {currentFeeding ? (
//         <div className="feed-times">
//           <div className="feed-row">
//             <div className="feed-row-left">
//               <span className="dot upcoming" aria-hidden="true" />
//               <span className="row-label">Feeding time</span>
//             </div>
//             <div className="row-time">{formatTime(currentFeeding)}</div>
//           </div>

//           {followingFeeding && (
//             <div className="feed-row">
//               <div className="feed-row-left">
//                 <span className="dot next" aria-hidden="true" />
//                 <span className="row-label">Next feeding time</span>
//               </div>
//               <div className="row-time">{formatTime(followingFeeding)}</div>
//             </div>
//           )}
//         </div>
//       ) : (
//         <div className="feed-empty">No more feedings today.</div>
//       )}
//     </div>
//   );
// };

// export default FeedingTime;
