// The branded splash logo (assets/images/splash-logo-crop-v3.png) is the official S&C artwork without its "Performance Coaching" banner. Its soft shadow fades
// to nothing before the last row, so the bottom never looks cut off. If you replace the image, update these numbers; src/lib/__tests__/splash-logo.test.ts
// fails when the image and these numbers disagree, or when the bottom edge is not faded out.
export const SPLASH_LOGO_WIDTH = 975;
export const SPLASH_LOGO_HEIGHT = 380;
export const SPLASH_LOGO_ASPECT_RATIO = SPLASH_LOGO_WIDTH / SPLASH_LOGO_HEIGHT;
