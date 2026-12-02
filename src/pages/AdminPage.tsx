import React, { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AdminDashboard from '../components/AdminDashboard';
import { SquareBackground } from '../components/ui/square-background';
import { checkAdminAccess } from '../services/adminAccessService';
import type { AdminRole } from '../components/admin/adminRegistry';
import '../components/admin/admin-console.css';

interface AdminIdentity {
  userId?: string;
  userType?: string;
  adminId?: string | number;
}

type GateState = 'checking' | 'authenticated' | 'unauthenticated' | 'unavailable';

const AdminPage: React.FC = () => {
  const { t } = useTranslation();
  const [gateState, setGateState] = useState<GateState>('checking');
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [identity, setIdentity] = useState<AdminIdentity | null>(null);
  const [retry, setRetry] = useState(0);
  const [bgMode] = useState<'combined' | 'static' | 'animated'>(() => {
    try {
      const stored = localStorage.getItem('settings_bg_mode');
      return stored === 'static' || stored === 'animated' ? stored : 'combined';
    } catch {
      return 'combined';
    }
  });

  const verify = useCallback(async () => {
    setGateState('checking');
    const result = await checkAdminAccess();
    if (result.status === 'authenticated') {
      setIdentity(result.access.identity);
      setAdminRole(result.access.role);
      setGateState('authenticated');
      return;
    }
    setAdminRole(null);
    setIdentity(null);
    setGateState(result.status);
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      const result = await checkAdminAccess();
      if (!active) return;
      if (result.status === 'authenticated') {
        setIdentity(result.access.identity);
        setAdminRole(result.access.role);
        setGateState('authenticated');
      } else {
        setAdminRole(null);
        setIdentity(null);
        setGateState(result.status);
      }
    };
    void run();
    return () => { active = false; };
  }, [retry]);

  if (gateState === 'unauthenticated') return <Navigate to="/" replace />;

  if (gateState !== 'authenticated' || !adminRole) {
    const unavailable = gateState === 'unavailable';
    return (
      <SquareBackground
        mode={bgMode}
        borderColor="rgba(255,255,255,0.07)"
        className="min-h-screen bg-black px-5 text-white flex items-center justify-center"
      >
        <div className="w-full max-w-md text-center" role={unavailable ? 'alert' : 'status'} aria-live="polite">
          {gateState === 'checking' ? (
            <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-white" />
          ) : (
            <div className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-white/70">!</div>
          )}
          <h1 className="text-lg font-semibold text-white">
            {unavailable
              ? t('admin.console.apiUnavailableTitle', 'Administration temporairement indisponible')
              : t('admin.verifyingRights', 'Vérification des droits…')}
          </h1>
          <p className="mt-2 text-sm leading-6 text-white/65">
            {unavailable
              ? t('admin.console.apiUnavailableDescription', 'La Main API ne répond pas. Vos droits ne sont pas remis en cause ; réessayez dans un instant.')
              : t('admin.verifyingRights', 'Vérification des droits…')}
          </p>
          {unavailable && (
            <button
              type="button"
              onClick={() => setRetry((value) => value + 1)}
              className="mt-5 rounded-lg border border-white/20 bg-white px-4 py-2 text-sm font-semibold text-black transition hover:bg-white/85"
            >
              {t('common.retry', 'Réessayer')}
            </button>
          )}
        </div>
      </SquareBackground>
    );
  }

  return <AdminDashboard role={adminRole} identity={identity} />;
};

export default AdminPage;
