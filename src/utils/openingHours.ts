import type { OpeningHours } from '../api/account';

// Shared by the opening-hours editor (owner signup, owner restaurant page)

export const DAYS = [
    ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'],
    ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday'],
] as const;

export type Day = (typeof DAYS)[number][0];

export const DEFAULT_HOURS: OpeningHours = Object.fromEntries(
    DAYS.map(([d]) => [d, [['10:00', '22:00']]]),
) as OpeningHours;

// The first thing the API would refuse (open must be before close), as a sentence; null when fine
export function hoursProblem(hours: OpeningHours): string | null {
    for (const [day, label] of DAYS) {
        const range = hours[day]?.[0];
        if (range && range[0] >= range[1]) return `${label}: the opening time must be before the closing time.`;
    }
    return null;
}
