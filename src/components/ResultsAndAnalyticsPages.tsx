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
  Calculator,
  Download,
  Edit3,
  FileSpreadsheet,
  Lock,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  Department,
  EvaluationCriterion,
  EvaluationPeriod,
  EvaluationResult,
  EvaluationSubmission,
  UserDirectoryEntry,
  UserProfile,
} from '../types/epes';
import {
  recalculatePeriodResultsAdmin,
  reopenEvaluationAdmin,
  updateEvaluationAdmin,
} from '../lib/epesService';
import {
  exportIndividualResultPdf,
  exportSummaryReportExcel,
  exportSummaryReportPdf,
} from '../lib/exportReports';
import { translateCategory } from '../lib/i18n';

const COLORS = ['#0b1f3a', '#1d4ed8', '#0284c7', '#475569', '#dc2626'];

// ---------------------------------------------------------------------------
// 16. Evaluation Results Page
// ---------------------------------------------------------------------------
export function EvaluationResultsPage({
  results,
  periods,
  directory,
  evaluations,
  criteria = [],
  users = [],
  onRefresh,
}: {
  results: EvaluationResult[];
  periods: EvaluationPeriod[];
  directory: UserDirectoryEntry[];
  evaluations: EvaluationSubmission[];
  criteria?: EvaluationCriterion[];
  users?: UserProfile[];
  onRefresh: () => Promise<void>;
}) {
  const { profile, activeRoleView, settings, language, t, pushToast } = useApp();
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('all');
  const [selectedResult, setSelectedResult] = useState<EvaluationResult | null>(null);
  const [calculating, setCalculating] = useState(false);

  // Admin evaluation management & inline edit state
  const [evalStatusFilter, setEvalStatusFilter] = useState<'all' | 'submitted' | 'draft' | 'reopened'>('all');
  const [editingEval, setEditingEval] = useState<EvaluationSubmission | null>(null);
  const [editRatings, setEditRatings] = useState<Record<string, number>>({});
  const [editDirectScore, setEditDirectScore] = useState<number>(80);
  const [editComments, setEditComments] = useState('');
  const [editRecommendations, setEditRecommendations] = useState('');
  const [editStatus, setEditStatus] = useState<'draft' | 'submitted' | 'reopened'>('submitted');
  const [recalcAfterEdit, setRecalcAfterEdit] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  const isAdminView = profile?.role === 'admin' && activeRoleView === 'admin';

  const visibleResults = useMemo(() => {
    return results.filter((r) => {
      if (!isAdminView && activeRoleView !== 'superior' && r.candidateId !== profile?.uid) {
        return false;
      }
      if (selectedPeriodId !== 'all' && r.periodId !== selectedPeriodId) return false;
      return true;
    });
  }, [results, isAdminView, activeRoleView, profile?.uid, selectedPeriodId]);

  const showStudentCol =
    (settings.weights.student ?? 0) > 0 ||
    visibleResults.some((r) => (r.studentScore ?? -1) >= 0);

  const resolvePersonName = (uid: string) => {
    const dir = directory.find((d) => d.uid === uid);
    if (dir) return dir.fullName;
    const usr = users.find((u) => u.uid === uid);
    if (usr) return usr.fullName;
    return uid;
  };

  const resolvePeriodTitle = (pid: string) => {
    const p = periods.find((item) => item.id === pid);
    return p ? p.title : pid;
  };

  const filteredAdminEvaluations = useMemo(() => {
    return evaluations.filter((ev) => {
      if (selectedPeriodId !== 'all' && ev.periodId !== selectedPeriodId) return false;
      if (evalStatusFilter !== 'all' && ev.status !== evalStatusFilter) return false;
      return true;
    });
  }, [evaluations, selectedPeriodId, evalStatusFilter]);

  const handleCalculate = async () => {
    if (!profile) return;
    const targetPeriods =
      selectedPeriodId !== 'all'
        ? periods.filter((p) => p.id === selectedPeriodId)
        : periods.filter((p) =>
            evaluations.some((ev) => ev.periodId === p.id && ev.status === 'submitted')
          );

    const fallbackPeriods =
      targetPeriods.length > 0
        ? targetPeriods
        : periods.filter((p) => p.status === 'active').length > 0
          ? periods.filter((p) => p.status === 'active')
          : periods.slice(0, 1);

    if (fallbackPeriods.length === 0) {
      pushToast('error', 'Create an evaluation period first before calculating results.');
      return;
    }

    setCalculating(true);
    try {
      let totalProcessed = 0;
      let totalFinalized = 0;
      let totalIncomplete = 0;

      for (const period of fallbackPeriods) {
        const summary = await recalculatePeriodResultsAdmin({
          period,
          settings,
          directory,
          evaluations,
          actor: profile,
        });
        totalProcessed += summary.processed;
        totalFinalized += summary.finalized;
        totalIncomplete += summary.incomplete;
      }

      await onRefresh();
      if (totalProcessed === 0) {
        pushToast(
          'info',
          'No submitted evaluations found yet for the selected period. Submit evaluations first, then calculate results.'
        );
      } else {
        pushToast(
          'success',
          `Evaluated ${totalProcessed} candidate(s): ${totalFinalized} finalized, ${totalIncomplete} awaiting remaining submissions.`
        );
      }
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? `Score calculation failed: ${err.message}` : 'Score calculation failed.'
      );
    } finally {
      setCalculating(false);
    }
  };

  const handleReopen = async (evalItem: EvaluationSubmission) => {
    if (!profile) return;
    try {
      await reopenEvaluationAdmin(evalItem, profile);
      await onRefresh();
      pushToast('info', `Reopened ${evalItem.evaluationType} evaluation for authorized revision.`);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? `Could not reopen evaluation: ${err.message}` : 'Could not reopen evaluation.'
      );
    }
  };

  const openEditModal = (ev: EvaluationSubmission) => {
    setEditingEval(ev);
    setEditRatings({ ...(ev.ratings || {}) });
    setEditDirectScore(Number(ev.totalScore || 0));
    setEditComments(ev.comments || '');
    setEditRecommendations(ev.recommendations || '');
    setEditStatus(ev.status);
    setRecalcAfterEdit(true);
  };

  const editRatingKeys = useMemo(() => {
    if (!editingEval) return [];
    const keys = Object.keys(editRatings);
    if (keys.length > 0) return keys;
    return criteria
      .filter((c) => c.applicableTypes.includes(editingEval.evaluationType))
      .map((c) => c.id);
  }, [editingEval, editRatings, criteria]);

  const computedEditedScore = useMemo(() => {
    if (!editingEval) return 0;
    if (editRatingKeys.length === 0) {
      return Number(Math.min(100, Math.max(0, editDirectScore)).toFixed(2));
    }
    let totalWeight = 0;
    let weightedSum = 0;
    for (const key of editRatingKeys) {
      const crit = criteria.find((c) => c.id === key);
      const weight = crit?.weight || 1;
      const val = editRatings[key] ?? editDirectScore;
      totalWeight += weight;
      weightedSum += val * weight;
    }
    if (totalWeight <= 0) return Number(editDirectScore.toFixed(2));
    return Number(Math.min(100, Math.max(0, weightedSum / totalWeight)).toFixed(2));
  }, [editingEval, editRatingKeys, editRatings, editDirectScore, criteria]);

  const handleSaveEvaluationEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editingEval) return;
    setSavingEdit(true);
    try {
      const finalRatings: Record<string, number> = {};
      for (const k of editRatingKeys) {
        finalRatings[k] = Number(Math.min(100, Math.max(0, editRatings[k] ?? editDirectScore)));
      }
      await updateEvaluationAdmin({
        evaluation: editingEval,
        ratings: finalRatings,
        totalScore: computedEditedScore,
        comments: editComments,
        recommendations: editRecommendations,
        status: editStatus,
        actor: profile,
      });

      let recalcMessage = '';
      if (recalcAfterEdit) {
        const targetPeriod = periods.find((p) => p.id === editingEval.periodId);
        if (targetPeriod) {
          const updatedEvaluations = evaluations.map((ev) =>
            ev.id === editingEval.id
              ? {
                  ...ev,
                  ratings: finalRatings,
                  totalScore: computedEditedScore,
                  comments: editComments,
                  recommendations: editRecommendations,
                  status: editStatus,
                }
              : ev
          );
          await recalculatePeriodResultsAdmin({
            period: targetPeriod,
            settings,
            directory,
            evaluations: updatedEvaluations,
            actor: profile,
          });
          recalcMessage = ' and recalculated weighted results';
        }
      }

      setEditingEval(null);
      await onRefresh();
      pushToast('success', `Evaluation updated${recalcMessage}.`);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? `Failed to update evaluation: ${err.message}` : 'Failed to update evaluation.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{t('navResults')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            Formula: (Self × {settings.weights.self}%) + (Peer × {settings.weights.peer}%) + (Superior ×{' '}
            {settings.weights.superior}%)
            {(settings.weights.student ?? 0) > 0 && ` + (Student × ${settings.weights.student}%)`} ·{' '}
            {settings.scoringStatus === 'approved' ? t('config_approved') : t('config_provisional')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedPeriodId}
            onChange={(e) => setSelectedPeriodId(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded bg-white"
          >
            <option value="all">All Periods</option>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>

          {isAdminView && (
            <button
              type="button"
              disabled={calculating}
              onClick={handleCalculate}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded whitespace-nowrap"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>{calculating ? t('loading') : t('calculateScores')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Confidentiality Banner */}
      <div className="bg-white border border-slate-200 p-4 flex items-start gap-3">
        <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 leading-relaxed">
          <span className="font-semibold text-slate-900">{t('confidentialityTitle')}: </span>
          {t('confidentialityDesc')}
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="py-3 px-4 font-medium">Employee</th>
              <th className="py-3 px-4 font-medium">Period</th>
              <th className="py-3 px-4 font-medium text-right">Self</th>
              <th className="py-3 px-4 font-medium text-right">Peer</th>
              <th className="py-3 px-4 font-medium text-right">Superior</th>
              {showStudentCol && <th className="py-3 px-4 font-medium text-right">Student</th>}
              <th className="py-3 px-4 font-medium text-right">Final Weighted</th>
              <th className="py-3 px-4 font-medium">Category</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleResults.length === 0 ? (
              <tr>
                <td colSpan={showStudentCol ? 9 : 8} className="py-10 text-center text-slate-500 space-y-3">
                  <div>{t('noRecords')}</div>
                  {isAdminView && evaluations.some((e) => e.status === 'submitted') && (
                    <button
                      type="button"
                      disabled={calculating}
                      onClick={handleCalculate}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span>{calculating ? t('loading') : 'Evaluate & Calculate Results Now'}</span>
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              visibleResults.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{r.candidateName}</div>
                    <div className="text-slate-500">{r.departmentName}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-700">
                    <div>{r.periodTitle}</div>
                    <div className="text-[11px] text-slate-500">
                      {r.configStatus === 'approved' ? 'Approved' : 'Provisional'} · v{r.calculationCount}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {r.selfScore >= 0 ? r.selfScore.toFixed(1) : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {r.peerScore >= 0 ? r.peerScore.toFixed(1) : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {r.superiorScore >= 0 ? r.superiorScore.toFixed(1) : '—'}
                  </td>
                  {showStudentCol && (
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {(r.studentScore ?? -1) >= 0 ? (r.studentScore as number).toFixed(1) : '—'}
                    </td>
                  )}
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#0b1f3a]">
                    {r.status === 'finalized' ? `${r.finalScore.toFixed(2)}%` : 'Incomplete'}
                  </td>
                  <td className="py-3 px-4 font-medium">
                    <span
                      className={
                        r.category === 'Outstanding' || r.category === 'Very Good'
                          ? 'text-emerald-700'
                          : r.category === 'Good' || r.category === 'Satisfactory'
                            ? 'text-blue-700'
                            : 'text-amber-700'
                      }
                    >
                      {translateCategory(language, r.category)}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                    <button
                      type="button"
                      onClick={() => setSelectedResult(r)}
                      className="text-blue-700 hover:underline font-medium"
                    >
                      Breakdown
                    </button>
                    <button
                      type="button"
                      onClick={() => exportIndividualResultPdf(r, settings.institutionName)}
                      className="text-slate-700 hover:text-slate-900 font-medium inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Admin Evaluation Edit & Reopen Control Panel */}
      {isAdminView && (
        <div className="bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Submitted &amp; Active Evaluations — Edit, Reopen &amp; Recalculate (Admin Only)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect or edit any Self, Peer, Superior, or Student evaluation and immediately recalculate weighted results.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded text-xs w-fit">
              {(['all', 'submitted', 'draft', 'reopened'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setEvalStatusFilter(st)}
                  className={`px-2.5 py-1 font-medium rounded capitalize ${
                    evalStatusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Employee (Candidate)</th>
                  <th className="py-2 pr-4 font-medium">Evaluator (Admin Only)</th>
                  <th className="py-2 pr-4 font-medium">Period</th>
                  <th className="py-2 pr-4 font-medium">Type</th>
                  <th className="py-2 pr-4 font-medium text-right">Score</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAdminEvaluations.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      No evaluations match the selected period/status yet.
                    </td>
                  </tr>
                ) : (
                  filteredAdminEvaluations.slice(0, 50).map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-4 font-medium text-slate-900">
                        {resolvePersonName(ev.candidateId)}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-700">
                        {resolvePersonName(ev.evaluatorId)}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">
                        {resolvePeriodTitle(ev.periodId)}
                      </td>
                      <td className="py-2.5 pr-4 capitalize text-slate-700">{ev.evaluationType}</td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {ev.totalScore.toFixed(1)}
                      </td>
                      <td className="py-2.5 pr-4 font-medium capitalize">
                        <span
                          className={
                            ev.status === 'submitted'
                              ? 'text-emerald-700'
                              : ev.status === 'reopened'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                          }
                        >
                          {ev.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap space-x-3">
                        <button
                          type="button"
                          onClick={() => openEditModal(ev)}
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{t('edit')}</span>
                        </button>
                        {ev.status === 'submitted' && (
                          <button
                            type="button"
                            onClick={() => handleReopen(ev)}
                            className="inline-flex items-center gap-1 text-amber-700 hover:underline font-medium"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('reopen')}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin Edit Evaluation Modal */}
      {editingEval && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEvaluationEdit}
            className="bg-white border border-slate-200 max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto text-xs"
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
              <div>
                <div className="text-slate-500 capitalize">
                  {editingEval.evaluationType} Evaluation · {resolvePeriodTitle(editingEval.periodId)}
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                  Edit Evaluation — {resolvePersonName(editingEval.candidateId)}
                </h3>
                <div className="text-slate-500 mt-0.5">
                  Evaluator: <span className="font-medium text-slate-800">{resolvePersonName(editingEval.evaluatorId)}</span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">Total Score</div>
                  <div className="font-mono tabular-nums text-lg font-bold text-[#0b1f3a]">
                    {computedEditedScore.toFixed(1)} / 100
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingEval(null)}
                  className="text-slate-400 hover:text-slate-700"
                  aria-label="Close edit modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {editRatingKeys.length > 0 ? (
              <div className="space-y-3">
                <div className="font-semibold text-slate-800">Criterion Scores (0–100)</div>
                {editRatingKeys.map((key) => {
                  const crit = criteria.find((c) => c.id === key);
                  const val = editRatings[key] ?? editDirectScore;
                  return (
                    <div key={key} className="border border-slate-200 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="font-medium text-slate-900">
                          {crit ? crit.title : key}
                          {crit && <span className="ml-2 text-slate-500 font-normal">({crit.weight}%)</span>}
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={val}
                          onChange={(e) => {
                            const num = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                            setEditRatings((prev) => ({ ...prev, [key]: num }));
                          }}
                          className="w-20 px-2 py-1 text-right font-mono tabular-nums font-semibold border border-slate-300 rounded"
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={val}
                        onChange={(e) =>
                          setEditRatings((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                        }
                        className="w-full accent-blue-700"
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Total Score (0–100)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={editDirectScore}
                  onChange={(e) =>
                    setEditDirectScore(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
                  }
                  className="w-32 px-3 py-2 font-mono tabular-nums border border-slate-300 rounded"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Evaluation Status</label>
                <select
                  value={editStatus}
                  onChange={(e) =>
                    setEditStatus(e.target.value as 'draft' | 'submitted' | 'reopened')
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  <option value="submitted">Submitted (Included in Results)</option>
                  <option value="reopened">Reopened (Editable by Evaluator)</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recalcAfterEdit}
                    onChange={(e) => setRecalcAfterEdit(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>Recalculate weighted results immediately</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Comments</label>
              <textarea
                rows={3}
                value={editComments}
                onChange={(e) => setEditComments(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Recommendations</label>
              <textarea
                rows={2}
                value={editRecommendations}
                onChange={(e) => setEditRecommendations(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingEval(null)}
                className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] disabled:opacity-60 rounded"
              >
                {savingEdit ? t('loading') : 'Save & Update Results'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Breakdown & Anonymized Feedback Modal */}
      {selectedResult && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="text-xs text-slate-500">{selectedResult.periodTitle}</div>
                <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                  {selectedResult.candidateName}
                </h3>
                <div className="text-xs text-slate-500">{selectedResult.departmentName}</div>
              </div>
              <div className="text-right">
                <div className="font-mono tabular-nums text-2xl font-bold text-[#0b1f3a]">
                  {selectedResult.finalScore.toFixed(2)}%
                </div>
                <div className="text-xs font-semibold text-emerald-700">
                  {translateCategory(language, selectedResult.category)}
                </div>
              </div>
            </div>

            {/* Transparent Weighted Formula Breakdown */}
            <div
              className={`grid gap-3 text-xs ${
                (selectedResult.weightsSnapshot.student ?? 0) > 0 || (selectedResult.studentScore ?? -1) >= 0
                  ? 'grid-cols-2 sm:grid-cols-4'
                  : 'grid-cols-3'
              }`}
            >
              <div className="border border-slate-200 p-3.5">
                <div className="text-slate-500">Self ({selectedResult.weightsSnapshot.self}%)</div>
                <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-1">
                  {selectedResult.selfScore >= 0 ? selectedResult.selfScore.toFixed(1) : 'Pending'}
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-1">
                  +{selectedResult.selfScore >= 0 ? ((selectedResult.selfScore * selectedResult.weightsSnapshot.self) / 100).toFixed(2) : '0.00'} pts
                </div>
              </div>
              <div className="border border-slate-200 p-3.5">
                <div className="text-slate-500">Peer ({selectedResult.weightsSnapshot.peer}%)</div>
                <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-1">
                  {selectedResult.peerScore >= 0 ? selectedResult.peerScore.toFixed(1) : 'Pending'}
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-1">
                  +{selectedResult.peerScore >= 0 ? ((selectedResult.peerScore * selectedResult.weightsSnapshot.peer) / 100).toFixed(2) : '0.00'} pts
                </div>
              </div>
              <div className="border border-slate-200 p-3.5">
                <div className="text-slate-500">Superior ({selectedResult.weightsSnapshot.superior}%)</div>
                <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-1">
                  {selectedResult.superiorScore >= 0 ? selectedResult.superiorScore.toFixed(1) : 'Pending'}
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-1">
                  +{selectedResult.superiorScore >= 0 ? ((selectedResult.superiorScore * selectedResult.weightsSnapshot.superior) / 100).toFixed(2) : '0.00'} pts
                </div>
              </div>
              {((selectedResult.weightsSnapshot.student ?? 0) > 0 ||
                (selectedResult.studentScore ?? -1) >= 0) && (
                <div className="border border-slate-200 p-3.5">
                  <div className="text-slate-500">
                    Student ({selectedResult.weightsSnapshot.student ?? 0}%)
                  </div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-1">
                    {(selectedResult.studentScore ?? -1) >= 0
                      ? (selectedResult.studentScore as number).toFixed(1)
                      : 'Pending'}
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-1">
                    +
                    {(selectedResult.studentScore ?? -1) >= 0
                      ? (
                          ((selectedResult.studentScore as number) *
                            (selectedResult.weightsSnapshot.student ?? 0)) /
                          100
                        ).toFixed(2)
                      : '0.00'}{' '}
                    pts
                  </div>
                </div>
              )}
            </div>

            {selectedResult.missingComponents.length > 0 && (
              <div className="p-3 border border-amber-200 bg-amber-50 text-xs text-amber-900">
                Final weighted calculation is withheld until required submissions complete:{' '}
                <span className="font-semibold capitalize">
                  {selectedResult.missingComponents.join(', ')}
                </span>
              </div>
            )}

            {/* Strictly Anonymized Feedback Comments */}
            <div>
              <h4 className="font-display text-sm font-semibold text-slate-900 mb-3">
                Anonymized Qualitative Feedback (Evaluator Identities Protected)
              </h4>
              {selectedResult.anonymizedFeedback.length === 0 ? (
                <p className="text-xs text-slate-500">No qualitative comments attached.</p>
              ) : (
                <div className="space-y-3">
                  {selectedResult.anonymizedFeedback.map((fb, idx) => (
                    <div key={idx} className="border border-slate-200 p-4 text-xs space-y-1.5">
                      <div className="font-semibold text-blue-800">
                        {fb.type === 'peer'
                          ? 'Confidential Peer Feedback'
                          : fb.type === 'student'
                            ? 'Confidential Student Feedback'
                            : 'Confidential Superior Assessment Feedback'}
                      </div>
                      <p className="text-slate-700 leading-relaxed">{fb.comment}</p>
                      {fb.recommendation && (
                        <p className="text-slate-600 pt-1.5 border-t border-slate-100">
                          <span className="font-medium text-slate-800">Recommendation: </span>
                          {fb.recommendation}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => exportIndividualResultPdf(selectedResult, settings.institutionName)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('exportPdf')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedResult(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 17. Analytics and Reports Page
// ---------------------------------------------------------------------------
export function AnalyticsReportsPage({
  results,
  departments,
  periods,
}: {
  results: EvaluationResult[];
  departments: Department[];
  periods: EvaluationPeriod[];
}) {
  const { settings, language, t } = useApp();
  const [periodFilter, setPeriodFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    return results.filter((r) => {
      if (periodFilter !== 'all' && r.periodId !== periodFilter) return false;
      if (deptFilter !== 'all' && r.departmentId !== deptFilter) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (search && !r.candidateName.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [results, periodFilter, deptFilter, categoryFilter, search]);

  const finalized = filtered.filter((r) => r.status === 'finalized');
  const avgFinal =
    finalized.length > 0
      ? (finalized.reduce((sum, r) => sum + r.finalScore, 0) / finalized.length).toFixed(2)
      : '—';

  const deptSummary = useMemo(() => {
    const map = new Map<string, { name: string; sum: number; count: number }>();
    for (const r of finalized) {
      const k = r.departmentName || 'General';
      const entry = map.get(k) ?? { name: k.replace('School of ', ''), sum: 0, count: 0 };
      entry.sum += r.finalScore;
      entry.count += 1;
      map.set(k, entry);
    }
    return Array.from(map.values()).map((d) => ({
      department: d.name.length > 20 ? `${d.name.slice(0, 18)}…` : d.name,
      average: Number((d.sum / d.count).toFixed(1)),
      count: d.count,
    }));
  }, [finalized]);

  const periodTrend = useMemo(() => {
    const map = new Map<string, { title: string; sum: number; count: number }>();
    for (const r of finalized) {
      const entry = map.get(r.periodId) ?? { title: r.periodTitle.slice(0, 20), sum: 0, count: 0 };
      entry.sum += r.finalScore;
      entry.count += 1;
      map.set(r.periodId, entry);
    }
    return Array.from(map.values()).map((p) => ({
      period: p.title,
      average: Number((p.sum / p.count).toFixed(1)),
    }));
  }, [finalized]);

  const categoryBreakdown = useMemo(() => {
    const cats = ['Outstanding', 'Very Good', 'Good', 'Satisfactory', 'Needs Improvement'];
    return cats.map((c) => ({
      name: translateCategory(language, c),
      value: finalized.filter((r) => r.category === c).length,
    }));
  }, [finalized, language]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{t('navAnalytics')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            Role-scoped performance analytics with PDF and Excel institutional report exports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportSummaryReportPdf(
                filtered,
                'Institutional Performance Analytics Report',
                settings.institutionName
              )
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] disabled:opacity-50 rounded whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('exportPdf')}</span>
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportSummaryReportExcel(filtered)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>{t('exportExcel')}</span>
          </button>
        </div>
      </div>

      {/* Multi-Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white border border-slate-200 p-4 text-xs">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by employee..."
            className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded"
          />
        </div>
        <select
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded bg-white"
        >
          <option value="all">All Periods</option>
          {periods.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded bg-white"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded bg-white"
        >
          <option value="all">All Categories</option>
          <option value="Outstanding">Outstanding</option>
          <option value="Very Good">Very Good</option>
          <option value="Good">Good</option>
          <option value="Satisfactory">Satisfactory</option>
          <option value="Needs Improvement">Needs Improvement</option>
        </select>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 p-5">
          <div className="text-xs text-slate-500">Filtered Evaluations</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {filtered.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 p-5">
          <div className="text-xs text-slate-500">{t('averageScore')}</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#0b1f3a] mt-1.5">
            {avgFinal === '—' ? '—' : `${avgFinal}%`}
          </div>
        </div>
        <div className="bg-white border border-slate-200 p-5">
          <div className="text-xs text-slate-500">Outstanding / Very Good</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1.5">
            {finalized.filter((r) => r.category === 'Outstanding' || r.category === 'Very Good').length}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
            Department Performance Comparison
          </h3>
          {deptSummary.length === 0 ? (
            <p className="text-xs text-slate-500 py-14 text-center">{t('noRecords')}</p>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptSummary}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="average" fill="#1d4ed8" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
            Performance Trend Across Cycles
          </h3>
          {periodTrend.length === 0 ? (
            <p className="text-xs text-slate-500 py-14 text-center">{t('noRecords')}</p>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={periodTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="average" stroke="#0b1f3a" strokeWidth={2.5} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Category Distribution */}
      <div className="bg-white border border-slate-200 p-5">
        <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
          Score Category Distribution
        </h3>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={categoryBreakdown}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
              <Tooltip />
              <Bar dataKey="value" radius={[2, 2, 0, 0]}>
                {categoryBreakdown.map((entry, idx) => (
                  <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
