// Small flat drawings for foods that have no fitting emoji (hummus showed as kidney beans, almond butter as a block of butter). Each is a 32x32 SVG.
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${body}</svg>`;

const jar = (spread: string, nut: string) =>
  svg(
    `<rect x="8" y="3" width="16" height="6" rx="2" fill="#B8452F"/><rect x="6" y="8.5" width="20" height="21" rx="5" fill="${spread}"/>` +
      `<rect x="6" y="15" width="20" height="9" fill="#FFF6E5"/>${nut}<rect x="8.5" y="10.5" width="2.5" height="3" rx="1.2" fill="#FFFFFF" opacity="0.45"/>`,
  );

export const FOOD_ART = {
  hummus: svg(
    `<path d="M3 15h26c0 8-5.800 13-13 13S3 23 3 15z" fill="#3F6E9E"/><ellipse cx="16" cy="15" rx="13" ry="6.500" fill="#2F567D"/><ellipse cx="16" cy="14.500" rx="11" ry="5.200" fill="#E8C98C"/>` +
      `<path d="M10 14.500c1.500-3 10-3.200 12-0.300c1.400 2.200-3 3.300-6 2.600c-2.600-0.600-2.300-2.400 0.200-2.400" fill="none" stroke="#C99E55" stroke-width="1.400" stroke-linecap="round"/>` +
      `<circle cx="11" cy="12.800" r="1.400" fill="#D9AE62"/><circle cx="21.500" cy="16.300" r="1.400" fill="#D9AE62"/><circle cx="18.500" cy="12.300" r="0.800" fill="#C4472F"/><circle cx="20.300" cy="13" r="0.600" fill="#C4472F"/>`,
  ),
  peanutButter: jar("#C98A35", `<path d="M16 16.200c2 0 2.600 1.800 1.600 3.200c1.200 1.400 0.400 3.400-1.600 3.400s-2.800-2-1.600-3.400c-1-1.400-0.400-3.200 1.600-3.200z" fill="#D9A55B"/>`),
  almondButter: jar("#B57A48", `<path d="M16 16c2.600 2.200 3.200 5 0 7c-3.200-2-2.600-4.800 0-7z" fill="#8A4F27"/>`),
  nutButter: jar("#A97C50", `<circle cx="16" cy="19.500" r="3.300" fill="#7A5230"/>`),
  almonds: svg(
    `<g fill="#9C5B30" stroke="#6E3D1E" stroke-width="0.800"><path d="M10 4c5 4 6.500 10 0 14c-6.500-4-5-10 0-14z"/><path d="M22 8c5 4 6.500 10 0 14c-6.500-4-5-10 0-14z"/><path d="M13 15c5 4 6.500 10 0 14c-6.500-4-5-10 0-14z"/></g>` +
      `<path d="M9.500 8v7M21.500 12v7M12.500 19v7" stroke="#C98A5A" stroke-width="0.900" stroke-linecap="round"/>`,
  ),
  yogurt: svg(
    `<path d="M7 10h18l-2.500 19h-13z" fill="#F4F1EA" stroke="#A9B4C4" stroke-width="1"/><rect x="5.500" y="7" width="21" height="4" rx="2" fill="#5B8DD6"/>` +
      `<path d="M8.300 16h15.400l-1 7.500H9.300z" fill="#8FB4EA"/><circle cx="16" cy="19.700" r="2.600" fill="#3E5FB0"/><path d="M22 7l3-4" stroke="#8C96A8" stroke-width="2" stroke-linecap="round"/>`,
  ),
  proteinPowder: svg(
    `<rect x="9" y="3" width="14" height="5" rx="1.500" fill="#1F2A44"/><rect x="6.500" y="7.500" width="19" height="22" rx="4" fill="#3B4A6B"/><rect x="6.500" y="13" width="19" height="10" fill="#E8B83A"/>` +
      `<path d="M17.500 14.500l-5 4.500h3.200l-1.200 3.500l5-4.800h-3.200z" fill="#1F2A44"/>`,
  ),
  oil: svg(
    `<rect x="13.500" y="2" width="5" height="4" rx="1" fill="#5F6B2F"/><path d="M13.500 5.500h5v4.500c3 1.500 4.500 3.500 4.500 6.500v10.500a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3V16.500c0-3 1.500-5 4.500-6.500z" fill="#D9C23A"/>` +
      `<rect x="9" y="17" width="14" height="8" fill="#F6F1DC"/><ellipse cx="16" cy="21" rx="2.200" ry="3" fill="#6E8B3D"/><path d="M11.500 14v2" stroke="#FFFFFF" stroke-width="1.600" stroke-linecap="round" opacity="0.6"/>`,
  ),
  plantMilk: svg(
    `<path d="M8 10l4-6h8l4 6z" fill="#D8E6D0"/><rect x="8" y="10" width="16" height="20" rx="1.500" fill="#F4F1EA" stroke="#A9B4C4" stroke-width="1"/><rect x="8" y="17" width="16" height="9" fill="#7FB069"/>` +
      `<path d="M16 18.500c3 1.500 3 4.500 0 6c-3-1.500-3-4.500 0-6z" fill="#F4F1EA"/>`,
  ),
  tofu: svg(
    `<g stroke="#B9A983" stroke-width="0.900" stroke-linejoin="round"><path d="M4 16l8-4 8 4-8 4z" fill="#FFF8E6"/><path d="M4 16v8l8 4v-8z" fill="#EFE3C2"/><path d="M20 16v8l-8 4v-8z" fill="#E4D5AC"/>` +
      `<path d="M14 9l7-3.500 7 3.500-7 3.500z" fill="#FFF8E6"/><path d="M14 9v7l7 3.500v-7z" fill="#EFE3C2"/><path d="M28 9v7l-7 3.500v-7z" fill="#E4D5AC"/></g>`,
  ),
  tempeh: svg(
    `<path d="M4 12l19-5 5 6v9l-19 5-5-6z" fill="#B98B4E"/><path d="M4 12l19-5 5 6-19 5z" fill="#DDB978"/>` +
      `<g fill="#F3DFB0"><ellipse cx="11" cy="12.500" rx="2" ry="1.300"/><ellipse cx="17" cy="11" rx="2" ry="1.300"/><ellipse cx="22" cy="12.500" rx="1.800" ry="1.200"/><ellipse cx="13" cy="21" rx="1.800" ry="1.400"/><ellipse cx="20" cy="19.500" rx="1.800" ry="1.400"/></g>`,
  ),
  peas: svg(
    `<path d="M3 20C8 8 22 6 29 9c-3 12-17 18-26 11z" fill="#4E9A3E"/><g fill="#9BD46A"><circle cx="10" cy="18.500" r="3.200"/><circle cx="16" cy="15.500" r="3.500"/><circle cx="22.500" cy="12.500" r="3.200"/></g><path d="M28 9.500l2.500-3" stroke="#3C7A30" stroke-width="1.800" stroke-linecap="round"/>`,
  ),
} as const;

export type FoodArtKey = keyof typeof FOOD_ART;
