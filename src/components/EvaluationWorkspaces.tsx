import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Lock,
  PlusCircle,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  EvaluationCriterion,
  EvaluationForm,
  EvaluationPeriod,
  EvaluationSubmission,
  EvaluationType,
  EvaluatorAssignment,
  UserDirectoryEntry,
} from '../types/epes';
import {
  createAssignment,
  initializeDefaultFormsForPeriodAdmin,
  reopenEvaluationAdmin,
  saveEvaluationSubmission,
} from '../lib/epesService';

// ---------------------------------------------------------------------------
// 13. Self-Evaluation Form, 14. Peer Evaluation Form, 15. Superior & Student Forms
// ---------------------------------------------------------------------------
export function EvaluationWorkspacePage({
  evaluationType,
  assignments,
  evaluations,
  forms,
  criteria,
  periods,
  directory = [],
  preselectedAssignmentId,
  onRefresh,
}: {
  evaluationType: EvaluationType;
  assignments: EvaluatorAssignment[];
  evaluations: EvaluationSubmission[];
  forms: EvaluationForm[];
  criteria: EvaluationCriterion[];
  periods: EvaluationPeriod[];
  directory?: UserDirectoryEntry[];
  preselectedAssignmentId?: string;
  onRefresh: () => Promise<void>;
}) {
  const { profile, language, t, pushToast } = useApp();
  const isAdmin = profile?.role === 'admin';

  const myOwnTasks = useMemo(
    () =>
      assignments.filter(
        (a) =>
          a.evaluationType === evaluationType &&
          a.evaluatorId === profile?.uid &&
          (evaluationType === 'self'
            ? a.candidateId === profile?.uid
            : a.candidateId !== profile?.uid)
      ),
    [assignments, evaluationType, profile?.uid]
  );

  const allTypeTasks = useMemo(
    () => (isAdmin ? assignments.filter((a) => a.evaluationType === evaluationType) : myOwnTasks),
    [isAdmin, assignments, evaluationType, myOwnTasks]
  );

  const [adminScope, setAdminScope] = useState<'mine' | 'all'>('mine');

  useEffect(() => {
    if (!isAdmin) {
      setAdminScope('mine');
      return;
    }
    if (preselectedAssignmentId) {
      const inMine = myOwnTasks.some((tItem) => tItem.id === preselectedAssignmentId);
      if (!inMine && allTypeTasks.some((tItem) => tItem.id === preselectedAssignmentId)) {
        setAdminScope('all');
        return;
      }
    }
    if (myOwnTasks.length === 0 && allTypeTasks.length > 0) {
      setAdminScope('all');
    }
  }, [isAdmin, preselectedAssignmentId, myOwnTasks.length, allTypeTasks.length, evaluationType]);

  const visibleTasks = isAdmin && adminScope === 'all' ? allTypeTasks : myOwnTasks;

  const [selectedId, setSelectedId] = useState<string>(
    preselectedAssignmentId || visibleTasks[0]?.id || ''
  );

  useEffect(() => {
    if (preselectedAssignmentId && visibleTasks.some((tItem) => tItem.id === preselectedAssignmentId)) {
      setSelectedId(preselectedAssignmentId);
    } else if (!visibleTasks.some((tItem) => tItem.id === selectedId)) {
      setSelectedId(visibleTasks[0]?.id || '');
    }
  }, [preselectedAssignmentId, visibleTasks, selectedId]);

  const activeTask = visibleTasks.find((task) => task.id === selectedId) || null;
  const activePeriod = periods.find((p) => p.id === activeTask?.periodId) || null;
  const activeForm = forms.find((f) => f.id === activeTask?.formId) || null;
  const activeCriteria = useMemo(() => {
    if (!activeForm) return criteria.filter((c) => c.applicableTypes.includes(evaluationType));
    const list = activeForm.criteriaIds
      .map((cid) => criteria.find((c) => c.id === cid))
      .filter((c): c is EvaluationCriterion => Boolean(c));
    return list.length > 0 ? list : criteria.slice(0, 4);
  }, [activeForm, criteria, evaluationType]);

  const existingEval = useMemo(
    () => evaluations.find((e) => e.assignmentId === activeTask?.id) || null,
    [evaluations, activeTask?.id]
  );

  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [comments, setComments] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [saving, setSaving] = useState(false);
  const [editUnlocked, setEditUnlocked] = useState(false);

  // Admin inline Assign & Start modal state
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [modalPeriodId, setModalPeriodId] = useState('');
  const [modalCandidateId, setModalCandidateId] = useState('');
  const [modalEvaluatorId, setModalEvaluatorId] = useState('');
  const [generatingForms, setGeneratingForms] = useState(false);

  const typeLabel =
    evaluationType === 'self'
      ? 'Self-Evaluation'
      : evaluationType === 'peer'
        ? 'Peer Evaluation'
        : evaluationType === 'student'
          ? 'Student Evaluation'
          : 'Superior Assessment';

  const canEvaluatorEditSubmitted = Boolean(
    profile &&
      activeTask &&
      activeTask.evaluatorId === profile.uid &&
      (evaluationType === 'self'
        ? activeTask.candidateId === profile.uid && profile.role !== 'student'
        : activeTask.candidateId !== profile.uid &&
          (evaluationType === 'student' ? profile.role === 'student' : profile.role !== 'student')) &&
      activePeriod?.status === 'active'
  );

  useEffect(() => {
    setEditUnlocked(false);
  }, [activeTask?.id, existingEval?.status]);

  useEffect(() => {
    if (existingEval) {
      setRatings(existingEval.ratings || {});
      setComments(existingEval.comments || '');
      setRecommendations(existingEval.recommendations || '');
    } else {
      const defaults: Record<string, number> = {};
      for (const c of activeCriteria) {
        defaults[c.id] = 80;
      }
      setRatings(defaults);
      setComments('');
      setRecommendations('');
    }
  }, [existingEval?.id, existingEval?.updatedAt, activeTask?.id, activeCriteria.length]);

  const isLocked =
    existingEval?.status === 'submitted' && !((isAdmin || canEvaluatorEditSubmitted) && editUnlocked);

  const computedTotal = useMemo(() => {
    if (activeCriteria.length === 0) return 0;
    const totalWeight = activeCriteria.reduce((sum, c) => sum + c.weight, 0);
    if (totalWeight <= 0) return 0;
    const weighted = activeCriteria.reduce((sum, c) => {
      const score = ratings[c.id] ?? 0;
      return sum + (score * c.weight) / totalWeight;
    }, 0);
    return Number(Math.min(100, Math.max(0, weighted)).toFixed(2));
  }, [activeCriteria, ratings]);

  // Allow employees to start a self-evaluation on an active period if no task yet (never students)
  const availableSelfPeriod = useMemo(() => {
    if (evaluationType !== 'self' || !profile || profile.role === 'student') return null;
    for (const p of periods.filter((per) => per.status === 'active')) {
      const alreadyHas = myOwnTasks.some((mt) => mt.periodId === p.id);
      const publishedSelfForm = forms.find(
        (f) => f.periodId === p.id && f.evaluationType === 'self' && f.status === 'published'
      );
      if (!alreadyHas && publishedSelfForm) {
        return { period: p, form: publishedSelfForm };
      }
    }
    return null;
  }, [evaluationType, periods, myOwnTasks, forms, profile]);

  // Candidate & evaluator options for Admin quick-assign modal
  const activeEmployees = useMemo(
    () => directory.filter((u) => u.status === 'active' && u.role !== 'student'),
    [directory]
  );

  const modalEvaluatorOptions = useMemo(() => {
    if (evaluationType === 'self') return activeEmployees;
    if (evaluationType === 'student') {
      return directory.filter((u) => u.status === 'active' && u.role === 'student');
    }
    const nonSelf = activeEmployees.filter((u) => u.uid !== modalCandidateId);
    if (evaluationType === 'superior') {
      return [...nonSelf].sort((a, b) => {
        const scoreA = a.role === 'superior' ? 0 : a.role === 'admin' ? 1 : 2;
        const scoreB = b.role === 'superior' ? 0 : b.role === 'admin' ? 1 : 2;
        return scoreA - scoreB || a.fullName.localeCompare(b.fullName);
      });
    }
    return nonSelf;
  }, [evaluationType, directory, activeEmployees, modalCandidateId]);

  const modalMatchingForm = useMemo(
    () =>
      forms.find(
        (f) =>
          f.periodId === modalPeriodId &&
          f.evaluationType === evaluationType &&
          f.status === 'published'
      ) ||
      forms.find((f) => f.periodId === modalPeriodId && f.evaluationType === evaluationType) ||
      null,
    [forms, modalPeriodId, evaluationType]
  );

  const openQuickAssignModal = () => {
    const defaultPeriod = periods.find((p) => p.status === 'active') || periods[0];
    const defaultCandidate = activeEmployees[0];
    setModalPeriodId(defaultPeriod?.id || '');
    setModalCandidateId(defaultCandidate?.uid || '');
    if (evaluationType === 'self') {
      setModalEvaluatorId(defaultCandidate?.uid || '');
    } else if (evaluationType === 'student') {
      const firstStudent = directory.find((u) => u.status === 'active' && u.role === 'student');
      setModalEvaluatorId(firstStudent?.uid || '');
    } else {
      const others = activeEmployees.filter((u) => u.uid !== defaultCandidate?.uid);
      const preferred =
        evaluationType === 'superior'
          ? others.find((u) => u.role === 'superior') || others[0]
          : others[0];
      setModalEvaluatorId(preferred?.uid || '');
    }
    setAssignModalOpen(true);
  };

  const handleGenerateModalForms = async () => {
    if (!profile || !isAdmin) return;
    const targetPeriod = periods.find((p) => p.id === modalPeriodId);
    if (!targetPeriod) return;
    setGeneratingForms(true);
    try {
      const created = await initializeDefaultFormsForPeriodAdmin({
        period: targetPeriod,
        existingCriteria: criteria,
        existingForms: forms,
        actor: profile,
      });
      await onRefresh();
      pushToast(
        'success',
        created > 0
          ? `Published ${created} standard form(s) for ${targetPeriod.title}.`
          : 'Standard forms are already available for this period.'
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? `Could not generate forms: ${err.message}` : 'Could not generate forms.'
      );
    } finally {
      setGeneratingForms(false);
    }
  };

  const handleQuickAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isAdmin) return;
    const period = periods.find((p) => p.id === modalPeriodId);
    const candidate = activeEmployees.find((u) => u.uid === modalCandidateId);
    const evaluator =
      evaluationType === 'self'
        ? candidate
        : modalEvaluatorOptions.find((u) => u.uid === modalEvaluatorId);

    if (!period || !candidate || !evaluator) {
      pushToast('error', 'Please select a valid period, employee, and evaluator.');
      return;
    }
    if (!modalMatchingForm) {
      pushToast('error', `No ${typeLabel} form exists for this period yet. Click "Generate Standard Forms" first.`);
      return;
    }
    if (evaluationType !== 'self' && candidate.uid === evaluator.uid) {
      pushToast('error', 'Evaluator and candidate must be different people.');
      return;
    }

    setSaving(true);
    try {
      const res = await createAssignment(
        {
          periodId: period.id,
          formId: modalMatchingForm.id,
          candidateId: candidate.uid,
          candidateName: candidate.fullName,
          candidateDepartmentId: candidate.departmentId,
          candidateDepartmentName: candidate.departmentName,
          evaluatorId: evaluator.uid,
          evaluatorName: evaluator.fullName,
          evaluationType,
          status: 'in_progress',
          dueDate: period.endDate,
          isDemo: false,
        },
        profile
      );
      await onRefresh();
      setAdminScope(evaluator.uid === profile.uid ? 'mine' : 'all');
      setSelectedId(res.id);
      setAssignModalOpen(false);
      pushToast(
        'success',
        res.alreadyExisted
          ? `${typeLabel} assignment already exists — opened it for you.`
          : `${typeLabel} assigned and opened for ${candidate.fullName}.`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? `Could not create assignment: ${err.message}` : 'Could not create assignment.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStartSelfEval = async () => {
    if (!profile || !availableSelfPeriod) return;
    setSaving(true);
    try {
      const res = await createAssignment(
        {
          periodId: availableSelfPeriod.period.id,
          formId: availableSelfPeriod.form.id,
          candidateId: profile.uid,
          candidateName: profile.fullName,
          candidateDepartmentId: profile.departmentId,
          candidateDepartmentName: profile.departmentName,
          evaluatorId: profile.uid,
          evaluatorName: profile.fullName,
          evaluationType: 'self',
          status: 'in_progress',
          dueDate: availableSelfPeriod.period.endDate,
          isDemo: false,
        },
        profile
      );
      await onRefresh();
      setAdminScope('mine');
      setSelectedId(res.id);
      pushToast('success', 'Self-evaluation started for active period.');
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? `Could not initialize self-evaluation: ${err.message}`
          : 'Could not initialize self-evaluation.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReopenCurrent = async () => {
    if (!profile || !existingEval || !isAdmin) return;
    setSaving(true);
    try {
      await reopenEvaluationAdmin(existingEval, profile);
      setEditUnlocked(false);
      await onRefresh();
      pushToast('info', 'Evaluation reopened for editing.');
    } catch {
      pushToast('error', 'Could not reopen evaluation.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (status: 'draft' | 'submitted') => {
    if (!profile || !activeTask) return;
    if (status === 'submitted' && comments.trim().length < 10) {
      pushToast('error', 'Please provide written supporting comments (at least 10 characters) before final submission.');
      return;
    }
    setSaving(true);
    try {
      await saveEvaluationSubmission({
        assignment: activeTask,
        ratings,
        totalScore: computedTotal,
        comments,
        recommendations,
        status,
        actor: profile,
      });
      const wasUnlockedEdit = editUnlocked;
      setEditUnlocked(false);
      await onRefresh();
      pushToast(
        'success',
        wasUnlockedEdit
          ? canEvaluatorEditSubmitted && !isAdmin
            ? `Your ${typeLabel.toLowerCase()} marks have been updated.`
            : 'Evaluation changes saved.'
          : status === 'submitted'
            ? activePeriod?.status === 'active'
              ? `${typeLabel} submitted. You can still edit your marks while the evaluation period is active.`
              : 'Final evaluation submitted and locked.'
            : 'Evaluation draft saved safely.'
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? `Failed to save evaluation: ${err.message}` : 'Failed to save evaluation.'
      );
    } finally {
      setSaving(false);
    }
  };

  const heading =
    evaluationType === 'self'
      ? t('navSelfEval')
      : evaluationType === 'peer'
        ? t('navPeerEval')
        : evaluationType === 'student'
          ? t('navStudentEval')
          : t('navSuperiorEval');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{heading}</h2>
          <p className="text-xs text-slate-500 mt-1">
            {evaluationType === 'self'
              ? 'Rate your own performance across ASTU criteria, save drafts anytime, and edit your marks while the period is active.'
              : evaluationType === 'peer'
                ? 'Only colleagues explicitly assigned to you can be rated here. Your identity is withheld and marks can be edited while the period is active.'
                : evaluationType === 'student'
                  ? 'Only employees explicitly assigned to you as a student can be evaluated here. Your identity is withheld and marks can be edited while the period is active.'
                  : 'Conduct managerial assessments for employees assigned to you, provide development recommendations, and update marks while the period is active.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && allTypeTasks.length > 0 && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded text-xs">
              <button
                type="button"
                onClick={() => setAdminScope('mine')}
                className={`px-2.5 py-1 font-medium rounded whitespace-nowrap ${
                  adminScope === 'mine' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                My Assigned ({myOwnTasks.length})
              </button>
              <button
                type="button"
                onClick={() => setAdminScope('all')}
                className={`px-2.5 py-1 font-medium rounded whitespace-nowrap ${
                  adminScope === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                All Assigned ({allTypeTasks.length})
              </button>
            </div>
          )}

          {isAdmin && periods.length > 0 && (
            <button
              type="button"
              onClick={openQuickAssignModal}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Assign &amp; Start {typeLabel}</span>
            </button>
          )}

          {availableSelfPeriod && (
            <button
              type="button"
              disabled={saving}
              onClick={handleStartSelfEval}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Start Self-Evaluation ({availableSelfPeriod.period.academicYear})</span>
            </button>
          )}
        </div>
      </div>

      {evaluationType !== 'self' && (
        <div className="bg-white border border-slate-200 p-4 flex items-start gap-3">
          <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-600 leading-relaxed">
            <span className="font-semibold text-slate-900">
              Assigned-Only Access &amp; {t('confidentialityTitle')}:{' '}
            </span>
            Only evaluators linked by Administration in the assignment matrix can rate an assigned employee. {t('confidentialityDesc')}
          </div>
        </div>
      )}

      {visibleTasks.length === 0 ? (
        <div className="bg-white border border-slate-200 p-10 text-center text-xs text-slate-500 space-y-3">
          <p>
            {evaluationType === 'self'
              ? 'No self-evaluation assignment started yet for an active period.'
              : evaluationType === 'student'
                ? 'No employees are currently assigned for student evaluation. Link a student evaluator to an employee to begin.'
                : evaluationType === 'superior'
                  ? 'No employees are currently assigned for superior assessment. Link a superior evaluator to an employee to begin.'
                  : 'No colleagues are currently assigned for peer evaluation. Only assigned evaluators can rate another employee.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {availableSelfPeriod && (
              <button
                type="button"
                onClick={handleStartSelfEval}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded"
              >
                Start Active Self-Evaluation
              </button>
            )}
            {isAdmin && periods.length > 0 && (
              <button
                type="button"
                onClick={openQuickAssignModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Assign &amp; Start {typeLabel}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Task Selector */}
          <div className="lg:col-span-4 bg-white border border-slate-200 divide-y divide-slate-100">
            <div className="px-4 py-3 bg-slate-50 text-xs font-semibold text-slate-700">
              {isAdmin && adminScope === 'all'
                ? `All ${typeLabel}s (${visibleTasks.length})`
                : evaluationType === 'self'
                  ? `My Self-Evaluations (${visibleTasks.length})`
                  : evaluationType === 'student'
                    ? `Assigned Employees (${visibleTasks.length})`
                    : evaluationType === 'superior'
                      ? `Assigned Direct Reports (${visibleTasks.length})`
                      : `Assigned Colleagues (${visibleTasks.length})`}
            </div>
            {visibleTasks.map((task) => {
              const selected = task.id === activeTask?.id;
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => setSelectedId(task.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    selected ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {task.candidateName}
                    </span>
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap ${
                        task.status === 'completed' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {task.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1 truncate">
                    {task.candidateDepartmentName}
                  </div>
                  {isAdmin && adminScope === 'all' && (
                    <div className="text-[11px] text-blue-800 mt-0.5 truncate">
                      Evaluator: {task.evaluatorName}
                    </div>
                  )}
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                    Due {task.dueDate}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Evaluation Form */}
          {activeTask && (
            <div className="lg:col-span-8 bg-white border border-slate-200 p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <div className="text-xs text-slate-500">
                    {activeForm
                      ? language === 'am' && activeForm.titleAm
                        ? activeForm.titleAm
                        : activeForm.title
                      : heading}
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                    {activeTask.candidateName}
                  </h3>
                  <div className="text-xs text-slate-600 mt-1">
                    {activeTask.candidateDepartmentName} · Due{' '}
                    <span className="font-mono tabular-nums">{activeTask.dueDate}</span>
                    {isAdmin && activeTask.evaluatorId !== profile?.uid && (
                      <span className="ml-2 text-blue-800 font-medium">
                        · Evaluator: {activeTask.evaluatorName}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-left sm:text-right shrink-0">
                  <div className="text-xs text-slate-500">Calculated Form Score</div>
                  <div className="font-mono tabular-nums text-2xl font-bold text-[#0b1f3a]">
                    {computedTotal.toFixed(1)}
                    <span className="text-sm font-normal text-slate-500"> / 100</span>
                  </div>
                </div>
              </div>

              {activeForm && (
                <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3.5 border border-slate-200">
                  {language === 'am' && activeForm.instructionsAm
                    ? activeForm.instructionsAm
                    : activeForm.instructions}
                </p>
              )}

              {isLocked && (
                <div className="p-3.5 border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                    <span>
                      {canEvaluatorEditSubmitted
                        ? `Your ${typeLabel.toLowerCase()} has been submitted. You can still edit your marks while the evaluation period is active.`
                        : 'This evaluation has been submitted and locked. Only an Administrator may edit or reopen it.'}
                    </span>
                  </div>
                  {(isAdmin || canEvaluatorEditSubmitted) && existingEval && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditUnlocked(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{canEvaluatorEditSubmitted && !isAdmin ? 'Edit My Marks' : 'Edit Evaluation'}</span>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleReopenCurrent}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-50 rounded"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{t('reopen')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(isAdmin || canEvaluatorEditSubmitted) && editUnlocked && (
                <div className="p-3.5 border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-center justify-between gap-3">
                  <span>
                    {canEvaluatorEditSubmitted && !isAdmin
                      ? `${typeLabel} Edit Mode — update your criterion marks, comments, or recommendations below and save your updated marks.`
                      : 'Administrator Edit Mode active — update criterion ratings, comments, or recommendations below and save.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditUnlocked(false)}
                    className="px-2.5 py-1 text-xs font-medium text-amber-900 border border-amber-300 bg-white rounded shrink-0"
                  >
                    {t('cancel')}
                  </button>
                </div>
              )}

              {/* Criteria Rating Rows */}
              <div className="space-y-5">
                {activeCriteria.map((criterion, idx) => {
                  const val = ratings[criterion.id] ?? 80;
                  return (
                    <div key={criterion.id} className="pb-5 border-b border-slate-100 last:border-b-0">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            {idx + 1}. {language === 'am' && criterion.titleAm ? criterion.titleAm : criterion.title}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {language === 'am' && criterion.descriptionAm
                              ? criterion.descriptionAm
                              : criterion.description}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-slate-500">Weight {criterion.weight}%</span>
                          <input
                            type="number"
                            min={0}
                            max={criterion.maxScore}
                            disabled={isLocked}
                            value={val}
                            onChange={(e) => {
                              const num = Math.min(criterion.maxScore, Math.max(0, Number(e.target.value) || 0));
                              setRatings((prev) => ({ ...prev, [criterion.id]: num }));
                            }}
                            className="w-20 px-2.5 py-1.5 text-right text-sm font-mono tabular-nums font-semibold border border-slate-300 rounded disabled:bg-slate-100"
                          />
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={criterion.maxScore}
                        disabled={isLocked}
                        value={val}
                        onChange={(e) =>
                          setRatings((prev) => ({ ...prev, [criterion.id]: Number(e.target.value) }))
                        }
                        className="w-full accent-blue-700 cursor-pointer disabled:opacity-50"
                      />
                      <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                        <span>0</span>
                        <span>60 (Satisfactory)</span>
                        <span>80 (Very Good)</span>
                        <span>100 (Outstanding)</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Written Comments & Recommendations */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {evaluationType === 'self'
                      ? 'Supporting Explanations & Key Achievements'
                      : 'Confidential Performance Comments'}
                  </label>
                  <textarea
                    rows={4}
                    disabled={isLocked}
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    placeholder="Provide objective, evidence-based comments..."
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {evaluationType === 'superior'
                      ? 'Constructive Recommendations & Development Plan'
                      : 'Optional Suggestions / Development Notes'}
                  </label>
                  <textarea
                    rows={3}
                    disabled={isLocked}
                    value={recommendations}
                    onChange={(e) => setRecommendations(e.target.value)}
                    placeholder="Actionable recommendations for growth, training, or departmental collaboration..."
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              {!isLocked && (
                <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave('draft')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{t('saveDraft')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave('submitted')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {saving ? t('loading') : editUnlocked ? 'Save Updated Marks' : t('submitFinal')}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Admin Inline Assign & Start Modal */}
      {isAdmin && assignModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleQuickAssignSubmit}
            className="bg-white border border-slate-200 max-w-lg w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Assign &amp; Start {typeLabel}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {evaluationType === 'student'
                    ? 'Link a student evaluator to an ASTU employee (students evaluate employees only).'
                    : evaluationType === 'superior'
                      ? 'Assign a superior or department head to assess an employee.'
                      : evaluationType === 'peer'
                        ? 'Link an assigned peer colleague to evaluate an employee.'
                        : 'Initialize a self-evaluation task for an employee.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Evaluation Period</label>
              <select
                required
                value={modalPeriodId}
                onChange={(e) => setModalPeriodId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              >
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.academicYear} · {p.status})
                  </option>
                ))}
              </select>
            </div>

            {!modalMatchingForm && modalPeriodId && (
              <div className="p-3 border border-amber-200 bg-amber-50 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>No {typeLabel} form is published for this period yet.</span>
                <button
                  type="button"
                  disabled={generatingForms}
                  onClick={handleGenerateModalForms}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white bg-amber-700 hover:bg-amber-800 rounded whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{generatingForms ? 'Generating...' : 'Generate Standard Forms'}</span>
                </button>
              </div>
            )}

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Employee to Evaluate (Candidate)
              </label>
              <select
                required
                value={modalCandidateId}
                onChange={(e) => {
                  const nextCand = e.target.value;
                  setModalCandidateId(nextCand);
                  if (evaluationType === 'self') {
                    setModalEvaluatorId(nextCand);
                  } else if (modalEvaluatorId === nextCand) {
                    const fallback = modalEvaluatorOptions.find((u) => u.uid !== nextCand);
                    setModalEvaluatorId(fallback?.uid || '');
                  }
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              >
                {activeEmployees.length === 0 ? (
                  <option value="">No active employees found</option>
                ) : (
                  activeEmployees.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.fullName} — {u.departmentName} ({u.role})
                    </option>
                  ))
                )}
              </select>
            </div>

            {evaluationType !== 'self' && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {evaluationType === 'student'
                    ? 'Assigned Student Evaluator'
                    : evaluationType === 'superior'
                      ? 'Assigned Superior / Manager Evaluator'
                      : 'Assigned Peer Evaluator'}
                </label>
                <select
                  required
                  value={modalEvaluatorId}
                  onChange={(e) => setModalEvaluatorId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  {modalEvaluatorOptions.length === 0 ? (
                    <option value="">
                      {evaluationType === 'student'
                        ? 'No active student accounts — assign Student role in Employee Management'
                        : 'No eligible evaluators available'}
                    </option>
                  ) : (
                    modalEvaluatorOptions.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.fullName} — {u.departmentName} ({u.role})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="px-4 py-2 text-slate-700 border border-slate-300 hover:bg-slate-50 rounded"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={
                  saving ||
                  !modalMatchingForm ||
                  !modalCandidateId ||
                  (evaluationType !== 'self' && !modalEvaluatorId)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0b1f3a] hover:bg-[#122d52] disabled:opacity-50 rounded"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{saving ? t('loading') : `Assign & Open ${typeLabel}`}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

