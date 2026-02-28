// src/components/Sidebar.jsx
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  FaHome,
  FaCogs,
  FaChevronDown,
  FaChevronLeft,
  FaSignOutAlt,
} from "react-icons/fa";
import "../css/sidebar.css";

import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "../config/firebase";

const Sidebar = ({ isOpen, toggleSidebar }) => {
  const [activeDropdown, setActiveDropdown] = useState(null);
  const [userName, setUserName] = useState("");
  const [isMobile, setIsMobile] = useState(false);

  const navigate = useNavigate();

  // Detect mobile (match your CSS breakpoint)
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const apply = () => setIsMobile(!!mq.matches);

    apply();
    if (mq.addEventListener) mq.addEventListener("change", apply);
    else mq.addListener(apply);

    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", apply);
      else mq.removeListener(apply);
    };
  }, []);

  // Fetch current user's name
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        const name =
          user.displayName || (user.email ? user.email.split("@")[0] : "User");
        setUserName(name);
      } else {
        setUserName("");
      }
    });
    return () => unsub();
  }, []);

  // Your menu structure stays the same
  const menuItems = useMemo(
    () => [
      {
        icon: <FaHome />,
        label: "Home",
        submenu: [{ label: "Dashboard", path: "/home" }],
      },
      {
        icon: <FaCogs />,
        label: "Settings",
        submenu: [{ label: "ForgotPassword", path: "/forgotpassword" }],
      },
    ],
    []
  );

  // Desktop: dropdown only when sidebar open
  const handleDropdown = (label) => {
    if (isOpen) setActiveDropdown((prev) => (prev === label ? null : label));
  };

  const handleNavigation = (path) => {
    navigate(path);
    setActiveDropdown(null);
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      console.log("Successfully signed out");
      navigate("/login");
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  // ✅ Mobile tap behavior: go directly to the first submenu item
  const handleMobileDirectNav = (item) => {
    const firstPath =
      item?.submenu && item.submenu.length ? item.submenu[0].path : item.path;
    if (firstPath) handleNavigation(firstPath);
  };

  return (
    <div className={`sidebar ${isOpen ? "open" : "closed"}`}>
      {/* Top Section (desktop; mobile hidden via CSS) */}
      <div className="top_section">
        <button
          className="logo_toggle"
          onClick={toggleSidebar}
          aria-label={isOpen ? "Collapse sidebar" : "Expand sidebar"}
        >
          <h1 className="logo">{isOpen ? "Pishda" : "P"}</h1>
          <FaChevronLeft className={`collapse-icon ${isOpen ? "" : "flip"}`} />
        </button>
      </div>

      {/* Menu Items */}
      <ul>
        {menuItems.map((item) => (
          <li
            key={item.label}
            className={`nav_item ${item.submenu ? "has-dropdown" : ""}`}
            // ✅ Desktop hover only
            onMouseEnter={() =>
              !isMobile && !isOpen && item.submenu && setActiveDropdown(item.label)
            }
            onMouseLeave={() => !isMobile && !isOpen && setActiveDropdown(null)}
          >
            <div
              className="nav-item-content flex flex-row items-center"
              onClick={() => {
                if (isMobile) {
                  // ✅ Mobile: direct navigate, no dropdown
                  handleMobileDirectNav(item);
                  return;
                }

                // Desktop behavior (keep)
                item.submenu ? handleDropdown(item.label) : handleNavigation(item.path);
              }}
            >
              <span className="my-2" style={{ fontSize: 20 }}>
                {item.icon}
              </span>

              {isOpen ? (
                <>
                  <span className="link_text">{item.label}</span>
                  {/* Desktop only caret */}
                  {!isMobile && item.submenu && (
                    <FaChevronDown
                      className={`dropdown_icon ${
                        activeDropdown === item.label ? "open" : ""
                      }`}
                    />
                  )}
                </>
              ) : (
                !isMobile && !item.submenu && <span className="tooltip">{item.label}</span>
              )}
            </div>

            {/* ✅ Desktop submenu only (mobile direct navigation so no submenu UI) */}
            {!isMobile && item.submenu && (
              <ul
                className={`submenu ${
                  (isOpen && activeDropdown === item.label) ||
                  (!isOpen && activeDropdown === item.label)
                    ? "show"
                    : ""
                }`}
              >
                {item.submenu.map((sub) => (
                  <li
                    key={sub.label}
                    onClick={() => handleNavigation(sub.path)}
                    className="submenu_item"
                  >
                    {sub.label}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}

        {/* Logout */}
        <li
          className="nav_item"
          onClick={handleLogout}
          style={{ cursor: "pointer" }}
        >
          <div className="nav-item-content flex flex-row items-center">
            <span className="my-2" style={{ fontSize: 20 }}>
              <FaSignOutAlt />
            </span>
            {isOpen && <span className="link_text">Logout</span>}
          </div>
        </li>
      </ul>

      {/* Profile Section (desktop; mobile hidden via CSS) */}
      <div className="profile_section w-full">
        <div className="profile_content">
          {isOpen && (
            <div className="profile_info">
              <h4 className="profile_name">{userName || "Signed in"}</h4>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Sidebar;