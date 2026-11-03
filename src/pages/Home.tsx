import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';

export default function Home() {
    const { status, user, logout } = useAuth();

    if (status === 'loading') {
        return <p>Loading...</p>;
    }

    if (status === 'authenticated') {
        return (
            <section>
                <p>Logged in as {user?.role}</p>
                <button onClick={logout}>Log out</button>
            </section>
        );
    }
    
    return (
        <section>
            <p>You are not logged in.</p>
            <Link to="/login">Log in</Link>
        </section>
    );
}