// Reads the times a model writes into tool calls: 2026-12-24T18:00, "Thu 24 Dec, 6:00 PM", "24 December 6pm".
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const two = (n) => String(n).padStart(2, '0');

export function parseWhen(text, timeZone, now) {
  const s = String(text ?? '').toLowerCase();
  let y; let mo; let d;
  const iso = /(\d{4})-(\d\d)-(\d\d)/.exec(s);
  const words = /\b(\d{1,2})(?:st|nd|rd|th)?(?: of)? ([a-z]{3})[a-z]*\.?(?:,? (\d{4}))?/.exec(s) ?? /\b()([a-z]{3})[a-z]* (\d{1,2})(?:st|nd|rd|th)?\b/.exec(s);
  if (iso) [y, mo, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (words && MONTHS.includes(words[2])) {
    mo = MONTHS.indexOf(words[2]) + 1; d = Number(words[1] || words[3]);
    const year = new Date(now).getUTCFullYear();
    y = words[1] && words[3] ? Number(words[3]) : year;
    if (!(words[1] && words[3]) && Date.UTC(y, mo - 1, d) < now - 2 * 864e5) y += 1; // "3 January" said in December
  } else return undefined;
  const rest = iso ? s.slice(iso.index + 10) : s.replace(words[0], ' ');
  const clock = /(?:^|[^\d])(\d{1,2})(?::(\d\d))?\s*(am|pm)\b/.exec(rest) ?? /(?:^|[^\d])(\d{1,2}):(\d\d)/.exec(rest);
  let h = clock ? Number(clock[1]) : 9; const min = clock?.[2] ? Number(clock[2]) : 0;
  if (clock?.[3] === 'pm' && h < 12) h += 12;
  if (clock?.[3] === 'am' && h === 12) h = 0;
  const t = Date.parse(`${y}-${two(mo)}-${two(d)}T${two(h)}:${two(min)}:00${offset(timeZone, now)}`);
  return Number.isNaN(t) ? undefined : t;
}

// "+05:30" for a time zone at a moment.
function offset(timeZone, at) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName').value;
  return part === 'GMT' ? '+00:00' : part.slice(3);
}
