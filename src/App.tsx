import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, X } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppLayout } from './components/Layout';
import { AuthPages } from './components/AuthPages';
import {
  AdminDashboard,
  EmployeeDashboard,
  PeerDashboard,
  StudentDashboard,
  SuperiorDashboard,
} from './components/RoleDashboards';
import { DepartmentManagementPage, EmployeeManagementPage } from './components/AdminOrgPages';
import {
  EvaluationCriteriaManagementPage,
  EvaluationFormBuilderPage,
  EvaluationPeriodManagementPage,
  EvaluatorAssignmentPage,
} from './components/AdminEvalConfigPages';
import { EvaluationWorkspacePage } from './components/EvaluationWorkspaces';
import { AnalyticsReportsPage, EvaluationResultsPage } from './components/ResultsAndAnalyticsPages';
import {
  AuditLogsPage,
  NotificationsPage,
  SystemSettingsPage,
  UserProfilePage,
} from './components/GovernancePages';
import {
  fetchAllUsersAdmin,
  fetchAssignmentsForRole,
  fetchAuditLogsAdmin,
  fetchCriteria,
  fetchDepartments,
  fetchDirectory,
  fetchEvaluationPeriods,
  fetchEvaluationsForUser,
  fetchForms,
  fetchNotifications,
  fetchResultsForRole,
} from './lib/epesService';
import {
  AppNotification,
  AuditLog,
  Department,
  EvaluationCriterion,
  EvaluationForm,
  EvaluationPeriod,
  EvaluationResult,
  EvaluationSubmission,
  EvaluatorAssignment,
  UserDirectoryEntry,
  UserProfile,
} from './types/epes';

function GlobalToasts() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`flex items-start gap-3 p-3.5 bg-white border shadow-sm text-sm ${
            toast.type === 'error'
              ? 'border-red-300 text-red-900'
              : toast.type === 'success'
                ? 'border-emerald-300 text-slate-900'
                : 'border-slate-300 text-slate-900'
          }`}
        >
          {toast.type === 'error' ? (
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 text-xs leading-relaxed">{toast.text}</span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            className="text-slate-400 hover:text-slate-700"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

function EpesRouter() {
  const {
    firebaseUser,
    profile,
    authReady,
    profileLoading,
    activeRoleView,
    currentPage,
    navigate,
    t,
    pushToast,
  } = useApp();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [directory, setDirectory] = useState<UserDirectoryEntry[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [periods, setPeriods] = useState<EvaluationPeriod[]>([]);
  const [criteria, setCriteria] = useState<EvaluationCriterion[]>([]);
  const [forms, setForms] = useState<EvaluationForm[]>([]);
  const [assignments, setAssignments] = useState<EvaluatorAssignment[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationSubmission[]>([]);
  const [results, setResults] = useState<EvaluationResult[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [preselectedAssignmentId, setPreselectedAssignmentId] = useState<string | undefined>();

  const loadWorkspaceData = useCallback(async () => {
    if (!authReady || !firebaseUser || !profile) return;
    const isAdmin = profile.role === 'admin';
    const isAdminView = isAdmin && activeRoleView === 'admin';
    setDataLoading(true);
    try {
      const settled = await Promise.allSettled([
        fetchDirectory(isAdmin),
        fetchDepartments(isAdmin),
        fetchEvaluationPeriods(isAdmin),
        fetchCriteria(isAdmin),
        fetchForms(isAdmin),
        fetchAssignmentsForRole(profile, isAdmin),
        fetchEvaluationsForUser(profile, isAdmin),
        fetchResultsForRole(profile, activeRoleView),
        fetchNotifications(profile, isAdminView),
        isAdmin ? fetchAllUsersAdmin() : Promise.resolve([] as UserProfile[]),
        isAdmin ? fetchAuditLogsAdmin() : Promise.resolve([] as AuditLog[]),
      ]);

      const unwrap = <T,>(idx: number, fallback: T): T => {
        const res = settled[idx];
        if (res.status === 'fulfilled') return res.value as T;
        console.warn(`Workspace fetch #${idx} failed:`, res.reason);
        return fallback;
      };

      setDirectory(unwrap(0, [] as UserDirectoryEntry[]));
      setDepartments(unwrap(1, [] as Department[]));
      setPeriods(unwrap(2, [] as EvaluationPeriod[]));
      setCriteria(unwrap(3, [] as EvaluationCriterion[]));
      setForms(unwrap(4, [] as EvaluationForm[]));
      setAssignments(unwrap(5, [] as EvaluatorAssignment[]));
      setEvaluations(unwrap(6, [] as EvaluationSubmission[]));
      setResults(unwrap(7, [] as EvaluationResult[]));
      setNotifications(unwrap(8, [] as AppNotification[]));
      setUsers(unwrap(9, [] as UserProfile[]));
      setAuditLogs(unwrap(10, [] as AuditLog[]));

      const failedCount = settled.filter((r) => r.status === 'rejected').length;
      if (failedCount > 0) {
        pushToast('info', 'Some workspace sections could not load yet. Refresh if needed.');
      }
    } finally {
      setDataLoading(false);
    }
  }, [authReady, firebaseUser, profile, activeRoleView, pushToast]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  if (!authReady || (firebaseUser && firebaseUser.emailVerified && profileLoading && !profile)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#0b1f3a] border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="text-xs text-slate-600">{t('loading')}</div>
        </div>
        <GlobalToasts />
      </div>
    );
  }

  if (!firebaseUser || !profile || currentPage === 'login' || currentPage === 'forgot-password') {
    return (
      <>
        <AuthPages />
        <GlobalToasts />
      </>
    );
  }

  const unreadCount = notifications.filter(
    (n) => !n.isRead && n.recipientId === profile.uid
  ).length;

  const openEvaluation = (
    type: 'self' | 'peer' | 'superior' | 'student',
    assignmentId?: string
  ) => {
    setPreselectedAssignmentId(assignmentId);
    if (type === 'self') navigate('self-evaluation');
    else if (type === 'peer') navigate('peer-evaluation');
    else if (type === 'student') navigate('student-evaluation');
    else navigate('superior-assessment');
  };

  const isAdmin = profile.role === 'admin';
  const isStudent = profile.role === 'student';

  const renderPage = () => {
    if (dataLoading && directory.length === 0 && periods.length === 0) {
      return (
        <div className="space-y-4">
          <div className="h-12 bg-slate-200/70 animate-pulse rounded" />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 bg-slate-200/70 animate-pulse rounded" />
            ))}
          </div>
          <div className="h-64 bg-slate-200/70 animate-pulse rounded" />
        </div>
      );
    }

    // Strict RBAC guard: Student role can ONLY access student evaluation workspace, dashboard, notifications, and profile
    if (
      isStudent &&
      currentPage !== 'student-dashboard' &&
      currentPage !== 'student-evaluation' &&
      currentPage !== 'notifications' &&
      currentPage !== 'profile'
    ) {
      return (
        <StudentDashboard
          directory={directory}
          departments={departments}
          periods={periods}
          assignments={assignments}
          results={results}
          onRefreshAll={loadWorkspaceData}
          onOpenEvaluation={openEvaluation}
        />
      );
    }

    switch (currentPage) {
      case 'admin-dashboard':
        return isAdmin ? (
          <AdminDashboard
            directory={directory}
            departments={departments}
            periods={periods}
            assignments={assignments}
            results={results}
            onRefreshAll={loadWorkspaceData}
            onOpenEvaluation={openEvaluation}
          />
        ) : (
          <EmployeeDashboard
            directory={directory}
            departments={departments}
            periods={periods}
            assignments={assignments}
            results={results}
            onRefreshAll={loadWorkspaceData}
            onOpenEvaluation={openEvaluation}
          />
        );
      case 'employee-dashboard':
        return (
          <EmployeeDashboard
            directory={directory}
            departments={departments}
            periods={periods}
            assignments={assignments}
            results={results}
            onRefreshAll={loadWorkspaceData}
            onOpenEvaluation={openEvaluation}
          />
        );
      case 'peer-dashboard':
        return (
          <PeerDashboard
            directory={directory}
            departments={departments}
            periods={periods}
            assignments={assignments}
            results={results}
            onRefreshAll={loadWorkspaceData}
            onOpenEvaluation={openEvaluation}
          />
        );
      case 'superior-dashboard':
        return (
          <SuperiorDashboard
            directory={directory}
            departments={departments}
            periods={periods}
            assignments={assignments}
            results={results}
            onRefreshAll={loadWorkspaceData}
            onOpenEvaluation={openEvaluation}
          />
        );
      case 'student-dashboard':
        return isStudent || isAdmin ? (
          <StudentDashboard
            directory={directory}
            departments={departments}
            periods={periods}
            assignments={assignments}
            results={results}
            onRefreshAll={loadWorkspaceData}
            onOpenEvaluation={openEvaluation}
          />
        ) : null;
      case 'employees':
        return isAdmin ? (
          <EmployeeManagementPage
            users={users}
            departments={departments}
            onRefresh={loadWorkspaceData}
          />
        ) : null;
      case 'departments':
        return isAdmin ? (
          <DepartmentManagementPage
            departments={departments}
            users={users}
            onRefresh={loadWorkspaceData}
          />
        ) : null;
      case 'periods':
        return isAdmin ? (
          <EvaluationPeriodManagementPage periods={periods} onRefresh={loadWorkspaceData} />
        ) : null;
      case 'criteria':
        return isAdmin ? (
          <EvaluationCriteriaManagementPage criteria={criteria} onRefresh={loadWorkspaceData} />
        ) : null;
      case 'forms':
        return isAdmin ? (
          <EvaluationFormBuilderPage
            forms={forms}
            periods={periods}
            criteria={criteria}
            onRefresh={loadWorkspaceData}
          />
        ) : null;
      case 'assignments':
        return isAdmin ? (
          <EvaluatorAssignmentPage
            assignments={assignments}
            periods={periods}
            forms={forms}
            users={users}
            onRefresh={loadWorkspaceData}
          />
        ) : null;
      case 'self-evaluation':
        return (
          <EvaluationWorkspacePage
            evaluationType="self"
            assignments={assignments}
            evaluations={evaluations}
            forms={forms}
            criteria={criteria}
            periods={periods}
            directory={directory}
            preselectedAssignmentId={preselectedAssignmentId}
            onRefresh={loadWorkspaceData}
          />
        );
      case 'peer-evaluation':
        return (
          <EvaluationWorkspacePage
            evaluationType="peer"
            assignments={assignments}
            evaluations={evaluations}
            forms={forms}
            criteria={criteria}
            periods={periods}
            directory={directory}
            preselectedAssignmentId={preselectedAssignmentId}
            onRefresh={loadWorkspaceData}
          />
        );
      case 'superior-assessment':
        return (
          <EvaluationWorkspacePage
            evaluationType="superior"
            assignments={assignments}
            evaluations={evaluations}
            forms={forms}
            criteria={criteria}
            periods={periods}
            directory={directory}
            preselectedAssignmentId={preselectedAssignmentId}
            onRefresh={loadWorkspaceData}
          />
        );
      case 'student-evaluation':
        return isStudent || isAdmin ? (
          <EvaluationWorkspacePage
            evaluationType="student"
            assignments={assignments}
            evaluations={evaluations}
            forms={forms}
            criteria={criteria}
            periods={periods}
            directory={directory}
            preselectedAssignmentId={preselectedAssignmentId}
            onRefresh={loadWorkspaceData}
          />
        ) : null;
      case 'results':
        return (
          <EvaluationResultsPage
            results={results}
            periods={periods}
            directory={directory}
            evaluations={evaluations}
            criteria={criteria}
            users={users}
            onRefresh={loadWorkspaceData}
          />
        );
      case 'analytics':
        return (
          <AnalyticsReportsPage
            results={results}
            departments={departments}
            periods={periods}
          />
        );
      case 'notifications':
        return (
          <NotificationsPage
            notifications={notifications}
            users={users}
            onRefresh={loadWorkspaceData}
          />
        );
      case 'profile':
        return <UserProfilePage />;
      case 'settings':
        return isAdmin ? <SystemSettingsPage onRefreshAll={loadWorkspaceData} /> : null;
      case 'audit-logs':
        return isAdmin ? <AuditLogsPage logs={auditLogs} /> : null;
      default:
        return (
          <EmployeeDashboard
            directory={directory}
            departments={departments}
            periods={periods}
            assignments={assignments}
            results={results}
            onRefreshAll={loadWorkspaceData}
            onOpenEvaluation={openEvaluation}
          />
        );
    }
  };

  return (
    <>
      <AppLayout unreadCount={unreadCount}>{renderPage()}</AppLayout>
      <GlobalToasts />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <EpesRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
