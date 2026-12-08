import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { fetchSystemSettings, logAuditEvent, sanitizeId } from '../lib/epesService';
import { DEFAULT_SYSTEM_SETTINGS } from '../lib/scoring';
import { translate, TranslationKey } from '../lib/i18n';
import { Language, PageRoute, SystemSettings, UserProfile, UserRole } from '../types/epes';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  profileLoading: boolean;
  bootstrapError: string;
  settings: SystemSettings;
  activeRoleView: UserRole;
  setActiveRoleView: (role: UserRole) => void;
  currentPage: PageRoute;
  navigate: (page: PageRoute) => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey) => string;
  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], text: string) => void;
  dismissToast: (id: string) => void;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  reloadVerificationStatus: () => Promise<boolean>;
  retryBootstrap: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfileAndSettings: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function defaultDashboardForRole(role: UserRole): PageRoute {
  switch (role) {
    case 'admin':
      return 'admin-dashboard';
    case 'peer':
      return 'peer-dashboard';
    case 'superior':
      return 'superior-dashboard';
    case 'student':
      return 'student-dashboard';
    default:
      return 'employee-dashboard';
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [bootstrapError, setBootstrapError] = useState('');
  const [settings, setSettings] = useState<SystemSettings>({
    id: 'default',
    ...DEFAULT_SYSTEM_SETTINGS,
  });
  const [activeRoleView, setActiveRoleViewState] = useState<UserRole>('employee');
  const [currentPage, setCurrentPage] = useState<PageRoute>('login');
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('astu_epes_lang') : null;
    return saved === 'am' ? 'am' : 'en';
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem('astu_epes_lang', lang);
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback((key: TranslationKey) => translate(language, key), [language]);

  const loadOrBootstrapProfile = useCallback(async (user: User): Promise<UserProfile> => {
    const uid = sanitizeId(user.uid);
    const userRef = doc(db, 'users', uid);
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const loaded = { id: snap.id, ...(snap.data() as Omit<UserProfile, 'id'>) };
        if (loaded.preferredLanguage === 'am' || loaded.preferredLanguage === 'en') {
          setLanguage(loaded.preferredLanguage);
        }
        return loaded;
      }

      const rawEmail = (user.email || '').trim();
      const isBootstrapAdmin =
        rawEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
        Boolean(user.emailVerified);
      const assignedRole: UserRole = isBootstrapAdmin ? 'admin' : 'employee';
      const rawName = (user.displayName || rawEmail.split('@')[0] || 'ASTU Member').trim();
      const displayName = (rawName.length >= 2 ? rawName : 'ASTU Member').slice(0, 120);
      const empCode = `ASTU-${uid.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}`;

      const newProfile = {
        uid,
        employeeCode: empCode,
        fullName: displayName,
        email: rawEmail.toLowerCase().slice(0, 160),
        phone: '',
        role: assignedRole,
        departmentId: '',
        departmentName: isBootstrapAdmin ? 'Human Resources & Institutional Development' : 'Unassigned Department',
        jobTitle: isBootstrapAdmin ? 'EPES System Administrator' : 'University Staff Member',
        employmentDate: new Date().toISOString().slice(0, 10),
        status: 'active' as const,
        preferredLanguage: 'en' as const,
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(userRef, newProfile);

      // Sync non-PII directory entry (non-fatal if already present)
      try {
        await setDoc(doc(db, 'userDirectory', uid), {
          uid,
          employeeCode: empCode,
          fullName: displayName,
          role: assignedRole,
          departmentId: '',
          departmentName: newProfile.departmentName,
          jobTitle: newProfile.jobTitle,
          status: 'active',
          isDemo: false,
          updatedAt: serverTimestamp(),
        });
      } catch (dirErr) {
        console.warn('Directory sync warning:', dirErr);
      }

      // Non-blocking audit log
      try {
        await logAuditEvent({
          actorId: uid,
          actorName: displayName,
          actorRole: assignedRole,
          action: 'USER_PROVISIONED',
          resourceType: 'users',
          resourceId: uid,
          details: `First institutional sign-in provisioned with role ${assignedRole}`,
        });
      } catch (auditErr) {
        console.warn('Audit log bootstrap warning:', auditErr);
      }

      return { id: uid, ...newProfile };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }, [setLanguage]);

  const hydrateSignedInUser = useCallback(
    async (user: User) => {
      setBootstrapError('');
      if (!user.emailVerified) {
        setProfile(null);
        setProfileLoading(false);
        setCurrentPage('login');
        return;
      }
      setProfileLoading(true);
      try {
        // Ensure fresh ID token with email_verified claim is attached before Firestore queries
        await user.getIdToken();
        const loadedProfile = await loadOrBootstrapProfile(user);
        setProfile(loadedProfile);
        setActiveRoleViewState(loadedProfile.role);
        try {
          const loadedSettings = await fetchSystemSettings();
          setSettings(loadedSettings);
        } catch (settingsErr) {
          console.warn('Using default settings fallback:', settingsErr);
        }
        setCurrentPage((prev) =>
          prev === 'login' || prev === 'forgot-password'
            ? defaultDashboardForRole(loadedProfile.role)
            : prev
        );
      } catch (err) {
        console.error('Auth bootstrap error:', err);
        let detail = 'Unable to initialize your institutional profile.';
        if (err instanceof Error) {
          try {
            const parsed = JSON.parse(err.message) as { error?: string; path?: string };
            if (parsed.error) detail = `${parsed.error} (${parsed.path ?? 'profile'})`;
          } catch {
            detail = err.message;
          }
        }
        setBootstrapError(detail);
        pushToast('error', detail);
      } finally {
        setProfileLoading(false);
      }
    },
    [loadOrBootstrapProfile, pushToast]
  );

  const refreshProfileAndSettings = useCallback(async () => {
    if (!auth.currentUser) return;
    await hydrateSignedInUser(auth.currentUser);
  }, [hydrateSignedInUser]);

  const retryBootstrap = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setFirebaseUser(auth.currentUser);
    await hydrateSignedInUser(auth.currentUser);
  }, [hydrateSignedInUser]);

  const reloadVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const refreshed = auth.currentUser;
    setFirebaseUser(refreshed);
    if (refreshed.emailVerified) {
      await hydrateSignedInUser(refreshed);
      return true;
    }
    return false;
  }, [hydrateSignedInUser]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await hydrateSignedInUser(user);
      } else {
        setProfile(null);
        setBootstrapError('');
        setProfileLoading(false);
        setCurrentPage((prev) => (prev === 'forgot-password' ? 'forgot-password' : 'login'));
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [hydrateSignedInUser]);

  const setActiveRoleView = useCallback(
    (role: UserRole) => {
      if (profile?.role !== 'admin') return;
      setActiveRoleViewState(role);
      setCurrentPage(defaultDashboardForRole(role));
    },
    [profile?.role]
  );

  const navigate = useCallback((page: PageRoute) => {
    setCurrentPage(page);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setBootstrapError('');
    const cred = await signInWithPopup(auth, googleProvider);
    if (cred.user) {
      await hydrateSignedInUser(cred.user);
    }
  }, [hydrateSignedInUser]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      setBootstrapError('');
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (cred.user) {
        await hydrateSignedInUser(cred.user);
      }
    },
    [hydrateSignedInUser]
  );

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      setBootstrapError('');
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim().slice(0, 120) });
      await sendEmailVerification(cred.user);
      setFirebaseUser(cred.user);
    },
    []
  );

  const resendVerificationEmail = useCallback(async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setBootstrapError('');
    setCurrentPage('login');
    pushToast('info', 'Signed out securely.');
  }, [pushToast]);

  return (
    <AppContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        profileLoading,
        bootstrapError,
        settings,
        activeRoleView,
        setActiveRoleView,
        currentPage,
        navigate,
        language,
        setLanguage,
        t,
        toasts,
        pushToast,
        dismissToast,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        resendVerificationEmail,
        reloadVerificationStatus,
        retryBootstrap,
        requestPasswordReset,
        logout,
        refreshProfileAndSettings,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
