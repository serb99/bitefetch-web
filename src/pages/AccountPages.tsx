import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/http';
import {
    activateAccount, confirmPasswordReset, deleteAccountWithPassword, deleteMyAccount, reapply, requestPasswordReset,
    resendActivation, type ResubmittedApplication,
} from '../api/account';
import { useAuth } from '../auth/useAuth';
import './AccountPages.css';

// The pages behind the email links (the token is in the URL hash, never sent to the server in a URL:
// it does not end up in logs or the Referer header) and the "forgot password" request.

function tokenFromHash(hash: string): string | null {
    return new URLSearchParams(hash.replace(/^#/, '')).get('token');
}

// /activate#token=...
export function ActivatePage() {
    const { hash } = useLocation();
    const token = tokenFromHash(hash);
    const [result, setResult] = useState<{ ok: boolean; status?: string } | null>(null);
    const [email, setEmail] = useState('');
    const [resent, setResent] = useState(false);
    const sent = useRef(false);

    useEffect(() => {
        // Once: the token works one time (StrictMode runs effects twice in dev)
        if (!token || sent.current) return;
        sent.current = true;
        activateAccount(token)
            .then((r) => setResult({ ok: true, status: r.status }))
            .catch(() => setResult({ ok: false }));
    }, [token]);

    if (!token) {
        return accountCard(
            <>
                <div className="acct-badge acct-badge--warn" aria-hidden="true">🔗</div>
                <h1>This link is incomplete</h1>
                <p className="acct-subtitle">Part of it got lost on the way.</p>
                <p className="acct-text">Open the link from the email again, or copy the whole address into the browser.</p>
                <Link to="/login" className="acct-btn acct-btn--ghost">Back to log in</Link>
            </>,
        );
    }
    if (!result) {
        return accountCard(
            <>
                <div className="acct-badge acct-badge--wait" aria-hidden="true">📬</div>
                <h1>Activating...</h1>
                <p className="acct-subtitle" role="status">Checking your link, one moment.</p>
                <span className="acct-dots" aria-hidden="true"><span /><span /><span /></span>
            </>,
        );
    }
    if (result.ok) {
        const ready = result.status === 'active';
        return accountCard(
            <>
                <div className="acct-badge acct-badge--ok" aria-hidden="true">{ready ? '🎉' : '⏳'}</div>
                <h1>Email confirmed</h1>
                {ready ? (
                    <>
                        <p className="acct-subtitle">Your account is ready. Time for a bite!</p>
                        <Link to="/login" className="acct-btn acct-btn--red">Log in</Link>
                    </>
                ) : (
                    <>
                        <p className="acct-subtitle">Thanks! One more step.</p>
                        <ol className="acct-steps">
                            <li className="is-done"><span aria-hidden="true">✓</span> Email confirmed</li>
                            <li className="is-now"><span aria-hidden="true">2</span> An admin reviews your application</li>
                            <li><span aria-hidden="true">3</span> You log in and get started</li>
                        </ol>
                        <p className="acct-text">You can log in once it is approved.</p>
                        <Link to="/" className="acct-btn acct-btn--ghost">Home</Link>
                    </>
                )}
            </>,
        );
    }
    return accountCard(
        <>
            <div className="acct-badge acct-badge--warn" aria-hidden="true">⌛</div>
            <h1>This link does not work</h1>
            <p className="acct-subtitle">It may be used already, or expired (links work for 24 hours).</p>
            {resent ? (
                <p className="acct-done" role="status">
                    📬 If this email waits for activation, a new link is on its way.
                </p>
            ) : (
                <form
                    className="acct-form"
                    onSubmit={(e) => { e.preventDefault(); void resendActivation(email).then(() => setResent(true)).catch(() => {}); }}
                >
                    <label className="acct-field">
                        Your email, for a new link
                        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                    </label>
                    <button type="submit" className="acct-btn acct-btn--red">Send a new link</button>
                </form>
            )}
            <Link to="/login" className="acct-btn acct-btn--ghost">Back to log in</Link>
        </>,
    );
}

// The account pages' cartoon card (AccountPages.css)
function accountCard(children: ReactNode) {
    return (
        <main className="acct-page cartoon-page">
            <div className="acct-card">{children}</div>
        </main>
    );
}

// /forgot-password
export function ForgotPasswordPage() {
    const [email, setEmail] = useState('');
    const [done, setDone] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function submit(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            await requestPasswordReset(email);
            setDone(true);
        } catch (err) {
            setError(err instanceof ApiError && err.code === 'RATE_LIMITED'
                ? 'Too many reset emails for this address. Try again in an hour.'
                : 'Could not reach the server, try again.');
        } finally {
            setBusy(false);
        }
    }

    if (done) {
        return accountCard(
            <>
                <div className="acct-badge acct-badge--ok" aria-hidden="true">📬</div>
                <h1>Check your email</h1>
                <p className="acct-subtitle">If an account uses <strong>{email}</strong>, a reset link is on its way.</p>
                <p className="acct-text">The link works for a limited time. No email? Check the spam folder, or send it again.</p>
                <p className="acct-devnote">Development: the link is printed in the API's console.</p>
                <button type="button" className="acct-btn acct-btn--ghost acct-btn--top" onClick={() => setDone(false)}>
                    Send it again
                </button>
                <Link to="/login" className="acct-btn acct-btn--red">Back to log in</Link>
            </>,
        );
    }
    return accountCard(
        <>
            <div className="acct-badge acct-badge--warn" aria-hidden="true">🔑</div>
            <h1>Forgot your password?</h1>
            <p className="acct-subtitle">No worries. We send you a link to choose a new one.</p>
            <form onSubmit={submit} className="acct-form">
                <label className="acct-field">
                    Email
                    <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </label>
                {error && <p className="acct-problem" role="alert">{error}</p>}
                <button type="submit" className="acct-btn acct-btn--red" disabled={busy}>
                    {busy ? 'Sending...' : 'Send the reset link'}
                </button>
            </form>
            <Link to="/login" className="acct-btn acct-btn--ghost">Back to log in</Link>
        </>,
    );
}

// /reset-password#token=...
export function ResetPasswordPage() {
    const { hash } = useLocation();
    const token = tokenFromHash(hash);
    const [password, setPassword] = useState('');
    const [again, setAgain] = useState('');
    const [done, setDone] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function submit(e: FormEvent) {
        e.preventDefault();
        setError(null);
        if (password !== again) return setError('The two passwords are not the same.');
        try {
            await confirmPasswordReset(token!, password);
            setDone(true);
        } catch (err) {
            setError(err instanceof ApiError && err.code === 'INVALID_OR_EXPIRED_TOKEN'
                ? 'This link does not work any more. Ask for a new one.'
                : err instanceof ApiError && err.code === 'VALIDATION_ERROR'
                    ? 'The password must have at least 8 characters.'
                    : 'Could not reach the server, try again.');
        }
    }

    if (!token) return <main><p>This link is incomplete. <Link to="/forgot-password">Ask for a new one</Link></p></main>;
    if (done) return <main><h1>Password changed</h1><p>You were logged out everywhere. <Link to="/login">Log in</Link> with the new password.</p></main>;
    return (
        <main>
            <h1>Choose a new password</h1>
            <form onSubmit={submit}>
                <label>New password <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} /></label>
                <label>Again <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} required minLength={8} /></label>
                <button type="submit">Save</button>
                {error && <p role="alert">{error}</p>}
            </form>
            <p><Link to="/forgot-password">Ask for a new link</Link></p>
        </main>
    );
}

// ---------------------------------------------------------------- reapply

function reapplyError(err: unknown): string {
    if (err instanceof ApiError) {
        switch (err.code) {
            case 'INVALID_CREDENTIALS': return 'Invalid email or password.';
            case 'CANNOT_REAPPLY': return 'There is no rejected application to send again for this account.';
            case 'APPLICATION_LIMIT': return 'You have used all 3 applications. Contact support if you think this is a mistake.';
            case 'RESTAURANT_ALREADY_CLAIMED': return 'Your restaurant has another owner now, or someone else applied for it.';
            case 'RATE_LIMITED': return 'Too many attempts, try again in a minute.';
        }
        return err.message;
    }
    return 'Could not reach the server, try again.';
}

// /reapply (from the login message of a rejected owner or courier; email and reason come in the router state)
export function ReapplyPage() {
    const { state } = useLocation() as { state: { email?: string; reason?: string | null } | null };
    const [email, setEmail] = useState(state?.email ?? '');
    const [password, setPassword] = useState('');
    const [vehicle, setVehicle] = useState<'' | 'bike' | 'scooter' | 'car'>('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState<ResubmittedApplication | null>(null);

    async function submit(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            const { application } = await reapply({ email, password, ...(vehicle ? { vehicleType: vehicle } : {}) });
            setDone(application);
        } catch (err) {
            setError(reapplyError(err));
        } finally {
            setBusy(false);
        }
    }

    if (done) {
        return (
            <main>
                <h1>Application sent again</h1>
                <p>This is application {done.attemptNo} of {done.maxAttempts}. An admin reviews it; you can log in once it is approved.</p>
                <p><Link to="/login">Back to log in</Link></p>
            </main>
        );
    }
    return (
        <main>
            <h1>Send your application again</h1>
            {state?.reason && <p>The admin wrote: <em>{state.reason}</em></p>}
            <p>Fix what the admin asked for, then send it again. Your restaurant, opening hours and vehicle stay the same
                unless you change them (owners can change the hours after approval). You can apply at most 3 times.</p>
            <form onSubmit={submit}>
                <label>Email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
                <label>Password <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
                <label>
                    Vehicle (couriers only)
                    <select value={vehicle} onChange={(e) => setVehicle(e.target.value as typeof vehicle)}>
                        <option value="">Keep the same</option>
                        <option value="bike">Bike</option>
                        <option value="scooter">Scooter</option>
                        <option value="car">Car</option>
                    </select>
                </label>
                <button type="submit" disabled={busy}>Send again</button>
                {error && <p role="alert">{error}</p>}
            </form>
            <p><Link to="/account/delete" state={{ email }}>Delete my account instead</Link></p>
        </main>
    );
}

// ---------------------------------------------------------------- delete my account

function deleteError(err: unknown): string {
    if (err instanceof ApiError) {
        switch (err.code) {
            case 'WRONG_PASSWORD':
            case 'INVALID_CREDENTIALS': return 'The email or password is not correct.';
            case 'USER_HAS_ACTIVE_ORDERS': return 'You still have an order in progress. Delete the account once it is finished.';
            case 'ACCOUNT_NOT_ACTIVE': return 'This account cannot be deleted here. Contact support.';
            case 'FORBIDDEN': return 'Admin accounts cannot be deleted here.';
            case 'RATE_LIMITED': return 'Too many attempts, try again in a minute.';
        }
        return err.message;
    }
    return 'Could not reach the server, try again.';
}

// /account/delete. Logged in: the password again. Not logged in (waiting for approval, rejected): email + password.
export function DeleteAccountPage() {
    const { status, logout } = useAuth();
    const navigate = useNavigate();
    const { state } = useLocation() as { state: { email?: string } | null };
    const loggedIn = status === 'authenticated';
    const [email, setEmail] = useState(state?.email ?? '');
    const [password, setPassword] = useState('');
    const [sure, setSure] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    async function submit(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            if (loggedIn) {
                await deleteMyAccount(password);
                // The refresh token is revoked already: the logout call may fail, the local session ends anyway
                await logout().catch(() => {});
            } else {
                await deleteAccountWithPassword(email, password);
            }
            setDone(true);
        } catch (err) {
            setError(deleteError(err));
        } finally {
            setBusy(false);
        }
    }

    // Every state sits in the same cartoon card
    const frame = (children: ReactNode) => (
        <main className="acct-page cartoon-page">
            <div className="acct-card">{children}</div>
        </main>
    );

    if (status === 'loading') return frame(<p className="acct-loading">Loading...</p>);
    if (done) {
        return frame(
            <>
                <div className="acct-badge acct-badge--bye" aria-hidden="true">👋</div>
                <h1>Your account is deleted</h1>
                <p className="acct-subtitle">Thanks for all the bites. Come back any time.</p>
                <p className="acct-text">Your personal data is gone. Past orders stay in our records without your name.</p>
                <button type="button" className="acct-btn acct-btn--red" onClick={() => navigate('/', { replace: true })}>
                    Home
                </button>
            </>
        );
    }
    return frame(
        <>
            <div className="acct-badge" aria-hidden="true">🗑️</div>
            <h1>Delete my account</h1>
            <p className="acct-subtitle">Sorry to see you go. Here is what happens:</p>

            <ul className="acct-facts">
                <li className="acct-fact acct-fact--gone">
                    <span className="acct-fact-icon" aria-hidden="true">✕</span>
                    <span><strong>Removed for good:</strong> your name, email, phone, saved addresses and cart.</span>
                </li>
                <li className="acct-fact acct-fact--kept">
                    <span className="acct-fact-icon" aria-hidden="true">✓</span>
                    <span><strong>Kept without your name:</strong> your past orders.</span>
                </li>
                <li className="acct-fact acct-fact--wait">
                    <span className="acct-fact-icon" aria-hidden="true">!</span>
                    <span><strong>Not possible</strong> while an order is in progress. This cannot be undone.</span>
                </li>
            </ul>

            <form onSubmit={submit} className="acct-form">
                {!loggedIn && (
                    <label className="acct-field">
                        Email
                        <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
                    </label>
                )}
                <label className="acct-field">
                    {loggedIn ? 'Your password, to confirm it is you' : 'Password'}
                    <span className="acct-password">
                        <input
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                        />
                        <button
                            type="button"
                            className="acct-eye"
                            aria-label={showPassword ? 'Hide the password' : 'Show the password'}
                            aria-pressed={showPassword}
                            onClick={() => setShowPassword((v) => !v)}
                        >
                            {showPassword ? '🙈' : '👁'}
                        </button>
                    </span>
                </label>

                {/* a real checkbox, visually hidden; the box next to it is drawn (focus shown via :has) */}
                <label className="acct-confirm">
                    <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
                    <span className="acct-check" aria-hidden="true">✓</span>
                    Yes, delete my account for good
                </label>

                {error && <p className="acct-problem" role="alert">{error}</p>}

                <button type="submit" className="acct-btn acct-btn--red" disabled={busy || !sure}>
                    {busy ? 'Deleting...' : 'Delete my account'}
                </button>
            </form>

            <Link to={loggedIn ? '/' : '/login'} className="acct-btn acct-btn--ghost">
                No, keep my account
            </Link>
        </>
    );
}
