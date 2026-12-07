// The branded splash logo is assets/images/splash-logo-crop.png: the original S&C artwork with clear space all round it. If you replace the image, update these
// numbers; src/lib/__tests__/splash-logo.test.ts fails when the image and the numbers disagree, or when any artwork touches an edge (which is what a cut-off logo is).
export const SPLASH_LOGO_WIDTH = 865;
export const SPLASH_LOGO_HEIGHT = 330;
export const SPLASH_LOGO_ASPECT_RATIO = SPLASH_LOGO_WIDTH / SPLASH_LOGO_HEIGHT;
