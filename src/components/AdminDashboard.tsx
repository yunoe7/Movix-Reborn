import React, { lazy, Suspense, useCallback, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
const AdminComments = lazy(() => import('./AdminComments'));
const AdminHelpFeedback = lazy(() => import('./AdminHelpFeedback'));
const AdminHeroPromos = lazy(() => import('./AdminHeroPromos'));
const AdminTeamSelection = lazy(() => import('./AdminTeamSelection'));
const AdminMonetizationSettings = lazy(() => import('./AdminMonetizationSettings'));
const AdminLinkSubmissions = lazy(() => import('./Greenlight/AdminLinkSubmissions'));
const AdminWishboard = lazy(() => import('./Greenlight/AdminWishboard'));
const AdminOAuthApps = lazy(() => import('./AdminOAuthApps'));
const AdminReleaseNotes = lazy(() => import('./AdminReleaseNotes'));
const AdminWhatsNew = lazy(() => import('./AdminWhatsNew'));
const AdminReferralSettings = lazy(() => import('./AdminReferralSettings'));
const AdminReports = lazy(() => import('./AdminReports'));
const AdminSharedLists = lazy(() => import('./AdminSharedLists'));
const AdminTeam = lazy(() => import('./AdminTeam'));
const AdminVipDonationSettings = lazy(() => import('./AdminVipDonationSettings'));
const StreamingLinksManager = lazy(() => import('./StreamingLinksManager'));
const VipInvoicesManager = lazy(() => import('./VipInvoicesManager'));
const VipKeysManager = lazy(() => import('./VipKeysManager'));
const AdminDecor = lazy(() => import('./adminDecor/AdminDecor'));
const AdminDiagnostics = lazy(() => import('./admin/AdminDiagnostics'));
const AdminSagasMaintenance = lazy(() => import('./admin/AdminSagasMaintenance'));
import { AdminConfirmProvider } from './admin/AdminConfirmProvider';
const AdminDashboardHome = lazy(() => import('./admin/AdminDashboardHome'));
import AdminShell from './admin/AdminShell';
import {
  getAdminSections,
  getVisibleSections,
  type AdminRole,
  type AdminSectionId,
} from './admin/adminRegistry';
import { AdminStateBlock } from './admin/AdminUi';

interface AdminDashboardProps {
  role: AdminRole;
  identity?: { userId?: string; userType?: string; adminId?: string | number } | null;
}

const AdminDashboard: React.FC<AdminDashboardProps> = ({ role, identity = null }) => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const sections = useMemo(() => getAdminSections(t), [t]);
  const visibleSections = useMemo(() => getVisibleSections(sections, role), [sections, role]);

  const requestedSection = searchParams.get('section') as AdminSectionId | null;
  const activeSection: AdminSectionId = requestedSection
    && visibleSections.some((section) => section.id === requestedSection)
    ? requestedSection
    : 'overview';

  const navigate = useCallback((id: AdminSectionId) => {
    setSearchParams(id === 'overview' ? {} : { section: id }, { replace: false });
  }, [setSearchParams]);

  useEffect(() => {
    if (requestedSection && activeSection !== requestedSection) {
      setSearchParams({}, { replace: true });
    }
  }, [activeSection, requestedSection, setSearchParams]);

  const content = useMemo(() => {
    switch (activeSection) {
      case 'overview':
        return <AdminDashboardHome role={role} visibleSections={visibleSections} onNavigate={navigate} />;
      case 'links':
        return <StreamingLinksManager />;
      case 'wishboard':
        return <AdminWishboard />;
      case 'link-submissions':
        return <AdminLinkSubmissions />;
      case 'comments':
        return <AdminComments />;
      case 'reports':
        return <AdminReports />;
      case 'shared-lists':
        return <AdminSharedLists />;
      case 'vip-keys':
        return <VipKeysManager />;
      case 'vip-invoices':
        return <VipInvoicesManager />;
      case 'vip-donation-settings':
        return <AdminVipDonationSettings />;
      case 'monetization':
        return <AdminMonetizationSettings />;
      case 'hero-promos':
        return <AdminHeroPromos />;
      case 'team-selection':
        return <AdminTeamSelection />;
      case 'referral':
        return <AdminReferralSettings />;
      case 'oauth-apps':
        return <AdminOAuthApps />;
      case 'team':
        return <AdminTeam />;
      case 'help-feedback':
        return <AdminHelpFeedback />;
      case 'release-notes':
        return <AdminReleaseNotes />;
      case 'whats-new':
        return <AdminWhatsNew />;
      case 'decor':
        return <AdminDecor />;
      case 'diagnostics':
        return <AdminDiagnostics role={role} />;
      case 'sagas-maintenance':
        return <AdminSagasMaintenance />;
      default:
        return (
          <AdminStateBlock
            tone="error"
            title={t('admin.console.forbiddenSection', 'Section indisponible')}
            description={t('admin.console.forbiddenSectionDesc', 'Votre rôle ne permet pas d’ouvrir cette section.')}
          />
        );
    }
  }, [activeSection, navigate, role, t, visibleSections]);

  return (
    <AdminConfirmProvider>
      <AdminShell
        role={role}
        identity={identity}
        sections={visibleSections}
        activeSection={activeSection}
        onNavigate={navigate}
      >
        <div key={activeSection} className="admin-section-content" aria-live="polite">
          <Suspense fallback={<div className="admin-state admin-state--info" role="status" aria-busy="true"><p className="admin-state-title">{t('admin.loadingSection', 'Chargement de la section…')}</p></div>}>
            {content}
          </Suspense>
        </div>
      </AdminShell>
    </AdminConfirmProvider>
  );
};

export default AdminDashboard;
