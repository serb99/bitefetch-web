import { http } from './http';

// The admin screens (single-order actions + tooling). Every change sends the `version` the admin saw:
// 409 VERSION_CONFLICT means someone changed it meanwhile (reload and decide again).

function post<T>(path: string, body: object = {}) {
    return http<T>(`/admin${path}`, { method: 'POST', body: JSON.stringify(body) });
}

function query(params: Record<string, string | undefined>): string {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `?${s}` : '';
}

// ---------------------------------------------------------------- applications
export interface Application {
    id: string;
    role: 'restaurant_owner' | 'courier';
    status: 'pending' | 'approved' | 'rejected';
    version: number;
    attemptNo: number;
    details: { openingHours?: unknown; vehicleType?: string };
    rejectReason: string | null;
    createdAt: string;
    decidedAt: string | null;
    user: { id: string; fullName: string; email: string; phone: string | null; status: string };
    restaurant: { id: string; name: string; address: string | null; ownerId: string | null } | null;
}
export const listApplications = (status = 'pending') => http<Application[]>(`/admin/applications${query({ status })}`);
export const approveApplication = (id: string, version: number) => post<Application>(`/applications/${id}/approve`, { version });
export const rejectApplication = (id: string, version: number, reason: string) =>
    post<Application>(`/applications/${id}/reject`, { version, reason });

// ---------------------------------------------------------------- users
export interface AdminUser {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    role: string;
    status: string;
    statusReason: string | null;
    version: number;
    createdAt: string;
    lastLoginAt: string | null;
    deletedAt: string | null;
    courier: { vehicleType: string; availability: string; isRobot: boolean } | null;
    restaurants: { id: string; name: string }[];
}
export const listUsers = (f: { role?: string; status?: string; q?: string }) => http<AdminUser[]>(`/admin/users${query(f)}`);
export const suspendUser = (id: string, version: number, reason: string) => post<AdminUser>(`/users/${id}/suspend`, { version, reason });
export const reactivateUser = (id: string, version: number) => post<AdminUser>(`/users/${id}/reactivate`, { version });
export const deleteUser = (id: string, version: number, reason: string) => post<AdminUser>(`/users/${id}/delete`, { version, reason });

// ---------------------------------------------------------------- orders
export interface AdminOrderRow {
    id: string;
    orderCode: string;
    status: string;
    paymentStatus: string;
    dispatchState: string;
    restaurant: { id: string; name: string };
    totalMinor: number;
    currency: string;
    openIncidents: number;
    createdAt: string;
}
export interface AdminIncident {
    id: string;
    type: string;
    category: string | null;
    openedBy: string;
    details: string | null;
    openedAt: string;
    resolvedAt: string | null;
    resolutionNote: string | null;
}
export interface AdminCancelRequest {
    id: string;
    orderId: string;
    status: string;
    reasonCode: string;
    note: string | null;
    version: number;
    createdAt: string;
    decidedAt: string | null;
}
export interface AdminOrder {
    id: string;
    orderCode: string;
    status: string;
    version: number;
    paymentStatus: string;
    dispatchState: string;
    dispatchRound: number;
    dispatchDeadline: string | null;
    customerId: string;
    restaurant: { id: string; name: string };
    courierId: string | null;
    totalMinor: number;
    currency: string;
    createdAt: string;
    placedAt: string | null;
    pickedUpAt: string | null;
    deliveredAt: string | null;
    endedAt: string | null;
    cancelReason: string | null;
    cancelNote: string | null;
    incidents: AdminIncident[];
    cancelRequests: AdminCancelRequest[];
}
export const listAdminOrders = (f: { status?: string; code?: string }) => http<AdminOrderRow[]>(`/admin/orders${query(f)}`);
export const getAdminOrder = (id: string) => http<AdminOrder>(`/admin/orders/${id}`);
export type OrderAction = 'cancel' | 'mark-picked-up' | 'mark-delivered' | 'retry-dispatch' | 'reassign-courier' | 'retry-capture';
// cancel, mark-picked-up, mark-delivered and reassign-courier need a reason; the other two only the version
export const orderAction = (id: string, action: OrderAction, version: number, reason?: string) =>
    post<AdminOrder>(`/orders/${id}/${action}`, reason === undefined ? { version } : { version, reason });

// ---------------------------------------------------------------- incidents, cancel requests
export interface IncidentRow extends AdminIncident {
    order: { id: string; orderCode: string; status: string } | null;
    restaurant: { id: string; name: string } | null;
}
export const listIncidents = (state = 'open') => http<IncidentRow[]>(`/admin/incidents${query({ state })}`);
export const resolveIncident = (id: string, note: string) => post<IncidentRow>(`/incidents/${id}/resolve`, { note });

export interface CancelRequestRow {
    id: string;
    status: string;
    reasonCode: string;
    note: string | null;
    version: number;
    createdAt: string;
    order: { id: string; orderCode: string; status: string };
    restaurant: { id: string; name: string };
}
export const listCancelRequests = () => http<CancelRequestRow[]>('/admin/cancel-requests');
export const decideCancelRequest = (id: string, decision: 'approve' | 'reject', version: number) =>
    post<AdminOrder>(`/cancel-requests/${id}/${decision}`, { version });

// ---------------------------------------------------------------- settings
export interface Setting {
    key: string;
    value: unknown;
    description: string | null;
    updatedAt: string;
    updatedBy: { id: string; fullName: string } | null;
    editable: boolean;
    min: number | null;
    max: number | null;
}
export const listSettings = () => http<Setting[]>('/admin/settings');
export const updateSetting = (key: string, value: number) =>
    http<Setting>(`/admin/settings/${key}`, { method: 'PUT', body: JSON.stringify({ value }) });

// ---------------------------------------------------------------- fleet (idea #1)
export interface LiveCourier {
    id: string;
    firstName: string;
    vehicleType: 'bike' | 'scooter' | 'car' | 'robot' | 'robot_car';
    isRobot: boolean;
    position: { lat: number; lng: number; headingDeg: number | null; ageS: number; stale: boolean } | null;
    activeOrder: { orderCode: string; status: string } | null;
    pendingOffer: { orderCode: string; secondsLeft: number } | null;
}
export const listLiveCouriers = () => http<LiveCourier[]>('/admin/couriers/live');

// Chat: the order chat, read-only. Every call is written to the admin audit log, so the page loads it on a click.
export interface AdminOrderChat {
    conversation: { id: string; status: string; lastSeq: number; createdAt: string; resolvedAt: string | null } | null;
    messages: { seq: number; kind: 'text' | 'system'; body: string; senderRole: string | null; createdAt: string }[];
    truncated: boolean;
}
export const readOrderChat = (orderId: string) => http<AdminOrderChat>(`/admin/orders/${orderId}/chat`);
