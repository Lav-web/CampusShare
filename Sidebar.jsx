
import { NavLink, useNavigate } from 'react-router-dom';

function Sidebar() {
  const navigate = useNavigate();

  const role = localStorage.getItem('campusshare_role');
  const name = localStorage.getItem('campusshare_name');

  function handleLogout() {
    localStorage.removeItem('campusshare_token');
    localStorage.removeItem('campusshare_role');
    localStorage.removeItem('campusshare_name');

    navigate('/login', { replace: true });
  }

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon">C</div>
        <div>
          <h2>CampusShare</h2>
          <p>Project Kit Management</p>
        </div>
      </div>

      <p className="menu-label">WORKSPACE</p>

      <nav className="navigation">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `nav-link ${isActive ? 'active' : ''}`
          }
        >
          <span>▦</span> Dashboard
        </NavLink>

        <NavLink
          to="/kits"
          className={({ isActive }) =>
            `nav-link ${isActive ? 'active' : ''}`
          }
        >
          <span>▣</span> Project Kits
        </NavLink>

        <NavLink
          to="/reservations"
          className={({ isActive }) =>
            `nav-link ${isActive ? 'active' : ''}`
          }
        >
          <span>◷</span> My Reservations
        </NavLink>

        <NavLink
          to="/waiting-list"
          className={({ isActive }) =>
            `nav-link ${isActive ? 'active' : ''}`
          }
        >
          <span>☷</span> My Waiting List
        </NavLink>

        {role === 'admin' && (
          <>
            <p className="menu-label">ADMINISTRATION</p>

            <NavLink
              to="/admin/inventory"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <span>▤</span> Inventory Management
            </NavLink>

            <NavLink
              to="/admin/kits"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <span>▣</span> Kit Management
            </NavLink>

            <NavLink
              to="/admin/components"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <span>⚙</span> Component Management
            </NavLink>

            <NavLink
              to="/admin/reservations"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <span>📋</span> Reservation Management
            </NavLink>
          </>
        )}
      </nav>

      <div className="sidebar-bottom">
        <div className="help-card">
          <span className="help-icon">✦</span>
          <h3>Need help?</h3>
          <p>Manage your project equipment in one place.</p>
        </div>

        <div className="profile">
          <div className="avatar">
            {name ? name.charAt(0).toUpperCase() : 'U'}
          </div>

          <div>
            <strong>{name || 'CampusShare User'}</strong>
            <p>
              {role === 'admin' ? 'Admin Workspace' : 'Student Workspace'}
            </p>
          </div>
        </div>

        <button
          type="button"
          className="logout-button"
          onClick={handleLogout}
        >
          <span>↪</span> Log out
        </button>
      </div>
    </aside>
  );
}

export default Sidebar;
