import { COUNTRIES } from './countries';
/** Normalizes a national or international number into E.164. `dial` is the country calling code selected in the UI (e.g. "+250"). */
export function normalizePhone(input: string, dial: string): { e164: string; iso: string } | null {
  let digits = input.replace(/[^\d+]/g, '');
  let code = dial.replace(/\D/g, '');
  if (digits.startsWith('+')) { digits = digits.slice(1); code = ''; }
  else if (digits.startsWith('00')) { digits = digits.slice(2); code = ''; }
  else { digits = digits.replace(/^0+/, ''); }
  const full = code + digits;
  if (!/^[1-9]\d{6,14}$/.test(full)) return null;
  const match = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find((c) => full.startsWith(c.dial.replace('+', '')));
  return { e164: '+' + full, iso: match?.iso ?? '' };
}
