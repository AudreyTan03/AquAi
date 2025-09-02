import React, { useState } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "../config/firebase.js"; // adjust path to your firebase config
import waterImage from "../images/loging.png";
import "../css/forgotpassword.css"; 

function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handlePasswordReset = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    try {
      await sendPasswordResetEmail(auth, email);
      setMessage("A password reset link has been sent to your email.");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
  <div className="forgot-page">
    <div className="forgot-wrapper">
      
      {/* Left side with plant */}
      <div className="forgot-left">
        <div className="plant-container">
          <img
            src={waterImage}
            alt="Hydroponic system"
            className="plant-visual"
          />
        </div>
      </div>

      {/* Right side with form */}
      <div className="forgot-right">
        <div className="forgot-box">
          <h2>Forgot Password? 🌱</h2>
          <p>Enter your email and we’ll send you a reset link</p>

          <form onSubmit={handlePasswordReset}>
            <label htmlFor="email">Email</label>
            <input
              type="email"
              id="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <button type="submit" className="reset-btn" disabled={loading}>
              {loading ? "Sending..." : "Send Reset Link"}
            </button>

            <p className="back-login">
              Remember your password? <a href="/login">Go back to login</a>
            </p>

            {message && <p className="success-text">{message}</p>}
            {error && <p className="error-text">{error}</p>}
          </form>
        </div>
      </div>

    </div>
  </div>
);


}

export default ForgotPasswordScreen;