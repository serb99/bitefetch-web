import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getMenu, type RestaurantMenu } from '../api/catalog';
import { ApiError } from '../api/http';
import { formatPrice } from '../utils/formatPrice';

function messageFor(err: unknown): string {
    if (err instanceof ApiError && (err.code === 'RESTAURANT_NOT_FOUND' || err.code === 'VALIDATION_ERROR')) {
        return 'Restaurant not found';
    }
    return 'Could not load the menu, try again';
}

function RestaurantMenuView({ restaurantId }: { restaurantId: string }) {
    const [menu, setMenu] = useState<RestaurantMenu | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        getMenu(restaurantId)
            .then((data) => {
                if (!cancelled) setMenu(data);
            })
            .catch((err) => {
                if (!cancelled) setError(messageFor(err));
            });
        
        return () => {
            cancelled = true;
        }
    }, [restaurantId]);

    if (error) {
        return <p role="alert">{error}</p>;
    }
    if (!menu) {
        return <p>Loading menu...</p>;
    }

    const { restaurant, categories } = menu;

    return (
        <>
            <h1>{restaurant.name}</h1>
            <p>{restaurant.address}</p>
            {!restaurant.orderable && <p>This restaurant is closed right now.</p>}

            {categories.map((category) => (
                <section key={category.name}>
                    <ul>
                        {category.items.map((item) => (
                            <li key={item.id}>
                                <strong>{item.name}</strong> - {formatPrice(item.priceMinor, item.currency)}
                                {!item.available && ' (unavailable)'}
                                {item.description && <div>{item.description}</div>}
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </>
    );
}

export default function RestaurantPage() {
    const { id } = useParams<{ id: string }>();

    if (!id) {
        return <p>Restaurant not found</p>;
    }

    return (
        <main>
            <Link to="/">← Back</Link>
            <RestaurantMenuView key={id} restaurantId={id} />
        </main>
    );
}