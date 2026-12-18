import { BrandMark } from "@/components/ui/BrandMark";
import { HalloweenHeaderDecor, SnowCap } from "@/components/season/SnowCap";
import { SeasonOverlay } from "@/components/season/SeasonOverlay";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { ActivityIndicator, InteractionManager, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { MetricTile, PillButton, RoundIconButton, SectionTitle, TileGrid, WeekStrip } from "@/components/app/primitives";
import { ContinueWorkoutPill } from "@/components/ui/ContinueWorkoutPill";
import { AppRadius, AppSpace, appTitle, figure, Radius, readinessColor, Spacing, iosTallLine } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useDayKey } from "@/lib/day-key";
import { POST_SIGNUP_SETUP_KEY_PREFIX, POST_SIGNUP_TRIAL_OFFER_KEY_PREFIX } from "@/lib/post-signup-setup";
import { useBodyWeightLogs } from "@/lib/queries/body-weight";
import { compareWeightLogs } from "@/lib/weight-logs";
import { useCommunityHighlight } from "@/lib/queries/community";
import { useDashboard } from "@/lib/queries/dashboard";
import { useMarkNotificationRead, useNotifications } from "@/lib/queries/notifications";
import { mapLinkHrefToRoute } from "@/lib/push-notifications";
import { useSelfCheckin } from "@/lib/gym-checkin";
import { useProfile } from "@/lib/queries/profile";
import { progressFor } from "@/lib/targets";
import { hasActiveRehab } from "@/lib/targets/data";
import { useTargets } from "@/lib/targets/store";
import { useTour } from "@/lib/tour-context";
import { tourTarget, useTourScroll } from "@/lib/tour-registry";
import { makeStyles, useAppTheme, useLegacyColors } from "@/lib/theme";
import { NO_ACCESS } from "@/lib/member-access";
import { CAN_SELL_DIGITAL_PLAN } from "@/lib/upsell-config";
import { TenantGraceBanner } from "@/components/ui/TenantGraceBanner";

// Shown once, right after a member's very first signup — offers the two
// setup steps that meaningfully improve day-one use of Workouts (an
// equipment-aware gym profile, an AI-generated first programme) without
// forcing either during the signup form itself. Gated behind the tour
// prompt/card so the two one-time modals never stack on a fresh account.
// A brand-new member lands here straight after signup with a pending
// flag set (see lib/post-signup-setup.ts). Rather than a modal, they're
// taken once to the step-by-step "Set up your plan" onboarding. Gated
// behind the tour prompt/card so the two first-run flows never stack, and
// it's a single navigation (no modal to close first).
function PostSignupOnboardingRedirect() {
  const router = useRouter();
  const { user } = useAuth();
  const { showPrompt: tourShowPrompt, activePage: tourActivePage } = useTour();
  const handled = useRef(false);

  // Waits until no tour UI is showing, then checks the flag once and, if
  // set, clears it and navigates.
  useEffect(() => {
    if (!user || handled.current || tourShowPrompt || tourActivePage) return;
    let cancelled = false;
    let handle: { cancel: () => void } | null = null;
    AsyncStorage.getItem(POST_SIGNUP_SETUP_KEY_PREFIX + user.id)
      .then((v) => {
        if (cancelled || !v || handled.current) return;
        handled.current = true;
        AsyncStorage.removeItem(POST_SIGNUP_SETUP_KEY_PREFIX + user.id).catch(() => {});
        handle = InteractionManager.runAfterInteractions(() => router.push("/onboarding" as never));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      handle?.cancel();
    };
  }, [user, tourShowPrompt, tourActivePage, router]);

  return null;
}

// The free-trial offer, once, right after signup: after the onboarding steps (it waits while the setup flag is still set, so the two never
// stack), and only when this build sells the plan and the member has no App subscription yet. The offer screen itself shows nothing unless the
// STORE says the member is eligible. The one-shot flag is cleared either way; the trial stays available from Settings.
function PostSignupTrialOffer() {
  const router = useRouter();
  const { user } = useAuth();
  const { data: profile } = useProfile();
  const { showPrompt: tourShowPrompt, activePage: tourActivePage } = useTour();
  const handled = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (!CAN_SELL_DIGITAL_PLAN || !user || !profile || handled.current || tourShowPrompt || tourActivePage) return;
      let cancelled = false;
      Promise.all([
        AsyncStorage.getItem(POST_SIGNUP_TRIAL_OFFER_KEY_PREFIX + user.id),
        AsyncStorage.getItem(POST_SIGNUP_SETUP_KEY_PREFIX + user.id),
      ])
        .then(([offer, setupStillPending]) => {
          if (cancelled || !offer || setupStillPending || handled.current) return;
          handled.current = true;
          AsyncStorage.removeItem(POST_SIGNUP_TRIAL_OFFER_KEY_PREFIX + user.id).catch(() => {});
          if (profile.accessSupported && !profile.memberAccess.digital) router.push("/trial-offer" as never);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }, [user, profile, tourShowPrompt, tourActivePage, router])
  );

  return null;
}

function formatTodayLabel(): string {
  return new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

// Device's own local time, same as every other local-clock read in this
// app (see workout-draft.tsx's startedAtHour) — no timezone math needed.
// 05:00–11:59 Morning, 12:00–16:59 Afternoon, 17:00–22:59 Evening,
// 23:00–04:59 falls back to the plain greeting.
function greetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "Morning";
  if (hour >= 12 && hour < 17) return "Afternoon";
  if (hour >= 17 && hour < 23) return "Evening";
  return "Hi";
}

function formatClassDate(dateISO: string): string {
  const d = new Date(dateISO);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, today)) return "Today";
  if (sameDay(d, tomorrow)) return "Tomorrow";
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

// Last 7 days of the 14-day readiness trend, labelled from todayISO.
function lastSevenDays(todayISO: string, trend: (number | null)[]) {
  const [y, m, d] = todayISO.split("-").map(Number);
  const today = new Date(y, (m ?? 1) - 1, d ?? 1);
  const recent = trend.slice(-7);
  while (recent.length < 7) recent.unshift(null);
  return recent.map((score, i) => {
    const day = new Date(today);
    day.setDate(today.getDate() - (6 - i));
    return {
      letter: day.toLocaleDateString(undefined, { weekday: "narrow" }),
      date: day.getDate(),
      score,
      isToday: i === 6,
    };
  });
}

// Home (App v2 prototype, docs/design-inspiration-macrofactor-2026-10.md):
// a screen title with round inbox buttons, a lighter top band holding the
// week's readiness strip and today's single next action, then uniform metric
// tiles grouped by topic, then the club as list rows. Colour lives on data
// only; the one primary action is white.
export default function DashboardScreen() {
  const { colors, data: dc } = useAppTheme();
  const checkinMode = useSelfCheckin();
  const styles = useStyles();
  const router = useRouter();
  const { data, isLoading, isError, refetch, isRefetching } = useDashboard();
  const { user: signedInUser, setViewMode } = useAuth();
  // A coach or admin viewing the member side gets the same switch the coach Home has, to go straight back (it was only in Profile before).
  const isStaffAccount = !!signedInUser && signedInUser.role !== "member";
  const { data: communityHighlight } = useCommunityHighlight();
  const { data: notifications } = useNotifications();
  const { data: weights } = useBodyWeightLogs();
  const unreadCount = notifications?.filter((n) => n.readAt === null).length ?? 0;
  // The coach has finished a class workout and thanked the people who came: show it until they have opened it.
  const classRecap = notifications?.find((n) => n.type === "class_recap" && n.readAt === null && n.linkHref) ?? null;
  const markNotificationRead = useMarkNotificationRead();
  // A rehab plan that is switched on gets its own card (owner decision 2026-11-24), so it is seen without digging into Train.
  const { targets: myTargets, entries: targetEntries } = useTargets();
  const rehabActive = hasActiveRehab(myTargets);
  const rehabLeft = rehabActive
    ? myTargets.filter((t) => t.kind === "rehab" && t.active && (t.period !== "day" || !t.days || t.days.length === 0 || t.days.includes(new Date().getDay())) && !progressFor(t, targetEntries, new Date()).complete).length
    : 0;
  const { data: profile } = useProfile();
  const access = profile?.memberAccess ?? NO_ACCESS;
  const scrollRef = useRef<ScrollView>(null);
  useTourScroll("index", scrollRef);

  const onRefresh = useCallback(() => {
    refetch();
  }, [refetch]);

  // The home screen stays mounted behind the other tabs, so what it drew earlier (the week's check-in bars) can be out of date by the time you come back
  // to it, for example after signing in to another account or logging a check-in. Reload whenever it comes back into view (not on the first show).
  const shownBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (shownBefore.current) refetch();
      shownBefore.current = true;
    }, [refetch])
  );

  // "Today" and "Tomorrow" are worked out while drawing, so the screen has to redraw when the day changes or the app returns to the front
  // (an app left open overnight kept showing yesterday's date and a class booked for today as "Tomorrow"). The day's data is also reloaded.
  const dayKey = useDayKey();
  const lastDayKey = useRef(dayKey);
  useEffect(() => {
    if (lastDayKey.current === dayKey) return;
    lastDayKey.current = dayKey;
    refetch();
  }, [dayKey, refetch]);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerFill}>
          <ActivityIndicator color={colors.text} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  if (isError || !data) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerFill}>
          <Text style={styles.errorText}>Couldn&apos;t load your dashboard.</Text>
          <PillButton title="Try again" onPress={() => refetch()} variant="secondary" style={{ marginTop: 16 }} />
        </View>
      </SafeAreaView>
    );
  }

  const readiness = data.readiness;
  const week = lastSevenDays(data.todayISO, readiness.trend);
  const recentWeights = [...(weights ?? [])].sort(compareWeightLogs).slice(-7);
  const latestWeight = recentWeights[recentWeights.length - 1]?.weightKg ?? null;

  const todayAction =
    readiness.today === null
      ? { label: "Log today's check-in", href: "/(tabs)/recovery" }
      : { label: "Plan today's session", href: "/(tabs)/workouts" };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={onRefresh} tintColor={colors.text} />}
      >
        {/* Staff only, and only while the gym's platform payment is overdue (not paused yet). */}
        <TenantGraceBanner />
        {/* Top band: title, inbox buttons, the week, today's one action */}
        <View style={styles.band}>
          <HalloweenHeaderDecor />
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <View style={{ marginBottom: 10, marginTop: 6 }}>
                <BrandMark height={34} />
              </View>
              <Text style={styles.dateLine}>{formatTodayLabel()}</Text>
              <Text style={appTitle(38, colors.text)} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {greetingPrefix()} {data.firstName}
              </Text>
            </View>
            <View style={styles.titleActions}>
              <RoundIconButton
                icon="notifications-outline"
                label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
                badge={unreadCount > 0 ? (unreadCount > 9 ? "9+" : String(unreadCount)) : null}
                onPress={() => router.push("/notifications")}
              />
              <RoundIconButton icon="chatbubble-ellipses-outline" label="Messages" onPress={() => router.push("/messages")} />
              {isStaffAccount ? <RoundIconButton icon="swap-horizontal" label="Switch to coach view" onPress={() => setViewMode("coach")} /> : null}
            </View>
          </View>
          <View style={styles.continueRow}>
            <ContinueWorkoutPill />
          </View>

          <WeekStrip days={week} />

          <View style={{ gap: 16 }} {...tourTarget("home.today")}>
          <View style={styles.todayRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.todayLabel}>Readiness today</Text>
              <Text style={styles.todayStatus}>
                {readiness.today !== null ? (
                  <>
                    <Text style={{ color: readinessColor(readiness.today, dc, colors.textMuted) }}>{readiness.today}</Text>
                    {"  "}
                    {readiness.status}
                  </>
                ) : (
                  "No check-in yet"
                )}
              </Text>
              <Text style={styles.todayGuidance} numberOfLines={3}>
                {readiness.today !== null
                  ? readiness.guidance
                  : "Sleep, soreness and fatigue give you a score and today's guidance."}
              </Text>
            </View>
          </View>
          <PillButton title={todayAction.label} onPress={() => router.push(todayAction.href as never)} />
          </View>
        </View>

        {classRecap ? (
          <View style={styles.section}>
            <Pressable
              onPress={() => {
                markNotificationRead.mutate(classRecap.id);
                router.push(mapLinkHrefToRoute(classRecap.linkHref ?? "") as never);
              }}
              style={styles.nextCard}
              accessibilityRole="button"
              accessibilityLabel="View your class workout"
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.nextTitle}>Well done today</Text>
                <Text style={styles.nextMeta}>View your class workout and tell us how it felt.</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {rehabActive ? (
          <View style={styles.section}>
            <Pressable
              onPress={() => router.push("/targets?kind=rehab" as never)}
              style={styles.nextCard}
              accessibilityRole="button"
              accessibilityLabel="Open your rehab plan"
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.nextTitle}>Rehab</Text>
                <Text style={styles.nextMeta}>
                  {rehabLeft === 0 ? "All done for now. Nice work." : rehabLeft === 1 ? "1 exercise still to do." : `${rehabLeft} exercises still to do.`}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {/* Up next — tier-aware, same job logic as before */}
        <View style={styles.section} {...tourTarget("home.next")}>
          <SectionTitle
            title="Up next"
            action={access.gymMembership ? "Schedule" : undefined}
            onAction={() => router.push("/(tabs)/schedule")}
          />
          {access.gymMembership ? (
            data.nextSession ? (
              <Pressable onPress={() => router.push("/(tabs)/schedule")} style={styles.nextCard} accessibilityRole="button">
                <SnowCap seed={3} slot="Up next" />
                <View style={styles.nextTime}>
                  <Text style={styles.nextDay}>{formatClassDate(data.nextSession.date)}</Text>
                  <Text style={styles.nextClock}>{data.nextSession.startTime}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nextTitle} numberOfLines={1}>{data.nextSession.title}</Text>
                  <Text style={styles.nextMeta}>
                    {data.nextSession.durationMins} min
                    {data.hasMonthPasses
                      ? ` · ${data.monthPassesRemaining === null ? "Unlimited" : `${data.monthPassesRemaining} left`} this month`
                      : ""}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
            ) : (
              <View style={styles.nextCard}>
                <SnowCap seed={3} slot="Up next" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.nextTitle}>Nothing booked</Text>
                  <Text style={styles.nextMeta}>Book your next class in a couple of taps.</Text>
                </View>
                <PillButton title="Book" variant="secondary" onPress={() => router.push("/(tabs)/schedule")} />
              </View>
            )
          ) : access.digital ? (
            <Pressable onPress={() => router.push("/(tabs)/workouts")} style={styles.nextCard} accessibilityRole="button">
                <SnowCap seed={3} slot="Up next" />
              <View style={{ flex: 1 }}>
                <Text style={styles.nextTitle}>Today&apos;s workout</Text>
                <Text style={styles.nextMeta} numberOfLines={1}>
                  {data.quickActions.programmeEnabled && data.quickActions.programmeTitle
                    ? data.quickActions.programmeTitle
                    : "Log and review sessions"}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ) : (
            // A member with no gym: the platform has many gyms now, so this offers the search (S&C shows in it, pinned first for anyone near Navan) rather than only S&C.
            <Pressable onPress={() => router.push("/find-a-coach" as never)} style={styles.nextCard} accessibilityRole="button" accessibilityLabel="Find a gym near you, or enter a gym code">
              <Ionicons name="search-outline" size={22} color={colors.text} />
              <View style={{ flex: 1 }}>
                <Text style={styles.nextTitle}>Find a gym</Text>
                <Text style={styles.nextMeta}>Search gyms near you, or enter a gym code.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          )}
          {/* A member with an App Subscription but no gym can also search for a gym, or type a gym code. */}
          {access.digital && !access.gymMembership ? (
            <Pressable onPress={() => router.push("/find-a-coach" as never)} style={[styles.nextCard, { marginTop: 10 }]} accessibilityRole="button" accessibilityLabel="Find a gym near you, or enter a gym code">
              <Ionicons name="search-outline" size={22} color={colors.text} />
              <View style={{ flex: 1 }}>
                <Text style={styles.nextTitle}>Find a gym</Text>
                <Text style={styles.nextMeta}>Search gyms near you, or enter a gym code.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
          {/* Only where the member's gym has turned on check-in by scanning. */}
          {checkinMode !== "off" && access.gymMembership ? (
            <Pressable onPress={() => router.push("/checkin-scan" as never)} style={[styles.nextCard, { marginTop: 10 }]} accessibilityRole="button" accessibilityLabel="Scan to check in to your class">
              <Ionicons name="qr-code-outline" size={22} color={colors.text} />
              <View style={{ flex: 1 }}>
                <Text style={styles.nextTitle}>Scan to check in</Text>
                <Text style={styles.nextMeta}>Scan the code at your gym when you arrive.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {/* Recovery tiles */}
        <View style={styles.section} {...tourTarget("home.recovery")}>
          <SectionTitle title="Recovery" action="See all" onAction={() => router.push("/(tabs)/recovery")} />
          <TileGrid>
            <MetricTile
              title="Readiness"
              window="Last 7 days"
              value={readiness.today !== null ? String(readiness.today) : null}
              unit="/100"
              color={readinessColor(readiness.today, dc, colors.textMuted)}
              bars={week.map((w) => w.score)}
              note="Log a check-in to start your trend"
              onPress={() => router.push("/readiness" as never)}
            />
            <MetricTile
              title="Sleep"
              window="Last check-in"
              value={data.kpis.sleepHours !== null ? String(data.kpis.sleepHours) : null}
              unit="h"
              color={dc.sleep}
              note={data.kpis.sleepQuality !== null ? `Quality ${data.kpis.sleepQuality}/10` : "Logged with your check-in"}
              onPress={() => router.push("/sleep-trend" as never)}
            />
            <MetricTile
              title="Training load"
              window="Last 7 days"
              value={data.kpis.sevenDaySum > 0 ? data.kpis.sevenDaySum.toLocaleString() : null}
              color={dc.load}
              note={data.kpis.daysWithLoad > 0 ? data.kpis.loadBandLabel : "Log time and effort"}
              onPress={() => router.push("/(tabs)/recovery")}
            />
            <MetricTile
              title="Sessions"
              window="Last 7 days"
              value={String(data.kpis.sessionsLast7)}
              unit={data.kpis.sessionsLast7 === 1 ? "workout" : "workouts"}
              color={dc.sessions}
              note="Log a workout from +"
              onPress={() => router.push("/(tabs)/workouts")}
            />
          </TileGrid>
        </View>

        {/* Body and fuel tiles */}
        <View style={styles.section}>
          <SectionTitle title="Body & fuel" />
          <TileGrid>
            <MetricTile
              title="Weight"
              window={recentWeights.length > 1 ? `Last ${recentWeights.length} entries` : "Latest"}
              value={latestWeight !== null ? latestWeight.toFixed(1) : null}
              unit="kg"
              color={dc.weight}
              bars={recentWeights.length > 1 ? recentWeights.map((w) => w.weightKg) : undefined}
              scale="range"
              note="Add a weigh-in"
              onPress={() => router.push("/weight-trend" as never)}
            />
            <MetricTile
              title="Nutrition"
              window="Today"
              value={null}
              color={dc.protein}
              note={
                data.nutrition.dietaryPreference && data.nutrition.dietaryPreference !== "standard"
                  ? `${data.nutrition.dietaryPreference} · log meals and water`
                  : "Log meals and water"
              }
              onPress={() => router.push("/(tabs)/nutrition")}
            />
          </TileGrid>
        </View>

        {/* Club */}
        <View style={styles.section} {...tourTarget("home.club")}>
          <SectionTitle title="Club" />
          <View style={{ position: "relative" }}>
          <View style={styles.list}>
            <ListRow
              icon="card-outline"
              title={data.club.planName ?? "No active plan"}
              detail={data.club.remainingSessionsLabel ?? data.club.statusLabel ?? "Choose a plan"}
              attention={data.club.needsAttention}
              onPress={() => router.push("/membership")}
            />
            <ListRow icon="book-outline" title="Resources" detail="Guides and research" onPress={() => router.push("/resources" as never)} divider />
            <ListRow icon="chatbubble-ellipses-outline" title="Coach" detail="Message your coach" onPress={() => router.push("/messages")} divider />
            <ListRow
              icon="people-outline"
              title="Community"
              detail={communityHighlight?.text ?? "Member wins and leaderboards"}
              onPress={() => router.push("/community")}
              divider
            />
          </View>
          {/* After the list, so the snow sits ON TOP of the card (before it, the card painted over the hanging lumps and only a flat strip showed). */}
          <SnowCap seed={5} slot="Club" />
          </View>
        </View>
      </ScrollView>
      <SeasonOverlay />
      <PostSignupOnboardingRedirect />
      <PostSignupTrialOffer />
    </SafeAreaView>
  );
}

function ListRow({
  icon,
  title,
  detail,
  onPress,
  divider,
  attention,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail: string;
  onPress: () => void;
  divider?: boolean;
  attention?: boolean;
}) {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const Color = useLegacyColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, divider && styles.rowDivider, pressed && { opacity: 0.8 }]}
    >
      <Ionicons name={icon} size={22} color={attention ? Color.warning : colors.text} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        <Text style={[styles.rowDetail, attention && { color: Color.warning }]} numberOfLines={1}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors, dc, Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    centerFill: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
    errorText: { fontSize: 16, color: colors.textSecondary },
    scroll: { paddingBottom: 40 },

    band: { backgroundColor: colors.surface, paddingHorizontal: AppSpace.gutter, paddingTop: 12, paddingBottom: 20, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, gap: 16 },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    dateLine: { fontSize: 14, color: colors.textMuted, marginBottom: 2 },
    titleActions: { flexDirection: "row", gap: 8 },
    continueRow: { alignItems: "flex-end", marginTop: -8 },
    todayRow: { flexDirection: "row" },
    todayLabel: { fontSize: 14, color: colors.textMuted },
    todayStatus: { marginTop: 2, fontSize: 22, fontWeight: "600", color: colors.text },
    todayGuidance: { marginTop: 4, fontSize: 15, lineHeight: 21, color: colors.textSecondary },

    section: { paddingHorizontal: AppSpace.gutter, marginTop: AppSpace.section },

    nextCard: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: colors.surface, borderRadius: AppRadius.card, padding: 16, minHeight: 76 },
    nextTime: { width: 72, borderRadius: AppRadius.inner, backgroundColor: colors.control, paddingVertical: 8, alignItems: "center" },
    nextDay: { fontSize: 12, color: colors.textSecondary },
    nextClock: { ...figure(26), ...iosTallLine(26), color: colors.text },
    nextTitle: { fontSize: 17, fontWeight: "600", color: colors.text },
    nextMeta: { marginTop: 2, fontSize: 14, color: colors.textMuted },

    list: { backgroundColor: colors.surface, borderRadius: AppRadius.card, overflow: "hidden" },
    row: { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 64, paddingHorizontal: 16 },
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
    rowTitle: { fontSize: 16, fontWeight: "500", color: colors.text },
    rowDetail: { marginTop: 2, fontSize: 14, color: colors.textMuted },

    // First-signup setup modal (unchanged from the previous Home)
    setupBackdrop: {
      flex: 1,
      backgroundColor: "rgba(4,10,20,0.72)",
      alignItems: "center",
      justifyContent: "center",
      padding: Spacing.xl,
    },
    setupCard: {
      width: "100%",
      maxWidth: 380,
      borderRadius: Radius.lg,
      borderWidth: 1,
      borderColor: Color.borderDefault,
      backgroundColor: Color.surface1,
      padding: Spacing.xl,
      alignItems: "center",
    },
    setupIcon: {
      width: 44,
      height: 44,
      borderRadius: Radius.pill,
      borderWidth: 1,
      borderColor: Color.goldBorder,
      backgroundColor: Color.goldWeak,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: Spacing.md,
    },
    setupTitle: { fontSize: 18, fontWeight: "700", color: Color.textPrimary, textAlign: "center" },
    setupBody: {
      fontSize: 13,
      color: Color.textMuted,
      textAlign: "center",
      marginTop: Spacing.sm,
      lineHeight: 19,
    },
    setupButton: { width: "100%", marginTop: Spacing.lg },
    setupLaterButton: { marginTop: Spacing.md, padding: Spacing.xs },
    setupLaterText: { fontSize: 13, fontWeight: "600", color: Color.textMuted },
  })
);
