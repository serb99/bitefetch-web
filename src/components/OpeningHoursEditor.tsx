import type { OpeningHours } from '../api/account';
import { DAYS, type Day } from '../utils/openingHours';

// The weekly opening hours, one time range per day (the API allows up to 3; one covers almost every place).
// Times are Europe/Bucharest wall-clock "HH:MM", open before close (checked with hoursProblem).

export function OpeningHoursEditor({ value, onChange, disabled }: { value: OpeningHours; onChange: (h: OpeningHours) => void; disabled?: boolean }) {
    function setDay(day: Day, range: [string, string] | null) {
        const next = { ...value };
        if (range) next[day] = [range];
        else delete next[day];
        onChange(next);
    }

    // Class names (hours-*) are hooks for the pages that style it, each scoped under its own page
    // (SignupPage.css under .signup-page, OwnerRestaurantPage.css under .orest-page)
    return (
        <fieldset className="hours" disabled={disabled}>
            <legend>Opening hours</legend>
            {DAYS.map(([day, label]) => {
                const range = value[day]?.[0] ?? null;
                return (
                    <div key={day} className={`hours-row${range ? '' : ' is-closed'}`}>
                        <label className="hours-day">
                            <input type="checkbox" checked={range !== null} onChange={(e) => setDay(day, e.target.checked ? ['10:00', '22:00'] : null)} />{' '}
                            {label}
                        </label>{' '}
                        {range ? (
                            <span className="hours-times">
                                <input type="time" aria-label={`${label} opens`} value={range[0]} onChange={(e) => setDay(day, [e.target.value, range[1]])} required />
                                {' – '}
                                <input type="time" aria-label={`${label} closes`} value={range[1]} onChange={(e) => setDay(day, [range[0], e.target.value])} required />
                            </span>
                        ) : (
                            <em className="hours-closed">closed</em>
                        )}
                    </div>
                );
            })}
        </fieldset>
    );
}
