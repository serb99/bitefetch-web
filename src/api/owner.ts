import { http } from './http';
import type { OpeningHours } from './account';

// The owner's restaurant and menu (API). The API answers with database column names (snake_case) here.

export interface OwnerRestaurant {
    id: string;
    brand_id: string;
    name: string;
    address: string | null;
    lat: number;
    lng: number;
    phone: string | null;
    opening_hours: OpeningHours | null;
    is_open: boolean;
    paused_until: string | null;
    version: number;
}

export interface RestaurantChanges {
    name?: string;
    address?: string;
    phone?: string;
    openingHours?: OpeningHours;
    isOpen?: boolean;
    pausedUntil?: string | null;   // ISO with offset, in the future; null = not paused
}

export interface OwnerMenuItem {
    id: string;
    name: string;
    description: string | null;
    price_minor: number;
    currency: string;
    category: string | null;
    sort_order: number;
    image_url: string | null;   // https URL or /menu-images/<name>.svg
    is_active: boolean;
    available: boolean;   // at this restaurant today
}

export interface MenuItemInput {
    name?: string;
    description?: string;
    priceMinor?: number;
    category?: string;
    sortOrder?: number;
    isActive?: boolean;
}

export function getOwnerRestaurant() {
    return http<OwnerRestaurant>('/owner/restaurant');
}

export function updateOwnerRestaurant(changes: RestaurantChanges) {
    return http<OwnerRestaurant>('/owner/restaurant', { method: 'PATCH', body: JSON.stringify(changes) });
}

// editable: false for a chain's menu (the brand owns it); availability can still be set per restaurant
export function getOwnerMenu() {
    return http<{ editable: boolean; items: OwnerMenuItem[] }>('/owner/menu-items');
}

export function createMenuItem(input: MenuItemInput & { name: string; priceMinor: number }) {
    return http<OwnerMenuItem>('/owner/menu-items', { method: 'POST', body: JSON.stringify(input) });
}

export function updateMenuItem(id: string, changes: MenuItemInput) {
    return http<OwnerMenuItem>(`/owner/menu-items/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
}

export function setMenuItemAvailability(id: string, available: boolean) {
    return http<unknown>(`/owner/menu-items/${id}/availability`, { method: 'PUT', body: JSON.stringify({ available }) });
}
