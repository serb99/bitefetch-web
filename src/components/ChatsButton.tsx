import { useCallback, useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { listConversations } from '../api/chat';
import { useRealtimeConnected, useSocketEvent } from '../realtime/useRealtime';

// Header link to /chats with the total of unread messages. Loads the inbox once, again after a reconnect,
// and whenever a chat event arrives (the events reach the user's inbox rooms, so the count moves live).
export function ChatsButton() {
    const connected = useRealtimeConnected();
    const [unread, setUnread] = useState(0);

    const load = useCallback(() => {
        listConversations()
            .then((threads) => setUnread(threads.reduce((sum, c) => sum + c.unreadCount, 0)))
            .catch(() => {});
    }, []);

    useEffect(() => {
        load();
    }, [load, connected]);
    useSocketEvent('chat.message', () => load());
    useSocketEvent('chat.updated', () => load());

    return (
        <NavLink to="/chats" className="header-btn header-btn--ghost">
            Chats{unread > 0 && ` (${unread})`}
        </NavLink>
    );
}
