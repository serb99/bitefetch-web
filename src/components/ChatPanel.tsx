import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from '../api/http';
import {
    getConversation, getMessages, markRead, resolveConversation, sendMessage,
    type ChatMessage, type Conversation,
} from '../api/chat';
import { useAuth } from '../auth/useAuth';
import { useRealtimeConnected, useSocketEvent } from '../realtime/useRealtime';
import './ChatPanel.css';

const MAX_LENGTH = 2000;
const PAGE = 100;
const timeFormat = new Intl.DateTimeFormat('ro-RO', { timeStyle: 'short' });

// Who wrote it, as the reader sees it
function senderLabel(message: ChatMessage, conversation: Conversation): string {
    if (message.mine) return 'You';
    switch (message.senderRole) {
        case 'customer': return 'Customer';
        case 'restaurant_owner': return conversation.restaurant?.name ?? 'Restaurant';
        case 'admin': return 'BiteFetch support';
        default: return '';
    }
}

function sendErrorText(err: unknown): string {
    if (err instanceof ApiError) {
        switch (err.code) {
            case 'CONVERSATION_CLOSED': return 'This chat is closed now. You can still read it.';
            case 'RATE_LIMITED': return 'You are sending too fast. Wait a moment and try again.';
            case 'VALIDATION_ERROR': return 'The message is empty or longer than 2000 characters.';
            case 'ACCOUNT_NOT_ACTIVE': return 'Your account is not active.';
        }
        return err.message;
    }
    return 'Could not reach the server. Press Send again: the message will not be sent twice.';
}

// One conversation: the history, live updates, sending, read receipts, and (for staff) resolve.
// The server's seq is the order: messages are kept sorted by seq, each seq once, and the panel always asks
// "everything after the last seq I have", so a missed event or a reconnect never leaves a hole.
// Render it with key={conversationId}, so another conversation starts with a fresh panel.
export function ChatPanel({ conversationId }: { conversationId: string }) {
    const { user } = useAuth();
    const connected = useRealtimeConnected();
    const isStaff = user?.role === 'restaurant_owner' || user?.role === 'admin';

    const [conversation, setConversation] = useState<Conversation | null>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    // The message whose outcome is unknown (no answer): a retry reuses its clientMsgId
    const pending = useRef<{ clientMsgId: string; body: string } | null>(null);
    const lastSeqRef = useRef(0);              // the highest seq we have
    const fetching = useRef(false);
    const fetchAgain = useRef(false);

    const reloadConversation = useCallback(() => {
        getConversation(conversationId).then(setConversation).catch(() => {});
    }, [conversationId]);

    // Everything after the last seq we have, page by page. One run at a time; a call during a run
    // makes it run once more at the end (an event can arrive while we are fetching).
    const fetchNewer = useCallback(async () => {
        if (fetching.current) {
            fetchAgain.current = true;
            return;
        }
        fetching.current = true;
        try {
            do {
                fetchAgain.current = false;
                let more = true;
                while (more) {
                    const page = await getMessages(conversationId, lastSeqRef.current, PAGE);
                    if (page.messages.length > 0) {
                        lastSeqRef.current = page.messages[page.messages.length - 1].seq;
                        setMessages((prev) => {
                            const known = new Set(prev.map((m) => m.seq));
                            return [...prev, ...page.messages.filter((m) => !known.has(m.seq))].sort((a, b) => a.seq - b.seq);
                        });
                    }
                    more = page.messages.length === PAGE && lastSeqRef.current < page.lastSeq;
                }
            } while (fetchAgain.current);
            setLoadError(null);
        } catch {
            setLoadError('Could not load the messages, retrying when the connection is back.');
        } finally {
            fetching.current = false;
        }
    }, [conversationId]);

    // First load. (A different conversation is a new panel: the pages render it with key={conversationId}.)
    useEffect(() => {
        let cancelled = false;
        getConversation(conversationId)
            .then((c) => {
                if (!cancelled) setConversation(c);
            })
            .catch((err) => {
                if (!cancelled) {
                    setLoadError(err instanceof ApiError && err.code === 'CONVERSATION_NOT_FOUND' ? 'Chat not found.' : 'Could not load the chat.');
                }
            });
        void fetchNewer();
        return () => {
            cancelled = true;
        };
    }, [conversationId, fetchNewer]);

    // Live: a new message (ours from another tab too) or a status change
    useSocketEvent('chat.message', (event) => {
        if (event.conversationId === conversationId && event.seq > lastSeqRef.current) void fetchNewer();
    });
    useSocketEvent('chat.updated', (event) => {
        if (event.conversationId === conversationId) reloadConversation();
    });
    // Back after a disconnect: catch up on what we missed
    useEffect(() => {
        if (connected) {
            void fetchNewer();
            reloadConversation();
        }
    }, [connected, fetchNewer, reloadConversation]);

    // Read receipt: everything shown is read (the server clamps and never goes backwards)
    const newestSeq = messages.length > 0 ? messages[messages.length - 1].seq : 0;
    const lastReadSeq = conversation?.lastReadSeq ?? 0;
    useEffect(() => {
        if (newestSeq > lastReadSeq) {
            markRead(conversationId, newestSeq)
                .then(({ lastReadSeq: read, unreadCount }) =>
                    setConversation((c) => (c ? { ...c, lastReadSeq: read, unreadCount } : c)))
                .catch(() => {});
        }
    }, [conversationId, newestSeq, lastReadSeq]);

    // Keep the newest message in view, but only while the reader is at the bottom: someone scrolled up to
    // read older messages is not pulled down by a new one. The first load always lands at the bottom.
    const listRef = useRef<HTMLOListElement>(null);
    const atBottom = useRef(true);
    function onListScroll() {
        const el = listRef.current;
        if (el) atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    }
    const hasConversation = conversation !== null;
    useLayoutEffect(() => {
        const el = listRef.current;
        if (el && atBottom.current) el.scrollTop = el.scrollHeight;
    }, [newestSeq, hasConversation]);

    async function handleSend() {
        const body = draft.trim();
        if (!body) return;
        // Same text as the unanswered attempt: its retry (same id). Otherwise a new message.
        if (pending.current === null || pending.current.body !== body) {
            pending.current = { clientMsgId: crypto.randomUUID(), body };
        }
        const { clientMsgId } = pending.current;
        setSending(true);
        setNotice(null);
        try {
            const message = await sendMessage(conversationId, clientMsgId, body);
            pending.current = null;
            setDraft('');
            setMessages((prev) => (prev.some((m) => m.seq === message.seq) ? prev : [...prev, message].sort((a, b) => a.seq - b.seq)));
            // lastSeqRef is NOT moved to our seq on purpose: it means "everything up to here is loaded".
            // If the other side wrote at the same moment (theirs 7, ours 8), jumping to 8 would skip 7 forever;
            // this fetch from the old position brings 7 (and ours again, dropped as a duplicate).
            void fetchNewer();
            if (conversation?.status === 'resolved' && user?.role === 'customer') reloadConversation();   // reopened
        } catch (err) {
            setNotice(sendErrorText(err));
            if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
                pending.current = null;   // refused: nothing stored, the next press is a new message
                if (err.code === 'CONVERSATION_CLOSED') reloadConversation();
            }
        } finally {
            setSending(false);
        }
    }

    async function handleResolve() {
        setNotice(null);
        try {
            setConversation(await resolveConversation(conversationId, newestSeq));
            void fetchNewer();   // the "Marked as resolved" line
        } catch (err) {
            if (err instanceof ApiError && err.code === 'NEW_MESSAGES') {
                setNotice('A new message arrived. Read it before marking the chat resolved.');
                void fetchNewer();
            } else {
                setNotice(err instanceof ApiError ? err.message : 'Could not reach the server, try again.');
            }
        }
    }

    if (!conversation) {
        return (
            <section className="chat-card chat-card--state">
                {loadError ? <p className="chat-alert" role="alert">{loadError}</p> : <p>Loading chat...</p>}
            </section>
        );
    }

    const title = conversation.type === 'support'
        ? 'BiteFetch support'
        : conversation.restaurant?.name ?? 'Restaurant';
    const about = conversation.type === 'support' ? 'Support chat' : `Order ${conversation.orderCode}`;
    const statusLabel = !conversation.writable ? 'Closed' : conversation.status === 'resolved' ? 'Resolved' : 'Open';

    return (
        <section aria-label="Chat" className="chat-card">
            <header className="chat-head">
                <span className="chat-head-icon" aria-hidden="true">{conversation.type === 'support' ? '🛟' : '🍳'}</span>
                <div className="chat-head-text">
                    <h2>{title}</h2>
                    <span className="chat-head-about">{about}</span>
                </div>
                <span className={`chat-status chat-status--${statusLabel.toLowerCase()}`}>{statusLabel}</span>
            </header>

            {conversation.status === 'resolved' && (
                <p className="chat-banner chat-banner--resolved">
                    ✓ Marked as resolved.{user?.role === 'customer' && conversation.writable && ' Write again to reopen it.'}
                </p>
            )}
            {!conversation.writable && <p className="chat-banner chat-banner--closed">🔒 This chat is closed. You can still read it.</p>}
            {loadError && <p className="chat-alert" role="alert">{loadError}</p>}

            <ol className="chat-messages" ref={listRef} onScroll={onListScroll}>
                {messages.length === 0 && (
                    <li className="chat-empty">
                        <span aria-hidden="true">👋</span>
                        No messages yet. Say hi!
                    </li>
                )}
                {messages.map((m) =>
                    m.kind === 'system' ? (
                        <li key={m.seq} className="chat-system">{m.body}</li>
                    ) : (
                        <li key={m.seq} className={`chat-msg ${m.mine ? 'chat-msg--mine' : 'chat-msg--theirs'}`}>
                            <div className="chat-bubble">{m.body}</div>
                            <small className="chat-meta">
                                {senderLabel(m, conversation)} · <time dateTime={m.createdAt}>{timeFormat.format(new Date(m.createdAt))}</time>
                            </small>
                        </li>
                    ),
                )}
            </ol>

            {notice && <p className="chat-alert" role="alert">{notice}</p>}

            {conversation.writable && (
                <form
                    className="chat-compose"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void handleSend();
                    }}
                >
                    <label htmlFor="chat-draft" className="chat-sr">Message</label>
                    <textarea
                        id="chat-draft"
                        className="chat-input"
                        placeholder="Write a message..."
                        value={draft}
                        maxLength={MAX_LENGTH}
                        rows={2}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                            // Enter sends, Shift+Enter is a new line
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                void handleSend();
                            }
                        }}
                        disabled={sending}
                    />
                    <button type="submit" className="chat-send" disabled={sending || draft.trim() === ''}>
                        {sending ? 'Sending...' : 'Send'}
                    </button>
                    <div className="chat-compose-foot">
                        <small className="chat-hint">
                            Enter sends, Shift+Enter adds a line ·{' '}
                            <span className={draft.length > MAX_LENGTH - 100 ? 'chat-count--near' : undefined}>
                                {draft.length}/{MAX_LENGTH}
                            </span>
                        </small>
                        {isStaff && conversation.status === 'open' && (
                            <button
                                type="button"
                                className="chat-resolve"
                                onClick={() => void handleResolve()}
                                disabled={sending || newestSeq === 0}
                            >
                                ✓ Mark resolved
                            </button>
                        )}
                    </div>
                </form>
            )}
        </section>
    );
}
