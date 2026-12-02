import { http } from './http';

// Chat: an order chat (customer ↔ restaurant) or a support chat (customer ↔ BiteFetch support).

export type ConversationStatus = 'open' | 'resolved' | 'closed';

export interface Conversation {
    id: string;
    type: 'order' | 'support';
    status: ConversationStatus;
    orderId: string | null;
    orderCode: string | null;
    restaurant: { id: string; name: string } | null;
    lastSeq: number;
    lastMessageAt: string | null;
    lastReadSeq: number;      // this user's read position
    unreadCount: number;
    writable: boolean;        // false: closed or past the 24 h after the order: read-only
    createdAt: string;
}

export interface ChatMessage {
    id: string;
    seq: number;              // gap-free per conversation: 1, 2, 3...
    kind: 'text' | 'system';
    body: string;
    senderRole: 'customer' | 'restaurant_owner' | 'admin' | null;   // null for system lines
    mine: boolean;
    createdAt: string;
}

export function listConversations(): Promise<Conversation[]> {
    return http<Conversation[]>('/conversations');
}

export function getConversation(id: string): Promise<Conversation> {
    return http<Conversation>(`/conversations/${id}`);
}

// 201 new or 200 the existing one; 409 CHAT_NOT_AVAILABLE (unpaid, or ended more than 24 h ago)
export function startOrderChat(orderId: string): Promise<Conversation> {
    return http<Conversation>(`/orders/${orderId}/conversation`, { method: 'POST' });
}

export function startSupportChat(): Promise<Conversation> {
    return http<Conversation>('/support/conversations', { method: 'POST' });
}

export function getMessages(id: string, afterSeq: number, limit = 100): Promise<{ messages: ChatMessage[]; lastSeq: number }> {
    return http(`/conversations/${id}/messages?afterSeq=${afterSeq}&limit=${limit}`);
}

// The same clientMsgId on a retry: the server then returns the stored message instead of a second one
export function sendMessage(id: string, clientMsgId: string, body: string): Promise<ChatMessage> {
    return http<ChatMessage>(`/conversations/${id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ clientMsgId, body }),
    });
}

export function markRead(id: string, seq: number): Promise<{ lastReadSeq: number; unreadCount: number }> {
    return http(`/conversations/${id}/read`, { method: 'POST', body: JSON.stringify({ seq }) });
}

// Staff only. 409 NEW_MESSAGES when a message arrived after seenSeq
export function resolveConversation(id: string, seenSeq: number): Promise<Conversation> {
    return http<Conversation>(`/conversations/${id}/resolve`, { method: 'POST', body: JSON.stringify({ seenSeq }) });
}
