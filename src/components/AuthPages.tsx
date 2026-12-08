import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Globe, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';

const HERO_IMG = '/assets/aistudio/image_6ce309fb.png';
const CREST_IMG = '/assets/aistudio/image_889e12c9.png';

const loginSchema = z.object({
  email: z.string().email('Enter a valid institutional email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const forgotSchema = z.object({
  email: z.string().email('Enter your registered university email address'),
});

const registerSchema = z.object({
  fullName: z.string().min(2, 'Enter your full name').max(120),
  email: z.string().email('Enter a valid institutional email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type LoginFormValues = z.infer<typeof loginSchema>;
type ForgotFormValues = z.infer<typeof forgotSchema>;
type RegisterFormValues = z.infer<typeof registerSchema>;

export function AuthPages() {
  const {
    firebaseUser,
    profileLoading,
    bootstrapError,
    currentPage,
    navigate,
    language,
    setLanguage,
    t,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    reloadVerificationStatus,
    retryBootstrap,
    requestPasswordReset,
    logout,
    pushToast,
  } = useApp();

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [heroLoaded, setHeroLoaded] = useState(true);
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const registerForm = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', password: '' },
  });

  const forgotForm = useForm<ForgotFormValues>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: '' },
  });

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await loginWithGoogle();
      pushToast('success', 'Signed in to ASTU EPES.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setErrorMsg(msg.includes('popup-closed') ? 'Sign-in window was closed before completing.' : msg);
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (values: LoginFormValues) => {
    setErrorMsg('');
    setBusy(true);
    try {
      await loginWithEmail(values.email, values.password);
      pushToast('success', 'Signed in to ASTU EPES.');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'Email/Password sign-in is not yet enabled in Firebase Console. Enable it under Firebase Console -> Authentication -> Sign-in method -> Email/Password, or use "Continue with Google Account" above.'
        );
      } else {
        setErrorMsg('Invalid email or password. Verify your credentials or use Google Sign-In.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEmailRegister = async (values: RegisterFormValues) => {
    setErrorMsg('');
    setBusy(true);
    try {
      await registerWithEmail(values.fullName, values.email, values.password);
      pushToast('success', 'Account created! Please check your inbox to verify your email address.');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'Email/Password sign-up is not yet enabled in Firebase Console. Enable Email/Password under Authentication -> Sign-in method first.'
        );
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg('An account with this email already exists. Switch to Sign In.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Could not create account.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (values: ForgotFormValues) => {
    setErrorMsg('');
    setResetSent(false);
    setBusy(true);
    try {
      await requestPasswordReset(values.email);
      setResetSent(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not send reset email.';
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const isForgot = currentPage === 'forgot-password';

  return (
    <div className={`min-h-screen grid lg:grid-cols-12 items-stretch bg-white ${language === 'am' ? 'lang-am' : ''}`}>
      {/* Left Institutional Showcase Panel */}
      <div className="relative lg:col-span-7 bg-[#0b1f3a] text-white flex flex-col justify-between min-h-[300px] lg:min-h-screen overflow-hidden">
        {heroLoaded ? (
          <img
            src={HERO_IMG}
            alt="Adama Science and Technology University Main Gate and Campus"
            referrerPolicy="no-referrer"
            onError={() => setHeroLoaded(false)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#071324] via-[#0b1f3a] to-[#1b3f70]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#071324]/92 via-[#0b1f3a]/45 to-[#0b1f3a]/60" />

        <div className="relative z-10 p-6 sm:p-10 flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <img
              src={CREST_IMG}
              alt="Adama Science and Technology University Logo"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full border border-white/30 bg-white object-cover object-center shadow-sm shrink-0"
            />
            <div>
              <div className="font-display font-semibold text-base tracking-tight text-white">
                {t('institutionName')}
              </div>
              <div className="text-xs text-slate-200">{t('systemTitle')}</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 p-6 sm:p-10 max-w-2xl">
          <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white leading-tight mb-4">
            {language === 'am'
              ? 'ፍትሃዊ፣ ግልጽ እና በመረጃ የተደገፈ የሰራተኞች የስራ አፈጻጸም ምዘና'
              : 'Fair, transparent, and automated institutional performance evaluation.'}
          </h2>
          <p className="text-sm sm:text-base text-slate-200 leading-relaxed mb-8">
            {language === 'am'
              ? 'በአዳማ ሳይንስና ቴክኖሎጂ ዩኒቨርሲቲ የወረቀት ቅጾችን እና በእጅ የሚሰሩ ስሌቶችን የሚተካ ደህንነቱ የተጠበቀ የዲጂታል ምዘና ስርዓት።'
              : 'Replacing paper forms and manual spreadsheets across ASTU schools and directorates with role-based workflows, configurable weighted scoring, and confidential feedback protection.'}
          </p>
          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/20 text-xs sm:text-sm">
            <div>
              <div className="font-mono tabular-nums text-xl font-semibold text-white">4-Way</div>
              <div className="text-slate-300 mt-1">
                {language === 'am' ? 'ራስ · ባልደረባ · ኃላፊ · ተማሪ' : 'Self · Peer · Superior · Student'}
              </div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-xl font-semibold text-white">5</div>
              <div className="text-slate-300 mt-1">
                {language === 'am' ? 'የሚና ዳሽቦርዶች' : 'Role-Based Portals'}
              </div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-xl font-semibold text-white">EN / አማ</div>
              <div className="text-slate-300 mt-1">
                {language === 'am' ? 'ባለሁለት ቋንቋ ስርዓት' : 'Bilingual Interface'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Column */}
      <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-white">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500">ASTU · Human Resources Directorate</span>
          <button
            type="button"
            onClick={() => setLanguage(language === 'en' ? 'am' : 'en')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded transition-colors whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-blue-700" />
            <span>{language === 'en' ? 'አማርኛ' : 'English'}</span>
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-10">
          {firebaseUser && firebaseUser.emailVerified && profileLoading ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-8 h-8 border-2 border-[#0b1f3a] border-t-transparent rounded-full animate-spin mx-auto" />
              <h1 className="font-display text-lg font-semibold text-slate-900">
                Entering ASTU EPES Portal
              </h1>
              <p className="text-xs text-slate-500">
                Loading institutional profile for {firebaseUser.email}...
              </p>
            </div>
          ) : firebaseUser && firebaseUser.emailVerified && bootstrapError ? (
            <div className="space-y-4">
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Could Not Open Your Portal
              </h1>
              <div className="p-3.5 border border-red-200 bg-red-50 text-xs text-red-800 leading-relaxed">
                {bootstrapError}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Signed in as <span className="font-medium text-slate-900">{firebaseUser.email}</span>.
                Click below to retry loading your ASTU profile or sign out to switch accounts.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await retryBootstrap();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2.5 text-xs font-semibold text-white bg-[#0b1f3a] hover:bg-[#122d52] disabled:opacity-60 rounded"
                >
                  {busy ? t('loading') : 'Retry Entering Portal'}
                </button>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="px-4 py-2.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded"
                >
                  {t('signOut')}
                </button>
              </div>
            </div>
          ) : firebaseUser && !firebaseUser.emailVerified ? (
            <div className="space-y-4">
              <h1 className="font-display text-2xl font-bold text-slate-900">Verify Your Email</h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Your account <span className="font-medium text-slate-900">{firebaseUser.email}</span> must be
                verified before entering ASTU EPES. Open the verification link sent to your inbox, then click
                below to continue.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const verified = await reloadVerificationStatus();
                      if (!verified) {
                        pushToast(
                          'info',
                          'Email is not verified yet. Please click the verification link in your inbox or resend it.'
                        );
                      }
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2.5 text-xs font-semibold text-white bg-[#0b1f3a] hover:bg-[#122d52] disabled:opacity-60 rounded"
                >
                  {busy ? t('loading') : 'I Have Verified — Continue'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await resendVerificationEmail();
                      pushToast('success', 'Verification link sent to your inbox.');
                    } catch {
                      pushToast('error', 'Please wait a moment before requesting another verification link.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded"
                >
                  Send / Resend Verification Link
                </button>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="px-4 py-2.5 text-xs font-medium text-red-700 hover:underline"
                >
                  {t('signOut')}
                </button>
              </div>
            </div>
          ) : !isForgot ? (
            <>
              <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
                {t('loginHeading')}
              </h1>
              <p className="text-sm text-slate-600 mb-8 leading-relaxed">{t('loginSubtitle')}</p>

              {errorMsg && (
                <div className="mb-5 p-3.5 border border-red-200 bg-red-50 text-xs text-red-800 leading-relaxed">
                  {errorMsg}
                </div>
              )}

              {/* Primary Google Institutional Sign-In */}
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleLogin}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-[#0b1f3a] hover:bg-[#122d52] disabled:opacity-60 rounded transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{busy ? t('loading') : t('signInWithGoogle')}</span>
              </button>

              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-slate-500">{t('orDivider')}</span>
                </div>
              </div>

              {/* Sign In / Create Account Switch */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('signin');
                    setErrorMsg('');
                  }}
                  className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors ${
                    authTab === 'signin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t('signInButton')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('signup');
                    setErrorMsg('');
                  }}
                  className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors ${
                    authTab === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {authTab === 'signin' ? (
                <form onSubmit={loginForm.handleSubmit(handleEmailLogin)} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t('emailLabel')}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        autoComplete="email"
                        placeholder="name@astu.edu.et"
                        {...loginForm.register('email')}
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    {loginForm.formState.errors.email && (
                      <p className="text-xs text-red-700 mt-1">
                        {loginForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-slate-700">
                        {t('passwordLabel')}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg('');
                          setResetSent(false);
                          navigate('forgot-password');
                        }}
                        className="text-xs font-medium text-blue-700 hover:text-blue-900"
                      >
                        {t('forgotPasswordLink')}
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        autoComplete="current-password"
                        placeholder="••••••••"
                        {...loginForm.register('password')}
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    {loginForm.formState.errors.password && (
                      <p className="text-xs text-red-700 mt-1">
                        {loginForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-60 rounded transition-colors"
                  >
                    {t('signInButton')}
                  </button>
                </form>
              ) : (
                <form onSubmit={registerForm.handleSubmit(handleEmailRegister)} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Full Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Amanuel Tesfaye"
                      {...registerForm.register('fullName')}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-blue-700"
                    />
                    {registerForm.formState.errors.fullName && (
                      <p className="text-xs text-red-700 mt-1">
                        {registerForm.formState.errors.fullName.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t('emailLabel')}
                    </label>
                    <input
                      type="email"
                      autoComplete="email"
                      placeholder="name@astu.edu.et"
                      {...registerForm.register('email')}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-blue-700"
                    />
                    {registerForm.formState.errors.email && (
                      <p className="text-xs text-red-700 mt-1">
                        {registerForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t('passwordLabel')}
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder="At least 6 characters"
                      {...registerForm.register('password')}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-blue-700"
                    />
                    {registerForm.formState.errors.password && (
                      <p className="text-xs text-red-700 mt-1">
                        {registerForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-60 rounded transition-colors"
                  >
                    Create Institutional Account
                  </button>
                </form>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setResetSent(false);
                  navigate('login');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-6"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t('backToLogin')}</span>
              </button>

              <div className="flex items-center gap-2.5 text-[#0b1f3a] mb-2">
                <KeyRound className="w-5 h-5" />
                <h1 className="font-display text-2xl font-bold">{t('forgotHeading')}</h1>
              </div>
              <p className="text-sm text-slate-600 mb-6 leading-relaxed">{t('forgotSubtitle')}</p>

              {errorMsg && (
                <div className="mb-4 p-3.5 border border-red-200 bg-red-50 text-xs text-red-800">
                  {errorMsg}
                </div>
              )}

              {resetSent && (
                <div className="mb-4 p-3.5 border border-emerald-200 bg-emerald-50 text-xs text-emerald-900">
                  {t('resetSentSuccess')}
                </div>
              )}

              <form onSubmit={forgotForm.handleSubmit(handleForgotSubmit)} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('emailLabel')}
                  </label>
                  <input
                    type="email"
                    placeholder="name@astu.edu.et"
                    {...forgotForm.register('email')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-blue-700"
                  />
                  {forgotForm.formState.errors.email && (
                    <p className="text-xs text-red-700 mt-1">
                      {forgotForm.formState.errors.email.message}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0b1f3a] hover:bg-[#122d52] disabled:opacity-60 rounded transition-colors"
                >
                  {busy ? t('loading') : t('sendResetLink')}
                </button>
              </form>
            </>
          )}
        </div>

        <div className="text-xs text-slate-500 flex items-center justify-between pt-6 border-t border-slate-200">
          <span>© {new Date().getFullYear()} ASTU · Adama, Ethiopia</span>
          <span>RBAC & Confidential Evaluation Standard</span>
        </div>
      </div>
    </div>
  );
}
