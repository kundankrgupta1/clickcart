'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, LayoutGrid, Loader2, Lock, Pencil, ShieldCheck, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  CodeInput,
  errorText,
  Field,
  inputClass,
  Notice,
  PASSWORD_HELP,
  PASSWORD_RULE,
  PasswordChecks,
  PasswordInput,
  useCountdown,
} from '@/components/auth/AuthUi';
import {
  BusinessDetailsFields,
  businessProblems,
  cleanBusiness,
  emptyBusiness,
  UsernameState,
  useGstStates,
} from '@/components/business/BusinessDetailsFields';
import { VerticalCheckboxGrid } from '@/components/VerticalCheckboxGrid';
import {
  BusinessDetailsInput,
  checkUsername,
  completeOnboarding,
  fetchSetupStatus,
  fetchUsernameSuggestion,
  sendSetupEmailOtp,
  SetupStatus,
  verifySetupEmailOtp,
} from '@/lib/api-client';

const STEPS = [
  { title: 'Administrator', icon: UserRound },
  { title: 'Business', icon: Building2 },
  { title: 'Categories', icon: LayoutGrid },
  { title: 'Review', icon: CheckCircle2 },
] as const;

const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MOBILE_RULE = /^(?:\+?91|0)?[6-9]\d{9}$/;

/**
 * FR-BIZ-002: first-run registration of the one business this installation serves. Only open
 * while no business is registered; the API refuses it afterwards as well.
 */
export default function OnboardingPage() {
  const router = useRouter();
  const states = useGstStates();
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [tried, setTried] = useState<boolean[]>([false, false, false]);
  const [setupKey, setSetupKey] = useState('');

  // Step 1
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [verificationToken, setVerificationToken] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpMsg, setOtpMsg] = useState<{ tone: 'error' | 'info' | 'success'; text: string } | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const resendIn = useCountdown(resendAt);

  // Step 2
  const [business, setBusiness] = useState<BusinessDetailsInput>(emptyBusiness);
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [usernameState, setUsernameState] = useState<UsernameState>({ checking: false, available: null, problem: null });

  // Step 3
  const [verticals, setVerticals] = useState<Set<string>>(new Set());

  // Submit
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    fetchSetupStatus()
      .then(setStatus)
      .catch((e) => setLoadError(errorText(e, 'Could not reach the server')));
  }, []);

  // Suggest a username from the business name until the user edits it.
  useEffect(() => {
    if (usernameTouched || business.businessName.trim().length < 2) return;
    const t = window.setTimeout(() => {
      fetchUsernameSuggestion(business.businessName)
        .then((r) => setBusiness((b) => (usernameTouched ? b : { ...b, username: r.username })))
        .catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(t);
  }, [business.businessName, usernameTouched]);

  // Check the username as it changes.
  const lastChecked = useRef('');
  useEffect(() => {
    const u = business.username.trim();
    if (u.length < 3) {
      setUsernameState({ checking: false, available: null, problem: null });
      return;
    }
    setUsernameState((s) => ({ ...s, checking: true }));
    const t = window.setTimeout(() => {
      lastChecked.current = u;
      checkUsername(u)
        .then((r) => {
          if (lastChecked.current === u) setUsernameState({ checking: false, available: r.available, problem: r.problem });
        })
        .catch(() => setUsernameState({ checking: false, available: null, problem: null }));
    }, 350);
    return () => window.clearTimeout(t);
  }, [business.username]);

  const token = status?.setupTokenRequired ? setupKey.trim() : undefined;
  const emailNorm = email.trim().toLowerCase();
  const emailVerified = verifiedEmail !== null && verifiedEmail === emailNorm;

  const adminProblems = useMemo(() => {
    const p: Record<string, string> = {};
    if (status?.setupTokenRequired && !setupKey.trim()) p.setupKey = 'Enter the setup key';
    if (name.trim().length < 2) p.name = 'Enter your full name';
    if (!EMAIL_RULE.test(emailNorm)) p.email = 'Enter a valid email';
    else if (!emailVerified) p.email = 'Verify this email with the code we send you';
    if (!MOBILE_RULE.test(phone.replace(/[\s-]/g, ''))) p.phone = 'Enter a 10-digit Indian mobile number';
    if (!PASSWORD_RULE.test(password)) p.password = PASSWORD_HELP;
    if (confirm !== password) p.confirm = 'The passwords do not match';
    return p;
  }, [status, setupKey, name, emailNorm, emailVerified, phone, password, confirm]);

  const bizProblems = useMemo(() => {
    const p = businessProblems(business, states);
    if (!p.username && usernameState.available === false) p.username = usernameState.problem ?? 'This username is not available';
    return p;
  }, [business, states, usernameState]);

  const stepProblems = [adminProblems, bizProblems, verticals.size ? {} : { verticals: 'Choose at least one category' }];
  const stepOk = (i: number) => Object.keys(stepProblems[i]).length === 0;

  const next = () => {
    if (step < 3 && !stepOk(step)) {
      setTried((t) => t.map((v, i) => (i === step ? true : v)));
      return;
    }
    const n = Math.min(3, step + 1);
    setStep(n);
    setReached((r) => Math.max(r, n));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goTo = (i: number) => {
    if (i <= reached && [...Array(i).keys()].every(stepOk)) {
      setStep(i);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const sendCode = async () => {
    if (!EMAIL_RULE.test(emailNorm)) {
      setOtpMsg({ tone: 'error', text: 'Enter a valid email first.' });
      return;
    }
    setOtpBusy(true);
    setOtpMsg(null);
    try {
      const r = await sendSetupEmailOtp(emailNorm, token);
      setCodeSent(true);
      setCode('');
      setResendAt(Date.now() + r.resendAfterSeconds * 1000);
      setOtpMsg({
        tone: 'info',
        text:
          r.via === 'log'
            ? 'Email sending is not configured on this server: the code is printed in the API log.'
            : `We sent a 6-digit code to ${emailNorm}. It expires in 10 minutes.`,
      });
    } catch (e) {
      setOtpMsg({ tone: 'error', text: errorText(e, 'Could not send the code') });
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyCode = async () => {
    setOtpBusy(true);
    setOtpMsg(null);
    try {
      const r = await verifySetupEmailOtp(emailNorm, code, token);
      setVerifiedEmail(emailNorm);
      setVerificationToken(r.verificationToken);
      setOtpMsg({ tone: 'success', text: 'Email verified.' });
    } catch (e) {
      setOtpMsg({ tone: 'error', text: errorText(e, 'That code did not work') });
    } finally {
      setOtpBusy(false);
    }
  };

  const changeEmail = () => {
    setVerifiedEmail(null);
    setVerificationToken('');
    setCodeSent(false);
    setCode('');
    setOtpMsg(null);
  };

  const submit = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const r = await completeOnboarding(
        {
          admin: { name: name.trim(), email: emailNorm, phone: phone.trim(), password },
          emailVerificationToken: verificationToken,
          business: cleanBusiness(business),
          enabledVerticals: [...verticals],
        },
        token,
      );
      setPassword('');
      setConfirm('');
      router.replace(`/login?registered=1&email=${encodeURIComponent(r.email)}`);
    } catch (e) {
      const msg = errorText(e, 'Registration failed');
      setSubmitError(/verif/i.test(msg) ? `${msg} Go back to step 1 to verify your email again.` : msg);
      if (/verif/i.test(msg)) changeEmail();
    } finally {
      setSubmitting(false);
    }
  };

  // ---------------------------------------------------------------- closed / loading

  if (loadError) {
    return (
      <Shell>
        <Notice tone="error">{loadError}</Notice>
        <Link href="/login" className="mt-4 inline-block text-sm font-semibold text-brand-primary hover:underline">Back to sign in</Link>
      </Shell>
    );
  }
  if (!status) {
    return (
      <Shell>
        <p className="flex items-center gap-2 text-sm text-brand-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading…
        </p>
      </Shell>
    );
  }
  if (status.registered) {
    return (
      <Shell>
        <div className="rounded-2xl border border-brand-border bg-white p-8 text-center shadow-sm">
          <Lock className="mx-auto h-8 w-8 text-brand-muted" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-extrabold text-brand-ink">Registration is closed</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-brand-muted">
            This installation is already registered to {status.businessName ? <strong>{status.businessName}</strong> : 'a business'}. Each business
            needs its own installation and database.
          </p>
          <Link href="/login" className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-brand-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
            Go to sign in
          </Link>
        </div>
      </Shell>
    );
  }

  // ---------------------------------------------------------------- wizard

  const err = (i: number, k: string) => (tried[i] ? (stepProblems[i] as Record<string, string>)[k] ?? null : null);
  const chosenNames = status.verticals.filter((v) => verticals.has(v.key)).map((v) => v.name);
  const clean = cleanBusiness(business);

  return (
    <Shell wide>
      <div className="mb-6">
        <Link href="/login" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-muted hover:text-brand-ink">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to sign in
        </Link>
        <h1 className="mt-3 text-2xl font-extrabold text-brand-ink sm:text-3xl">Register your business</h1>
        <p className="mt-1 text-sm text-brand-muted">Set up the administrator account and your business. You can change everything later.</p>
      </div>

      {/* Progress */}
      <nav aria-label="Registration progress" className="mb-6">
        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
          <div className="h-full rounded-full bg-brand-primary transition-all duration-300" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
        <ol className="grid grid-cols-4 gap-2">
          {STEPS.map((s, i) => {
            const done = i < step;
            const current = i === step;
            const Icon = s.icon;
            return (
              <li key={s.title}>
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  disabled={i > reached}
                  aria-current={current ? 'step' : undefined}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
                    current ? 'text-brand-primary' : done ? 'text-brand-ink hover:bg-slate-100' : 'text-brand-muted'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                      current ? 'border-brand-primary bg-brand-primary text-white' : done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-brand-border bg-white'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
                  </span>
                  <span className="hidden sm:inline">{s.title}</span>
                  <span className="visually-hidden sm:hidden">{`Step ${i + 1}: ${s.title}`}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm sm:p-8">
        {step === 0 && (
          <section aria-labelledby="s1" className="space-y-5">
            <StepHeading id="s1" n={1} title="Administrator details" text="This person becomes the Super Admin and signs in to manage the store." />
            {status.setupTokenRequired && (
              <Field id="ob-key" label="Setup key" error={err(0, 'setupKey')} hint="Given to you with this installation (SETUP_TOKEN).">
                <input id="ob-key" className={inputClass} value={setupKey} onChange={(e) => setSetupKey(e.target.value)} autoComplete="off" />
              </Field>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="ob-name" label="Full name" error={err(0, 'name')}>
                <input id="ob-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </Field>
              <Field id="ob-phone" label="Mobile number" error={err(0, 'phone')} hint="WhatsApp verification will come later.">
                <input id="ob-phone" type="tel" className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" autoComplete="tel" />
              </Field>
            </div>

            <div className="rounded-xl border border-brand-border bg-slate-50 p-4">
              <Field id="ob-email" label="Email" error={err(0, 'email')} hint="You will sign in with this email.">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="ob-email"
                    type="email"
                    className={inputClass}
                    value={email}
                    disabled={emailVerified}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (codeSent) changeEmail();
                    }}
                    autoComplete="email"
                  />
                  {emailVerified ? (
                    <Button type="button" variant="outline" onClick={changeEmail} className="shrink-0">Change</Button>
                  ) : (
                    <Button type="button" variant={codeSent ? 'outline' : 'primary'} onClick={sendCode} disabled={otpBusy || resendIn > 0} className="shrink-0">
                      {otpBusy && !codeSent ? 'Sending…' : resendIn > 0 ? `Resend in ${resendIn}s` : codeSent ? 'Resend code' : 'Send code'}
                    </Button>
                  )}
                </div>
              </Field>
              {codeSent && !emailVerified && (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                  <div className="sm:w-48">
                    <Field id="ob-code" label="6-digit code">
                      <CodeInput id="ob-code" value={code} onChange={setCode} disabled={otpBusy} />
                    </Field>
                  </div>
                  <Button type="button" onClick={verifyCode} disabled={otpBusy || code.length !== 6}>
                    {otpBusy ? 'Checking…' : 'Verify'}
                  </Button>
                </div>
              )}
              {emailVerified && (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" /> {verifiedEmail} is verified
                </p>
              )}
              {otpMsg && !emailVerified && <div className="mt-3"><Notice tone={otpMsg.tone}>{otpMsg.text}</Notice></div>}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="ob-pwd" label="Password" error={err(0, 'password')}>
                <PasswordInput id="ob-pwd" value={password} onChange={setPassword} autoComplete="new-password" invalid={!!err(0, 'password')} />
              </Field>
              <Field id="ob-pwd2" label="Confirm password" error={err(0, 'confirm')}>
                <PasswordInput id="ob-pwd2" value={confirm} onChange={setConfirm} autoComplete="new-password" invalid={!!err(0, 'confirm')} />
              </Field>
            </div>
            <PasswordChecks value={password} confirm={confirm} />
          </section>
        )}

        {step === 1 && (
          <section aria-labelledby="s2" className="space-y-5">
            <StepHeading id="s2" n={2} title="Business details" text="Shown on your storefront and, later, on invoices." />
            <BusinessDetailsFields
              idPrefix="ob"
              value={business}
              onChange={setBusiness}
              constitutions={status.constitutions}
              states={states}
              problems={bizProblems}
              showProblems={tried[1]}
              username={usernameState}
              onUsernameEdited={() => setUsernameTouched(true)}
            />
          </section>
        )}

        {step === 2 && (
          <section aria-labelledby="s3" className="space-y-5">
            <StepHeading id="s3" n={3} title="What do you sell?" text="Choose one or more categories. Only these appear in your storefront. You can change this any time in Business Settings." />
            <VerticalCheckboxGrid
              options={status.verticals}
              chosen={verticals}
              onToggle={(k) =>
                setVerticals((prev) => {
                  const n = new Set(prev);
                  if (n.has(k)) n.delete(k);
                  else n.add(k);
                  return n;
                })
              }
            />
            {tried[2] && !verticals.size && <p className="text-xs text-red-600">Choose at least one category.</p>}
          </section>
        )}

        {step === 3 && (
          <section aria-labelledby="s4" className="space-y-5">
            <StepHeading id="s4" n={4} title="Review and finish" text="Check the details below. Use Edit to change anything." />
            <ReviewBlock title="Administrator" onEdit={() => setStep(0)}>
              <Row k="Name" v={name.trim()} />
              <Row k="Email" v={<span className="inline-flex items-center gap-1">{emailNorm} <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-label="verified" /></span>} />
              <Row k="Mobile" v={phone.trim()} />
              <Row k="Role" v="Super Admin" />
            </ReviewBlock>
            <ReviewBlock title="Business" onEdit={() => setStep(1)}>
              <Row k="Business name" v={clean.businessName} />
              <Row k="Legal name" v={clean.legalName ?? clean.businessName} />
              <Row k="Username" v={<span className="font-mono">{clean.username}</span>} />
              <Row k="Type" v={clean.constitution} />
              <Row k="Address" v={[clean.address.line1, clean.address.line2, clean.address.city, `${clean.address.state} ${clean.address.pincode}`].filter(Boolean).join(', ')} />
              <Row k="GSTIN" v={clean.gstin ?? 'Not registered'} />
              <Row k="Business email" v={clean.contactEmail ?? `${emailNorm} (administrator)`} />
              <Row k="Business phone" v={clean.contactPhone ?? `${phone.trim()} (administrator)`} />
              <Row k="Website" v={clean.website} />
            </ReviewBlock>
            <ReviewBlock title="Categories" onEdit={() => setStep(2)}>
              <Row k="Selected" v={<span className="flex flex-wrap gap-1.5">
                {chosenNames.map((n) => (
                  <span key={n} className="rounded-full bg-brand-primary/10 px-2.5 py-1 text-xs font-semibold text-brand-primary">{n}</span>
                ))}
              </span>} />
            </ReviewBlock>
            {submitError && <Notice tone="error">{submitError}</Notice>}
          </section>
        )}

        <div className="mt-8 flex items-center justify-between gap-3 border-t border-brand-border pt-5">
          <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || submitting}>
            <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" /> Back
          </Button>
          {step < 3 ? (
            <Button type="button" onClick={next}>
              Continue <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button type="button" onClick={submit} disabled={submitting || ![0, 1, 2].every(stepOk)}>
              {submitting ? 'Registering…' : 'Complete registration'}
            </Button>
          )}
        </div>
        {step < 3 && tried[step] && !stepOk(step) && (
          <p className="mt-3 text-right text-xs text-red-600" role="alert">Fix the highlighted fields to continue.</p>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen px-4 py-10 sm:px-6 sm:py-14">
      <div className={`mx-auto w-full ${wide ? 'max-w-3xl' : 'max-w-md'}`}>{children}</div>
    </div>
  );
}

function StepHeading({ id, n, title, text }: { id: string; n: number; title: string; text: string }) {
  return (
    <header>
      <p className="text-xs font-bold uppercase tracking-wider text-brand-primary">Step {n} of 4</p>
      <h2 id={id} className="mt-1 text-lg font-bold text-brand-ink">{title}</h2>
      <p className="mt-0.5 text-sm text-brand-muted">{text}</p>
    </header>
  );
}

function ReviewBlock({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-brand-border">
      <div className="flex items-center justify-between border-b border-brand-border px-4 py-2.5">
        <h3 className="text-sm font-bold text-brand-ink">{title}</h3>
        <button type="button" onClick={onEdit} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary hover:underline">
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit<span className="visually-hidden"> {title.toLowerCase()}</span>
        </button>
      </div>
      <dl className="divide-y divide-brand-border px-4">{children}</dl>
    </div>
  );
}

function Row({ k, v }: { k: string; v?: React.ReactNode }) {
  if (v === undefined || v === null || v === '') return null;
  return (
    <div className="grid grid-cols-3 gap-3 py-2 text-sm">
      <dt className="text-brand-muted">{k}</dt>
      <dd className="col-span-2 break-words text-brand-ink">{v}</dd>
    </div>
  );
}
