// A gym code is 8 letters and digits written like 1a2b-3c4d. As the person types, only a to f and digits are kept and the dash goes in by itself after the fourth character
// (and is taken out again when they delete back past it, so Backspace never gets stuck on it).
export function formatGymCode(typed: string, previous: string): string {
  const clean = typed.toLowerCase().replace(/[^0-9a-f]/g, "").slice(0, 8);
  const deleting = typed.length < previous.length;
  if (clean.length > 4) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  if (clean.length === 4 && !deleting) return `${clean}-`;
  return clean;
}
