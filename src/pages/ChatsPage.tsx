import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { ApiError } from '../api/http';
import { listConversations, startSupportChat, type Conversation } from '../api/chat';
import { ChatPanel } from '../components/ChatPanel';
import { useRealtimeConnected, useSocketEvent } from '../realtime/useRealtime';
import './ChatsPage.css';

const dateTime = new Intl.DateTimeFormat('ro-RO', { dateStyle: 'short', timeStyle: 'short' });

// The inbox row: who the chat is with (big), what it is about (small), and a round icon
function threadName(c: Conversation, role: string | undefined): string {
    if (c.type === 'support') return role === 'admin' ? `Support chat #${c.id}` : 'BiteFetch support';
    return role === 'restaurant_owner' ? 'Customer' : c.restaurant?.name ?? 'Restaurant';
}

function threadAbout(c: Conversation): string {
    return c.type === 'support' ? 'Help with anything' : `Order ${c.orderCode}`;
}

function threadIcon(c: Conversation, role: string | undefined): string {
    if (c.type === 'support') return '🛟';
    return role === 'restaurant_owner' ? '🙂' : '🍳';
}

const STATUS_LABEL: Record<Conversation['status'], string | null> = { open: null, resolved: 'Resolved', closed: 'Closed' };

// The other states (loading, logged out, courier) in the same small card
function note(children: ReactNode) {
    return (
        <main className="chats-page cartoon-page">
            <div className="chats-note">{children}</div>
        </main>
    );
}

// /chats: the inbox (a customer: their order and support chats; an owner: their restaurant's order chats;
// an admin: support chats), with the open chat next to it. /chats/:id opens one (also the reply email's link).
export default function ChatsPage() {
    const { status, user } = useAuth();
    const { id } = useParams();
    const navigate = useNavigate();
    const connected = useRealtimeConnected();
    const [threads, setThreads] = useState<Conversation[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(() => {
        listConversations()
            .then((list) => {
                setThreads(list);
                setError(null);
            })
            .catch(() => setError('Could not load your chats.'));
    }, []);

    const canChat = status === 'authenticated' && user?.role !== 'courier';
    useEffect(() => {
        if (canChat) load();
    }, [canChat, load, connected]);   // again after a reconnect
    // Any message or status change moves a thread to the top and changes its unread badge
    useSocketEvent('chat.message', () => load());
    useSocketEvent('chat.updated', () => load());

    async function contactSupport() {
        try {
            const chat = await startSupportChat();
            navigate(`/chats/${chat.id}`);
            load();
        } catch (err) {
            setError(err instanceof ApiError ? err.message : 'Could not reach the server, try again.');
        }
    }

    if (status === 'loading') return note(<p>Loading...</p>);
    if (status === 'anonymous') {
        return note(
            <>
                <p>Log in to see your chats.</p>
                <Link to="/login" state={{ from: id ? `/chats/${id}` : '/chats' }} className="chats-btn chats-btn--red">Log in</Link>
            </>,
        );
    }
    if (!canChat) return note(<p>Couriers have no chat.</p>);

    const subtitle = user?.role === 'admin'
        ? 'Questions from customers to BiteFetch support.'
        : user?.role === 'restaurant_owner'
            ? 'Messages from the customers of your restaurant.'
            : 'Talk to a restaurant about an order, or to us.';

    return (
        <main className="chats-page cartoon-page">
            <div className="chats-wrap">
                <div className="chats-top">
                    <div>
                        <h1>Chats</h1>
                        <p className="chats-subtitle">{subtitle}</p>
                    </div>
                    {user?.role === 'customer' && (
                        <button type="button" className="chats-btn chats-btn--red" onClick={() => void contactSupport()}>
                            🛟 Contact support
                        </button>
                    )}
                </div>
                {error && <p className="chats-problem" role="alert">{error}</p>}

                {/* On phones only one side shows: the inbox, or the open chat with "← All chats" (is-open) */}
                <div className={`chats-grid${id ? ' is-open' : ''}`}>
                    <nav aria-label="Conversations" className="chats-inbox">
                        {threads === null ? (
                            <p className="chats-empty">Loading...</p>
                        ) : threads.length === 0 ? (
                            <p className="chats-empty">
                                <span aria-hidden="true">💬</span>
                                No chats yet.
                            </p>
                        ) : (
                            <ul className="chats-list">
                                {threads.map((c) => {
                                    const statusLabel = STATUS_LABEL[c.status];
                                    return (
                                        <li key={c.id}>
                                            <Link
                                                to={`/chats/${c.id}`}
                                                className={`chats-thread${c.unreadCount > 0 ? ' has-unread' : ''}`}
                                                aria-current={c.id === id ? 'page' : undefined}
                                            >
                                                <span className="chats-icon" aria-hidden="true">{threadIcon(c, user?.role)}</span>
                                                <span className="chats-thread-text">
                                                    <span className="chats-thread-name">{threadName(c, user?.role)}</span>
                                                    <span className="chats-thread-about">
                                                        {threadAbout(c)}
                                                        {statusLabel && <span className={`chats-tag chats-tag--${c.status}`}>{statusLabel}</span>}
                                                    </span>
                                                </span>
                                                <span className="chats-thread-side">
                                                    {c.lastMessageAt && (
                                                        <time dateTime={c.lastMessageAt}>{dateTime.format(new Date(c.lastMessageAt))}</time>
                                                    )}
                                                    {c.unreadCount > 0 && (
                                                        <span className="chats-unread">
                                                            {c.unreadCount}<span className="chats-sr"> new</span>
                                                        </span>
                                                    )}
                                                </span>
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </nav>
                    <div className="chats-main">
                        {id ? (
                            <>
                                <Link to="/chats" className="chats-back">← All chats</Link>
                                <ChatPanel key={id} conversationId={id} />
                            </>
                        ) : (
                            <div className="chats-pick">
                                <span aria-hidden="true">👈</span>
                                <p>Pick a chat on the left.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </main>
    );
}
