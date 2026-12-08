import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  Database,
  KeyRound,
  Mail,
  Save,
  ScrollText,
  Search,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppNotification, AuditLog, Language, ScoringConfigStatus, UserProfile } from '../types/epes';
import {
  createNotification,
  markNotificationRead,
  purgeDemoDataAdmin,
  saveSystemSettings,
  seedAstuDemoData,
  updateOwnProfile,
} from '../lib/epesService';
import { requestWebPushPermission } from '../lib/firebase';
import { TranslationKey } from '../lib/i18n';

const AVATAR_IMG = '/src/assets/images/avatar_academic_admin_1796741383555.jpg';

function formatTs(ts: unknown): string {
  const sec = (ts as { seconds?: number } | undefined)?.seconds;
  if (!sec) return 'Just now';
  return new Date(sec * 1000).toLocaleString();
}

// ---------------------------------------------------------------------------
// 18. Notifications Page
// ---------------------------------------------------------------------------
export function NotificationsPage({
  notifications,
  users,
  onRefresh,
}: {
  notifications: AppNotification[];
  users: UserProfile[];
  onRefresh: () => Promise<void>;
}) {
  const { profile, activeRoleView, language, t, pushToast } = useApp();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [notifType, setNotifType] = useState<AppNotification['type']>('announcement');
  const [recipientId, setRecipientId] = useState('all');
  const [sending, setSending] = useState(false);
  const [pushStatus, setPushStatus] = useState('');

  const isAdminView = profile?.role === 'admin' && activeRoleView === 'admin';

  const visible = useMemo(
    () => notifications.filter((n) => (filter === 'unread' ? !n.isRead : true)),
    [notifications, filter]
  );

  const handleMarkRead = async (id: string) => {
    try {
      await markNotificationRead(id);
      await onRefresh();
    } catch {
      pushToast('error', 'Failed to mark notification read.');
    }
  };

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.isRead && n.recipientId === profile?.uid);
    for (const n of unread) {
      await markNotificationRead(n.id);
    }
    await onRefresh();
    pushToast('info', 'All notifications marked as read.');
  };

  const handleEnablePush = async () => {
    const res = await requestWebPushPermission();
    setPushStatus(res.note);
    pushToast(res.permission === 'granted' ? 'success' : 'info', res.note);
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    setSending(true);
    try {
      const targets =
        recipientId === 'all'
          ? users.filter((u) => u.status === 'active').slice(0, 25)
          : users.filter((u) => u.uid === recipientId);

      let emailed = 0;
      for (const target of targets) {
        const res = await createNotification({
          recipientId: target.uid,
          title: title.trim(),
          titleAm: title.trim(),
          message: message.trim(),
          messageAm: message.trim(),
          type: notifType,
          recipientEmail: target.email,
          recipientName: target.fullName,
        });
        if (res.emailDispatched) emailed++;
      }
      setTitle('');
      setMessage('');
      await onRefresh();
      pushToast(
        'success',
        `Notification delivered to ${targets.length} recipient(s)${emailed > 0 ? ` (${emailed} emailed via SMTP)` : ' (in-app stored; configure SMTP secrets for outbound email)'}.`
      );
    } catch {
      pushToast('error', 'Failed to send notification.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{t('navNotifications')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            Evaluation assignments, deadline reminders, final results, and institutional announcements
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleEnablePush}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded whitespace-nowrap"
          >
            <BellRing className="w-3.5 h-3.5 text-blue-700" />
            <span>Enable Push Alerts (FCM)</span>
          </button>
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 hover:bg-blue-50 rounded whitespace-nowrap"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>{t('markAllRead')}</span>
          </button>
        </div>
      </div>

      {pushStatus && (
        <div className="bg-white border border-slate-200 p-3.5 text-xs text-slate-700">{pushStatus}</div>
      )}

      {isAdminView && (
        <form onSubmit={handleSendAnnouncement} className="bg-white border border-slate-200 p-5 space-y-3.5 text-xs">
          <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Mail className="w-4 h-4 text-blue-700" />
            <span>Broadcast Announcement or Deadline Reminder (In-App + Nodemailer Email)</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Recipient</label>
              <select
                value={recipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              >
                <option value="all">All Active Staff ({users.filter((u) => u.status === 'active').length})</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.fullName} ({u.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Notification Type</label>
              <select
                value={notifType}
                onChange={(e) => setNotifType(e.target.value as AppNotification['type'])}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              >
                <option value="announcement">Announcement</option>
                <option value="deadline">Upcoming Deadline Reminder</option>
                <option value="period">Evaluation Period Notice</option>
                <option value="assignment">Pending Assignment Reminder</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Subject</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Semester I Evaluation Deadline Approaching"
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Message</label>
            <textarea
              required
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write clear instructions for ASTU faculty and staff..."
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 px-4 py-2 font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? t('loading') : t('sendAnnouncement')}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded w-fit">
        {(['all', 'unread'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3 py-1 text-xs font-medium rounded capitalize ${
              filter === tab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Notification List */}
      <div className="bg-white border border-slate-200 divide-y divide-slate-100">
        {visible.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">{t('noNotifications')}</div>
        ) : (
          visible.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 ${!n.isRead ? 'bg-blue-50/40' : ''}`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <Bell className={`w-4 h-4 shrink-0 mt-0.5 ${n.isRead ? 'text-slate-400' : 'text-blue-700'}`} />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">
                    {language === 'am' && n.titleAm ? n.titleAm : n.title}
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {language === 'am' && n.messageAm ? n.messageAm : n.message}
                  </p>
                  <div className="text-[11px] text-slate-400 mt-1.5 font-mono tabular-nums">
                    {n.type} · {formatTs(n.createdAt)}
                    {n.emailDispatched ? ' · Email dispatched' : ''}
                  </div>
                </div>
              </div>
              {!n.isRead && n.recipientId === profile?.uid && (
                <button
                  type="button"
                  onClick={() => handleMarkRead(n.id)}
                  className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 19. User Profile Page
// ---------------------------------------------------------------------------
export function UserProfilePage() {
  const { profile, language, setLanguage, t, requestPasswordReset, refreshProfileAndSettings, pushToast } =
    useApp();
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [jobTitle, setJobTitle] = useState(profile?.jobTitle || '');
  const [prefLang, setPrefLang] = useState<Language>(profile?.preferredLanguage || language);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setPhone(profile.phone || '');
      setJobTitle(profile.jobTitle);
      setPrefLang(profile.preferredLanguage);
    }
  }, [profile]);

  if (!profile) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateOwnProfile(profile.uid, {
        fullName,
        phone,
        jobTitle,
        preferredLanguage: prefLang,
      });
      setLanguage(prefLang);
      await refreshProfileAndSettings();
      pushToast('success', 'Profile and language preference saved.');
    } catch {
      pushToast('error', 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    try {
      await requestPasswordReset(profile.email);
      pushToast('success', `Password reset link sent to ${profile.email}.`);
    } catch {
      pushToast('error', 'Could not trigger password reset email.');
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="pb-4 border-b border-slate-200">
        <h2 className="font-display text-xl font-bold text-slate-900">{t('navProfile')}</h2>
        <p className="text-xs text-slate-500 mt-1">
          Personal employment details, interface language, and account security
        </p>
      </div>

      <div className="bg-white border border-slate-200 p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        <img
          src={AVATAR_IMG}
          alt={profile.fullName}
          referrerPolicy="no-referrer"
          className="w-16 h-16 rounded object-cover border border-slate-200 shrink-0"
        />
        <div className="space-y-1">
          <div className="font-display text-lg font-bold text-slate-900">{profile.fullName}</div>
          <div className="text-xs text-slate-600">
            {profile.jobTitle} · {profile.departmentName}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500">
            {profile.employeeCode} · {profile.email} · {t(`role_${profile.role}` as TranslationKey)}
          </div>
        </div>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 p-6 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Full Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Phone Number</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+251-9..."
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Job Title / Academic Rank</label>
            <input
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Preferred Language</label>
            <select
              value={prefLang}
              onChange={(e) => setPrefLang(e.target.value as Language)}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
            >
              <option value="en">English</option>
              <option value="am">አማርኛ (Amharic)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={handlePasswordReset}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Send Password Reset Email</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 font-medium text-white bg-[#0b1f3a] hover:bg-[#122d52] rounded"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? t('loading') : t('save')}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 20. System Settings Page (Admin)
// ---------------------------------------------------------------------------
export function SystemSettingsPage({ onRefreshAll }: { onRefreshAll: () => Promise<void> }) {
  const { profile, settings, refreshProfileAndSettings, t, pushToast } = useApp();
  const [institutionName, setInstitutionName] = useState(settings.institutionName);
  const [institutionNameAm, setInstitutionNameAm] = useState(settings.institutionNameAm);
  const [scoringStatus, setScoringStatus] = useState<ScoringConfigStatus>(settings.scoringStatus);
  const [selfW, setSelfW] = useState(settings.weights.self);
  const [peerW, setPeerW] = useState(settings.weights.peer);
  const [supW, setSupW] = useState(settings.weights.superior);
  const [studentW, setStudentW] = useState(settings.weights.student ?? 0);
  const [tOut, setTOut] = useState(settings.thresholds.outstanding);
  const [tVery, setTVery] = useState(settings.thresholds.veryGood);
  const [tGood, setTGood] = useState(settings.thresholds.good);
  const [tSat, setTSat] = useState(settings.thresholds.satisfactory);
  const [emailEnabled, setEmailEnabled] = useState(settings.emailNotificationsEnabled);
  const [pushEnabled, setPushEnabled] = useState(settings.pushNotificationsEnabled);
  const [saving, setSaving] = useState(false);

  const weightSum = Number(selfW) + Number(peerW) + Number(supW) + Number(studentW);
  const thresholdsValid = tOut <= 100 && tOut > tVery && tVery > tGood && tGood > tSat && tSat >= 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (weightSum !== 100) {
      pushToast('error', `Scoring weights must total 100% (currently ${weightSum}%).`);
      return;
    }
    if (!thresholdsValid) {
      pushToast('error', 'Category thresholds must be strictly descending (Outstanding > Very Good > Good > Satisfactory).');
      return;
    }
    setSaving(true);
    try {
      await saveSystemSettings(
        {
          institutionName,
          institutionNameAm,
          scoringStatus,
          weights: {
            self: Number(selfW),
            peer: Number(peerW),
            superior: Number(supW),
            student: Number(studentW),
          },
          thresholds: {
            outstanding: Number(tOut),
            veryGood: Number(tVery),
            good: Number(tGood),
            satisfactory: Number(tSat),
          },
          emailNotificationsEnabled: emailEnabled,
          pushNotificationsEnabled: pushEnabled,
          updatedBy: profile.fullName,
        },
        profile
      );
      await refreshProfileAndSettings();
      pushToast('success', 'Institutional scoring weights and thresholds updated.');
    } catch {
      pushToast('error', 'Failed to save system settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="pb-4 border-b border-slate-200">
        <h2 className="font-display text-xl font-bold text-slate-900">{t('navSettings')}</h2>
        <p className="text-xs text-slate-500 mt-1">
          Configure ASTU weighted scoring model, institutional approval status, performance category thresholds, and demo dataset isolation
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 p-6 space-y-6 text-xs">
        {/* Institutional Identity & Governance Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Institution Name (English)</label>
            <input
              required
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Institution Name (አማርኛ)</label>
            <input
              value={institutionNameAm}
              onChange={(e) => setInstitutionNameAm(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />
          </div>
        </div>

        <div className="p-4 border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              <span>Scoring Model Governance Status</span>
            </div>
            <p className="text-slate-600 mt-0.5">
              Clearly distinguish provisional illustrative defaults (10/20/70) from Senate-approved institutional weights.
            </p>
          </div>
          <select
            value={scoringStatus}
            onChange={(e) => setScoringStatus(e.target.value as ScoringConfigStatus)}
            className="px-3 py-2 border border-slate-300 rounded bg-white font-medium"
          >
            <option value="provisional">Provisional Configuration</option>
            <option value="approved">Institutionally Approved</option>
          </select>
        </div>

        {/* Weighted Scoring Model */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Weighted Performance Scoring Model
            </h3>
            <span
              className={`font-mono tabular-nums font-semibold ${
                weightSum === 100 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              Total: {weightSum}% (Must equal 100%)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className="text-[11px] font-medium text-slate-500">Quick Presets:</span>
            <button
              type="button"
              onClick={() => {
                setSelfW(10);
                setPeerW(20);
                setSupW(50);
                setStudentW(20);
              }}
              className="px-2.5 py-1 text-[11px] font-medium text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded"
            >
              4-Way Model (10% Self · 20% Peer · 50% Superior · 20% Student)
            </button>
            <button
              type="button"
              onClick={() => {
                setSelfW(10);
                setPeerW(20);
                setSupW(70);
                setStudentW(0);
              }}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded"
            >
              Classic 3-Way (10% Self · 20% Peer · 70% Superior)
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Self-Evaluation Weight (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={selfW}
                onChange={(e) => setSelfW(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Peer Evaluation Weight (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={peerW}
                onChange={(e) => setPeerW(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Superior Assessment Weight (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={supW}
                onChange={(e) => setSupW(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Student Evaluation Weight (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={studentW}
                onChange={(e) => setStudentW(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono tabular-nums"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            Use the 4-Way preset (10 / 20 / 50 / 20) to include Student, Superior, Peer, and Self evaluations together in the final weighted score, or adjust any weights summing to 100%.
          </p>
        </div>

        {/* Performance Category Thresholds */}
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
            Performance Category Thresholds (Minimum Score / 100)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Outstanding (≥)</label>
              <input
                type="number"
                value={tOut}
                onChange={(e) => setTOut(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Very Good (≥)</label>
              <input
                type="number"
                value={tVery}
                onChange={(e) => setTVery(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Good (≥)</label>
              <input
                type="number"
                value={tGood}
                onChange={(e) => setTGood(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Satisfactory (≥)</label>
              <input
                type="number"
                value={tSat}
                onChange={(e) => setTSat(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono tabular-nums"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            Scores below {tSat} are automatically categorized as Needs Improvement.
          </p>
        </div>

        {/* Notification Channels */}
        <div className="flex flex-wrap items-center gap-6 pt-2">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={emailEnabled}
              onChange={(e) => setEmailEnabled(e.target.checked)}
              className="accent-blue-700"
            />
            <span className="font-medium text-slate-700">Enable Email Notifications (Nodemailer)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={pushEnabled}
              onChange={(e) => setPushEnabled(e.target.checked)}
              className="accent-blue-700"
            />
            <span className="font-medium text-slate-700">Enable Push Alerts (FCM)</span>
          </label>
        </div>

        <div className="flex justify-end pt-4 border-t border-slate-200">
          <button
            type="submit"
            disabled={saving || weightSum !== 100 || !thresholdsValid}
            className="inline-flex items-center gap-2 px-5 py-2.5 font-semibold text-white bg-[#0b1f3a] hover:bg-[#122d52] disabled:opacity-50 rounded"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? t('loading') : 'Save Institutional Configuration'}</span>
          </button>
        </div>
      </form>

      {/* Isolated Demo Data Management */}
      <div className="bg-white border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Development & Testing Dataset Isolation
          </h3>
          <p className="text-xs text-slate-600 mt-1">
            Demo records are explicitly marked with <code className="font-mono">isDemo: true</code> and can be cleared without touching production university records.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={async () => {
              if (!profile) return;
              await seedAstuDemoData(profile);
              await onRefreshAll();
              pushToast('success', 'ASTU demo dataset loaded.');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{t('loadDemoData')}</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!profile) return;
              const removed = await purgeDemoDataAdmin(profile);
              await onRefreshAll();
              pushToast('info', `Removed ${removed} demo records.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t('purgeDemoData')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 21. Audit Logs Page (Admin)
// ---------------------------------------------------------------------------
export function AuditLogsPage({ logs }: { logs: AuditLog[] }) {
  const { t } = useApp();
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return logs.filter(
      (l) =>
        !q ||
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.resourceType.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q)
    );
  }, [logs, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
            <ScrollText className="w-5 h-5 text-blue-700" />
            <span>{t('navAuditLogs')}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Immutable append-only security and administrative activity trail (cannot be edited or deleted)
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by actor, action, or resource..."
            className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded bg-white"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="py-3 px-4 font-medium">Timestamp</th>
              <th className="py-3 px-4 font-medium">Actor</th>
              <th className="py-3 px-4 font-medium">Action</th>
              <th className="py-3 px-4 font-medium">Resource</th>
              <th className="py-3 px-4 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-500">
                  {t('noRecords')}
                </td>
              </tr>
            ) : (
              filtered.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {formatTs(log.createdAt)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="font-medium text-slate-900">{log.actorName}</span>
                    <span className="text-slate-500 ml-1.5">({log.actorRole})</span>
                  </td>
                  <td className="py-3 px-4 font-mono text-blue-800 whitespace-nowrap">{log.action}</td>
                  <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                    {log.resourceType}/{log.resourceId.slice(0, 18)}
                  </td>
                  <td className="py-3 px-4 text-slate-700">{log.details}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
