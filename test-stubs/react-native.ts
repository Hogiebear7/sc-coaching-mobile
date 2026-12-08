// Test-only stand-in so pure-function tests can import files that read Platform from react-native.
export const Platform = { OS: "android" as const, select: <T,>(o: { android?: T; ios?: T; default?: T }) => o.android ?? o.default };
export type TextStyle = Record<string, unknown>;
