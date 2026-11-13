import { http } from './http';

export interface Address {
    id: string;
    label: string | null;
    street: string;
    details: string | null;
    city: string;
    lat: number;
    lng: number;
    isDefault: boolean;
}

// What POST /addresses accepts. Empty strings fail validation (min 1), so send null or leave the field out.
export interface AddressInput {
    label?: string | null;
    street: string;
    details?: string | null;
    city: string;
    lat: number;
    lng: number;
}

export function listAddresses():  Promise<Address[]> {
    return http<Address[]>('/addresses'); 
}

export function createAddress(input: AddressInput): Promise<Address> {
    return http<Address>('/addresses', { method: 'POST', body: JSON.stringify(input) });
}

export function updateAddress(id: string, changes: Partial<AddressInput>): Promise<Address> {
    return http<Address>(`/addresses/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
}

export function setDefaultAddress(id: string): Promise<Address> {
    return http<Address>(`/addresses/${id}/default`, { method: 'PUT' });
}

export function deleteAddress(id: string): Promise<void> {
    return http<void>(`/addresses/${id}`, { method: 'DELETE' });
}