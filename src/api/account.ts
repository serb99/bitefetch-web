import { http } from './http';

// Sign up (three kinds), activation, resend, password reset. None of these need a token.

export type OpeningHours = Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', [string, string][]>>;

export interface CustomerSignup {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
}

export interface CourierSignup extends CustomerSignup {
    phone: string;                                  // required for couriers
    vehicleType: 'bike' | 'scooter' | 'car';
}

export interface OwnerSignup extends CustomerSignup {
    // either a restaurant found on OpenStreetMap, or one typed in
    osmId?: string;
    manualRestaurant?: { name: string; address: string; phone?: string; lat: number; lng: number };
    openingHours: OpeningHours;
}

export function signupCustomer(body: CustomerSignup) {
    return http<{ user: { id: string; email: string } }>('/customers', { method: 'POST', body: JSON.stringify(body) });
}

export function signupCourier(body: CourierSignup) {
    return http<{ user: { id: string; email: string } }>('/couriers', { method: 'POST', body: JSON.stringify(body) });
}

export function signupOwner(body: OwnerSignup) {
    return http<{ user: { id: string; email: string } }>('/restaurant-owners', { method: 'POST', body: JSON.stringify(body) });
}

// status 'active' (a customer) or 'pending_approval' (an owner or courier: an admin decides next)
export function activateAccount(token: string) {
    return http<{ status: string; message: string }>('/account-activations', { method: 'POST', body: JSON.stringify({ token }) });
}

// Always 202: it never says whether the email has an account
export function resendActivation(email: string) {
    return http<{ message: string }>('/account-activations/resend', { method: 'POST', body: JSON.stringify({ email }) });
}

export function requestPasswordReset(email: string) {
    return http<unknown>('/password-resets', { method: 'POST', body: JSON.stringify({ email }) });
}

export function confirmPasswordReset(token: string, newPassword: string) {
    return http<unknown>('/password-reset-confirmations', { method: 'POST', body: JSON.stringify({ token, newPassword }) });
}

// ---- Account lifecycle. A rejected or waiting account cannot log in, so these take the password.

export interface ResubmittedApplication {
    id: string;
    role: 'courier' | 'restaurant_owner';
    status: 'pending';
    attemptNo: number;
    maxAttempts: number;
}

// Send a rejected application again. Leave a field out to keep what the last application had.
// 409 CANNOT_REAPPLY (not rejected), APPLICATION_LIMIT (3 used), RESTAURANT_ALREADY_CLAIMED; 401 wrong password.
export function reapply(body: { email: string; password: string; vehicleType?: 'bike' | 'scooter' | 'car' }) {
    return http<{ application: ResubmittedApplication }>('/application-resubmissions', { method: 'POST', body: JSON.stringify(body) });
}

// Without a session (pending approval or rejected). 204.
export function deleteAccountWithPassword(email: string, password: string) {
    return http<void>('/account-deletions', { method: 'POST', body: JSON.stringify({ email, password }) });
}

// Logged in: the password again. 204; 403 WRONG_PASSWORD; 409 USER_HAS_ACTIVE_ORDERS.
export function deleteMyAccount(password: string) {
    return http<void>('/me', { method: 'DELETE', body: JSON.stringify({ password }) });
}
