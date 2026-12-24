import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestRoute, RequireAdmin, RequireAuth } from './auth/RouteGuards';
import Login from './pages/Login';
import SignUp from './pages/SignUp';
import ChangePassword from './pages/ChangePassword';
import Dashboard from './pages/Dashboard';
import AddDevice from './pages/AddDevice';
import History from './pages/History';
import Settings from './pages/Settings';
import AdminDevices from './pages/AdminDevices';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
      {/* New users go straight to device setup after signing up */}
      <Route path="/signup" element={<GuestRoute redirectTo="/add-device"><SignUp /></GuestRoute>} />
      <Route path="/change-password" element={<RequireAuth><ChangePassword /></RequireAuth>} />
      <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
      <Route path="/history" element={<RequireAuth><History /></RequireAuth>} />
      <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
      <Route path="/add-device" element={<RequireAuth><AddDevice /></RequireAuth>} />
      <Route
        path="/admin/devices"
        element={<RequireAuth><RequireAdmin><AdminDevices /></RequireAdmin></RequireAuth>}
      />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
