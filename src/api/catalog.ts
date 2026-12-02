import { http } from './http';

// One address (or place) found by the OSM search
export interface OsmPlace {
    osmId: string;
    name?: string;
    displayName: string;
    address?: string | null;
    lat: number;
    lng: number;
    phone?: string | null;
    brand?: string | null;
}

// One row of the nearby list
export interface NearbyRestaurant {
    id: string;            // bigint ids arrive as strings
    name: string;
    brandName: string;
    address: string | null;
    lat: number;
    lng: number;
    distanceKm: number;
    orderable: boolean;
}

export interface MenuItem {
    id: string;
    name: string;
    description: string | null;
    priceMinor: number;    // euro cents
    currency: string;
    imageUrl: string | null;
    available: boolean;
}

export interface MenuCategory {
    name: string;
    items: MenuItem[];
}

export interface RestaurantMenu {
    restaurant: {
        id: string;
        name: string;
        brandName: string;
        address: string | null;
        openingHours: unknown;
        orderable: boolean;
    };
    categories: MenuCategory[];
}

export function searchAddresses(q: string): Promise<OsmPlace[]> {
    const params = new URLSearchParams({ q });
    return http<OsmPlace[]>(`/osm/addresses?${params}`);
}

// Future idea #3: the address at a point (customers only). place null: OSM knows no address there
export function reverseAddress(lat: number, lng: number): Promise<{ place: OsmPlace | null }> {
    return http<{ place: OsmPlace | null }>(`/osm/addresses/reverse?lat=${lat}&lng=${lng}`);
}

// OSM search for restaurants (owner signup: pick the restaurant you own)
export function searchRestaurants(q: string): Promise<OsmPlace[]> {
    return http<OsmPlace[]>(`/osm/restaurants?q=${encodeURIComponent(q)}`);
}

export function listNearby(lat: number, lng: number, radiusKm: number): Promise<NearbyRestaurant[]>{
    const params = new URLSearchParams({
        lat: String(lat),
        lng: String(lng),
        radiusKm: String(radiusKm),
    });
    return http<NearbyRestaurant[]>(`/restaurants?${params}`);
}

export function getMenu(restaurantId: string): Promise<RestaurantMenu> {
    return http<RestaurantMenu>(`/restaurants/${restaurantId}/menu`);
}