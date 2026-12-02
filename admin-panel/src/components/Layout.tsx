import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  FileText,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function Layout() {
  const { user, logout } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="top-bar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-label={mobileNavOpen ? "Cerrar menú" : "Abrir menú"}
            >
              {mobileNavOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <NavLink to="/" className="brand-mark">
              <span className="brand-dot" aria-hidden="true" />
              <span>R0D404</span>
              <span className="brand-separator">·</span>
              <span className="brand-sub">CMS</span>
            </NavLink>
          </div>

          <nav
            className={`main-nav ${mobileNavOpen ? "main-nav-open" : ""}`}
            aria-label="Navegación principal"
          >
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `nav-link ${isActive ? "nav-link-active" : ""}`
              }
              onClick={() => setMobileNavOpen(false)}
            >
              <LayoutDashboard size={17} aria-hidden="true" />
              <span>Dashboard</span>
            </NavLink>
            <NavLink
              to="/documents"
              className={({ isActive }) =>
                `nav-link ${isActive ? "nav-link-active" : ""}`
              }
              onClick={() => setMobileNavOpen(false)}
            >
              <FileText size={17} aria-hidden="true" />
              <span>Entradas</span>
            </NavLink>
            <NavLink
              to="/templates"
              className={({ isActive }) =>
                `nav-link ${isActive ? "nav-link-active" : ""}`
              }
              onClick={() => setMobileNavOpen(false)}
            >
              <Layers size={17} aria-hidden="true" />
              <span>Plantillas</span>
            </NavLink>
          </nav>

          <div className="top-bar-right">
            <NavLink
              to="/documents/new"
              className="btn btn-primary btn-sm top-new-btn"
            >
              <Plus size={16} aria-hidden="true" />
              <span>Nueva entrada</span>
            </NavLink>
            <div className="user-pill" title={`Rol: ${user?.role || "admin"}`}>
              <span className="user-avatar" aria-hidden="true">
                {(user?.username || "A").slice(0, 1).toUpperCase()}
              </span>
              <span className="user-name">{user?.username || "admin"}</span>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={logout}
              aria-label="Cerrar sesión"
            >
              <LogOut size={16} aria-hidden="true" />
              <span className="hide-sm">Cerrar sesión</span>
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
