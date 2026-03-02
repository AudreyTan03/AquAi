// src/App.jsx
import React, { useState, useEffect, useMemo } from "react";
import { Routes, Route, Navigate, Link, useLocation } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./config/firebase";

import RegisterScreen from "./screens/RegisterScreen";
import LoginScreen from "./screens/LoginScreen";
import HomeScreen from "./screens/HomeScreen";
import LandingPage from "./screens/LandingpageScreen";
import ForgotPasswordScreen from "./screens/ForgotPasswordScreen";
import HarvestScreen from "./screens/HarvestScreen";
import TilapiaScreen from "./screens/TilapiaScreen";
import PlantScreen from "./screens/PlantScreen";
import CalendarView from "./screens/CalendarView";
import ChatScreen from "./screens/ChatScreen";

import ChatbotModal from "./components/Chatbot";
import InitPushNotifications from "./components/notificationSystem";

import "./App.css";

/** ✅ tiny hook: detect mobile by width (matches your sidebar breakpoint) */
function useIsMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= breakpoint);

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    const apply = () => setIsMobile(!!mq.matches);
    apply();

    if (mq.addEventListener) mq.addEventListener("change", apply);
    else mq.addListener(apply);

    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", apply);
      else mq.removeListener(apply);
    };
  }, [breakpoint]);

  return isMobile;
}

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const location = useLocation();
  const isMobile = useIsMobile(768);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);

      if (currentUser && currentUser.emailVerified) {
        InitPushNotifications(currentUser);
      }
    });
    return () => unsubscribe();
  }, []);

  const hideNavPaths = useMemo(
    () => ["/", "/login", "/forgotpassword", "/register"],
    []
  );

  const isAuthed = !!user && !!user.emailVerified;

  /** ✅ routes that are "dashboard area" */
  const dashboardPaths = useMemo(
    () => ["/home", "/tilapia", "/plant", "/harvest", "/calendar"],
    []
  );

  const isDashboardRoute = dashboardPaths.some((p) =>
    location.pathname.startsWith(p)
  );

  /**
   * ✅ DESKTOP bubble chatbot rule:
   * - must be authed
   * - must be on dashboard route
   * - must NOT be mobile
   */
  const showDesktopBubbleChat = isAuthed && isDashboardRoute && !isMobile;

  if (loading) return <div>Loading...</div>;

  return (
    <>
      <div>
        {!user && !hideNavPaths.includes(location.pathname) && (
          <nav>
            <Link to="/login">Login</Link>
            <Link to="/register" style={{ marginLeft: 10 }}>
              Register
            </Link>
          </nav>
        )}

        <Routes>
          <Route path="/" element={<LandingPage />} />

          <Route
            path="/home"
            element={isAuthed ? <HomeScreen /> : <Navigate to="/login" />}
          />

          <Route
            path="/login"
            element={
              !user || (user && !user.emailVerified) ? (
                <LoginScreen />
              ) : (
                <Navigate to="/home" />
              )
            }
          />

          <Route
            path="/register"
            element={!user ? <RegisterScreen /> : <Navigate to="/home" />}
          />

          <Route
            path="/tilapia"
            element={isAuthed ? <TilapiaScreen /> : <Navigate to="/login" />}
          />

          <Route
            path="/plant"
            element={isAuthed ? <PlantScreen /> : <Navigate to="/login" />}
          />

          <Route
            path="/calendar"
            element={isAuthed ? <CalendarView /> : <Navigate to="/login" />}
          />

          <Route path="/forgotpassword" element={<ForgotPasswordScreen />} />
          <Route path="/harvest" element={<HarvestScreen />} />

          {/* ✅ MOBILE CHAT PAGE ROUTE (also works on desktop if you visit /chat) */}
          <Route
            path="/chat"
            element={isAuthed ? <ChatScreen /> : <Navigate to="/login" />}
          />
        </Routes>
      </div>

      {/* ✅ bubble only on desktop dashboard */}
      {showDesktopBubbleChat && <ChatbotModal />}
    </>
  );
}

export default App;