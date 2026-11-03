import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/useAuth';
import { ApiError } from '../api/http';
import { Navigate } from 'react-router-dom';

function messageFor(err: unknown): string {
    if (err instanceof ApiError){
        if (err.code === 'INVALID_CREDENTIALS') {
            return 'Invalid email or password';
        }
        if (err.code === 'ACCOUNT_NOT_ACTIVE') {
            const status = (err.details as { status?: string } | null)?.status;
            if (status === 'pending_activation') {
                return 'Check your email to activate your account';
            }
            if (status === 'pending_approval') {
                return 'Your account is waiting for approval';
            }
            return 'This account cannot log in';
        }
        if (err.code === 'RATE_LIMITED') {
            return 'Too many attempts, try again in a minute';
        }
    }
    return 'Something went wrong, try again';
}

export default function Login(){
    const { status, login } = useAuth();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    if (status === 'authenticated') {
        return <Navigate to="/" replace />;
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>){
        e.preventDefault();
        setError(null);
        setSubmitting(true);
        try{
            await login(email, password);
        } catch (err) {
            setError(messageFor(err));
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <form onSubmit={handleSubmit}>
            <h1>Log in</h1>
            <label>
                Email
                <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                />
            </label>
            <label>
                Password
                <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                />
            </label>
            <button type="submit" disabled={submitting}>
                Log in
            </button>
            {error && <p role="alert">{error}</p>}
        </form>
    );
}