import React, { useState, useEffect } from "react";
import { Routes, Route, Navigate, Link, useLocation } from "react-router";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./config/firebase";

import RegisterScreen from "./screens/RegisterScreen";
import LoginScreen from "./screens/LoginScreen";
import HomeScreen from "./screens/HomeScreen";
import ChatbotModal from "./components/Chatbot";
import LandingPage from "./screens/LandingpageScreen";
import ForgotPasswordScreen from "./screens/ForgotPasswordScreen";
import HarvestScreen from "./screens/HarvestScreen";
import TilapiaScreen from "./screens/TilapiaScreen";
import PlantScreen from "./screens/PlantScreen";
import CalendarView from "./screens/CalendarView"; // 🔹 Added
import InitPushNotifications from "./components/notificationSystem";

import "./App.css";

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const location = useLocation();

  const hideNavPaths = [
    "/",
    "/login",
    "/forgotpassword",
    "/register",
    "/tilapia",
    "/harvest",
  ];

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

  if (loading) {
    return <div>Loading...</div>;
  }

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
            element={
              user
                ? user.emailVerified
                  ? <HomeScreen />
                  : <Navigate to="/login" />
                : <Navigate to="/login" />
            }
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
            element={
              user
                ? user.emailVerified
                  ? <TilapiaScreen />
                  : <Navigate to="/login" />
                : <Navigate to="/login" />
            }
          />
          <Route
            path="/plant"
            element={
              user
                ? user.emailVerified
                  ? <PlantScreen />
                  : <Navigate to="/login" />
                : <Navigate to="/login" />
            }
          />
          <Route
            path="/calendar"
            element={
              user
                ? user.emailVerified
                  ? <CalendarView />
                  : <Navigate to="/login" />
                : <Navigate to="/login" />
            }
          />
          <Route path="/forgotpassword" element={<ForgotPasswordScreen />} />
          <Route path="/harvest" element={<HarvestScreen />} />
        </Routes>
      </div>
      <ChatbotModal />
    </>
  );
}

export default App;
