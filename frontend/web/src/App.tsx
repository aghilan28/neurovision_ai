/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopNav } from './components/TopNav';
import { WelcomeSection } from './components/WelcomeSection';
import { KPIGrid } from './components/KPIGrid';
import { AnalyticsGrid } from './components/AnalyticsGrid';
import { LowerRow } from './components/LowerRow';
import { PatientHub } from './components/PatientHub';
import { StudiesHub } from './components/StudiesHub';
import { NewStudyUploadPage } from './components/NewStudyUploadPage';
import { UsersRolesPage } from './components/UsersRolesPage';
import { AuditLogPage } from './components/AuditLogPage';
import { SystemHealthPage } from './components/SystemHealthPage';
import { StudyViewerModal } from './components/StudyViewerModal';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import { SignOutDialog } from './components/SignOutDialog';
import {
  UploadRecordingModal,
  CreateStudyModal,
  DraftReportModal,
} from './components/QuickActionModals';
import {
  KPI_DATA,
  EEG_ACTIVITY_DATA,
  THROUGHPUT_DATA,
  QUICK_ACTIONS,
  RECENT_STUDIES,
  SYSTEM_SERVICES,
  PATIENT_RECORDS,
  STUDIES_HUB_DATA,
} from './data/mockData';
import { NavigationId, StudyRecord, StudyHubItem, PatientRecord } from './types/dashboard';
import {
  AUTH_STORAGE_SYNC_KEY,
  AuthenticatedClinician,
  clearAuthClientStorage,
  fetchAuthSession,
  logoutSession,
} from './lib/auth';
import {
  CheckCircle2,
  ArrowLeft,
  Activity,
  Loader2,
} from 'lucide-react';

type AuthStatus = 'checking' | 'authenticated' | 'unauthenticated';

const NAV_TO_PATH: Record<NavigationId, string> = {
  dashboard: '/dashboard',
  patients: '/patients',
  studies: '/studies',
  'new-study': '/studies/new',
  'work-queue': '/work-queue',
  reports: '/reports',
  'users-roles': '/admin/users',
  'audit-log': '/admin/audit',
  'system-health': '/admin/system',
};

function normalizePath(rawPath: string): string {
  const clean = (rawPath || '/').split('?')[0].replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
}

function isPublicPath(pathname: string): boolean {
  const normalized = normalizePath(pathname);
  return normalized === '/' || normalized === '/login';
}

function resolveNavFromLocation(pathname: string, hash: string): NavigationId {
  const normalized = normalizePath(pathname).toLowerCase();

  if (normalized === '/dashboard') return 'dashboard';
  if (normalized === '/patients' || normalized.startsWith('/patients/')) return 'patients';
  if (normalized === '/studies/new') return 'new-study';
  if (normalized === '/studies' || normalized.startsWith('/studies/')) return 'studies';
  if (normalized === '/admin/users') return 'users-roles';
  if (normalized === '/admin/audit') return 'audit-log';
  if (normalized === '/admin/system') return 'system-health';
  if (normalized === '/work-queue') return 'work-queue';
  if (normalized === '/reports') return 'reports';

  const cleanHash = (hash || '').replace(/^#/, '').toLowerCase();
  if (cleanHash === 'dashboard') return 'dashboard';
  if (cleanHash === 'patients') return 'patients';
  if (cleanHash === 'studies') return 'studies';
  if (cleanHash === 'new-study' || cleanHash === 'studies/new' || cleanHash === '/studies/new') {
    return 'new-study';
  }
  if (cleanHash === 'users-roles' || cleanHash === 'users' || cleanHash === 'roles') {
    return 'users-roles';
  }
  if (cleanHash === 'audit-log' || cleanHash === 'audit') return 'audit-log';
  if (cleanHash === 'system-health' || cleanHash === 'health' || cleanHash === 'system') {
    return 'system-health';
  }
  if (cleanHash === 'work-queue') return 'work-queue';

  return 'dashboard';
}

function getInitialBrowserPath(): string {
  if (typeof window === 'undefined') return '/';
  const pathname = normalizePath(window.location.pathname);
  const hash = window.location.hash;
  // Support legacy hash URLs if opened directly
  if (pathname === '/' && hash && hash.length > 1) {
    const resolved = resolveNavFromLocation(pathname, hash);
    return NAV_TO_PATH[resolved];
  }
  return pathname;
}

export default function App() {
  const [studiesHubList, setStudiesHubList] = useState<StudyHubItem[]>(STUDIES_HUB_DATA);
  const [patientsList, setPatientsList] = useState<PatientRecord[]>(PATIENT_RECORDS);

  const [currentPath, setCurrentPath] = useState<string>(() => getInitialBrowserPath());
  const [authStatus, setAuthStatus] = useState<AuthStatus>('checking');
  const [authUser, setAuthUser] = useState<AuthenticatedClinician | null>(null);

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudy, setSelectedStudy] = useState<StudyRecord | null>(null);

  // Modals state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isCreateStudyOpen, setIsCreateStudyOpen] = useState(false);
  const [isDraftReportOpen, setIsDraftReportOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Sign-out confirmation & request lock state
  const [isSignOutDialogOpen, setIsSignOutDialogOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const logoutInFlightRef = useRef(false);

  const activeNav = useMemo<NavigationId>(
    () => resolveNavFromLocation(currentPath, typeof window !== 'undefined' ? window.location.hash : ''),
    [currentPath]
  );

  // Clear transient protected view/search/modal state cleanly on logout
  const resetTransientProtectedState = useCallback(() => {
    setSelectedStudy(null);
    setSearchQuery('');
    setIsMobileMenuOpen(false);
    setIsUploadOpen(false);
    setIsCreateStudyOpen(false);
    setIsDraftReportOpen(false);
    setIsSignOutDialogOpen(false);
    setSignOutError(null);
  }, []);

  const navigateToPath = useCallback((targetPath: string, replace = false) => {
    const normalized = normalizePath(targetPath);
    if (typeof window !== 'undefined') {
      const prevPath = normalizePath(window.location.pathname);
      if (replace) {
        window.history.replaceState({ path: normalized }, '', normalized);
      } else if (prevPath !== normalized) {
        window.history.pushState({ path: normalized }, '', normalized);
      }
      if (prevPath !== normalized) {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      }
    }
    setCurrentPath(normalized);
  }, []);

  const authStatusRef = useRef<AuthStatus>(authStatus);
  useEffect(() => {
    authStatusRef.current = authStatus;
  }, [authStatus]);

  const enforceUnauthenticatedRoute = useCallback(() => {
    setAuthStatus('unauthenticated');
    setAuthUser(null);
    resetTransientProtectedState();
    clearAuthClientStorage();
    const browserPath =
      typeof window !== 'undefined' ? normalizePath(window.location.pathname) : '/';
    if (!isPublicPath(browserPath) || (typeof window !== 'undefined' && window.location.hash)) {
      navigateToPath('/', true);
    }
  }, [navigateToPath, resetTransientProtectedState]);

  const verifyCurrentSession = useCallback(async () => {
    try {
      const session = await fetchAuthSession();
      if (session.authenticated && session.user) {
        setAuthUser(session.user);
        setAuthStatus('authenticated');
        const browserPath =
          typeof window !== 'undefined' ? normalizePath(window.location.pathname) : '/';
        if (browserPath === '/login') {
          navigateToPath('/dashboard', true);
        }
      } else {
        enforceUnauthenticatedRoute();
      }
    } catch {
      enforceUnauthenticatedRoute();
    }
  }, [enforceUnauthenticatedRoute, navigateToPath]);

  // Initial session check on mount
  useEffect(() => {
    void verifyCurrentSession();
  }, [verifyCurrentSession]);

  // Browser history (Back/Forward), bfcache, and cross-tab logout protection
  useEffect(() => {
    const handlePopState = () => {
      const nextPath = getInitialBrowserPath();
      setCurrentPath(nextPath);
      if (!isPublicPath(nextPath) && authStatusRef.current !== 'authenticated') {
        navigateToPath('/', true);
      }
      void verifyCurrentSession();
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void verifyCurrentSession();
      }
    };

    const handleStorageSync = (event: StorageEvent) => {
      if (event.key === AUTH_STORAGE_SYNC_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue) as { type?: string };
          if (parsed.type === 'logout') {
            enforceUnauthenticatedRoute();
          } else if (parsed.type === 'login') {
            void verifyCurrentSession();
          }
        } catch {
          // Ignore malformed storage sync event
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('storage', handleStorageSync);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, [enforceUnauthenticatedRoute, navigateToPath, verifyCurrentSession]);

  // Enforce route guard immediately whenever currentPath or authStatus changes
  useEffect(() => {
    if (authStatus === 'unauthenticated' && !isPublicPath(currentPath)) {
      navigateToPath('/', true);
    } else if (authStatus === 'authenticated' && currentPath === '/login') {
      navigateToPath('/dashboard', true);
    }
  }, [authStatus, currentPath, navigateToPath]);

  // Prevent browser scroll restoration & always open pages at top
  useEffect(() => {
    if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    if (currentPath === '/' && window.location.hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [currentPath, authStatus]);

  const handleSelectNav = useCallback(
    (nav: NavigationId) => {
      if (authStatus !== 'authenticated') {
        enforceUnauthenticatedRoute();
        return;
      }
      navigateToPath(NAV_TO_PATH[nav]);
    },
    [authStatus, enforceUnauthenticatedRoute, navigateToPath]
  );

  // Show toast notification
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // Sign-out confirmation handlers
  const handleRequestSignOut = useCallback(() => {
    if (logoutInFlightRef.current || isSigningOut) return;
    setSignOutError(null);
    setIsSignOutDialogOpen(true);
  }, [isSigningOut]);

  const handleCancelSignOut = useCallback(() => {
    if (logoutInFlightRef.current || isSigningOut) return;
    setIsSignOutDialogOpen(false);
    setSignOutError(null);
  }, [isSigningOut]);

  const handleConfirmSignOut = useCallback(async () => {
    if (logoutInFlightRef.current || isSigningOut) return;

    logoutInFlightRef.current = true;
    setIsSigningOut(true);
    setSignOutError(null);

    try {
      await logoutSession();
      setIsSignOutDialogOpen(false);
      setAuthUser(null);
      setAuthStatus('unauthenticated');
      resetTransientProtectedState();
      navigateToPath('/', true);
    } catch (err) {
      setSignOutError(
        err instanceof Error
          ? err.message
          : 'Unable to terminate your session cleanly. Please try again.'
      );
    } finally {
      logoutInFlightRef.current = false;
      setIsSigningOut(false);
    }
  }, [isSigningOut, navigateToPath, resetTransientProtectedState]);

  // Filter studies based on global search query
  const filteredStudies = useMemo(() => {
    if (!searchQuery.trim()) return RECENT_STUDIES;
    const q = searchQuery.toLowerCase();
    return RECENT_STUDIES.filter(
      (s) =>
        s.id.toLowerCase().includes(q) ||
        s.patientName.toLowerCase().includes(q) ||
        s.status.toLowerCase().includes(q) ||
        s.aiFindings.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const handleTriggerQuickAction = (actionId: string) => {
    switch (actionId) {
      case 'create-study':
      case 'add-patient':
        setIsCreateStudyOpen(true);
        break;
      case 'upload-recording':
        setIsUploadOpen(true);
        break;
      case 'draft-report':
        setIsDraftReportOpen(true);
        break;
      default:
        setIsCreateStudyOpen(true);
    }
  };

  const handleOpenStudyById = (studyId: string) => {
    const found = RECENT_STUDIES.find((s) => s.id === studyId);
    if (found) {
      setSelectedStudy(found);
      return;
    }
    const foundHub = STUDIES_HUB_DATA.find((s) => s.id === studyId);
    if (foundHub) {
      setSelectedStudy({
        id: foundHub.id,
        patientName: foundHub.patientName,
        patientGender: foundHub.patientGender === 'Male' ? 'M' : 'F',
        patientAge: foundHub.patientAge,
        studyDate: foundHub.studyDate,
        status:
          foundHub.status === 'Active'
            ? 'Analysis'
            : foundHub.status === 'Pending Review'
            ? 'Pending Review'
            : 'Completed',
        aiFindings:
          foundHub.status === 'Active'
            ? '—'
            : foundHub.status === 'Pending Review'
            ? 'Suspected Seizure'
            : 'No Epileptiform Activity',
        duration: foundHub.duration,
        channels: 21,
        technician: 'Sarah Jenkins, REEG-T',
        indication: foundHub.indication,
        samplingRate: foundHub.samplingRate,
      });
    }
  };

  const handleSignOffStudy = (studyId: string) => {
    const signerName = authUser?.name || 'Attending Neurologist';
    showToast(`Study ${studyId} signed off successfully by ${signerName}.`);
  };

  // ── Route Resolution: Public Landing Page ('/') ───────────────────────────
  if (currentPath === '/') {
    return (
      <LandingPage
        onNavigateLogin={() => {
          if (authStatus === 'authenticated' && authUser) {
            navigateToPath('/dashboard');
          } else {
            navigateToPath('/login');
          }
        }}
      />
    );
  }

  // ── Route Resolution: Public Login Page ('/login') ────────────────────────
  if (currentPath === '/login') {
    if (authStatus === 'checking') {
      return (
        <div className="min-h-screen bg-[#EEF5FD] flex items-center justify-center p-6 text-[#10234B]">
          <div className="flex items-center gap-3 text-[14px] font-medium text-[#536A8A]">
            <Loader2 className="w-5 h-5 animate-spin text-[#2469C9]" />
            <span>Verifying session...</span>
          </div>
        </div>
      );
    }

    return (
      <LoginPage
        onSuccess={(user) => {
          setAuthUser(user);
          setAuthStatus('authenticated');
          navigateToPath('/dashboard', true);
        }}
        onBackToHome={() => navigateToPath('/')}
      />
    );
  }

  // ── Protected Route Gate: NEVER render clinical UI unless authenticated ───
  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen bg-[#EEF5FD] flex items-center justify-center p-6 text-[#10234B]">
        <div className="bg-white rounded-[16px] border border-[#D8E4F2] px-6 py-4 shadow-xs flex items-center gap-3 text-[14px] font-medium text-[#536A8A]">
          <Loader2 className="w-5 h-5 animate-spin text-[#2469C9]" />
          <span>Verifying clinical session...</span>
        </div>
      </div>
    );
  }

  if (authStatus !== 'authenticated' || !authUser) {
    return (
      <LandingPage
        onNavigateLogin={() => navigateToPath('/login')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#EEF5FD] flex flex-col antialiased text-[#10234B]">
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#10234B] text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-[13px] border border-white/10 animate-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="w-4 h-4 text-[#39C8DD] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Two-Region Application Shell */}
      <div className="flex flex-1 w-full relative">
        {/* Region 1: Fixed Left Sidebar (264px) */}
        <Sidebar
          activeNav={activeNav}
          onSelectNav={handleSelectNav}
          userRoles={authUser.roles ?? (authUser.role ? [authUser.role] : [])}
          isOpenMobile={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />

        {/* Region 2: Main Application Workspace (Starting immediately after 264px sidebar) */}
        <div className="flex-1 md:ml-[264px] flex flex-col min-w-0 bg-[#EEF5FD]">
          {/* Top Navigation Bar (76px height) */}
          <TopNav
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onToggleMobileMenu={() => setIsMobileMenuOpen(true)}
            onOpenStudyById={handleOpenStudyById}
            authUser={authUser}
            onRequestSignOut={handleRequestSignOut}
            isSigningOut={isSigningOut}
          />

          {/* Main Content Area */}
          <main className={activeNav === 'dashboard' ? 'flex-1 pb-10' : 'flex-1'}>
            {activeNav === 'dashboard' ? (
              <div className="space-y-4 w-full max-w-[1261px] mx-auto">
                {/* Search query active banner */}
                {searchQuery && (
                  <div className="mx-4 sm:mx-6 lg:mx-8 mt-3 px-4 py-2 bg-[#EAF2FB] border border-[#D8E4F2] rounded-xl flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <span>
                      Filtering results matching: <strong className="text-[#2469C9]">"{searchQuery}"</strong> ({filteredStudies.length} found)
                    </span>
                    <button
                      onClick={() => setSearchQuery('')}
                      className="text-[#2469C9] font-medium hover:underline text-[12px] whitespace-nowrap"
                    >
                      Clear search
                    </button>
                  </div>
                )}

                {/* Section 1: Welcome Banner (Dr. Mehta greeting + Date selector + Brain/EEG artwork) */}
                <WelcomeSection />

                {/* Section 2: Four KPI Cards */}
                <KPIGrid
                  metrics={KPI_DATA}
                  onSelectMetric={(id) => {
                    showToast(`Filtered by ${id.replace('-', ' ')}`);
                  }}
                />

                {/* Section 3: Analytics Row (Asymmetric 3-column Grid) */}
                <AnalyticsGrid
                  eegCategories={EEG_ACTIVITY_DATA}
                  throughputData={THROUGHPUT_DATA}
                  quickActions={QUICK_ACTIONS}
                  onTriggerQuickAction={handleTriggerQuickAction}
                  onFilterRangeChange={(range) => {
                    showToast(`Updated analytics view for: ${range}`);
                  }}
                />

                {/* Section 4: Lower Row (Recent Studies Table + System Status Card) */}
                <LowerRow
                  studies={filteredStudies}
                  systemServices={SYSTEM_SERVICES}
                  onOpenStudy={(study) => setSelectedStudy(study)}
                  onViewAllStudies={() => handleSelectNav('studies')}
                />
              </div>
            ) : activeNav === 'patients' ? (
              /* Dedicated Pixel-Accurate Patient Hub View */
              <PatientHub
                patients={patientsList}
                onRegisterPatient={() => setIsCreateStudyOpen(true)}
                onCreateStudy={(patientId) => {
                  setIsCreateStudyOpen(true);
                  showToast(`Initiating new EEG study workflow for patient ${patientId}`);
                }}
                onViewProfile={(patientId) => {
                  showToast(`Opening comprehensive electronic profile for ${patientId}`);
                }}
              />
            ) : activeNav === 'studies' ? (
              /* Dedicated Pixel-Accurate Studies Hub Workspace */
              <StudiesHub
                studies={studiesHubList}
                onCreateStudy={() => handleSelectNav('new-study')}
                onOpenStudy={handleOpenStudyById}
                onFilterRangeChange={(filter) => {
                  showToast(`Filtered studies by category: ${filter}`);
                }}
              />
            ) : activeNav === 'new-study' ? (
              /* Dedicated Pixel-Accurate New Study & Upload Page */
              <NewStudyUploadPage
                patients={patientsList}
                onCancel={() => handleSelectNav('studies')}
                onStudyCreated={(newStudy) => {
                  setStudiesHubList((prev) => [newStudy, ...prev]);
                  showToast(`Study ${newStudy.id} created and real analysis loaded.`);
                  handleSelectNav('studies');
                }}
                onPatientCreated={(newPatient) => {
                  setPatientsList((prev) => [newPatient, ...prev]);
                  showToast(`Patient ${newPatient.name} registered.`);
                }}
                showToast={showToast}
              />
            ) : activeNav === 'users-roles' || activeNav === 'audit-log' || activeNav === 'system-health' ? (
              !(authUser.roles ?? [authUser.role]).some((r) => r.toLowerCase() === 'admin') ? (
                <div className="px-6 py-12 max-w-xl mx-auto text-center space-y-4">
                  <h2 className="text-[20px] font-bold text-[#10234B]">Administrator Access Required</h2>
                  <p className="text-[14px] text-[#536A8A]">
                    You do not have permission to view this administration section.
                  </p>
                  <button
                    onClick={() => handleSelectNav('dashboard')}
                    className="px-4 py-2 rounded-xl bg-[#2469C9] text-white text-[13.5px] font-semibold cursor-pointer"
                  >
                    Return to Dashboard
                  </button>
                </div>
              ) : activeNav === 'users-roles' ? (
                <UsersRolesPage
                  onNavigate={handleSelectNav}
                  showToast={showToast}
                />
              ) : activeNav === 'audit-log' ? (
                <AuditLogPage
                  onNavigate={handleSelectNav}
                  showToast={showToast}
                />
              ) : (
                <SystemHealthPage
                  onNavigate={handleSelectNav}
                  showToast={showToast}
                />
              )
            ) : (
              /* Contextual View for other Navigation Items */
              <div className="px-4 sm:px-6 lg:px-8 py-6 max-w-5xl mx-auto space-y-6 animate-in fade-in duration-150">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => handleSelectNav('dashboard')}
                      className="p-2 rounded-xl bg-white border border-[#D8E4F2] text-[#536A8A] hover:text-[#10234B] hover:bg-[#F2F7FD] transition-colors"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div>
                      <h2 className="text-[24px] font-bold text-[#10234B] capitalize">
                        {activeNav.replace('-', ' ')}
                      </h2>
                      <p className="text-[13px] text-[#536A8A]">
                        Clinical Workspace Management · NeuroVision Copilot
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => handleSelectNav('dashboard')}
                    className="px-4 py-2 bg-[#2469C9] text-white text-[13px] font-semibold rounded-xl hover:bg-[#1853A3] transition-colors"
                  >
                    Return to Dashboard
                  </button>
                </div>

                {/* Content card for secondary views */}
                <div className="bg-white rounded-2xl border border-[#D8E4F2] p-6 shadow-[0_3px_12px_rgba(30,70,120,0.06)]">
                  {activeNav === 'work-queue' && (
                    <div className="space-y-4">
                      <h3 className="text-[16px] font-bold text-[#10234B]">
                        Active Physician Work Queue (6 Studies Pending Action)
                      </h3>
                      <div className="space-y-3">
                        {RECENT_STUDIES.map((s, idx) => (
                          <div
                            key={s.id}
                            className="p-4 rounded-xl border border-[#D8E4F2] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#2469C9]/40 transition-colors"
                          >
                            <div className="flex items-start gap-3">
                              <span className="w-6 h-6 rounded-full bg-[#EAF2FB] text-[#2469C9] font-bold text-[12px] flex items-center justify-center shrink-0 mt-0.5">
                                {idx + 1}
                              </span>
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-[#10234B] text-[14px]">{s.id}</span>
                                  <span className="font-medium text-[#536A8A]">· {s.patientName}</span>
                                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FFF3E5] text-[#D97706]">
                                    STAT Review
                                  </span>
                                </div>
                                <p className="text-[12px] text-[#536A8A] mt-0.5">{s.indication}</p>
                              </div>
                            </div>
                            <button
                              onClick={() => setSelectedStudy(s)}
                              className="px-4 py-2 bg-[#2469C9] text-white text-[12px] font-semibold rounded-xl hover:bg-[#1853A3] shrink-0"
                            >
                              Open Diagnostic Review
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeNav !== 'work-queue' && (
                    <div className="py-12 text-center space-y-3">
                      <div className="w-12 h-12 rounded-full bg-[#EAF2FB] text-[#2469C9] mx-auto flex items-center justify-center">
                        <Activity className="w-6 h-6" />
                      </div>
                      <h4 className="text-[17px] font-bold text-[#10234B] capitalize">
                        {activeNav.replace('-', ' ')} Console
                      </h4>
                      <p className="text-[13px] text-[#536A8A] max-w-md mx-auto">
                        All modules, audit logs, and access credentials in NeuroVision are fully operational under HIPAA and ACNS clinical governance standards.
                      </p>
                      <button
                        onClick={() => handleSelectNav('dashboard')}
                        className="px-4 py-2 bg-[#2469C9] text-white text-[13px] font-medium rounded-xl hover:bg-[#1853A3]"
                      >
                        Back to Overview Dashboard
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Sign Out Confirmation Dialog */}
      <SignOutDialog
        isOpen={isSignOutDialogOpen}
        isSigningOut={isSigningOut}
        errorMessage={signOutError}
        onCancel={handleCancelSignOut}
        onConfirm={handleConfirmSignOut}
      />

      {/* Interactive Modals */}
      <StudyViewerModal
        study={selectedStudy}
        onClose={() => setSelectedStudy(null)}
        onSignOff={handleSignOffStudy}
      />

      <UploadRecordingModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onSuccess={showToast}
      />

      <CreateStudyModal
        isOpen={isCreateStudyOpen}
        onClose={() => setIsCreateStudyOpen(false)}
        onSuccess={showToast}
      />

      <DraftReportModal
        isOpen={isDraftReportOpen}
        onClose={() => setIsDraftReportOpen(false)}
        onSuccess={showToast}
      />
    </div>
  );
}
