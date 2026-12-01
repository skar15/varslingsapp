'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PhoneOtp } from '@/components/PhoneOtp';
import { api, ApiError, unwrap } from '@/lib/api';
import { devApi, type DevRole } from '@/lib/dev';
import { API_URL, DEV_MODE } from '@/lib/env';
import { useHref, useT } from '@/lib/i18n';
import { setDevToken, signOut, supabase } from '@/lib/supabase';

/** Sign in. No prices and no buy buttons here (D6 applies to the app; the web mirrors it). */
export default function LoginPage() {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const [mode, setMode] = useState<'email' | 'phone'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [apiUp, setApiUp] = useState<boolean | null>(null);
  useEffect(() => {
    if (DEV_MODE) void devApi.ping().then(setApiUp);
  }, []);

  /** In dev mode, say what actually failed (network/CORS or an HTTP error) instead of the generic message. */
  function failure(err: unknown): string {
    if (DEV_MODE && err instanceof ApiError) return t('dev.error.http', { status: err.status, detail: err.code ?? err.message });
    if (DEV_MODE && err instanceof TypeError) return t('dev.error.network', { url: API_URL });
    return t('auth.error');
  }

  async function afterSignIn() {
    try {
      await unwrap(api.GET('/v1/me'));
      router.push(href('/dashboard'));
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'not_a_member' ? t('auth.notMember') : failure(err));
      await signOut();
    }
  }

  async function devSignIn(role: DevRole) {
    setError(null);
    try {
      setDevToken((await devApi.login(role)).token);
      await afterSignIn();
    } catch (err) {
      setError(failure(err));
    }
  }

  return (
    <main style={{ maxWidth: 420 }}>
      <h1>{t('auth.signIn')}</h1>
      {DEV_MODE && (
        <section className="card stack" data-testid="dev-login" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{t('dev.mode')}</h2>
          <p className="muted" style={{ margin: 0 }}>{t('dev.login.help')}</p>
          {(['owner', 'delegate', 'member'] as const).map((role) => (
            <button key={role} className="btn btn-primary" onClick={() => devSignIn(role)}>{t(`dev.login.${role}`)}</button>
          ))}
          {apiUp !== null && (
            <p className="muted" data-testid="dev-api-status" style={{ margin: 0 }}>{t(apiUp ? 'dev.api.ok' : 'dev.api.down', { url: API_URL })}</p>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      )}
      {!DEV_MODE && <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === 'email'} onClick={() => setMode('email')}>{t('auth.withEmail')}</button>
        <button role="tab" aria-selected={mode === 'phone'} onClick={() => setMode('phone')}>{t('auth.withPhone')}</button>
      </div>}
      {!DEV_MODE && <div className="card stack" style={{ marginTop: 12 }}>
        {mode === 'email' ? (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              const { error: err } = await supabase().auth.signInWithPassword({ email, password });
              if (err) return setError(t('auth.error'));
              await afterSignIn();
            }}
          >
            <label>
              {t('auth.email')}
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label>
              {t('auth.password')}
              <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            <button className="btn btn-primary" type="submit">{t('auth.signIn')}</button>
          </form>
        ) : (
          <PhoneOtp onVerified={afterSignIn} submitLabel={t('auth.signIn')} />
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>}
      <p className="muted">{t('auth.accountsOnWeb')} <a href={href('/#plans')}>{t('landing.plans')}</a></p>
    </main>
  );
}
