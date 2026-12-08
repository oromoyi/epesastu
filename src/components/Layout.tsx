import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  Building2,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  FolderKanban,
  Globe,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  ScrollText,
  Settings,
  UserCheck,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PageRoute, UserRole } from '../types/epes';
import { TranslationKey } from '../lib/i18n';

interface NavItem {
  id: PageRoute;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
  group: 'overview' | 'admin' | 'evals' | 'insights';
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'admin-dashboard', labelKey: 'navAdminDashboard', icon: LayoutDashboard, group: 'overview', roles: ['admin'] },
  { id: 'employee-dashboard', labelKey: 'navEmployeeDashboard', icon: LayoutDashboard, group: 'overview', roles: ['employee'] },
  { id: 'peer-dashboard', labelKey: 'navPeerDashboard', icon: LayoutDashboard, group: 'overview', roles: ['peer'] },
  { id: 'superior-dashboard', labelKey: 'navSuperiorDashboard', icon: LayoutDashboard, group: 'overview', roles: ['superior'] },
  { id: 'student-dashboard', labelKey: 'navStudentDashboard', icon: LayoutDashboard, group: 'overview', roles: ['student'] },

  { id: 'employees', labelKey: 'navEmployees', icon: Users, group: 'admin', roles: ['admin'] },
  { id: 'departments', labelKey: 'navDepartments', icon: Building2, group: 'admin', roles: ['admin'] },
  { id: 'periods', labelKey: 'navPeriods', icon: CalendarRange, group: 'admin', roles: ['admin'] },
  { id: 'criteria', labelKey: 'navCriteria', icon: ListChecks, group: 'admin', roles: ['admin'] },
  { id: 'forms', labelKey: 'navForms', icon: FolderKanban, group: 'admin', roles: ['admin'] },
  { id: 'assignments', labelKey: 'navAssignments', icon: UserCheck, group: 'admin', roles: ['admin'] },

  { id: 'self-evaluation', labelKey: 'navSelfEval', icon: ClipboardCheck, group: 'evals', roles: ['admin', 'employee', 'peer', 'superior'] },
  { id: 'peer-evaluation', labelKey: 'navPeerEval', icon: ClipboardList, group: 'evals', roles: ['admin', 'peer', 'employee', 'superior'] },
  { id: 'superior-assessment', labelKey: 'navSuperiorEval', icon: FileSpreadsheet, group: 'evals', roles: ['admin', 'superior'] },
  { id: 'student-evaluation', labelKey: 'navStudentEval', icon: GraduationCap, group: 'evals', roles: ['admin', 'student'] },

  { id: 'results', labelKey: 'navResults', icon: Award, group: 'insights', roles: ['admin', 'employee', 'peer', 'superior'] },
  { id: 'analytics', labelKey: 'navAnalytics', icon: BarChart3, group: 'insights', roles: ['admin', 'superior', 'employee'] },
  { id: 'notifications', labelKey: 'navNotifications', icon: Bell, group: 'insights', roles: ['admin', 'employee', 'peer', 'superior', 'student'] },
  { id: 'profile', labelKey: 'navProfile', icon: UserCircle, group: 'insights', roles: ['admin', 'employee', 'peer', 'superior', 'student'] },
  { id: 'settings', labelKey: 'navSettings', icon: Settings, group: 'insights', roles: ['admin'] },
  { id: 'audit-logs', labelKey: 'navAuditLogs', icon: ScrollText, group: 'insights', roles: ['admin'] },
];

const CREST_URL = '/assets/aistudio/image_889e12c9.png';
const CAMPUS_BG_URL = '/assets/aistudio/image_6ce309fb.png';

export function AppLayout({
  children,
  unreadCount,
}: {
  children: React.ReactNode;
  unreadCount: number;
}) {
  const {
    profile,
    activeRoleView,
    setActiveRoleView,
    currentPage,
    navigate,
    language,
    setLanguage,
    t,
    logout,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(activeRoleView));
  const groups: Array<{ key: NavItem['group']; labelKey: TranslationKey }> = [
    { key: 'overview', labelKey: 'groupOverview' },
    { key: 'admin', labelKey: 'groupAdministration' },
    { key: 'evals', labelKey: 'groupEvaluations' },
    { key: 'insights', labelKey: 'groupInsights' },
  ];

  const activeNav = NAV_ITEMS.find((i) => i.id === currentPage);

  const renderNavContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full bg-[#0b1f3a] text-slate-200">
      {/* Brand Lockup */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            navigate(
              activeRoleView === 'admin'
                ? 'admin-dashboard'
                : activeRoleView === 'peer'
                  ? 'peer-dashboard'
                  : activeRoleView === 'superior'
                    ? 'superior-dashboard'
                    : activeRoleView === 'student'
                      ? 'student-dashboard'
                      : 'employee-dashboard'
            );
            setMobileOpen(false);
          }}
          className="flex items-center gap-3 text-left min-w-0"
        >
          <img
            src={CREST_URL}
            alt="Adama Science and Technology University Logo"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-full object-cover object-center bg-white border border-white/25 shrink-0"
          />
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="font-display font-semibold text-sm text-white tracking-tight truncate">
                {t('appShort')}
              </div>
              <div className="text-[11px] text-slate-300 truncate">ASTU Portal</div>
            </div>
          )}
        </button>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="p-2 text-slate-300 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto py-4 px-2.5 space-y-5">
        {groups.map((grp) => {
          const items = visibleItems.filter((i) => i.group === grp.key);
          if (items.length === 0) return null;
          return (
            <div key={grp.key}>
              {(!collapsed || isMobile) && (
                <div className="px-2.5 pb-1.5 text-[11px] font-medium text-slate-400 tracking-wide">
                  {t(grp.labelKey)}
                </div>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = currentPage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        navigate(item.id);
                        setMobileOpen(false);
                      }}
                      title={collapsed && !isMobile ? t(item.labelKey) : undefined}
                      className={`w-full flex items-center gap-3 px-2.5 py-2.5 text-sm rounded transition-colors ${
                        active
                          ? 'bg-blue-700 text-white font-medium'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {(!collapsed || isMobile) && (
                        <span className="truncate flex-1 text-left">{t(item.labelKey)}</span>
                      )}
                      {item.id === 'notifications' && unreadCount > 0 && (!collapsed || isMobile) && (
                        <span className="font-mono tabular-nums text-xs text-blue-200">
                          {unreadCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Signed-in User Footer */}
      <div className="p-3 border-t border-white/10 shrink-0">
        {(!collapsed || isMobile) && profile && (
          <div className="mb-2.5 px-2">
            <div className="text-xs font-medium text-white truncate">{profile.fullName}</div>
            <div className="text-[11px] text-slate-300 truncate">
              {t(`role_${profile.role}` as TranslationKey)} · {profile.employeeCode}
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => logout()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-white/10 rounded transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {(!collapsed || isMobile) && <span>{t('signOut')}</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className={`min-h-screen flex bg-slate-50 text-slate-900 ${language === 'am' ? 'lang-am' : ''}`}>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-slate-200 transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderNavContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-xl">{renderNavContent(true)}</div>
          <button
            type="button"
            aria-label="Close overlay"
            className="flex-1 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Clean 3-Zone Enterprise Breadcrumb Contract) */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap shrink-0">
                {t('appShort')}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {activeNav ? t(activeNav.labelKey) : t('navDashboard')}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Admin Role Workspace Preview Selector */}
            {profile?.role === 'admin' && (
              <div className="hidden md:flex items-center gap-1 p-1 bg-slate-100 rounded">
                {(['admin', 'employee', 'peer', 'superior', 'student'] as UserRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setActiveRoleView(r)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      activeRoleView === r
                        ? 'bg-white text-[#0b1f3a] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t(`role_${r}` as TranslationKey)}
                  </button>
                ))}
              </div>
            )}

            {/* Bilingual Language Switcher */}
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'am' : 'en')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded transition-colors whitespace-nowrap shrink-0"
              aria-label="Switch language"
            >
              <Globe className="w-3.5 h-3.5 text-blue-700" />
              <span>{language === 'en' ? 'አማርኛ' : 'English'}</span>
            </button>

            {/* Notifications Quick Action */}
            <button
              type="button"
              onClick={() => navigate('notifications')}
              aria-label={t('navNotifications')}
              className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors shrink-0"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 text-[10px] font-mono tabular-nums font-semibold bg-blue-700 text-white rounded flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Page Viewport with Subtle ASTU Campus Backdrop */}
        <div className="relative flex-1 flex flex-col">
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed inset-0 z-0 overflow-hidden transition-[left] duration-200 ${
              collapsed ? 'lg:left-[72px]' : 'lg:left-64'
            }`}
          >
            <img
              src={CAMPUS_BG_URL}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-[0.12]"
            />
            <div className="absolute inset-0 bg-slate-50/75" />
          </div>
          <main className="relative z-10 flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
