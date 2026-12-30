import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import ProfileForm from '../components/ProfileForm';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

// The one-time step after the first sign-in with a verified email. Saving or skipping both finish it.
export default function ProfileSetup() {
  usePageTitle('Set up your profile');
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Back to the page the person was heading to, or the Dashboard
  const from = location.state && location.state.from && location.state.from.pathname;
  const next = from && from !== '/profile/setup' ? from : '/dashboard';
  const finish = () => navigate(next, { replace: true });

  // Already done (or an unverified email, which waits): nothing to set up here
  if (user.profileDone || !user.emailVerified) return <Navigate to={next} replace />;

  return (
    <AuthLayout
      homeTo="/dashboard"
      title="Set up your profile"
      subtitle="Choose a picture and add a name. It takes a minute, and you can change it any time."
      largeTitle
    >
      <ProfileForm submitLabel="Save and continue" onSaved={finish} onSkip={finish} />
    </AuthLayout>
  );
}
