import React, { useState } from 'react';
import { CalendarRange, Check, Edit3, GraduationCap, Layers, Plus, Trash2, UserCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  EvaluationCriterion,
  EvaluationForm,
  EvaluationPeriod,
  EvaluationType,
  EvaluatorAssignment,
  ScoringConfigStatus,
  UserProfile,
} from '../types/epes';
import {
  createAssignment,
  deleteAssignment,
  deleteCriterion,
  initializeDefaultFormsForPeriodAdmin,
  saveCriterion,
  saveEvaluationPeriod,
  saveForm,
  seedStudentCriteriaAdmin,
} from '../lib/epesService';

// ---------------------------------------------------------------------------
// 9. Evaluation Period Management
// ---------------------------------------------------------------------------
export function EvaluationPeriodManagementPage({
  periods,
  onRefresh,
}: {
  periods: EvaluationPeriod[];
  onRefresh: () => Promise<void>;
}) {
  const { profile, language, t, pushToast } = useApp();
  const [editing, setEditing] = useState<Partial<EvaluationPeriod> | null>(null);
  const [saving, setSaving] = useState(false);

  const toggleType = (type: EvaluationType) => {
    if (!editing) return;
    const current = editing.enabledTypes || ['self', 'peer', 'superior'];
    const next = current.includes(type) ? current.filter((x) => x !== type) : [...current, type];
    if (next.length === 0) return;
    setEditing({ ...editing, enabledTypes: next });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editing?.title || !editing?.startDate || !editing?.endDate) {
      pushToast('error', 'Title, start date, and end date are required.');
      return;
    }
    if (editing.endDate < editing.startDate) {
      pushToast('error', 'End date must be on or after the start date.');
      return;
    }
    setSaving(true);
    try {
      await saveEvaluationPeriod(
        {
          title: editing.title,
          titleAm: editing.titleAm || '',
          academicYear: editing.academicYear || '2026/2027',
          startDate: editing.startDate,
          endDate: editing.endDate,
          status: (editing.status || 'upcoming') as EvaluationPeriod['status'],
          enabledTypes: editing.enabledTypes || ['self', 'peer', 'superior'],
          scoringConfigStatus: (editing.scoringConfigStatus || 'provisional') as ScoringConfigStatus,
          isDemo: Boolean(editing.isDemo),
        },
        profile,
        editing.id
      );
      setEditing(null);
      await onRefresh();
      pushToast('success', editing.id ? 'Evaluation period updated.' : 'Evaluation period created.');
    } catch {
      pushToast('error', 'Could not save evaluation period.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{t('navPeriods')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            Configure academic evaluation cycles, deadlines, enabled evaluation types, and approval status
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setEditing({
              title: '',
              titleAm: '',
              academicYear: '2026/2027',
              startDate: new Date().toISOString().slice(0, 10),
              endDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
              status: 'active',
              enabledTypes: ['self', 'peer', 'superior', 'student'],
              scoringConfigStatus: 'provisional',
              isDemo: false,
            })
          }
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Create Evaluation Period</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="py-3 px-4 font-medium">Period Title</th>
              <th className="py-3 px-4 font-medium">Academic Year</th>
              <th className="py-3 px-4 font-medium">Start — Deadline</th>
              <th className="py-3 px-4 font-medium">Enabled Types</th>
              <th className="py-3 px-4 font-medium">Scoring Status</th>
              <th className="py-3 px-4 font-medium">Cycle Status</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {periods.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-500">
                  {t('noRecords')}
                </td>
              </tr>
            ) : (
              periods.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-medium text-slate-900">
                    {language === 'am' && p.titleAm ? p.titleAm : p.title}
                    {p.isDemo && <span className="ml-2 text-[11px] text-amber-700">· Demo</span>}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700">{p.academicYear}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {p.startDate} — {p.endDate}
                  </td>
                  <td className="py-3 px-4 text-slate-600 capitalize">{p.enabledTypes.join(' · ')}</td>
                  <td className="py-3 px-4 text-slate-700">
                    {p.scoringConfigStatus === 'approved' ? t('config_approved') : t('config_provisional')}
                  </td>
                  <td className="py-3 px-4 font-medium">
                    <span
                      className={
                        p.status === 'active'
                          ? 'text-emerald-700'
                          : p.status === 'upcoming'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setEditing(p)}
                      className="text-blue-700 hover:underline font-medium"
                    >
                      {t('edit')}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <CalendarRange className="w-4 h-4 text-blue-700" />
              <span>{editing.id ? 'Edit Evaluation Period' : 'New Evaluation Period'}</span>
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Period Title (English)</label>
                <input
                  required
                  value={editing.title || ''}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Period Title (አማርኛ)</label>
                <input
                  value={editing.titleAm || ''}
                  onChange={(e) => setEditing({ ...editing, titleAm: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Academic Year</label>
                  <input
                    required
                    value={editing.academicYear || ''}
                    onChange={(e) => setEditing({ ...editing, academicYear: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    required
                    value={editing.startDate || ''}
                    onChange={(e) => setEditing({ ...editing, startDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Deadline</label>
                  <input
                    type="date"
                    required
                    value={editing.endDate || ''}
                    onChange={(e) => setEditing({ ...editing, endDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Cycle Status</label>
                  <select
                    value={editing.status || 'active'}
                    onChange={(e) =>
                      setEditing({ ...editing, status: e.target.value as EvaluationPeriod['status'] })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="upcoming">Upcoming</option>
                    <option value="active">Active</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Scoring Governance</label>
                  <select
                    value={editing.scoringConfigStatus || 'provisional'}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        scoringConfigStatus: e.target.value as ScoringConfigStatus,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="provisional">Provisional Defaults</option>
                    <option value="approved">Institutionally Approved</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1.5">Enabled Evaluation Types</label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {(['self', 'peer', 'superior', 'student'] as EvaluationType[]).map((type) => {
                    const active = (editing.enabledTypes || []).includes(type);
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => toggleType(type)}
                        className={`px-3 py-1.5 border rounded capitalize text-xs font-medium ${
                          active
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-white text-slate-600 border-slate-300'
                        }`}
                      >
                        {type}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded"
              >
                {saving ? t('loading') : t('save')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 10. Evaluation Criteria Management
// ---------------------------------------------------------------------------
export function EvaluationCriteriaManagementPage({
  criteria,
  onRefresh,
}: {
  criteria: EvaluationCriterion[];
  onRefresh: () => Promise<void>;
}) {
  const { profile, language, t, pushToast } = useApp();
  const [editing, setEditing] = useState<Partial<EvaluationCriterion> | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | EvaluationType>('all');
  const [saving, setSaving] = useState(false);
  const [seedingStudent, setSeedingStudent] = useState(false);

  const filteredCriteria = criteria.filter((c) =>
    typeFilter === 'all' ? true : c.applicableTypes.includes(typeFilter)
  );

  const toggleApplicableType = (type: EvaluationType) => {
    if (!editing) return;
    const current = editing.applicableTypes || ['self', 'peer', 'superior'];
    const next = current.includes(type) ? current.filter((x) => x !== type) : [...current, type];
    if (next.length === 0) return;
    setEditing({ ...editing, applicableTypes: next });
  };

  const handleSeedStudentCriteria = async () => {
    if (!profile) return;
    setSeedingStudent(true);
    try {
      const count = await seedStudentCriteriaAdmin(profile);
      await onRefresh();
      pushToast('success', `Loaded ${count} standard ASTU student-to-employee evaluation criteria.`);
    } catch {
      pushToast('error', 'Failed to load student evaluation criteria.');
    } finally {
      setSeedingStudent(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editing?.title || !editing?.category) {
      pushToast('error', 'Title and category are required.');
      return;
    }
    setSaving(true);
    try {
      await saveCriterion(
        {
          title: editing.title,
          titleAm: editing.titleAm || '',
          description: editing.description || '',
          descriptionAm: editing.descriptionAm || '',
          category: editing.category,
          maxScore: Number(editing.maxScore || 100),
          weight: Number(editing.weight || 25),
          applicableTypes:
            editing.applicableTypes && editing.applicableTypes.length > 0
              ? editing.applicableTypes
              : ['self', 'peer', 'superior'],
          isActive: editing.isActive ?? true,
          isDemo: Boolean(editing.isDemo),
        },
        profile,
        editing.id
      );
      setEditing(null);
      await onRefresh();
      pushToast('success', editing.id ? 'Criterion updated.' : 'Criterion created.');
    } catch {
      pushToast('error', 'Failed to save criterion.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!profile) return;
    try {
      await deleteCriterion(id, profile);
      await onRefresh();
      pushToast('info', 'Criterion deleted.');
    } catch {
      pushToast('error', 'Failed to delete criterion.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{t('navCriteria')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            Define bilingual institutional performance indicators for Self, Peer, Superior, and Student evaluations
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={seedingStudent}
            onClick={handleSeedStudentCriteria}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0b1f3a] bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded whitespace-nowrap"
          >
            <GraduationCap className="w-4 h-4 text-blue-700" />
            <span>{seedingStudent ? t('loading') : 'Add Standard Student Criteria'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setEditing({
                title: '',
                titleAm: '',
                description: '',
                descriptionAm: '',
                category: typeFilter === 'student' ? 'Student Feedback' : 'Core Competency',
                maxScore: 100,
                weight: 25,
                applicableTypes:
                  typeFilter === 'student' ? ['student'] : ['self', 'peer', 'superior'],
                isActive: true,
                isDemo: false,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Criterion</span>
          </button>
        </div>
      </div>

      {/* Evaluation Type Filter */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded w-fit">
        {(['all', 'self', 'peer', 'superior', 'student'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setTypeFilter(tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded capitalize transition-colors ${
              typeFilter === tab
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab === 'all' ? 'All Criteria' : `${tab} Evaluation`}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="py-3 px-4 font-medium">Performance Indicator</th>
              <th className="py-3 px-4 font-medium">Category</th>
              <th className="py-3 px-4 font-medium">Applicable Types</th>
              <th className="py-3 px-4 font-medium text-right">Weight</th>
              <th className="py-3 px-4 font-medium text-right">Max</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredCriteria.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500">
                  {t('noRecords')}
                </td>
              </tr>
            ) : (
              filteredCriteria.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 max-w-md">
                    <div className="font-medium text-slate-900">
                      {language === 'am' && c.titleAm ? c.titleAm : c.title}
                    </div>
                    <div className="text-slate-500 mt-0.5 line-clamp-2">
                      {language === 'am' && c.descriptionAm ? c.descriptionAm : c.description}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{c.category}</td>
                  <td className="py-3 px-4 text-slate-600 capitalize whitespace-nowrap">
                    {c.applicableTypes.join(' · ')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                    {c.weight}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                    {c.maxScore}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setEditing(c)}
                        className="text-blue-700 hover:underline font-medium"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c.id)}
                        className="text-red-600 hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white border border-slate-200 max-w-lg w-full p-6 space-y-3.5 text-xs max-h-[90vh] overflow-y-auto">
            <h3 className="font-display text-base font-semibold text-slate-900">
              {editing.id ? 'Edit Evaluation Criterion' : 'New Evaluation Criterion'}
            </h3>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Criterion Title (English)</label>
              <input
                required
                value={editing.title || ''}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Criterion Title (አማርኛ)</label>
              <input
                value={editing.titleAm || ''}
                onChange={(e) => setEditing({ ...editing, titleAm: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Category</label>
                <input
                  required
                  value={editing.category || ''}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Weight (%)</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={editing.weight ?? 25}
                  onChange={(e) => setEditing({ ...editing, weight: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Max Score</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={editing.maxScore ?? 100}
                  onChange={(e) => setEditing({ ...editing, maxScore: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Applicable Evaluation Types</label>
              <div className="flex flex-wrap items-center gap-2">
                {(['self', 'peer', 'superior', 'student'] as EvaluationType[]).map((type) => {
                  const active = (editing.applicableTypes || []).includes(type);
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => toggleApplicableType(type)}
                      className={`px-3 py-1.5 border rounded capitalize text-xs font-medium ${
                        active
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-600 border-slate-300'
                      }`}
                    >
                      {type}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Description (English)</label>
              <textarea
                rows={2}
                value={editing.description || ''}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Description (አማርኛ)</label>
              <textarea
                rows={2}
                value={editing.descriptionAm || ''}
                onChange={(e) => setEditing({ ...editing, descriptionAm: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded"
              >
                {saving ? t('loading') : t('save')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 11. Evaluation Form Builder
// ---------------------------------------------------------------------------
export function EvaluationFormBuilderPage({
  forms,
  periods,
  criteria,
  onRefresh,
}: {
  forms: EvaluationForm[];
  periods: EvaluationPeriod[];
  criteria: EvaluationCriterion[];
  onRefresh: () => Promise<void>;
}) {
  const { profile, language, t, pushToast } = useApp();
  const [editing, setEditing] = useState<Partial<EvaluationForm> | null>(null);
  const [saving, setSaving] = useState(false);
  const [initializingForms, setInitializingForms] = useState(false);
  const [initPeriodId, setInitPeriodId] = useState('');

  const activePeriod = periods.find((p) => p.status === 'active') || periods[0];
  const effectiveInitPeriod = periods.find((p) => p.id === initPeriodId) || activePeriod;

  const handleInitializeDefaultForms = async () => {
    if (!profile || !effectiveInitPeriod) {
      pushToast('error', 'Create an evaluation period first before generating forms.');
      return;
    }
    setInitializingForms(true);
    try {
      const created = await initializeDefaultFormsForPeriodAdmin({
        period: effectiveInitPeriod,
        existingCriteria: criteria,
        existingForms: forms,
        actor: profile,
      });
      await onRefresh();
      pushToast(
        'success',
        created > 0
          ? `Created ${created} published evaluation form(s) for ${effectiveInitPeriod.title}.`
          : `All standard Self, Peer, Superior, and Student forms already exist for ${effectiveInitPeriod.title}.`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? `Failed to generate default forms: ${err.message}`
          : 'Failed to generate default forms.'
      );
    } finally {
      setInitializingForms(false);
    }
  };

  const toggleCriterion = (id: string) => {
    if (!editing) return;
    const current = editing.criteriaIds || [];
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    setEditing({ ...editing, criteriaIds: next });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editing?.title || !editing?.periodId || !(editing.criteriaIds?.length)) {
      pushToast('error', 'Select a period, title, and at least one criterion.');
      return;
    }
    setSaving(true);
    try {
      await saveForm(
        {
          title: editing.title,
          titleAm: editing.titleAm || '',
          evaluationType: (editing.evaluationType || 'self') as EvaluationType,
          periodId: editing.periodId,
          criteriaIds: editing.criteriaIds,
          instructions: editing.instructions || '',
          instructionsAm: editing.instructionsAm || '',
          status: (editing.status || 'published') as EvaluationForm['status'],
          isDemo: Boolean(editing.isDemo),
        },
        profile,
        editing.id
      );
      setEditing(null);
      await onRefresh();
      pushToast('success', editing.id ? 'Evaluation form updated.' : 'Evaluation form created.');
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? `Could not save evaluation form: ${err.message}`
          : 'Could not save evaluation form.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{t('navForms')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            Assemble customizable Self, Peer, Superior, and Student evaluation forms from active criteria
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {periods.length > 1 && (
            <select
              value={effectiveInitPeriod?.id || ''}
              onChange={(e) => setInitPeriodId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded bg-white"
              aria-label="Target period for standard forms"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={initializingForms || periods.length === 0}
            onClick={handleInitializeDefaultForms}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0b1f3a] bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded whitespace-nowrap"
          >
            <Layers className="w-4 h-4 text-blue-700" />
            <span>{initializingForms ? t('loading') : 'Generate Standard Forms'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setEditing({
                title: '',
                titleAm: '',
                evaluationType: 'self',
                periodId: effectiveInitPeriod?.id || periods[0]?.id || '',
                criteriaIds: criteria.slice(0, 4).map((c) => c.id),
                instructions: 'Rate each criterion objectively from 0 to 100 and include written context.',
                instructionsAm: 'እያንዳንዱን መስፈርት ከ0 እስከ 100 ይመዝኑና ማብራሪያ ያክሉ።',
                status: 'published',
                isDemo: false,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Build New Form</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {forms.length === 0 ? (
          <div className="md:col-span-2 xl:col-span-3 bg-white border border-slate-200 p-10 text-center space-y-4">
            <p className="text-xs text-slate-600">
              {periods.length === 0
                ? 'Create an evaluation period first in Evaluation Periods, then generate Self, Peer, Superior, and Student forms.'
                : `No evaluation forms are published yet. Generate standard Self, Peer, Superior, and Student forms for ${effectiveInitPeriod?.title || 'the active period'} in one click.`}
            </p>
            {periods.length > 0 && (
              <button
                type="button"
                disabled={initializingForms}
                onClick={handleInitializeDefaultForms}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded"
              >
                <Layers className="w-4 h-4" />
                <span>{initializingForms ? t('loading') : 'Generate Standard Forms'}</span>
              </button>
            )}
          </div>
        ) : (
          forms.map((f) => {
            const period = periods.find((p) => p.id === f.periodId);
            return (
              <div key={f.id} className="bg-white border border-slate-200 p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="text-xs text-blue-700 font-medium capitalize">
                    {f.evaluationType} Evaluation · {f.status}
                  </div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 mt-1">
                    {language === 'am' && f.titleAm ? f.titleAm : f.title}
                  </h3>
                  <div className="text-xs text-slate-500 mt-1">
                    {period?.title || f.periodId}
                  </div>
                  <p className="text-xs text-slate-600 mt-3 line-clamp-2">{f.instructions}</p>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="font-mono tabular-nums text-slate-600">
                    {f.criteriaIds.length} criteria
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditing(f)}
                    className="text-blue-700 hover:underline font-medium"
                  >
                    Configure Form
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white border border-slate-200 max-w-xl w-full p-6 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <h3 className="font-display text-base font-semibold text-slate-900">
              {editing.id ? 'Edit Evaluation Form' : 'Build Evaluation Form'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Evaluation Period</label>
                <select
                  required
                  value={editing.periodId || ''}
                  onChange={(e) => setEditing({ ...editing, periodId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  <option value="">Select Period</option>
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Evaluation Type</label>
                <select
                  value={editing.evaluationType || 'self'}
                  onChange={(e) => {
                    const nextType = e.target.value as EvaluationType;
                    const matchedIds = criteria
                      .filter((c) => c.applicableTypes.includes(nextType))
                      .map((c) => c.id);
                    setEditing({
                      ...editing,
                      evaluationType: nextType,
                      criteriaIds:
                        !editing.id && matchedIds.length > 0 ? matchedIds : editing.criteriaIds,
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  <option value="self">Self-Evaluation</option>
                  <option value="peer">Peer Evaluation</option>
                  <option value="superior">Superior Assessment</option>
                  <option value="student">Student Evaluation (Student evaluates Employee)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Form Title (English)</label>
              <input
                required
                value={editing.title || ''}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Form Title (አማርኛ)</label>
                <input
                  value={editing.titleAm || ''}
                  onChange={(e) => setEditing({ ...editing, titleAm: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Form Status</label>
                <select
                  value={editing.status || 'published'}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value as EvaluationForm['status'] })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Instructions</label>
              <textarea
                rows={2}
                value={editing.instructions || ''}
                onChange={(e) => setEditing({ ...editing, instructions: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1.5">
                Select Criteria ({editing.criteriaIds?.length || 0} selected)
              </label>
              <div className="border border-slate-200 divide-y divide-slate-100 max-h-48 overflow-y-auto">
                {criteria.map((c) => {
                  const selected = (editing.criteriaIds || []).includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleCriterion(c.id)}
                      className={`w-full px-3 py-2.5 flex items-center justify-between text-left ${
                        selected ? 'bg-blue-50 text-slate-900' : 'bg-white text-slate-600'
                      }`}
                    >
                      <div>
                        <div className="font-medium">{c.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {c.category} · Weight {c.weight}% ·{' '}
                          <span className="capitalize">{c.applicableTypes.join(', ')}</span>
                        </div>
                      </div>
                      {selected && <Check className="w-4 h-4 text-blue-700 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded"
              >
                {saving ? t('loading') : t('save')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 12. Evaluator Assignment Page (Admin)
// ---------------------------------------------------------------------------
export function EvaluatorAssignmentPage({
  assignments,
  periods,
  forms,
  users,
  onRefresh,
}: {
  assignments: EvaluatorAssignment[];
  periods: EvaluationPeriod[];
  forms: EvaluationForm[];
  users: UserProfile[];
  onRefresh: () => Promise<void>;
}) {
  const { profile, t, pushToast } = useApp();
  const [periodId, setPeriodId] = useState(periods[0]?.id || '');
  const [evaluationType, setEvaluationType] = useState<EvaluationType>('peer');
  const [candidateId, setCandidateId] = useState('');
  const [evaluatorId, setEvaluatorId] = useState('');
  const [alsoAssignSelf, setAlsoAssignSelf] = useState(true);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  const effectivePeriodId = periodId || periods[0]?.id || '';
  const matchingForms = forms.filter(
    (f) => (!effectivePeriodId || f.periodId === effectivePeriodId) && f.evaluationType === evaluationType
  );
  const matchingSelfForm = forms.find(
    (f) => (!effectivePeriodId || f.periodId === effectivePeriodId) && f.evaluationType === 'self'
  );
  const [selectedFormId, setSelectedFormId] = useState('');
  const effectiveFormId = selectedFormId || matchingForms[0]?.id || '';

  const activeUsers = users.filter((u) => u.status === 'active');
  // Students are evaluators ONLY and can never be assigned as candidates to be evaluated
  const eligibleCandidates = activeUsers.filter((u) => u.role !== 'student');
  const eligibleEvaluators = activeUsers.filter((u) => {
    if (evaluationType === 'self') return u.role !== 'student';
    if (evaluationType === 'student') return u.role === 'student' && u.uid !== candidateId;
    return u.role !== 'student' && u.uid !== candidateId;
  });

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const effectiveEvalId = evaluationType === 'self' ? candidateId : evaluatorId;
    if (!effectivePeriodId || !effectiveFormId || !candidateId || !effectiveEvalId) {
      pushToast('error', 'Select period, evaluation form, candidate employee, and assigned evaluator.');
      return;
    }
    if (evaluationType !== 'self' && candidateId === effectiveEvalId) {
      pushToast('error', 'Peer, Superior, and Student evaluators cannot evaluate themselves.');
      return;
    }
    const candidate = users.find((u) => u.uid === candidateId);
    const evaluator = users.find((u) => u.uid === effectiveEvalId);
    if (!candidate || !evaluator) return;
    if (candidate.role === 'student') {
      pushToast('error', 'Students cannot be evaluated as employees. Select an employee candidate.');
      return;
    }
    if (evaluationType === 'student' && evaluator.role !== 'student') {
      pushToast('error', 'Student evaluations must be assigned to an account with the Student role.');
      return;
    }
    if (evaluationType !== 'student' && evaluator.role === 'student') {
      pushToast('error', 'Student accounts can only be assigned to Student evaluations of employees.');
      return;
    }

    setSaving(true);
    try {
      const res = await createAssignment(
        {
          periodId: effectivePeriodId,
          formId: effectiveFormId,
          candidateId: candidate.uid,
          candidateName: candidate.fullName,
          candidateDepartmentId: candidate.departmentId,
          candidateDepartmentName: candidate.departmentName,
          evaluatorId: evaluator.uid,
          evaluatorName: evaluator.fullName,
          evaluationType,
          status: 'pending',
          dueDate,
          isDemo: Boolean(candidate.isDemo),
        },
        profile,
        evaluator.email
      );

      let selfCreated = false;
      if (evaluationType !== 'self' && alsoAssignSelf && matchingSelfForm) {
        const selfRes = await createAssignment(
          {
            periodId: effectivePeriodId,
            formId: matchingSelfForm.id,
            candidateId: candidate.uid,
            candidateName: candidate.fullName,
            candidateDepartmentId: candidate.departmentId,
            candidateDepartmentName: candidate.departmentName,
            evaluatorId: candidate.uid,
            evaluatorName: candidate.fullName,
            evaluationType: 'self',
            status: 'pending',
            dueDate,
            isDemo: Boolean(candidate.isDemo),
          },
          profile,
          candidate.email
        );
        selfCreated = !selfRes.alreadyExisted;
      }

      if (res.alreadyExisted && !selfCreated) {
        pushToast('info', 'Duplicate prevented: This assignment already exists for the selected period.');
      } else {
        await onRefresh();
        pushToast(
          'success',
          selfCreated
            ? `Linked ${evaluator.fullName} to rate ${candidate.fullName} and enabled ${candidate.fullName}'s Self-Evaluation.`
            : `Linked ${evaluator.fullName} to evaluate ${candidate.fullName}.`
        );
      }
    } catch {
      pushToast('error', 'Could not create evaluator assignment.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!profile) return;
    try {
      await deleteAssignment(id, profile);
      await onRefresh();
      pushToast('info', 'Assignment removed.');
    } catch {
      pushToast('error', 'Could not remove assignment.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-slate-200">
        <h2 className="font-display text-xl font-bold text-slate-900">{t('navAssignments')}</h2>
        <p className="text-xs text-slate-500 mt-1">
          Only evaluators explicitly linked below can view and rate the assigned employee. Students can only be assigned to evaluate employees (never self, peer, or superior), and evaluator identities remain strictly hidden from candidates.
        </p>
      </div>

      {/* Assignment Creation Form */}
      <form onSubmit={handleAssign} className="bg-white border border-slate-200 p-5 space-y-4">
        <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-blue-700" />
          <span>Link Peer / Superior / Student / Self Evaluator to Employee</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Evaluation Period</label>
            <select
              value={effectivePeriodId}
              onChange={(e) => setPeriodId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Evaluation Type</label>
            <select
              value={evaluationType}
              onChange={(e) => {
                const nextType = e.target.value as EvaluationType;
                setEvaluationType(nextType);
                setSelectedFormId('');
                setEvaluatorId('');
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
            >
              <option value="peer">Peer Evaluation (Colleague rates Employee)</option>
              <option value="student">Student Evaluation (Student rates Employee)</option>
              <option value="self">Self-Evaluation (Employee rates Self)</option>
              <option value="superior">Superior Assessment (Supervisor rates Employee)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Evaluation Form</label>
            <select
              value={effectiveFormId}
              onChange={(e) => setSelectedFormId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
            >
              {matchingForms.length === 0 ? (
                <option value="">No form yet — click Generate Standard Forms in Evaluation Forms</option>
              ) : (
                matchingForms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Employee to Be Rated (Candidate)</label>
            <select
              required
              value={candidateId}
              onChange={(e) => {
                const nextCandidate = e.target.value;
                setCandidateId(nextCandidate);
                if (evaluationType !== 'self' && evaluatorId === nextCandidate) {
                  setEvaluatorId('');
                }
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
            >
              <option value="">Select Employee</option>
              {eligibleCandidates.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.fullName} — {u.departmentName} {u.isDemo ? '(Demo)' : '(Live Account)'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              {evaluationType === 'peer'
                ? 'Assigned Peer Evaluator'
                : evaluationType === 'superior'
                  ? 'Assigned Superior Evaluator'
                  : evaluationType === 'student'
                    ? 'Assigned Student Evaluator'
                    : 'Self Evaluator'}
            </label>
            <select
              required={evaluationType !== 'self'}
              disabled={evaluationType === 'self'}
              value={evaluationType === 'self' ? candidateId : evaluatorId}
              onChange={(e) => setEvaluatorId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white disabled:bg-slate-100"
            >
              <option value="">
                {evaluationType === 'student' && eligibleEvaluators.length === 0
                  ? 'No active Student accounts — create one in Employee Management'
                  : 'Select Assigned Evaluator'}
              </option>
              {eligibleEvaluators.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.fullName} ({u.role}) {u.isDemo ? '· Demo' : '· Live'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Submission Deadline</label>
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          {evaluationType !== 'self' && matchingSelfForm ? (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={alsoAssignSelf}
                onChange={(e) => setAlsoAssignSelf(e.target.checked)}
                className="rounded border-slate-300 text-blue-700"
              />
              <span>Also assign Self-Evaluation to this employee for the selected period</span>
            </label>
          ) : (
            <span className="text-xs text-slate-500">
              Only evaluators listed in the assignment matrix below can submit ratings for another employee.
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? t('loading') : 'Link Evaluator & Notify'}
          </button>
        </div>
      </form>

      {/* Assignment Matrix Table */}
      <div className="bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="py-3 px-4 font-medium">Candidate</th>
              <th className="py-3 px-4 font-medium">Evaluator (Admin View Only)</th>
              <th className="py-3 px-4 font-medium">Type</th>
              <th className="py-3 px-4 font-medium">Deadline</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {assignments.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500">
                  {t('noRecords')}
                </td>
              </tr>
            ) : (
              assignments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{a.candidateName}</div>
                    <div className="text-slate-500">{a.candidateDepartmentName}</div>
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-800">{a.evaluatorName}</td>
                  <td className="py-3 px-4 capitalize text-slate-700">{a.evaluationType}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{a.dueDate}</td>
                  <td className="py-3 px-4 font-medium">
                    <span className={a.status === 'completed' ? 'text-emerald-700' : 'text-amber-700'}>
                      {a.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(a.id)}
                      className="text-red-600 hover:underline"
                      title="Delete assignment"
                    >
                      <Trash2 className="w-3.5 h-3.5 inline" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
