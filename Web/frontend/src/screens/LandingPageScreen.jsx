import React, { useState } from 'react';
import '../css/landingpage.css';
import aquaponics from '../images/sample1.jpg';
import aqua from '../images/sample2.jpg';
import aquapo from '../images/sample3.jpg';
import background from '../images/background.jpg';
import BlurText from '../components/BlurText';
import DecryptedText from '../components/DecryptedText';

function LandingPage() {
  const [isOpen, setIsOpen] = useState(true);
  const toggleSidebar = () => setIsOpen(!isOpen);

  return (
    <div className="landing-container">
      {/* Background Layer */}
      <img src={background} alt="background" className="background-layer" />

      {/* Main Content */}
      <div className="main-layer">
        <section className="hero-section h-[600px] flex flex-col items-center justify-center">
          <h1 className="hero-title">Welcome to Aquaponics</h1>
          <p className="hero-subtitle">
            💧 Discover the future of sustainable farming with our aquaponics innovation hub.
          </p>
           <button
              className="glow-button"
              onClick={() => window.location.href = '/login'}
            >
              <span className="shiny-text" data-text="Sign In">Sign In</span>
            </button>
        </section>

        <section className="aquaponics-section">
          <div className="text-section">
            <div className="aquaponics-title-box">
              <BlurText
                text="What is Aquaponics?"
                delay={100}
                animateBy="words"
                direction="top"
                onAnimationComplete={() => console.log("Animation complete")}
              />
            </div>
            <div className="aquaponics-description-box">
              <DecryptedText
                text="Aquaponics is a sustainable farming method that combines aquaculture (raising fish) and hydroponics (growing plants in water) in a single, integrated system."
                animateOn="view"
                revealDirection="center"
                speed={30}
                maxIterations={25}
              />
            </div>
          </div>

          <div className="image-section">
            <div className="image-track">
              <img src={aquaponics} alt="Aquaponics" className="aquaponics-image" />
              <img src={aqua} alt="Aquaponics Example" className="aquaponics-image" />
              <img src={aquapo} alt="Aquaponics System" className="aquaponics-image" />
              <img src={aquaponics} alt="Aquaponics" className="aquaponics-image" />
              <img src={aqua} alt="Aquaponics Example" className="aquaponics-image" />
              <img src={aquapo} alt="Aquaponics System" className="aquaponics-image" />
            </div>
          </div>
        </section>

        {/* Features Section */}
       <section className="features">
          <h2 className="features-title">Smart Tracking Features</h2>
          <div className="feature-grid">
            <div className="feature-card">
              <div className="icon">📈</div>
              <h3>Real-Time Monitoring</h3>
              <p>Track water levels, pH, temperature, and nutrient levels in real time.</p>
            </div>
            <div className="feature-card">
              <div className="icon">📊</div>
              <h3>Data Insights</h3>
              <p>View historical data and trends to optimize your aquaponics system.</p>
            </div>
            <div className="feature-card">
              <div className="icon">📡</div>
              <h3>Remote Access</h3>
              <p>Monitor your system from anywhere via our cloud dashboard.</p>
            </div>
          </div>
        </section>

      </div>
    </div>
  );
}

export default LandingPage;