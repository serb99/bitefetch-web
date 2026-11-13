// priceMinor is in euro cents; the division is only for display
export function formatPrice(priceMinor: number, currency: string): string {
    return new Intl.NumberFormat('ro-RO', { style: 'currency', currency }).format(priceMinor / 100);
}