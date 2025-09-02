import React, { useState } from "react";
import { useNavigate } from "react-router";
import { loginUser } from "../hooks/authFunctions";
import waterImage from "../images/loging.png";
import "../css/login.css";

function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const userCredential = await loginUser(email, password);

      // Always refresh user data to get latest verification status
      if (userCredential){
        navigate("/home");
      }

      if (!userCredential.user.emailVerified) {
        setError("Please verify your email before logging in.");
        return;
      }

      // Navigate to home screen on successful login
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

return (
    <div className="login-page">
      <div className="login-wrapper">
        <div className="login-left">
          <div className="plant-container">
            <img src={waterImage} alt="Hydroponic system" className="plant-visual" />
          </div>
        </div>

        <div className="login-right">
          <div className="login-box">
            <h2>Welcome Back 🌱</h2>
            <p>Grow with us — Sign in to your account</p>

            <form onSubmit={handleLogin}>
              <label htmlFor="email">Email</label>
              <input
                type="email"
                id="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              <label htmlFor="password">Password</label>
              <input
                type="password"
                id="password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />

              <button type="submit" className="login-btn">Login</button>

              <div className="divider"><span>or</span></div>

              <button type="button" className="google-btn">
                <span className="google-icon">G</span> Sign in with Google
              </button>

              <p className="signup-text">
                Don’t have an account? <a href="/register">Create one</a>
              </p>

              <p className="forgot-password" onClick={() => navigate("/forgotpassword")}>
                <span>Forgot Password?</span>
              </p>

              {error && <p className="error-text">{error}</p>}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default LoginScreen;