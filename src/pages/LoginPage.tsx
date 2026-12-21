import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { UiIcon } from '../components/Icons';
import { GlassCard } from '../components/UiPrimitives';
import {
  fetchAuthProviders,
  fetchCloudflareSsoUrl,
  fetchGithubAuthUrl,
  isPasskeySupported,
  loginWithCloudflare,
  registerPasskey,
  requestDemoOtp,
  verifyDemoOtp,
  requestEmailOtp,
  signInWithPasskey,
  verifyEmailOtp,
  type AuthProvidersStatus,
  type SessionUser,
} from '../services/api';
import { playDropSound, playNoticeSound, playRejectSound, playSuccessSound } from '../utils/sound';

const TURNSTILE_SITE_KEY = '0x4AAAAAAG3iy6dTWzJ9RkBI';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark';
          action?: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove?: (widgetId: string) => void;
    };
  }
}

type LoadingAction = 'github' | 'sso' | 'passkey' | 'setup' | 'otp-send' | 'otp-verify' | 'demo-send' | 'demo-verify' | null;

interface LoginPageProps {
  sound: boolean;
  onAuthenticated: (user: SessionUser) => void;
  onNotice: (msg: string) => void;
}

export function LoginPage({ sound, onAuthenticated, onNotice }: LoginPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const requestedFrom = (location.state as { from?: string } | null)?.from;
  const redirectTarget =
    typeof requestedFrom === 'string' &&
    requestedFrom.startsWith('/') &&
    requestedFrom !== '/login'
      ? requestedFrom
      : '/';

  const [providers, setProviders] = useState<AuthProvidersStatus | null>(null);
  const [email, setEmail] = useState<string>('');
  const [ownerName, setOwnerName] = useState<string>('');
  const [ownerLabel, setOwnerLabel] = useState<string>('Work Device');
  const [code, setCode] = useState<string>('');
  const [demoName, setDemoName] = useState('');
  const [demoOrganization, setDemoOrganization] = useState('');
  const [demoDestinationEmail, setDemoDestinationEmail] = useState('');
  const [demoPassword, setDemoPassword] = useState('');
  const [demoChallengeId, setDemoChallengeId] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const [demoStep, setDemoStep] = useState<'credentials' | 'code'>('credentials');
  const [step, setStep] = useState<'email' | 'code' | 'setup' | 'confirmed'>('email');
  const [loadingAction, setLoadingAction] = useState<LoadingAction>(null);
  const [confirmedUser, setConfirmedUser] = useState<SessionUser | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | undefined>(undefined);
  const redirectTimerRef = useRef<number | null>(null);
  const turnstileSiteKey = providers?.turnstileSiteKey || TURNSTILE_SITE_KEY;

  const busy = loadingAction !== null;
  const passkeyAvailable = isPasskeySupported();

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    fetchAuthProviders()
      .then((info) => setProviders(info))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!turnstileSiteKey || !turnstileRef.current) return;
    let active = true;

    const mountWidget = () => {
      if (!active || !turnstileRef.current || !window.turnstile) return;
      turnstileRef.current.innerHTML = '';
      widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
        sitekey: turnstileSiteKey,
        theme: 'light',
        action: 'login',
        callback: (token: string) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => {
          setTurnstileToken('');
          setErrorMsg('Security verification could not load. Please try again.');
        },
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.onload = mountWidget;
      script.onerror = () => {
        if (active) setErrorMsg('Security verification could not load. Please try again.');
      };
      document.head.appendChild(script);
    }

    return () => {
      active = false;
      if (widgetIdRef.current) {
        window.turnstile?.remove?.(widgetIdRef.current);
        widgetIdRef.current = undefined;
      }
    };
  }, [turnstileSiteKey]);

  function resetTurnstile() {
    setTurnstileToken('');
    if (widgetIdRef.current) {
      window.turnstile?.reset(widgetIdRef.current);
    }
  }

  function finishSignIn(user: SessionUser | null | undefined) {
    if (!user || !user.email) {
      playRejectSound(sound);
      setErrorMsg('Unable to complete sign-in. Please try again.');
      return;
    }
    playSuccessSound(sound);
    onAuthenticated(user);
    setConfirmedUser(user);
    setStep('confirmed');
    onNotice(`Signed in as ${user.name || user.email}.`);
    if (redirectTimerRef.current !== null) {
      window.clearTimeout(redirectTimerRef.current);
    }
    redirectTimerRef.current = window.setTimeout(() => navigate(redirectTarget, { replace: true }), 900);
  }

  const finishSignInRef = useRef(finishSignIn);
  finishSignInRef.current = finishSignIn;

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) return;
      if (event.data?.type !== 'OAUTH_AUTH_SUCCESS') return;

      try {
        const { fetchSession } = await import('../services/api');
        const { user } = await fetchSession();
        if (user) {
          finishSignInRef.current(user);
        } else {
          setErrorMsg('Sign-in did not establish a session. Please try again.');
        }
      } catch {
        setErrorMsg('Unable to complete sign-in. Please try again.');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  async function handleGithubLogin() {
    setErrorMsg('');
    setLoadingAction('github');
    try {
      const { url } = await fetchGithubAuthUrl();
      playDropSound(sound);
      const popup = window.open(url, 'bolek_signin', 'width=600,height=720');
      if (!popup) {
        setErrorMsg('Popup was blocked. Allow popups for this site to continue.');
        playRejectSound(sound);
      }
    } catch (err) {
      playRejectSound(sound);
      setErrorMsg(err instanceof Error ? err.message : 'GitHub sign-in is unavailable.');
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleSsoLogin() {
    setErrorMsg('');
    if (!providers?.ssoRedirectUrlAvailable && !turnstileToken) {
      setErrorMsg('Complete the security check before continuing.');
      playRejectSound(sound);
      return;
    }
    setLoadingAction('sso');
    try {
      if (providers?.ssoRedirectUrlAvailable) {
        const { url } = await fetchCloudflareSsoUrl();
        playDropSound(sound);
        const popup = window.open(url, 'bolek_sso', 'width=600,height=720');
        if (!popup) {
          setErrorMsg('Popup was blocked. Allow popups for this site to continue.');
          playRejectSound(sound);
        }
        return;
      }

      const user = await loginWithCloudflare({
        email: email.trim() || undefined,
        turnstileToken: turnstileToken || undefined,
      });
      finishSignIn(user);
    } catch (err) {
      playRejectSound(sound);
      setErrorMsg(err instanceof Error ? err.message : 'Single sign-on is unavailable.');
    } finally {
      setLoadingAction(null);
      resetTurnstile();
    }
  }

  async function handlePasskeyLogin() {
    setErrorMsg('');
    setLoadingAction('passkey');
    try {
      const user = await signInWithPasskey(email.trim() || undefined);
      finishSignIn(user);
    } catch (err) {
      playRejectSound(sound);
      setErrorMsg(err instanceof Error ? err.message : 'Passkey sign-in failed.');
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleWorkspaceBootstrap(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const cleanedEmail = email.trim().toLowerCase();
    const cleanedName = ownerName.trim();
    if (!cleanedName || !cleanedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      playRejectSound(sound);
      setErrorMsg('Enter your full name and a valid work email address.');
      return;
    }

    setErrorMsg('');
    setLoadingAction('setup');
    try {
      const result = await registerPasskey({
        email: cleanedEmail,
        name: cleanedName,
        label: ownerLabel.trim() || 'Work Device',
      });
      finishSignIn(result.user);
    } catch (err) {
      playRejectSound(sound);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to enroll workspace passkey.');
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleSendOtp(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const cleaned = email.trim();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      playRejectSound(sound);
      setErrorMsg('Enter a valid work email address.');
      return;
    }
    if (!turnstileToken) {
      playRejectSound(sound);
      setErrorMsg('Complete the security check before requesting a code.');
      return;
    }

    setErrorMsg('');
    setLoadingAction('otp-send');
    try {
      await requestEmailOtp(cleaned, turnstileToken || undefined);
      playNoticeSound(sound);
      setStep('code');
      onNotice(`Verification code sent to ${cleaned}.`);
    } catch (err) {
      playRejectSound(sound);
      setErrorMsg(err instanceof Error ? err.message : 'Could not send verification code.');
    } finally {
      setLoadingAction(null);
      resetTurnstile();
    }
  }

  async function handleVerifyOtp(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const cleanedCode = code.trim();
    if (!/^\d{6}$/.test(cleanedCode)) {
      playRejectSound(sound);
      setErrorMsg('Enter the 6-digit verification code.');
      return;
    }

    setErrorMsg('');
    setLoadingAction('otp-verify');
    try {
      const user = await verifyEmailOtp(email.trim(), cleanedCode);
      finishSignIn(user);
    } catch (err) {
      playRejectSound(sound);
      setErrorMsg(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleDemoRequestCode(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!turnstileToken) {
      setErrorMsg('Complete the security check before requesting a demo code.');
      playRejectSound(sound);
      return;
    }
    setErrorMsg('');
    setLoadingAction('demo-send');
    try {
      const result = await requestDemoOtp({
        name: demoName.trim(),
        organization: demoOrganization.trim(),
        destinationEmail: demoDestinationEmail.trim().toLowerCase(),
        password: demoPassword,
        turnstileToken,
      });
      setDemoChallengeId(result.challengeId);
      setDemoStep('code');
      setDemoCode('');
      playNoticeSound(sound);
      onNotice(`Demo verification code sent to ${demoDestinationEmail.trim()}.`);
    } catch (err) {
      playRejectSound(sound);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to request demo verification code.');
    } finally {
      setLoadingAction(null);
      resetTurnstile();
    }
  }

  async function handleDemoVerifyCode(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!/^\\d{6}$/.test(demoCode)) {
      setErrorMsg('Enter the six-digit demo verification code.');
      playRejectSound(sound);
      return;
    }
    setErrorMsg('');
    setLoadingAction('demo-verify');
    try {
      const user = await verifyDemoOtp(demoChallengeId, demoCode);
      finishSignIn(user);
    } catch (err) {
      playRejectSound(sound);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify demo code.');
    } finally {
      setLoadingAction(null);
    }
  }

  const activeVisual =
    step === 'confirmed'
      ? '/assets/gifs/bolek-confirm.gif'
      : loadingAction === 'passkey' || loadingAction === 'setup' || step === 'setup'
        ? '/assets/gifs/bolek-passkey.gif'
        : step === 'code' || loadingAction === 'otp-send'
          ? '/assets/gifs/bolek-mail.gif'
          : '/src/assets/images/bolek_hris_logo_gray_1795152689064.jpg';

  const isBrandLogo = activeVisual.endsWith('.jpg');
  const needsInitialSetup = providers !== null && !providers.initialized;

  return (
    <div className="max-w-[540px] mx-auto pt-4 sm:pt-8 space-y-5">
      <GlassCard className="p-5 sm:p-8 space-y-6">
        <div className="text-center space-y-3">
          <img
            src={activeVisual}
            alt="Bolek HRIS"
            referrerPolicy="no-referrer"
            width={64}
            height={64}
            className={
              isBrandLogo
                ? 'w-16 h-16 mx-auto rounded-2xl border border-[#E6E6E9] object-cover shadow-sm'
                : 'w-16 h-16 mx-auto rounded-full bg-[#F7F7F8] border border-[#E6E6E9] p-1 object-contain'
            }
          />
          <h2 className="font-display font-bold text-xl tracking-tight">
            {step === 'confirmed'
              ? 'Sign-in confirmed'
              : step === 'setup'
                ? 'Set up Bolek HRIS'
                : 'Sign in to Bolek HRIS'}
          </h2>
        </div>

        {step === 'confirmed' && confirmedUser ? (
          <div className="space-y-4 text-center py-2">
            <div className="rounded-2xl bg-[#F7F7F8] p-4 text-sm space-y-1.5">
              <p className="font-semibold">{confirmedUser.name}</p>
              <p className="text-xs text-[var(--muted)]">{confirmedUser.email}</p>
            </div>
            <button
              type="button"
              data-sound-handled="true"
              onClick={() => {
                playDropSound(sound);
                if (redirectTimerRef.current !== null) {
                  window.clearTimeout(redirectTimerRef.current);
                }
                navigate(redirectTarget, { replace: true });
              }}
              className="btn-primary w-full"
            >
              Continue to Dashboard
            </button>
          </div>
        ) : step === 'setup' ? (
          <form onSubmit={handleWorkspaceBootstrap} noValidate className="space-y-3">
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Full Name
              <input
                required
                value={ownerName}
                onChange={(ev) => {
                  setOwnerName(ev.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Alex Morgan"
                className="field mt-1.5"
              />
            </label>

            <label className="block text-xs font-semibold text-[var(--muted)]">
              Work Email
              <input
                type="email"
                required
                value={email}
                onChange={(ev) => {
                  setEmail(ev.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="alex@company.com"
                className="field mt-1.5"
              />
            </label>

            <label className="block text-xs font-semibold text-[var(--muted)]">
              Device Label
              <input
                value={ownerLabel}
                onChange={(ev) => setOwnerLabel(ev.target.value)}
                placeholder="Work Laptop"
                className="field mt-1.5"
              />
            </label>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                data-sound-handled="true"
                onClick={() => {
                  playNoticeSound(sound);
                  setStep('email');
                  setErrorMsg('');
                }}
                className="btn-ghost"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={busy}
                aria-busy={loadingAction === 'setup'}
                data-sound-handled="true"
                className="btn-primary flex-1"
              >
                {loadingAction === 'setup' ? (
                  <>
                    <span className="inline-block animate-spin">
                      <UiIcon name="loader" size={16} color="white" />
                    </span>
                    <span>Enrolling passkey…</span>
                  </>
                ) : (
                  <>
                    <UiIcon name="key" size={16} color="white" />
                    <span>Create Admin Passkey</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <>
            <section className="rounded-2xl border border-[#DDE2E8] bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#26323F]">Demo account</p>
                  <p className="text-xs text-[var(--muted)]">Secure access with a one-time email code</p>
                </div>
                <span className="rounded-full border border-[#DDE2E8] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Demo</span>
              </div>
              {demoStep === 'credentials' ? (
                <form onSubmit={handleDemoRequestCode} noValidate className="space-y-2.5">
                  <label className="block text-xs font-semibold text-[var(--muted)]">Demo account
                    <input value="app@demo.jelvan.pro" readOnly className="field mt-1.5 bg-[#F1F3F5]" />
                  </label>
                  <label className="block text-xs font-semibold text-[var(--muted)]">Full name
                    <input required value={demoName} onChange={(ev) => setDemoName(ev.target.value)} placeholder="Your full name" className="field mt-1.5" />
                  </label>
                  <label className="block text-xs font-semibold text-[var(--muted)]">Organization
                    <input required value={demoOrganization} onChange={(ev) => setDemoOrganization(ev.target.value)} placeholder="Company or organization" className="field mt-1.5" />
                  </label>
                  <label className="block text-xs font-semibold text-[var(--muted)]">Email address for OTP
                    <input type="email" required value={demoDestinationEmail} onChange={(ev) => setDemoDestinationEmail(ev.target.value)} placeholder="you@example.com" className="field mt-1.5" />
                  </label>
                  <label className="block text-xs font-semibold text-[var(--muted)]">Demo password
                    <input type="password" required autoComplete="current-password" value={demoPassword} onChange={(ev) => setDemoPassword(ev.target.value)} placeholder="Enter demo password" className="field mt-1.5" />
                  </label>
                  <div ref={turnstileRef} className="flex justify-center py-1" />
                  <button type="submit" disabled={busy} aria-busy={loadingAction === 'demo-send'} data-sound-handled="true" className="btn-primary w-full">
                    {loadingAction === 'demo-send' ? 'Sending verification code…' : 'Continue with Demo Account'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleDemoVerifyCode} noValidate className="space-y-3">
                  <p className="text-xs text-[var(--muted)]">Enter the six-digit code sent to <strong>{demoDestinationEmail}</strong>.</p>
                  <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={demoCode} onChange={(ev) => setDemoCode(ev.target.value.replace(/\\D/g, '').slice(0, 6))} placeholder="000000" className="field text-center tracking-[0.3em] font-display font-bold text-lg" />
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} onClick={() => { setDemoStep('credentials'); setDemoCode(''); setDemoChallengeId(''); setErrorMsg(''); }} className="btn-ghost">Back</button>
                    <button type="submit" disabled={busy} aria-busy={loadingAction === 'demo-verify'} data-sound-handled="true" className="btn-primary flex-1">
                      {loadingAction === 'demo-verify' ? 'Verifying…' : 'Verify & Sign In'}
                    </button>
                  </div>
                </form>
              )}
              <p className="text-[11px] leading-relaxed text-[var(--muted)]">Demo access is restricted and does not grant administrator privileges.</p>
            </section>

            {passkeyAvailable && (
              <div className="space-y-2.5">
                {providers?.initialized !== false && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-busy={loadingAction === 'passkey'}
                    data-sound-handled="true"
                    onClick={handlePasskeyLogin}
                    className="btn-primary w-full"
                  >
                    {loadingAction === 'passkey' ? (
                      <>
                        <span className="inline-block animate-spin">
                          <UiIcon name="loader" size={16} color="white" />
                        </span>
                        <span>Verifying passkey…</span>
                      </>
                    ) : (
                      <>
                        <UiIcon name="key" size={16} color="white" />
                        <span>Sign in with Passkey</span>
                      </>
                    )}
                  </button>
                )}

                {needsInitialSetup && (
                  <button
                    type="button"
                    disabled={busy}
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      setErrorMsg('');
                      setStep('setup');
                    }}
                    className="btn-primary w-full"
                  >
                    <UiIcon name="key" size={16} color="white" />
                    <span>Set up Workspace Passkey</span>
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                aria-busy={loadingAction === 'github'}
                data-sound-handled="true"
                onClick={handleGithubLogin}
                className="btn-ghost w-full"
              >
                {loadingAction === 'github' ? (
                  <>
                    <span className="inline-block animate-spin">
                      <UiIcon name="loader" size={16} />
                    </span>
                    <span>Opening…</span>
                  </>
                ) : (
                  <>
                    <UiIcon name="github" size={16} />
                    <span>Continue with GitHub</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={busy}
                aria-busy={loadingAction === 'sso'}
                data-sound-handled="true"
                onClick={handleSsoLogin}
                className="btn-ghost w-full"
              >
                {loadingAction === 'sso' ? (
                  <>
                    <span className="inline-block animate-spin">
                      <UiIcon name="loader" size={16} />
                    </span>
                    <span>Verifying…</span>
                  </>
                ) : (
                  <>
                    <UiIcon name="shield" size={16} />
                    <span>Single Sign-On</span>
                  </>
                )}
              </button>
            </div>

            <div className="relative flex items-center justify-center">
              <span className="w-full border-t border-[#EAEAEA]" />
              <span className="px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)] bg-white/90 rounded-full shrink-0">
                Or continue with email
              </span>
              <span className="w-full border-t border-[#EAEAEA]" />
            </div>

            {step === 'email' ? (
              <form onSubmit={handleSendOtp} noValidate className="space-y-3">
                <label className="block text-xs font-semibold text-[var(--muted)]">
                  Work Email
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(ev) => {
                      setEmail(ev.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="you@company.com"
                    className="field mt-1.5"
                  />
                </label>

                <div ref={turnstileRef} className="flex justify-center py-1" />

                <button
                  type="submit"
                  disabled={busy}
                  aria-busy={loadingAction === 'otp-send'}
                  data-sound-handled="true"
                  className="btn-primary w-full"
                >
                  {loadingAction === 'otp-send' ? (
                    <>
                      <span className="inline-block animate-spin">
                        <UiIcon name="loader" size={16} color="white" />
                      </span>
                      <span>Sending code…</span>
                    </>
                  ) : (
                    <>
                      <UiIcon name="mail" size={16} color="white" />
                      <span>Send Verification Code</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} noValidate className="space-y-3">
                <label className="block text-xs font-semibold text-[var(--muted)]">
                  Enter 6-digit code sent to {email}
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    autoFocus
                    value={code}
                    onChange={(ev) => {
                      setCode(ev.target.value.replace(/\D/g, '').slice(0, 6));
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="123456"
                    className="field mt-1.5 text-center tracking-[0.28em] font-display font-bold text-lg"
                  />
                </label>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      setStep('email');
                      setCode('');
                      setErrorMsg('');
                    }}
                    className="btn-ghost"
                  >
                    Change email
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    aria-busy={loadingAction === 'otp-verify'}
                    data-sound-handled="true"
                    className="btn-primary flex-1"
                  >
                    {loadingAction === 'otp-verify' ? (
                      <>
                        <span className="inline-block animate-spin">
                          <UiIcon name="loader" size={16} color="white" />
                        </span>
                        <span>Verifying…</span>
                      </>
                    ) : (
                      <>
                        <UiIcon name="checkCircle" size={16} color="white" />
                        <span>Verify &amp; Sign In</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="text-xs rounded-2xl bg-[#F3F4F6] border border-[#D1D5DB] px-3.5 py-2.5 text-[#374151] flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2 min-w-0">
              <UiIcon name="alert" size={15} />
              <span>{errorMsg}</span>
            </span>
            <button
              type="button"
              aria-label="Dismiss error"
              data-sound-handled="true"
              onClick={() => setErrorMsg('')}
              className="w-6 h-6 rounded-full grid place-items-center shrink-0 text-[var(--muted)] hover:text-[#374151]"
            >
              <UiIcon name="close" size={12} />
            </button>
          </div>
        )}
        <div className="pt-2 border-t border-[#ECEFF3] flex items-center justify-center">
          <button
            type="button"
            data-sound-handled="true"
            onClick={() => {
              playNoticeSound(sound);
              navigate('/landing');
            }}
            className="text-xs font-semibold text-[var(--muted)] hover:text-[#374151] transition-colors inline-flex items-center gap-1.5"
          >
            <UiIcon name="arrowLeft" size={14} />
            <span>Back to Bolek HRIS overview</span>
          </button>
        </div>
      </GlassCard>
    </div>
  );
}
