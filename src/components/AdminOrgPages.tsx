import React, { useMemo, useState } from 'react';
import { Building2, Edit3, Plus, Search, Trash2, UserCheck, UserX } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Department, UserProfile, UserRole } from '../types/epes';
import {
  deleteDepartment,
  saveDepartment,
  seedStandardAstuDepartmentsAdmin,
  upsertEmployeeAdmin,
} from '../lib/epesService';
import { TranslationKey } from '../lib/i18n';

// ---------------------------------------------------------------------------
// 7. Employee Management Page (Admin)
// ---------------------------------------------------------------------------
export function EmployeeManagementPage({
  users,
  departments,
  onRefresh,
}: {
  users: UserProfile[];
  departments: Department[];
  onRefresh: () => Promise<void>;
}) {
  const { profile, t, pushToast } = useApp();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [recordFilter, setRecordFilter] = useState<'all' | 'production' | 'demo'>('all');
  const [editing, setEditing] = useState<Partial<UserProfile> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    return users.filter((u) => {
      const q = search.toLowerCase();
      const matchText =
        !q ||
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.employeeCode.toLowerCase().includes(q) ||
        u.departmentName.toLowerCase().includes(q);
      const matchRole = roleFilter === 'all' || u.role === roleFilter;
      const matchRecord =
        recordFilter === 'all' ||
        (recordFilter === 'demo' && u.isDemo) ||
        (recordFilter === 'production' && !u.isDemo);
      return matchText && matchRole && matchRecord;
    });
  }, [users, search, roleFilter, recordFilter]);

  const openCreate = () => {
    const firstDept = departments[0];
    setIsNew(true);
    setEditing({
      employeeCode: `ASTU-${Math.floor(1000 + Math.random() * 9000)}`,
      fullName: '',
      email: '',
      phone: '',
      role: 'employee',
      departmentId: firstDept?.id || '',
      departmentName: firstDept?.name || 'Unassigned Department',
      jobTitle: 'Lecturer',
      employmentDate: new Date().toISOString().slice(0, 10),
      status: 'active',
      preferredLanguage: 'en',
      isDemo: false,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editing?.fullName || !editing?.email || !editing?.employeeCode) {
      pushToast('error', 'Please fill in employee code, full name, and email.');
      return;
    }
    setSaving(true);
    try {
      const selectedDept = departments.find((d) => d.id === editing.departmentId);
      await upsertEmployeeAdmin(
        {
          uid: editing.uid,
          employeeCode: editing.employeeCode,
          fullName: editing.fullName,
          email: editing.email,
          phone: editing.phone || '',
          role: (editing.role || 'employee') as UserRole,
          departmentId: selectedDept?.id || editing.departmentId || '',
          departmentName: selectedDept?.name || editing.departmentName || 'Unassigned',
          jobTitle: editing.jobTitle || 'University Staff',
          employmentDate: editing.employmentDate || '',
          status: (editing.status || 'active') as 'active' | 'inactive',
          preferredLanguage: (editing.preferredLanguage || 'en') as 'en' | 'am',
          isDemo: Boolean(editing.isDemo),
        },
        profile,
        isNew
      );
      setEditing(null);
      await onRefresh();
      pushToast('success', isNew ? 'Employee account created.' : 'Employee record updated.');
    } catch {
      pushToast('error', 'Could not save employee record.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (u: UserProfile) => {
    if (!profile) return;
    if (u.uid === profile.uid) {
      pushToast('error', 'You cannot deactivate your own administrator account.');
      return;
    }
    try {
      await upsertEmployeeAdmin(
        {
          ...u,
          status: u.status === 'active' ? 'inactive' : 'active',
        },
        profile,
        false
      );
      await onRefresh();
      pushToast('info', `${u.fullName} marked ${u.status === 'active' ? 'inactive' : 'active'}.`);
    } catch {
      pushToast('error', 'Failed to update account status.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{t('navEmployees')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            Manage ASTU faculty, staff &amp; student evaluator accounts, roles, and department assignments
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add Employee</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white border border-slate-200 p-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, code, email, or department..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded bg-white"
          >
            <option value="all">All Roles</option>
            <option value="admin">Administrator</option>
            <option value="employee">Employee</option>
            <option value="peer">Peer Evaluator</option>
            <option value="superior">Superior</option>
            <option value="student">Student (Evaluates Employees Only)</option>
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded">
            {(['all', 'production', 'demo'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setRecordFilter(mode)}
                className={`px-2.5 py-1 text-xs font-medium rounded capitalize ${
                  recordFilter === mode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Employee Data Table */}
      <div className="bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="py-3 px-4 font-medium">Code</th>
              <th className="py-3 px-4 font-medium">Employee</th>
              <th className="py-3 px-4 font-medium">Department & Title</th>
              <th className="py-3 px-4 font-medium">Role</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500">
                  {t('noRecords')}
                </td>
              </tr>
            ) : (
              filtered.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {u.employeeCode}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">
                      {u.fullName}
                      {u.isDemo && <span className="ml-2 text-[11px] text-amber-700">· Demo</span>}
                    </div>
                    <div className="text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="text-slate-900">{u.departmentName}</div>
                    <div className="text-slate-500">{u.jobTitle}</div>
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                    {t(`role_${u.role}` as TranslationKey)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className={u.status === 'active' ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                      {u.status === 'active' ? t('status_active') : t('status_inactive')}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsNew(false);
                          setEditing(u);
                        }}
                        className="p-1.5 text-slate-600 hover:text-blue-700"
                        title="Edit Employee"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(u)}
                        className="p-1.5 text-slate-600 hover:text-amber-700"
                        title={u.status === 'active' ? 'Deactivate' : 'Activate'}
                      >
                        {u.status === 'active' ? (
                          <UserX className="w-4 h-4" />
                        ) : (
                          <UserCheck className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-display text-base font-semibold text-slate-900">
              {isNew ? 'Create Employee Account' : 'Update Employee Account'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Employee Code</label>
                <input
                  required
                  value={editing.employeeCode || ''}
                  onChange={(e) => setEditing({ ...editing, employeeCode: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  required
                  value={editing.fullName || ''}
                  onChange={(e) => setEditing({ ...editing, fullName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Institutional Email</label>
                <input
                  type="email"
                  required
                  value={editing.email || ''}
                  onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone</label>
                <input
                  value={editing.phone || ''}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={editing.role || 'employee'}
                  onChange={(e) => setEditing({ ...editing, role: e.target.value as UserRole })}
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  <option value="employee">Employee / Candidate</option>
                  <option value="peer">Peer Evaluator</option>
                  <option value="superior">Superior / Manager</option>
                  <option value="student">Student (Evaluates Employees Only)</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Department</label>
                <select
                  value={editing.departmentId || ''}
                  onChange={(e) => {
                    const dept = departments.find((d) => d.id === e.target.value);
                    setEditing({
                      ...editing,
                      departmentId: e.target.value,
                      departmentName: dept?.name || 'Unassigned',
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  <option value="">Unassigned</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Job Title / Academic Rank</label>
                <input
                  value={editing.jobTitle || ''}
                  onChange={(e) => setEditing({ ...editing, jobTitle: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editing.status || 'active'}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value as 'active' | 'inactive' })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Employment Date</label>
                <input
                  type="date"
                  value={editing.employmentDate || ''}
                  onChange={(e) => setEditing({ ...editing, employmentDate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded disabled:opacity-60"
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
// 8. Department Management Page (Admin)
// ---------------------------------------------------------------------------
export function DepartmentManagementPage({
  departments,
  users,
  onRefresh,
}: {
  departments: Department[];
  users: UserProfile[];
  onRefresh: () => Promise<void>;
}) {
  const { profile, language, t, pushToast } = useApp();
  const [editing, setEditing] = useState<Partial<Department> | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingDefaults, setLoadingDefaults] = useState(false);

  const handleLoadStandardAstu = async () => {
    if (!profile) return;
    setLoadingDefaults(true);
    try {
      const added = await seedStandardAstuDepartmentsAdmin(profile);
      await onRefresh();
      pushToast(
        'success',
        added > 0
          ? `Loaded ${added} standard ASTU schools and administrative units.`
          : 'All standard ASTU departments are already available.'
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? `Could not load ASTU departments: ${err.message}`
          : 'Could not load ASTU departments.'
      );
    } finally {
      setLoadingDefaults(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editing?.code || !editing?.name) {
      pushToast('error', 'Department code and name are required.');
      return;
    }
    setSaving(true);
    try {
      const head = users.find((u) => u.uid === editing.headId);
      await saveDepartment(
        {
          code: editing.code,
          name: editing.name,
          nameAm: editing.nameAm || '',
          headId: editing.headId || '',
          headName: head?.fullName || editing.headName || 'Unassigned',
          description: editing.description || '',
          status: (editing.status || 'active') as 'active' | 'inactive',
          isDemo: Boolean(editing.isDemo),
        },
        profile,
        editing.id
      );
      setEditing(null);
      await onRefresh();
      pushToast('success', editing.id ? 'Department updated.' : 'Department created.');
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? `Could not save department: ${err.message}` : 'Could not save department.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!profile) return;
    try {
      await deleteDepartment(id, profile);
      await onRefresh();
      pushToast('info', 'Department deleted.');
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? `Failed to delete department: ${err.message}` : 'Failed to delete department.'
      );
    }
  };

  const openNewDepartment = () =>
    setEditing({
      code: '',
      name: '',
      nameAm: '',
      headId: '',
      headName: '',
      description: '',
      status: 'active',
      isDemo: false,
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{t('navDepartments')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            ASTU Academic Schools, Colleges, and Administrative Directorates
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={loadingDefaults}
            onClick={handleLoadStandardAstu}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0b1f3a] bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded whitespace-nowrap"
          >
            <Building2 className="w-4 h-4 text-blue-700" />
            <span>{loadingDefaults ? t('loading') : 'Load Standard ASTU Departments'}</span>
          </button>
          <button
            type="button"
            onClick={openNewDepartment}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Department</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {departments.length === 0 ? (
          <div className="md:col-span-2 bg-white border border-slate-200 p-10 text-center space-y-4">
            <p className="text-xs text-slate-600">
              No ASTU departments have been added yet. Load the 6 standard ASTU schools and directorates or create a custom department below.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={loadingDefaults}
                onClick={handleLoadStandardAstu}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded"
              >
                <Building2 className="w-4 h-4" />
                <span>{loadingDefaults ? t('loading') : 'Load Standard ASTU Departments'}</span>
              </button>
              <button
                type="button"
                onClick={openNewDepartment}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded"
              >
                <Plus className="w-4 h-4" />
                <span>Add Custom Department</span>
              </button>
            </div>
          </div>
        ) : (
          departments.map((d) => {
            const staffCount = users.filter((u) => u.departmentId === d.id).length;
            return (
              <div key={d.id} className="bg-white border border-slate-200 p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-mono text-blue-700 font-semibold">
                        <span>{d.code}</span>
                        <span
                          className={`font-sans text-[11px] font-medium ${
                            d.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          · {d.status === 'active' ? t('status_active') : t('status_inactive')}
                        </span>
                        {d.isDemo && <span className="text-amber-700 font-sans">· Demo</span>}
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-900 mt-1">
                        {language === 'am' && d.nameAm ? d.nameAm : d.name}
                      </h3>
                      {d.nameAm && language === 'en' && (
                        <div className="text-xs text-slate-500 mt-0.5">{d.nameAm}</div>
                      )}
                    </div>
                    <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                  <p className="text-xs text-slate-600 mt-3 leading-relaxed">{d.description || '—'}</p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <div className="text-slate-600">
                    Head: <span className="font-medium text-slate-900">{d.headName || 'Unassigned'}</span> ·{' '}
                    <span className="font-mono tabular-nums">{staffCount}</span> staff
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(d)}
                      className="text-blue-700 hover:underline font-medium"
                    >
                      {t('edit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(d.id)}
                      className="text-red-600 hover:underline"
                      aria-label="Delete department"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              {editing.id ? 'Edit Department' : 'New ASTU Department'}
            </h3>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Code</label>
                  <input
                    required
                    placeholder="SOEEC"
                    value={editing.code || ''}
                    onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded font-mono uppercase"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Department Name (English)</label>
                  <input
                    required
                    value={editing.name || ''}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Department Name (አማርኛ)</label>
                <input
                  value={editing.nameAm || ''}
                  onChange={(e) => setEditing({ ...editing, nameAm: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Department Head / Superior</label>
                  <select
                    value={editing.headId || ''}
                    onChange={(e) => setEditing({ ...editing, headId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="">Unassigned</option>
                    {users
                      .filter((u) => u.role !== 'student')
                      .map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.fullName} ({u.role})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={editing.status || 'active'}
                    onChange={(e) =>
                      setEditing({ ...editing, status: e.target.value as 'active' | 'inactive' })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={editing.description || ''}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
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
