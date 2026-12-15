import { SeasonOverlay } from "@/components/season/SeasonOverlay";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import { Stack, usePathname, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useRef, useState } from "react";
import { Animated, AppState, Image, ScrollView, StatusBar, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { AppStateStatus } from "react-native";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AiConsentHost } from "@/components/ui/AiConsentHost";
import { UpgradeHost } from "@/components/ui/UpgradeHost";
import { Button } from "@/components/ui/Button";
import { TourHost } from "@/components/ui/TourOverlay";
import { Radius, Spacing } from "@/constants/theme";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { BillingProvider } from "@/lib/billing/billing-context";
import { routeFromAppLink } from "@/lib/widgets/app-links";
import { useNativeWidgets } from "@/lib/widgets/use-native-widgets";
import { clearLastCrash, getLastCrash, installGlobalCrashHandler, type CrashRecord } from "@/lib/crash-log";
import { isEmergencyContactReminderDismissed } from "@/lib/emergency-contact-reminder";
import { useGymSplash } from "@/lib/gym-splash";
import { hasGymMembership } from "@/lib/member-access";
import { addNotificationTapListener, mapLinkHrefToRoute } from "@/lib/push-notifications";
import { useProfile, useProvisionMemberProfile } from "@/lib/queries/profile";
import { RestTimerProvider } from "@/lib/rest-timer";
import { ThemeProvider, useAppTheme, makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { TourProvider } from "@/lib/tour-context";
import { WorkoutDraftProvider } from "@/lib/workout-draft";
import { TenantLockHost } from "@/components/ui/TenantLockHost";

SplashScreen.preventAutoHideAsync();
// Some OEM Android skins (Huawei/EMUI confirmed) apply their own, often
// exaggerated, zoom/scale animation when the native splash's default exit
// transition runs — it visibly overshoots past the screen edges before our
// CustomSplashScreen below takes over. Taking the exit transition over
// ourselves with a plain fade avoids that OEM-specific behavior entirely.
SplashScreen.setOptions({ duration: 250, fade: true });
installGlobalCrashHandler();

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

// React Query's focus-manager assumes "always focused" by default outside
// the browser, so a query that's gone stale on a screen kept mounted in the
// background (every bottom-tab screen, in this app) never automatically
// refetches on its own — only an actual remount, an explicit refetch, or
// this listener firing on app foreground will pick it up. Without this, any
// nutrition/recovery/training input this app doesn't already know to
// invalidate (today's, or a future one) can leave a stale number on screen
// indefinitely once the member backgrounds and reopens the app.
function onAppStateChange(status: AppStateStatus) {
  focusManager.setFocused(status === "active");
}

// Android 12+'s native splash screen caps the icon at a fixed ~288dp
// regardless of any size we configure (see expo-splash-screen's
// windowSplashScreenAnimatedIcon docs) — a hard OS limit, not something our
// artwork can override. This screen takes over the instant JS is ready
// (see the hideAsync() call below) so the branding treatment we actually
// want — the full logo, generously sized — is what's visible for the
// loading window, rather than the tiny native-capped icon.
const SPLASH_LOGO_ASPECT_RATIO = 975 / 378; // matches assets/images/splash-logo-crop-v2.png

// How much longer the branded splash stays up after auth status has actually
// resolved, so the logo isn't just a flash on fast/cached loads.
const SPLASH_MIN_HOLD_MS = 2000;
// A member of a gym with its own logo sees the S&C splash first, then it fades into their gym's logo, which then stays up a moment before the app opens.
const GYM_SPLASH_MIN_HOLD_MS = 3400;
const GYM_FADE_START_MS = 900;
const GYM_FADE_MS = 600;

function CustomSplashScreen() {
  const styles = useStyles();
  const gym = useGymSplash();
  // The S&C logo fades out and the gym's fades in, once the gym's logo has actually loaded. If it never loads (no signal, bad link) the S&C splash simply stays.
  const [gymLoaded, setGymLoaded] = useState(false);
  const [timeReady, setTimeReady] = useState(false);
  const gymOpacity = useRef(new Animated.Value(0)).current;
  const scOpacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const timer = setTimeout(() => setTimeReady(true), GYM_FADE_START_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!gym || !gymLoaded || !timeReady) return;
    Animated.parallel([
      Animated.timing(scOpacity, { toValue: 0, duration: GYM_FADE_MS, useNativeDriver: true }),
      Animated.timing(gymOpacity, { toValue: 1, duration: GYM_FADE_MS, useNativeDriver: true }),
    ]).start();
  }, [gym, gymLoaded, timeReady, scOpacity, gymOpacity]);
  // Percentage width + aspectRatio in style can fail to resolve on the very
  // first render before Yoga has settled the parent's size — confirmed
  // on-device: the logo rendered at its raw source-pixel width instead of
  // 72% of screen width, overflowing both edges. Computing an
  // explicit pixel size from the actual window dimensions has no such race.
  const { width: screenWidth } = useWindowDimensions();
  const logoWidth = Math.round(screenWidth * 0.72);
  const logoHeight = Math.round(logoWidth / SPLASH_LOGO_ASPECT_RATIO);

  return (
    <View style={styles.splashRoot}>
      <Animated.View style={{ opacity: scOpacity }}>
        <Image
          source={require("../../assets/images/splash-logo-crop-v2.png")}
          style={{ width: logoWidth, height: logoHeight }}
          resizeMode="contain"
        />
      </Animated.View>
      {gym ? (
        <Animated.View pointerEvents="none" style={[styles.splashGym, { opacity: gymOpacity, backgroundColor: gym.background }]}>
          <Image
            source={{ uri: gym.logoUrl }}
            accessibilityLabel={gym.name}
            style={{ width: logoWidth, height: Math.round(logoWidth * 0.55) }}
            resizeMode="contain"
            onLoad={() => setGymLoaded(true)}
          />
        </Animated.View>
      ) : null}
      <SeasonOverlay surface="splash" />
    </View>
  );
}

// Route-gates the whole app on auth status: signed-out users are always
// bounced to (auth), signed-in users away from it. Mirrors the web app's
// server-side session check in the dashboard layout, just done client-side
// here since there's no server-rendering equivalent on native.
function AuthGate() {
  const Color = useLegacyColors();
  const { status, user, viewMode, setViewMode } = useAuth();
  const router = useRouter();
  const segments = useSegments();
  const isStaffRole = !!user && user.role !== "member";
  // A staff/coach account can opt into the member tab group once they have
  // a ProfileRecord (see provision-member-profile) — viewMode tracks that
  // choice. Plain members have no staff group to switch to, so it's a no-op
  // for them.
  const wantsStaffGroup = isStaffRole && viewMode === "coach";

  // Only fetched for a signed-in member (staff have no ProfileRecord by
  // default) — read-side check for the post-upgrade emergency-contact
  // prompt below. There's no single write-side "just upgraded" hook (both
  // staff's grantMemberTier and the self-serve Stripe webhook write a
  // SubscriptionRecord directly), so this checks on every load instead —
  // see gym-app/lib/member-tier-wall.ts's header comment for the fuller
  // picture of why tier is always re-derived, never trusted as a stored
  // flag.
  const { data: profile } = useProfile({ enabled: status === "signedIn" && !isStaffRole });
  const needsEmergencyContact =
    !!profile && hasGymMembership(profile.memberAccess) && !profile.emergencyContactName;

  // Auth status alone can resolve in well under SPLASH_MIN_HOLD_MS on a warm
  // cache, which would otherwise make the branded splash barely flash before
  // the app underneath appears. This keeps CustomSplashScreen up for a flat
  // minimum hold *after* status stops being "loading", independent of how
  // long auth resolution itself took.
  const [splashHoldElapsed, setSplashHoldElapsed] = useState(false);
  const gymSplash = useGymSplash();
  const holdMs = gymSplash ? GYM_SPLASH_MIN_HOLD_MS : SPLASH_MIN_HOLD_MS;
  useEffect(() => {
    if (status === "loading") return;
    const timer = setTimeout(() => setSplashHoldElapsed(true), holdMs);
    return () => clearTimeout(timer);
  }, [status, holdMs]);

  useEffect(() => {
    if (status === "loading") return;

    const inAuthGroup = segments[0] === "(auth)";
    const inTabsGroup = segments[0] === "(tabs)";
    const inStaffGroup = segments[0] === "(staff)";

    if (status === "signedOut") {
      if (!inAuthGroup) router.replace("/(auth)/login");
      return;
    }

    if (inAuthGroup) {
      router.replace((wantsStaffGroup ? "/(staff)" : "/(tabs)") as never);
    } else if (wantsStaffGroup && inTabsGroup) {
      router.replace("/(staff)" as never);
    } else if (!wantsStaffGroup && inStaffGroup) {
      router.replace("/(tabs)");
    } else if (
      needsEmergencyContact &&
      !isEmergencyContactReminderDismissed() &&
      (segments[0] as string) !== "complete-membership"
    ) {
      router.replace("/complete-membership" as never);
    }
  }, [status, segments, router, wantsStaffGroup, needsEmergencyContact]);

  // Opened from a widget or Live Activity link (sccoachingmobile://nutrition, ://schedule …), with the app closed or open (the router leaves
  // these to this, app/+native-intent.tsx). They're member screens, so a staff account viewing as coach is switched to the member view first
  // (as the staff Home's own switch does); the screen then opens on top of the member Home once it's showing, so Back returns there.
  const pathname = usePathname();
  const provisionMemberProfile = useProvisionMemberProfile();
  const [linkPath, setLinkPath] = useState<{ path: string; switching: boolean } | null>(null);
  const openedLink = useRef<{ path: string; switching: boolean } | null>(null);
  const checkedInitialLink = useRef(false);
  useEffect(() => {
    if (status !== "signedIn" || !splashHoldElapsed) return;
    function open(url: string | null) {
      const path = url ? routeFromAppLink(url) : null;
      if (!path) return;
      const link = { path, switching: wantsStaffGroup };
      if (wantsStaffGroup) {
        // If the member view can't be set up (no signal), the screen still opens, from the coach side.
        void provisionMemberProfile.mutateAsync().then(
          () => setViewMode("member"),
          () => setLinkPath((current) => (current === link ? { path, switching: false } : current))
        );
      }
      setLinkPath(link);
    }
    if (!checkedInitialLink.current) {
      checkedInitialLink.current = true;
      void Linking.getInitialURL().then(open);
    }
    const sub = Linking.addEventListener("url", ({ url }) => open(url));
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, splashHoldElapsed, wantsStaffGroup]);
  useEffect(() => {
    if (!linkPath || openedLink.current === linkPath) return;
    // Still switching to the member view: wait for its Home, or the switch would replace the screen opened now.
    if (linkPath.switching && (wantsStaffGroup || segments[0] === "(staff)")) return;
    openedLink.current = linkPath;
    if (linkPath.path !== pathname) router.push(linkPath.path as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkPath, segments, wantsStaffGroup]);

  // Tapping a delivered notification (app backgrounded/killed) navigates
  // straight to the relevant screen, mirroring the web app's push linkHref.
  useEffect(() => {
    if (status !== "signedIn") return;
    return addNotificationTapListener((linkHref) => {
      router.push(mapLinkHrefToRoute(linkHref) as never);
    });
  }, [status, router]);

  if (status === "loading" || !splashHoldElapsed) {
    return <CustomSplashScreen />;
  }

  return (
    <>
      {status === "signedIn" ? <NativeWidgetsSync /> : null}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Color.bg0 } }}>
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="(staff)" />
      <Stack.Screen name="complete-membership" options={{ presentation: "card" }} />
      <Stack.Screen name="parq" options={{ presentation: "card" }} />
      <Stack.Screen name="treatments" options={{ presentation: "card" }} />
      <Stack.Screen name="find-a-coach" options={{ presentation: "card" }} />
      <Stack.Screen name="gym" options={{ presentation: "card" }} />
      <Stack.Screen name="membership" options={{ presentation: "card" }} />
      <Stack.Screen name="subscribe" options={{ presentation: "card" }} />
      <Stack.Screen name="trial-offer" options={{ presentation: "card" }} />
      <Stack.Screen name="messages" options={{ presentation: "card" }} />
      <Stack.Screen name="notifications" options={{ presentation: "card" }} />
      <Stack.Screen name="exercise-library-detail" options={{ presentation: "card" }} />
      <Stack.Screen name="exercise-demo" options={{ presentation: "modal" }} />
      <Stack.Screen name="profile" options={{ presentation: "card" }} />
      <Stack.Screen name="settings" options={{ presentation: "card" }} />
      <Stack.Screen name="widgets" options={{ presentation: "card" }} />
      <Stack.Screen name="readiness" options={{ presentation: "card" }} />
      <Stack.Screen name="weight-trend" options={{ presentation: "card" }} />
      <Stack.Screen name="my-plan" options={{ presentation: "card" }} />
      <Stack.Screen name="sleep-trend" options={{ presentation: "card" }} />
      <Stack.Screen name="onboarding" options={{ presentation: "card", gestureEnabled: false }} />
      <Stack.Screen name="staff-member" options={{ presentation: "card" }} />
      <Stack.Screen name="staff-message-thread" options={{ presentation: "card" }} />
      <Stack.Screen name="staff-program-builder" options={{ presentation: "card" }} />
      <Stack.Screen name="staff-nutrition-target" options={{ presentation: "card" }} />
      <Stack.Screen name="class-workout-builder" options={{ presentation: "card" }} />
      <Stack.Screen name="class-editor" options={{ presentation: "modal" }} />
      <Stack.Screen name="workout-library" options={{ presentation: "card" }} />
      <Stack.Screen name="workout-generator" options={{ presentation: "card" }} />
      <Stack.Screen name="workout-template-builder" options={{ presentation: "card" }} />
      <Stack.Screen name="workout-history" options={{ presentation: "card" }} />
      <Stack.Screen name="workout-archive" options={{ presentation: "card" }} />
      <Stack.Screen name="set-levels" options={{ presentation: "card" }} />
      <Stack.Screen name="nutrients" options={{ presentation: "card" }} />
      <Stack.Screen name="checkin-scan" options={{ presentation: "card" }} />
      <Stack.Screen name="targets" options={{ presentation: "card" }} />
      <Stack.Screen name="progress-photos" options={{ presentation: "card" }} />
      <Stack.Screen name="benchmarks" options={{ presentation: "card" }} />
      <Stack.Screen name="target-edit" options={{ presentation: "card" }} />
      <Stack.Screen name="log-workout" options={{ presentation: "modal" }} />
      <Stack.Screen name="log-food" options={{ presentation: "modal" }} />
      <Stack.Screen name="edit-entry" options={{ presentation: "card" }} />
      <Stack.Screen name="favourites" options={{ presentation: "card" }} />
      <Stack.Screen name="meals" options={{ presentation: "card" }} />
      <Stack.Screen name="save-meal" options={{ presentation: "card" }} />
      <Stack.Screen name="saved-recipe" options={{ presentation: "card" }} />
      <Stack.Screen name="edit-recipe" options={{ presentation: "card" }} />
      <Stack.Screen name="edit-favourite" options={{ presentation: "card" }} />
      <Stack.Screen name="barcode-scan" options={{ presentation: "fullScreenModal" }} />
      <Stack.Screen name="label-scan" options={{ presentation: "fullScreenModal" }} />
      <Stack.Screen name="custom-food" options={{ presentation: "modal" }} />
      <Stack.Screen name="my-foods" options={{ presentation: "card" }} />
      <Stack.Screen name="submit-food" options={{ presentation: "card" }} />
      <Stack.Screen name="plate-calculator" options={{ presentation: "modal" }} />
      <Stack.Screen name="rest-timer" options={{ presentation: "modal" }} />
      <Stack.Screen name="run-timer" options={{ presentation: "modal" }} />
      <Stack.Screen name="format-timer" options={{ presentation: "modal" }} />
      <Stack.Screen name="hyrox" options={{ presentation: "modal" }} />
      <Stack.Screen name="drink-calculator" options={{ presentation: "card" }} />
      </Stack>
    </>
  );
}

// Home-screen widgets and the class countdown, kept in step with the app while anyone is signed in, in the member or staff view (owners and
// the platform operator hold member features too; src/lib/widgets/use-native-widgets.ts).
function NativeWidgetsSync() {
  useNativeWidgets();
  return null;
}

// Diagnostic-only: shows whatever installGlobalCrashHandler() captured from
// the app's last fatal JS error, so it can be read/screenshotted and sent
// back rather than lost the moment the app terminates. Blocks the rest of
// the app behind "Dismiss" so it's impossible to miss after a crash.
function CrashViewer({ crash, onDismiss }: { crash: CrashRecord; onDismiss: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.crashRoot}>
      <ScrollView contentContainerStyle={styles.crashScroll}>
        <Text style={styles.crashTitle}>The app crashed last time it was open</Text>
        <Text style={styles.crashSubtitle}>
          {new Date(crash.timestamp).toLocaleString()} · Screenshot this and send it over so it can be fixed.
        </Text>
        <View style={styles.crashBox}>
          <Text style={styles.crashLabel}>Message</Text>
          <Text style={styles.crashText}>{crash.message}</Text>
          {crash.stack ? (
            <>
              <Text style={[styles.crashLabel, { marginTop: Spacing.md }]}>Stack</Text>
              <Text style={styles.crashText}>{crash.stack}</Text>
            </>
          ) : null}
        </View>
      </ScrollView>
      <View style={styles.crashFooter}>
        <Button title="Dismiss" onPress={onDismiss} />
      </View>
    </View>
  );
}

export default function RootLayout() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const [lastCrash, setLastCrash] = useState<CrashRecord | null | undefined>(undefined);

  useEffect(() => {
    getLastCrash().then(setLastCrash);
  }, []);

  // Hide the native splash (and its size-capped icon) as soon as this
  // component has mounted a first frame, so CustomSplashScreen — not the
  // tiny native icon — is what's visible for however long auth/crash-check
  // loading actually takes.
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", onAppStateChange);
    return () => sub.remove();
  }, []);

  if (lastCrash) {
    return (
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" backgroundColor={Color.bg0} />
        <CrashViewer
          crash={lastCrash}
          onDismiss={() => {
            void clearLastCrash();
            setLastCrash(null);
          }}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <KeyboardProvider>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <AuthProvider>
              <TourProvider>
                {/* RestTimerProvider outermost (was nested inside
                    WorkoutDraftProvider) so WorkoutDraftProvider's own live-
                    notification scheduling can read rest-timer state and
                    avoid stacking a "Workout in progress" notification on top
                    of the more specific "Resting — X" one. rest-timer.tsx
                    doesn't depend on workout-draft.tsx at all, so this
                    ordering has no other effect. */}
                <RestTimerProvider>
                  <WorkoutDraftProvider>
                    <ThemedStatusBar />
                    <View style={styles.root}>
                      <BillingProvider>
                        <AuthGate />
                      </BillingProvider>
                      <TourHost />
                      <AiConsentHost />
                      <UpgradeHost />
                      <TenantLockHost />
                    </View>
                  </WorkoutDraftProvider>
                </RestTimerProvider>
              </TourProvider>
            </AuthProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </KeyboardProvider>
  );
}

// Status bar follows the resolved theme (always dark until light mode ships).
function ThemedStatusBar() {
  const { scheme, colors } = useAppTheme();
  return <StatusBar barStyle={scheme === "light" ? "dark-content" : "light-content"} backgroundColor={colors.bg} />;
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: Color.bg0,
    },
    splashGym: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
    splashRoot: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: Color.bg0,
    },
    crashRoot: { flex: 1, backgroundColor: Color.bg0 },
    crashScroll: { padding: Spacing.lg, paddingTop: Spacing.xxl },
    crashTitle: { fontSize: 18, fontWeight: "700", color: Color.textPrimary },
    crashSubtitle: { fontSize: 14, color: Color.textMuted, marginTop: Spacing.xs, lineHeight: 20 },
    crashBox: {
      marginTop: Spacing.lg,
      padding: Spacing.md,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
    },
    crashLabel: { fontSize: 12, fontWeight: "700", letterSpacing: 0.6, color: Color.textMuted },
    crashText: { fontSize: 14, color: Color.textSecondary, marginTop: Spacing.xs, fontFamily: "monospace" },
    crashFooter: { padding: Spacing.lg },
  })
);
