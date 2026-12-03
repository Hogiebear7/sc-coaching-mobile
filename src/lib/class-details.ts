// A class's optional description, room or online link, and colour. Mirrors lib/class-details.ts in the main repo.
// The server only sends an online link to someone who is booked in (and to staff).

export const MAX_DESCRIPTION = 1000;
export const MAX_PLACE = 600;

export const CLASS_COLOURS = [
  { name: "Blue", value: "#3b82f6" },
  { name: "Teal", value: "#14b8a6" },
  { name: "Green", value: "#22c55e" },
  { name: "Gold", value: "#eab308" },
  { name: "Orange", value: "#f97316" },
  { name: "Red", value: "#ef4444" },
  { name: "Pink", value: "#ec4899" },
  { name: "Purple", value: "#8b5cf6" },
];

const HEX = /^#[0-9a-f]{6}$/i;
const WEB_ADDRESS = /^https?:\/\/[^\s<>"']+$/i;

/** The link, if the room-or-link value is a web address; otherwise null (it is a room). */
export function onlineLink(place: string | null | undefined): string | null {
  const value = (place ?? "").trim();
  return WEB_ADDRESS.test(value) ? value : null;
}

export function isColour(colour: string | null | undefined): colour is string {
  return !!colour && HEX.test(colour);
}
