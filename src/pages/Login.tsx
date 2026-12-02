import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/useAuth';
import { ApiError } from '../api/http';
import { resendActivation } from '../api/account';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Logo } from '../components/Logo';
import './Login.css';

// status: the account status the API gave (pending_approval / rejected get links to reapply or delete);
// reason: the admin's reason for a rejected application
type LoginProblem = { text: string; canResend: boolean; status?: string; reason?: string | null };

function problemFor(err: unknown): LoginProblem {
    if (err instanceof ApiError){
        if (err.code === 'INVALID_CREDENTIALS') {
            return { text: 'Invalid email or password', canResend: false };
        }
        if (err.code === 'ACCOUNT_NOT_ACTIVE') {
            const { status, reason } = (err.details as { status?: string; reason?: string | null } | null) ?? {};
            if (status === 'pending_activation') {
                return { text: 'Confirm your email first: open the activation link we sent you.', canResend: true };
            }
            if (status === 'pending_approval') {
                return { text: 'Your account is waiting for approval by an admin. Try again later.', canResend: false, status };
            }
            if (status === 'rejected') {
                const why = reason ? ` The admin wrote: "${reason}".` : '';
                return { text: `Your application was not approved.${why}`, canResend: false, status, reason };
            }
            if (status === 'suspended') {
                return { text: 'This account is suspended. Contact support.', canResend: false };
            }
            return { text: 'This account cannot log in', canResend: false };
        }
        if (err.code === 'RATE_LIMITED') {
            return { text: 'Too many attempts, try again in a minute', canResend: false };
        }
    }
    return { text: 'Something went wrong, try again', canResend: false };
}

// Where to go after logging in: the page that sent the visitor here (router state `from`, e.g. the restaurant menu's
// "Log in to order"), else home. Only a path inside this app: "/x" yes, "//evil.example" or "https://..." no
// (an open redirect after login is a classic phishing trick).
function returnPath(state: unknown): string {
    const from = (state as { from?: unknown } | null)?.from;
    return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/';
}

export default function Login(){
    const { status, login } = useAuth();
    const location = useLocation();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [problem, setProblem] = useState<LoginProblem | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [resent, setResent] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [mascotRunning, setMascotRunning] = useState(false);

    if (status === 'authenticated') {
        return <Navigate to={returnPath(location.state)} replace />;
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>){
        e.preventDefault();
        setProblem(null);
        setResent(false);
        setSubmitting(true);
        try{
            await login(email, password);
        } catch (err) {
            setProblem(problemFor(err));
        } finally {
            setSubmitting(false);
        }
    }

    const hasFollowUp = problem && (problem.canResend || problem.status === 'rejected' || problem.status === 'pending_approval');

    return (
        <main className="login-page cartoon-page">
            <div className="login-card">
                {/* the header's mascot: runs its getaway on hover, like everywhere else */}
                <div
                    className="login-mascot"
                    aria-hidden="true"
                    onMouseEnter={() => setMascotRunning(true)}
                    onMouseLeave={() => setMascotRunning(false)}
                >
                    <Logo size={72} running={mascotRunning} />
                </div>
                <h1>Welcome back!</h1>
                <p className="login-subtitle">Log in and let us do the fetching.</p>

                <form onSubmit={handleSubmit} className="login-form">
                    <label className="login-field">
                        Email
                        {/* autoComplete: password managers fill the right fields reliably */}
                        <input
                            type="email"
                            autoComplete="username"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                        />
                    </label>
                    <label className="login-field">
                        Password
                        <span className="login-password">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                            />
                            <button
                                type="button"
                                className="login-eye"
                                aria-label={showPassword ? 'Hide the password' : 'Show the password'}
                                aria-pressed={showPassword}
                                onClick={() => setShowPassword((v) => !v)}
                            >
                                {showPassword ? '🙈' : '👁'}
                            </button>
                        </span>
                    </label>

                    {problem && (
                        <div className="login-problem" role="alert">
                            <p>{problem.text}</p>
                            {hasFollowUp && (
                                <div className="login-problem-actions">
                                    {problem.canResend && (
                                        <button type="button" disabled={resent} onClick={() => void resendActivation(email).then(() => setResent(true)).catch(() => {})}>
                                            {resent ? 'New link sent' : 'Send the link again'}
                                        </button>
                                    )}
                                    {problem.status === 'rejected' && (
                                        <Link to="/reapply" state={{ email, reason: problem.reason ?? null }}>Send your application again</Link>
                                    )}
                                    {(problem.status === 'rejected' || problem.status === 'pending_approval') && (
                                        <Link to="/account/delete" state={{ email }}>Delete my account</Link>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    <button type="submit" className="login-submit" disabled={submitting}>
                        {submitting ? 'Logging in...' : 'Log in'}
                    </button>
                </form>

                <Link to="/forgot-password" className="login-forgot">Forgot your password?</Link>
                <div className="login-signup">
                    <span>New here?</span>
                    <Link to="/signup" className="login-signup-btn">Create an account</Link>
                </div>
            </div>
        </main>
    );
}
