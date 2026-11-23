import type { LatLng } from '../api/orders';

// OSRM sends the road as a compressed string ("polyline", 5 decimals):
// each number is the difference from the previous point, cut into 5-bit chunks.
export function decodePolyline(encoded: string): LatLng[] {
    const points: LatLng[] = [];
    let i = 0;
    let lat = 0;
    let lng = 0;

    function nextDifference(): number {
        let value = 0;
        let shift = 0;
        let chunk: number;
        do {
            chunk = encoded.charCodeAt(i++) - 63;
            value |= (chunk & 0x1f) << shift;
            shift += 5;
        } while (chunk >= 0x20);
        return value & 1 ? ~(value >> 1) : value >> 1; // the last bit is the sign
    }

    while (i < encoded.length) {
        lat += nextDifference();
        lng += nextDifference();
        points.push({ lat: lat / 1e5, lng: lng / 1e5 });
    }
    return points;
}