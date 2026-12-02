/**
 * Today's calendar date in Peru (YYYY-MM-DD), including around UTC midnight.
 * Shared by the booking form (min departure) and the server validation, so both agree on "today".
 */
export function todayInPeru(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (name: string) => parts.find((item) => item.type === name)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
