
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AdminReservations from './pages/AdminReservations';
import AdminComponents from './pages/AdminComponents';
import Sidebar from './components/Sidebar';

import Dashboard from './pages/Dashboard';
import Kits from './pages/Kits';
import Reservations from './pages/Reservations';
import WaitingList from './pages/WaitingList';
import AdminInventory from './pages/AdminInventory';
import AdminKits from './pages/AdminKits';
import Login from './pages/Login';

import './App.css';

function ProtectedLayout() {
  const token = localStorage.getItem('campusshare_token');
  const role = localStorage.getItem('campusshare_role');

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  if (!['student', 'admin'].includes(role)) {
    localStorage.removeItem('campusshare_token');
    localStorage.removeItem('campusshare_role');
    localStorage.removeItem('campusshare_name');

    return <Navigate to="/login" replace />;
  }

  return (
    <div className="app">
      <Sidebar />

      <main className="main-content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/kits" element={<Kits />} />
          <Route path="/reservations" element={<Reservations />} />
          <Route path="/waiting-list" element={<WaitingList />} />

          <Route
            path="/admin/inventory"
            element={
              role === 'admin'
                ? <AdminInventory />
                : <Navigate to="/" replace />
            }
          />

          <Route
            path="/admin/kits"
            element={
              role === 'admin'
                ? <AdminKits />
                : <Navigate to="/" replace />
            }
          />

          <Route
            path="/admin/components"
            element={
              role === 'admin'
                ? <AdminComponents />
                : <Navigate to="/" replace />
            }
          />

          <Route
            path="/admin/reservations"
            element={
              role === 'admin'
                ? <AdminReservations />
                : <Navigate to="/" replace />
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/*" element={<ProtectedLayout />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
