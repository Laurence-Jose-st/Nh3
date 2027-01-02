import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { GuestRoute, RequireAdmin, RequireAuth } from './auth/RouteGuards';
import Landing from './pages/Landing';
import Login from './pages/Login';
import SignUp from './pages/SignUp';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import VerifyEmail from './pages/VerifyEmail';
import ChangePassword from './pages/ChangePassword';
import Profile from './pages/Profile';
import ProfileSetup from './pages/ProfileSetup';
import Dashboard from './pages/Dashboard';
import Privacy from './pages/Privacy';
import AddDevice from './pages/AddDevice';
import History from './pages/History';
import Alerts from './pages/Alerts';
import Devices from './pages/Devices';
import DeviceSettings from './pages/DeviceSettings';
import AdminDevices from './pages/AdminDevices';
import { TourProvider } from './components/TourProvider';

// The old /settings address (an old bookmark, or /settings?device=CODE) leads to the Devices page
function OldSettingsRedirect() {
  const [params] = useSearchParams();
  const code = params.get('device');
  return <Navigate to={code ? `/devices/${encodeURIComponent(code)}/settings` : '/devices'} replace />;
}

export default function App() {
  return (
    <TourProvider>
    <Routes>
      {/* The landing page opens at once; a signed-in user is sent on to the Dashboard when the server has answered */}
      <Route path="/" element={<GuestRoute atOnce><Landing /></GuestRoute>} />
      <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
      {/* New users go straight to device setup after signing up */}
      <Route path="/signup" element={<GuestRoute redirectTo="/add-device"><SignUp /></GuestRoute>} />
      <Route path="/forgot-password" element={<GuestRoute><ForgotPassword /></GuestRoute>} />
      {/* Open to everyone, signed in or not */}
      <Route path="/privacy" element={<Privacy />} />
      {/* The links in emails open these two. They work whether or not the person is signed in here. */}
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/change-password" element={<RequireAuth><ChangePassword /></RequireAuth>} />
      <Route path="/profile" element={<RequireAuth><Profile /></RequireAuth>} />
      <Route path="/profile/setup" element={<RequireAuth><ProfileSetup /></RequireAuth>} />
      <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
      <Route path="/history" element={<RequireAuth><History /></RequireAuth>} />
      <Route path="/alerts" element={<RequireAuth><Alerts /></RequireAuth>} />
      <Route path="/devices" element={<RequireAuth><Devices /></RequireAuth>} />
      <Route path="/devices/:deviceCode/settings" element={<RequireAuth><DeviceSettings /></RequireAuth>} />
      <Route path="/settings" element={<RequireAuth><OldSettingsRedirect /></RequireAuth>} />
      <Route path="/add-device" element={<RequireAuth><AddDevice /></RequireAuth>} />
      <Route
        path="/admin/devices"
        element={<RequireAuth><RequireAdmin><AdminDevices /></RequireAdmin></RequireAuth>}
      />
      {/* An address that does not exist goes to /: signed-in users reach the Dashboard from there, visitors see the landing page */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </TourProvider>
  );
}
