import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Database,
  GraduationCap,
  Lock,
  Trash2,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  Department,
  EvaluationPeriod,
  EvaluationResult,
  EvaluatorAssignment,
  UserDirectoryEntry,
} from '../types/epes';
import { translateCategory } from '../lib/i18n';
import { purgeDemoDataAdmin, seedAstuDemoData } from '../lib/epesService';

interface DashboardDataProps {
  directory: UserDirectoryEntry[];
  departments: Department[];
  periods: EvaluationPeriod[];
  assignments: EvaluatorAssignment[];
  results: EvaluationResult[];
  onRefreshAll: () => Promise<void>;
  onOpenEvaluation: (type: 'self' | 'peer' | 'superior' | 'student', assignmentId?: string) => void;
}

const CHART_COLORS = ['#0b1f3a', '#1d4ed8', '#0284c7', '#475569', '#d97706'];

function KpiCard({
  label,
  value,
  subtext,
}: {
  label: string;
  value: string | number;
  subtext: string;
}) {
  return (
    <div className="bg-white border border-slate-200 p-5">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-slate-900 mt-2">
        {value}
      </div>
      <div className="text-xs text-slate-500 mt-2">{subtext}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Admin Dashboard
// ---------------------------------------------------------------------------
export function AdminDashboard({
  directory,
  departments,
  periods,
  assignments,
  results,
  onRefreshAll,
  onOpenEvaluation,
}: DashboardDataProps) {
  const { profile, settings, navigate, language, t, pushToast } = useApp();
  const [seeding, setSeeding] = useState(false);

  const activePeriods = periods.filter((p) => p.status === 'active');
  const completedCount = assignments.filter((a) => a.status === 'completed').length;
  const pendingCount = assignments.filter((a) => a.status !== 'completed').length;
  const completionPct =
    assignments.length > 0 ? Math.round((completedCount / assignments.length) * 100) : 0;

  const evalTypeSummaries = (['self', 'peer', 'superior', 'student'] as const).map((type) => {
    const list = assignments.filter((a) => a.evaluationType === type);
    const done = list.filter((a) => a.status === 'completed').length;
    const label =
      type === 'self'
        ? t('navSelfEval')
        : type === 'peer'
          ? t('navPeerEval')
          : type === 'superior'
            ? t('navSuperiorEval')
            : t('navStudentEval');
    const weight =
      type === 'self'
        ? settings.weights.self
        : type === 'peer'
          ? settings.weights.peer
          : type === 'superior'
            ? settings.weights.superior
            : settings.weights.student ?? 0;
    return { type, label, total: list.length, done, weight };
  });

  const hasDemoRecords =
    directory.some((d) => d.isDemo) ||
    departments.some((d) => d.isDemo) ||
    periods.some((p) => p.isDemo);

  const deptScores = useMemo(() => {
    const map = new Map<string, { name: string; total: number; count: number }>();
    for (const r of results.filter((res) => res.status === 'finalized')) {
      const key = r.departmentName || 'General';
      const entry = map.get(key) ?? { name: key.replace('School of ', ''), total: 0, count: 0 };
      entry.total += r.finalScore;
      entry.count += 1;
      map.set(key, entry);
    }
    return Array.from(map.values()).map((v) => ({
      department: v.name.length > 22 ? `${v.name.slice(0, 20)}…` : v.name,
      avgScore: Number((v.total / v.count).toFixed(1)),
    }));
  }, [results]);

  const categoryDist = useMemo(() => {
    const order = ['Outstanding', 'Very Good', 'Good', 'Satisfactory', 'Needs Improvement'];
    return order.map((cat) => ({
      name: translateCategory(language, cat),
      count: results.filter((r) => r.status === 'finalized' && r.category === cat).length,
    }));
  }, [results, language]);

  const handleLoadDemo = async () => {
    if (!profile) return;
    setSeeding(true);
    try {
      await seedAstuDemoData(profile);
      await onRefreshAll();
      pushToast('success', 'ASTU demo dataset loaded. Demo records are clearly tagged.');
    } catch {
      pushToast('error', 'Failed to load demo dataset.');
    } finally {
      setSeeding(false);
    }
  };

  const handlePurgeDemo = async () => {
    if (!profile) return;
    setSeeding(true);
    try {
      const count = await purgeDemoDataAdmin(profile);
      await onRefreshAll();
      pushToast('info', `Removed ${count} demo records. Production data remains intact.`);
    } catch {
      pushToast('error', 'Failed to clear demo records.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Action Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            {language === 'am' ? 'የአሳቴዩ የተቋም አፈጻጸም ቁጥጥር' : 'ASTU Institutional Evaluation Overview'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {settings.scoringStatus === 'approved' ? t('config_approved') : t('config_provisional')} ·{' '}
            {t('selfWeight')} {settings.weights.self}% · {t('peerWeight')} {settings.weights.peer}% ·{' '}
            {t('superiorWeight')} {settings.weights.superior}%
            {(settings.weights.student ?? 0) > 0 && ` · ${t('studentWeight')} ${settings.weights.student}%`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!hasDemoRecords ? (
            <button
              type="button"
              disabled={seeding}
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] disabled:opacity-60 rounded transition-colors whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{seeding ? t('loading') : t('loadDemoData')}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={seeding}
              onClick={handlePurgeDemo}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-600" />
              <span>{t('purgeDemoData')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('periods')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors whitespace-nowrap"
          >
            <span>{t('navPeriods')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4-Column KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label={t('totalEmployees')}
          value={directory.length}
          subtext={`${departments.length} ${t('navDepartments')}`}
        />
        <KpiCard
          label={t('activePeriods')}
          value={activePeriods.length}
          subtext={`${periods.length} total institutional cycles`}
        />
        <KpiCard
          label={t('completedEvaluations')}
          value={completedCount}
          subtext={`${pendingCount} ${t('pendingEvaluations').toLowerCase()}`}
        />
        <KpiCard
          label={t('completionRate')}
          value={`${completionPct}%`}
          subtext={`${results.filter((r) => r.status === 'finalized').length} finalized weighted reports`}
        />
      </div>

      {/* 4-Way Evaluation Workspaces Quick Launch (Self, Peer, Superior, Student) */}
      <div className="bg-white border border-slate-200 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {language === 'am' ? '4-አቅጣጫ የምዘና መስሪያዎች' : 'Four-Way Evaluation Workspaces'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Direct access to Self, Peer, Superior, and Student evaluations — assign, submit, or edit marks during active cycles.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('assignments')}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
          >
            Manage Assignment Matrix
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {evalTypeSummaries.map((item) => {
            const pct = item.total > 0 ? Math.round((item.done / item.total) * 100) : 0;
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => onOpenEvaluation(item.type)}
                className="text-left p-4 border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors rounded"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">{item.label}</span>
                  <span className="font-mono tabular-nums text-[11px] text-blue-700 font-medium">
                    {item.weight}%
                  </span>
                </div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-2">
                  {item.done} / {item.total}
                </div>
                <div className="w-full h-1.5 bg-slate-100 mt-2 overflow-hidden">
                  <div className="h-full bg-blue-700" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{pct}% completed</span>
                  <span className="inline-flex items-center gap-1 font-medium text-blue-700">
                    Open <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Completion Progress Bar */}
      <div className="bg-white border border-slate-200 p-5">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-medium text-slate-700">
            {language === 'am' ? 'የአሁኑ ዙር የምዘና መጠናቀቅ ሂደት' : 'Current Cycle Completion Progress'}
          </span>
          <span className="font-mono tabular-nums font-semibold text-slate-900">
            {completedCount} / {assignments.length} ({completionPct}%)
          </span>
        </div>
        <div className="w-full h-2.5 bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-blue-700 transition-[width] duration-300"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {language === 'am' ? 'የትምህርት ክፍሎች አማካይ ውጤት' : 'Department Performance Summary'}
            </h3>
            <span className="text-xs text-slate-500">Average Weighted Score (/100)</span>
          </div>
          {deptScores.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-xs text-slate-500">
              <p>{t('noRecords')}</p>
              <button
                type="button"
                onClick={handleLoadDemo}
                className="mt-3 text-blue-700 font-medium hover:underline"
              >
                {t('loadDemoData')}
              </button>
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptScores} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="avgScore" fill="#1d4ed8" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {language === 'am' ? 'የውጤት ደረጃ ስርጭት' : 'Performance Category Distribution'}
            </h3>
            <span className="text-xs text-slate-500">Finalized Candidates</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryDist} layout="vertical" margin={{ top: 4, right: 20, left: 24, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="count" radius={[0, 2, 2, 0]}>
                  {categoryDist.map((entry, idx) => (
                    <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Active Evaluation Cycles & Quick Admin Links */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">{t('navPeriods')}</h3>
            <button
              type="button"
              onClick={() => navigate('periods')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Manage all
            </button>
          </div>
          {periods.length === 0 ? (
            <p className="text-xs text-slate-500 py-6">{t('noRecords')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Period</th>
                    <th className="py-2.5 pr-4 font-medium">Academic Year</th>
                    <th className="py-2.5 pr-4 font-medium">Timeline</th>
                    <th className="py-2.5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {periods.slice(0, 5).map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        {language === 'am' && p.titleAm ? p.titleAm : p.title}
                        {p.isDemo && <span className="ml-2 text-[11px] text-amber-700">· Demo</span>}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-slate-600">{p.academicYear}</td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-slate-600">
                        {p.startDate} — {p.endDate}
                      </td>
                      <td className="py-3 text-right font-medium">
                        <span
                          className={
                            p.status === 'active'
                              ? 'text-emerald-700'
                              : p.status === 'upcoming'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }
                        >
                          {p.status === 'active'
                            ? t('status_active')
                            : p.status === 'upcoming'
                              ? t('status_upcoming')
                              : t('status_closed')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
            Quick Administrative Modules
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            {[
              { label: t('navEmployees'), desc: 'Accounts, roles & departments', route: 'employees' as const },
              { label: t('navForms'), desc: 'Configure criteria & templates', route: 'forms' as const },
              { label: t('navAssignments'), desc: 'Assign peer, superior & student reviewers', route: 'assignments' as const },
              { label: t('navResults'), desc: 'Calculate weighted scores & reopen', route: 'results' as const },
              { label: t('navSettings'), desc: 'Weights, thresholds & approval status', route: 'settings' as const },
            ].map((item) => (
              <button
                key={item.route}
                type="button"
                onClick={() => navigate(item.route)}
                className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 px-1 transition-colors"
              >
                <div>
                  <div className="font-medium text-slate-900">{item.label}</div>
                  <div className="text-slate-500 mt-0.5">{item.desc}</div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Employee / Candidate Dashboard
// ---------------------------------------------------------------------------
export function EmployeeDashboard({
  periods,
  assignments,
  results,
  onOpenEvaluation,
}: DashboardDataProps) {
  const { profile, navigate, language, t } = useApp();

  const mySelfAssignments = assignments.filter(
    (a) => a.evaluationType === 'self' && a.candidateId === profile?.uid && a.evaluatorId === profile?.uid
  );
  const myAssignedPeerTasks = assignments.filter(
    (a) => a.evaluationType === 'peer' && a.evaluatorId === profile?.uid && a.candidateId !== profile?.uid
  );
  const myAssignedSuperiorTasks = assignments.filter(
    (a) => a.evaluationType === 'superior' && a.evaluatorId === profile?.uid && a.candidateId !== profile?.uid
  );
  const myResults = results.filter((r) => r.candidateId === profile?.uid);
  const latestFinalized = myResults.find((r) => r.status === 'finalized');
  const activePeriods = periods.filter((p) => p.status === 'active' || p.status === 'upcoming');

  const trendData = myResults
    .filter((r) => r.status === 'finalized')
    .map((r) => ({
      period: r.periodTitle.slice(0, 18),
      score: r.finalScore,
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            {profile?.fullName}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {profile?.jobTitle} · {profile?.departmentName} · {profile?.employeeCode}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {myAssignedSuperiorTasks.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenEvaluation('superior', myAssignedSuperiorTasks[0]?.id)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded transition-colors whitespace-nowrap"
            >
              <span>Superior Assessments ({myAssignedSuperiorTasks.length})</span>
            </button>
          )}
          {myAssignedPeerTasks.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenEvaluation('peer', myAssignedPeerTasks[0]?.id)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0b1f3a] bg-white border border-slate-300 hover:bg-slate-50 rounded transition-colors whitespace-nowrap"
            >
              <span>Rate Assigned Peer ({myAssignedPeerTasks.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenEvaluation('self')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors whitespace-nowrap"
          >
            <span>{t('navSelfEval')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label={t('activePeriods')}
          value={activePeriods.length}
          subtext="Active & upcoming evaluation cycles"
        />
        <KpiCard
          label={t('navSelfEval')}
          value={`${mySelfAssignments.filter((a) => a.status === 'completed').length} / ${mySelfAssignments.length}`}
          subtext="Submitted self-evaluations"
        />
        <KpiCard
          label="Assigned Peer Reviews"
          value={`${myAssignedPeerTasks.filter((a) => a.status === 'completed').length} / ${myAssignedPeerTasks.length}`}
          subtext="Colleagues assigned to you to rate"
        />
        <KpiCard
          label={t('finalScore')}
          value={latestFinalized ? `${latestFinalized.finalScore.toFixed(1)}%` : '—'}
          subtext={
            latestFinalized
              ? `${translateCategory(language, latestFinalized.category)} · ${latestFinalized.periodTitle}`
              : 'Awaiting finalized cycle'
          }
        />
      </div>

      {/* Confidentiality Assurance Strip */}
      <div className="bg-white border border-slate-200 p-4 flex items-start gap-3">
        <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 leading-relaxed">
          <span className="font-semibold text-slate-900">{t('confidentialityTitle')}: </span>
          {t('confidentialityDesc')}
        </div>
      </div>

      {/* Assigned Peer Evaluations for this Employee */}
      <div className="bg-white border border-slate-200 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Colleagues Assigned to Me for Peer Rating
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Only employees explicitly assigned to you by Administration appear here. Your ratings remain confidential.
            </p>
          </div>
          {myAssignedPeerTasks.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenEvaluation('peer')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              Open Peer Workspace
            </button>
          )}
        </div>
        {myAssignedPeerTasks.length === 0 ? (
          <p className="text-xs text-slate-500 py-5">
            You do not have any colleagues assigned to you for peer evaluation yet. Only assigned peer evaluators can rate another employee.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Assigned Colleague</th>
                  <th className="py-2.5 pr-4 font-medium">Department</th>
                  <th className="py-2.5 pr-4 font-medium">Deadline</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myAssignedPeerTasks.map((task) => (
                  <tr key={task.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-medium text-slate-900">{task.candidateName}</td>
                    <td className="py-3 pr-4 text-slate-600">{task.candidateDepartmentName}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-slate-600">{task.dueDate}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          task.status === 'completed' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {task.status === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {task.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenEvaluation('peer', task.id)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap"
                      >
                        {task.status === 'completed' ? 'View / Edit Marks' : 'Rate Assigned Colleague'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Self-Evaluation Tasks */}
        <div className="lg:col-span-7 bg-white border border-slate-200 p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
            My Self-Evaluation Cycles
          </h3>
          {activePeriods.length === 0 ? (
            <p className="text-xs text-slate-500 py-6">{t('noRecords')}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {activePeriods.map((period) => {
                const task = mySelfAssignments.find((a) => a.periodId === period.id);
                return (
                  <div key={period.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {language === 'am' && period.titleAm ? period.titleAm : period.title}
                      </div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {period.startDate} — {period.endDate} · {period.status}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenEvaluation('self', task?.id)}
                      className="px-3 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 hover:bg-blue-50 rounded whitespace-nowrap shrink-0"
                    >
                      {task?.status === 'completed' ? 'View / Edit Marks' : 'Write Self-Evaluation'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Performance Trend */}
        <div className="lg:col-span-5 bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Performance History
            </h3>
            <button
              type="button"
              onClick={() => navigate('results')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              View Full Results
            </button>
          </div>
          {trendData.length === 0 ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              Finalized scores will chart here after evaluation cycles conclude.
            </p>
          ) : (
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="score" stroke="#1d4ed8" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Peer Evaluator Dashboard
// ---------------------------------------------------------------------------
export function PeerDashboard({ assignments, onOpenEvaluation }: DashboardDataProps) {
  const { profile, t } = useApp();
  const peerTasks = assignments.filter(
    (a) =>
      a.evaluationType === 'peer' &&
      a.evaluatorId === profile?.uid &&
      a.candidateId !== profile?.uid
  );
  const completed = peerTasks.filter((a) => a.status === 'completed');
  const pending = peerTasks.filter((a) => a.status !== 'completed');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{t('navPeerDashboard')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            Only colleagues explicitly assigned to you are accessible here. You can also write your own Self-Evaluation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenEvaluation('self')}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded transition-colors whitespace-nowrap"
        >
          <span>Write My Self-Evaluation</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard label="Assigned Colleagues" value={peerTasks.length} subtext="Total peer review tasks" />
        <KpiCard label={t('pendingEvaluations')} value={pending.length} subtext="Awaiting submission" />
        <KpiCard label={t('completedEvaluations')} value={completed.length} subtext="Submitted confidentially" />
      </div>

      <div className="bg-white border border-slate-200 p-5">
        <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
          Assigned Peer Evaluation Queue
        </h3>
        {peerTasks.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">{t('noAssignments')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Colleague</th>
                  <th className="py-2.5 pr-4 font-medium">Department</th>
                  <th className="py-2.5 pr-4 font-medium">Deadline</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {peerTasks.map((task) => (
                  <tr key={task.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-medium text-slate-900">{task.candidateName}</td>
                    <td className="py-3 pr-4 text-slate-600">{task.candidateDepartmentName}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-slate-600">{task.dueDate}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          task.status === 'completed' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {task.status === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {task.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenEvaluation('peer', task.id)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap"
                      >
                        {task.status === 'completed' ? 'View / Edit Marks' : 'Evaluate Colleague'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Superior Dashboard
// ---------------------------------------------------------------------------
export function SuperiorDashboard({
  assignments,
  results,
  onOpenEvaluation,
}: DashboardDataProps) {
  const { profile, navigate, t } = useApp();
  const supTasks = assignments.filter(
    (a) => a.evaluationType === 'superior' && a.evaluatorId === profile?.uid
  );
  const peerTasks = assignments.filter(
    (a) => a.evaluationType === 'peer' && a.evaluatorId === profile?.uid && a.candidateId !== profile?.uid
  );
  const completed = supTasks.filter((a) => a.status === 'completed').length;
  const pendingSup = supTasks.find((a) => a.status !== 'completed');
  const deptResults = results.filter(
    (r) => r.status === 'finalized' && (!profile?.departmentId || r.departmentId === profile.departmentId)
  );
  const deptAvg =
    deptResults.length > 0
      ? (deptResults.reduce((sum, r) => sum + r.finalScore, 0) / deptResults.length).toFixed(1)
      : '—';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{t('navSuperiorDashboard')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            Managerial performance assessments, self-evaluation, and authorized departmental summaries
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('analytics')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded whitespace-nowrap"
          >
            <Award className="w-3.5 h-3.5 text-blue-700" />
            <span>Department Analytics</span>
          </button>
          {peerTasks.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenEvaluation('peer', peerTasks[0]?.id)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0b1f3a] bg-white border border-slate-300 hover:bg-slate-50 rounded whitespace-nowrap"
            >
              <span>Peer Reviews ({peerTasks.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenEvaluation('self')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded whitespace-nowrap"
          >
            <span>Write My Self-Evaluation</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenEvaluation('superior', pendingSup?.id || supTasks[0]?.id)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap"
          >
            <span>{t('navSuperiorEval')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard label="Assigned Direct Reports" value={supTasks.length} subtext="Managerial assessments due" />
        <KpiCard
          label="Assessment Completion"
          value={`${completed} / ${supTasks.length}`}
          subtext="Submitted superior evaluations"
        />
        <KpiCard
          label="Department Average"
          value={deptAvg === '—' ? '—' : `${deptAvg}%`}
          subtext={`${deptResults.length} finalized departmental evaluations`}
        />
      </div>

      <div className="bg-white border border-slate-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-700" />
            <span>Assigned Superior Assessments</span>
          </h3>
        </div>
        {supTasks.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">{t('noAssignments')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Employee</th>
                  <th className="py-2.5 pr-4 font-medium">Department</th>
                  <th className="py-2.5 pr-4 font-medium">Due Date</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {supTasks.map((task) => (
                  <tr key={task.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-medium text-slate-900">{task.candidateName}</td>
                    <td className="py-3 pr-4 text-slate-600">{task.candidateDepartmentName}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-slate-600">{task.dueDate}</td>
                    <td className="py-3 pr-4">
                      <span className={task.status === 'completed' ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                        {task.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenEvaluation('superior', task.id)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded whitespace-nowrap"
                      >
                        {task.status === 'completed' ? 'View / Edit Marks' : 'Conduct Assessment'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Student Evaluator Dashboard (Student evaluates assigned Employees ONLY)
// ---------------------------------------------------------------------------
export function StudentDashboard({ assignments, onOpenEvaluation }: DashboardDataProps) {
  const { profile, t } = useApp();
  const studentTasks = assignments.filter(
    (a) =>
      a.evaluationType === 'student' &&
      a.evaluatorId === profile?.uid &&
      a.candidateId !== profile?.uid
  );
  const completed = studentTasks.filter((a) => a.status === 'completed');
  const pending = studentTasks.filter((a) => a.status !== 'completed');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-blue-700" />
            <span>{t('navStudentDashboard')}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Role-restricted workspace: evaluate employees explicitly assigned to you and edit your submitted marks while the period is active.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenEvaluation('student', pending[0]?.id || studentTasks[0]?.id)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors whitespace-nowrap"
        >
          <span>{t('navStudentEval')}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label="Assigned Employees"
          value={studentTasks.length}
          subtext="Employees assigned for your evaluation"
        />
        <KpiCard
          label={t('pendingEvaluations')}
          value={pending.length}
          subtext="Awaiting your submission"
        />
        <KpiCard
          label={t('completedEvaluations')}
          value={completed.length}
          subtext="Submitted confidentially"
        />
      </div>

      <div className="bg-white border border-slate-200 p-4 flex items-start gap-3">
        <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 leading-relaxed">
          <span className="font-semibold text-slate-900">Student Role Confidentiality &amp; Scope: </span>
          You can only submit and update evaluations for assigned ASTU employees during an active period. Your identity is strictly withheld from evaluated staff, and student accounts do not access employee results or internal reviews.
        </div>
      </div>

      <div className="bg-white border border-slate-200 p-5">
        <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
          Assigned Employees for Student Evaluation
        </h3>
        {studentTasks.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">
            No employees are currently assigned to you for evaluation. Please check back once Administration assigns your instructors or staff.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Employee / Instructor</th>
                  <th className="py-2.5 pr-4 font-medium">Department</th>
                  <th className="py-2.5 pr-4 font-medium">Deadline</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {studentTasks.map((task) => (
                  <tr key={task.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-medium text-slate-900">{task.candidateName}</td>
                    <td className="py-3 pr-4 text-slate-600">{task.candidateDepartmentName}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-slate-600">{task.dueDate}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          task.status === 'completed' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {task.status === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {task.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenEvaluation('student', task.id)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap"
                      >
                        {task.status === 'completed' ? 'View / Edit Marks' : 'Evaluate Employee'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
