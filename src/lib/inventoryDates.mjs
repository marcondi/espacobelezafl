const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDateOnly(value) {
  if (typeof value !== 'string') return false;
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function dayNumber(value) {
  if (!isValidDateOnly(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

export function localDateOnly(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function daysUntilDate(expiryDate, today = localDateOnly()) {
  const expiry = dayNumber(expiryDate);
  const current = dayNumber(today);
  return expiry === null || current === null ? null : expiry - current;
}

export function expiryStatus(expiryDate, today = localDateOnly(), alertDays = 30) {
  const days = daysUntilDate(expiryDate, today);
  if (days === null) return { kind: 'invalid', days: null, label: 'Data inválida' };
  if (days < 0) return { kind: 'expired', days, label: 'Vencido' };
  if (days === 0) return { kind: 'today', days, label: 'Vence hoje' };
  if (days <= alertDays) return { kind: 'soon', days, label: 'Próximo do vencimento' };
  return { kind: 'ok', days, label: 'Dentro da validade' };
}

export function isExpiryAlert(expiryDate, today = localDateOnly(), alertDays = 30) {
  const status = expiryStatus(expiryDate, today, alertDays);
  return status.kind === 'expired' || status.kind === 'today' || status.kind === 'soon';
}
