export type ExpiryKind = 'invalid' | 'expired' | 'today' | 'soon' | 'ok';
export function isValidDateOnly(value: unknown): boolean;
export function localDateOnly(now?: Date): string;
export function daysUntilDate(expiryDate: string, today?: string): number | null;
export function expiryStatus(expiryDate: string, today?: string, alertDays?: number): { kind: ExpiryKind; days: number | null; label: string };
export function isExpiryAlert(expiryDate: string, today?: string, alertDays?: number): boolean;
