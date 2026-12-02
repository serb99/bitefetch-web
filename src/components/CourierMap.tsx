import { useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Tooltip } from 'react-leaflet';
import { divIcon, type DivIcon } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './CourierMap.css';
import type { OrderTracking, Route, VehicleType } from '../api/orders';
import { decodePolyline } from '../utils/polyline';

// Same palette as the header (Header.css). Hex here, not CSS variables:
// Leaflet writes these into SVG attributes, where var(--x) does not work.
const INK = '#3a1a12';
// Blue, not the theme yellow: yellow is hard to see on the light OSM map
const ROAD = '#1e88e5';

// Drawings on a 32 x 32 grid. Outline and colours come from CourierMap.css (classes pin-red, pin-cream...).
const CHEF_HAT = `
  <path class="pin-cream" d="M10 19 C5 19 5 12 9 12 C9 7 15 6 16 9 C17 6 23 7 23 12 C27 12 27 19 22 19 Z"/>
  <rect class="pin-cream" x="10" y="19" width="12" height="6" rx="1"/>`;

const HOUSE = `
  <rect class="pin-cream" x="9" y="15" width="14" height="11"/>
  <path class="pin-red" d="M5 16 L16 6 L27 16 Z"/>
  <rect class="pin-red" x="14" y="19" width="4" height="7"/>`;

const VEHICLE_DRAWING: Record<VehicleType, string> = {
    bike: `
      <circle class="pin-none" cx="8" cy="21" r="5"/>
      <circle class="pin-none" cx="24" cy="21" r="5"/>
      <path class="pin-none" d="M8 21 L13 13 L21 13 L24 21 M13 13 L16 21 L21 13 M11 10 H15 M21 13 L22 9 H25"/>`,
    scooter: `
      <circle class="pin-cream" cx="9" cy="23" r="4"/>
      <circle class="pin-cream" cx="24" cy="23" r="4"/>
      <path class="pin-yellow" d="M5 18 H16 L18 23 H5 Z"/>
      <path class="pin-none" d="M18 23 L22 9 H25"/>`,
    car: `
      <path class="pin-yellow" d="M4 21 V16 L8 10 H22 L27 16 V21 Z"/>
      <path class="pin-cream" d="M10 11 H20 L23 16 H8 Z"/>
      <circle class="pin-cream" cx="10" cy="22" r="3"/>
      <circle class="pin-cream" cx="22" cy="22" r="3"/>`,
    // Sidewalk robot: a box on six wheels with a flag on a pole (so cars see it) and two eyes
    robot: `
      <path class="pin-none" d="M22 13 V4"/>
      <path class="pin-red" d="M22 4 L28 6 L22 8 Z"/>
      <rect class="pin-cream" x="5" y="11" width="22" height="11" rx="3"/>
      <circle class="pin-red" cx="11" cy="16" r="1.6"/>
      <circle class="pin-red" cx="17" cy="16" r="1.6"/>
      <circle class="pin-yellow" cx="8" cy="25" r="2.5"/>
      <circle class="pin-yellow" cx="16" cy="25" r="2.5"/>
      <circle class="pin-yellow" cx="24" cy="25" r="2.5"/>`,
    // Robot car: the car with an antenna on the roof and no driver (eyes in the windscreen)
    robot_car: `
      <path class="pin-none" d="M15 10 V5"/>
      <circle class="pin-red" cx="15" cy="4" r="1.8"/>
      <path class="pin-yellow" d="M4 21 V16 L8 10 H22 L27 16 V21 Z"/>
      <path class="pin-cream" d="M10 11 H20 L23 16 H8 Z"/>
      <circle class="pin-red" cx="13" cy="13.5" r="1.2"/>
      <circle class="pin-red" cx="18" cy="13.5" r="1.2"/>
      <circle class="pin-cream" cx="10" cy="22" r="3"/>
      <circle class="pin-cream" cx="22" cy="22" r="3"/>`
};

// The outer element is Leaflet's: it moves it with a CSS transform, so the badge (which tilts and bobs
// with its own transform) must be an inner div, or the two transforms overwrite each other.
function pinIcon(kind: string, drawing: string): DivIcon {
    return divIcon({
        className: 'map-pin-anchor',
        html: `<div class="map-pin ${kind}"><svg viewBox="0 0 32 32" aria-hidden="true">${drawing}</svg></div>`,
        iconSize: [44, 44],
        iconAnchor: [22, 22],     // the badge's centre sits on the point
        tooltipAnchor: [0, -26]   // labels start just above the badge
    });
}

function courierIcons(drawing: string): { fresh: DivIcon; stale: DivIcon } {
    return {
        fresh: pinIcon('map-pin--courier', drawing),
        stale: pinIcon('map-pin--courier map-pin--stale', drawing)
    };
}

// Built once, at load: a new icon object on every poll would make Leaflet redraw the badge
// and restart its animation every 3 s.
const RESTAURANT_ICON = pinIcon('map-pin--restaurant', CHEF_HAT);
const HOME_ICON = pinIcon('map-pin--home', HOUSE);
const COURIER_ICONS: Record<VehicleType, { fresh: DivIcon; stale: DivIcon }> = {
    bike: courierIcons(VEHICLE_DRAWING.bike),
    scooter: courierIcons(VEHICLE_DRAWING.scooter),
    car: courierIcons(VEHICLE_DRAWING.car),
    robot: courierIcons(VEHICLE_DRAWING.robot),
    robot_car: courierIcons(VEHICLE_DRAWING.robot_car)
};

// The same cartoon courier badge for other maps (the admin fleet map, idea #1). Built once at load, like here.
// Kept in this file on purpose (the drawings live here); the only cost is a full reload instead of a hot update
// when this file changes in dev.
// eslint-disable-next-line react-refresh/only-export-components
export function courierIcon(vehicle: VehicleType, stale: boolean): DivIcon {
    return COURIER_ICONS[vehicle][stale ? 'stale' : 'fresh'];
}

interface CourierMapProps {
    tracking: OrderTracking;
    route: Route | null;   // the road for tracking.leg only (OrderPage checks the leg matches)
}

export function CourierMap({ tracking, route }: CourierMapProps) {
    // Decode only when a new route arrives, not on every 3 s poll
    const path = useMemo(() => (route ? decodePolyline(route.polyline) : []), [route]);
    const { restaurant, destination, courier } = tracking;
    const position = courier?.position ?? null;

    return (
        <MapContainer
            className="courier-map"
            // Read once, when the map is created: later polls never move the view the customer is looking at
            bounds={[[restaurant.lat, restaurant.lng], [destination.lat, destination.lng]]}
            boundsOptions={{ padding: [50, 50] }}
        >
            <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            {path.length > 0 && (
                <>
                    {/* Cartoon road: a thick ink line, a thinner blue one on top */}
                    <Polyline positions={path} pathOptions={{ color: INK, weight: 10, opacity: 1, lineCap: 'round' }} />
                    <Polyline positions={path} pathOptions={{ color: ROAD, weight: 6, opacity: 1, lineCap: 'round' }} />
                </>
            )}

            <Marker position={restaurant} icon={RESTAURANT_ICON}>
                <Tooltip direction="top">{restaurant.name}</Tooltip>
            </Marker>

            <Marker position={destination} icon={HOME_ICON}>
                <Tooltip direction="top">You</Tooltip>
            </Marker>

            {courier && position && (
                <Marker
                    position={position}
                    icon={COURIER_ICONS[courier.vehicleType][position.stale ? 'stale' : 'fresh']}
                    zIndexOffset={1000}   // the courier stays on top when passing the restaurant
                >
                    <Tooltip permanent direction="top">
                        {courier.isRobot ? `Robot ${courier.firstName}` : courier.firstName}
                        {position.stale ? `, last seen ${position.ageS} s ago` : ''}
                    </Tooltip>
                </Marker>
            )}
        </MapContainer>
    );
}
