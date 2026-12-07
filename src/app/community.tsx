import { SeasonOverlay } from "@/components/season/SeasonOverlay";
import { HalloweenCardDecor, SnowCap } from "@/components/season/SnowCap";
import { useSeason } from "@/lib/season";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CommentSheet } from "@/components/ui/CommentSheet";
import { CommunityFeedCard } from "@/components/ui/CommunityFeedCard";
import { CommunityWinRow } from "@/components/ui/CommunityWinRow";
import { DateField } from "@/components/ui/DateField";
import { EmptyState } from "@/components/ui/EmptyState";
import { MemberSearchSheet } from "@/components/ui/MemberSearchSheet";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Radius, Spacing } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { roundTo } from "@/lib/dishes";
import { useSharedRecipes } from "@/lib/queries/dishes";
import { buildLeaderboardRows, formatLeaderboardContextLabel, leaderboardScopeLabel } from "@/lib/community-formatters";
import { tapFeedback } from "@/lib/haptics";
import {
  useCommunityFeed,
  useCommunityWins,
  useFollowUser,
  useLeaderboard,
  useSuggestedMembers,
  type LeaderboardMetric,
  type LeaderboardRange,
  type LeaderboardScope,
} from "@/lib/queries/community";
import { useGymCommunityAccess } from "@/lib/queries/community-groups";
import { todayDateString } from "@/lib/workout-formatters";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { useTour } from "@/lib/tour-context";
import { tourTarget, useTourScroll } from "@/lib/tour-registry";

// Emphasis order, top to bottom: wins/milestones, leaderboards, supporting
// feed activity — comments/likes/mentions stay a tap away (the per-item
// sheet), never inline counters competing for attention. There's no
// "challenges" or "coach announcements" section — those aren't backend
// concepts yet (see lib/community-highlight.ts); this page's job is to
// present what actually exists with real hierarchy, not fabricate more.

const LEADERBOARD_METRICS: LeaderboardMetric[] = ["volume", "squat", "bench", "deadlift"];
const METRIC_LABEL: Record<LeaderboardMetric, string> = {
  volume: "Volume",
  squat: "Squat",
  bench: "Bench",
  deadlift: "Deadlift",
};

// "All time" first — the existing/default behaviour — then shortest to
// longest trailing window, "Custom" last since it opens extra UI.
const LEADERBOARD_RANGES: LeaderboardRange[] = ["all", "week", "month", "year", "custom"];
const RANGE_LABEL: Record<LeaderboardRange, string> = {
  all: "All time",
  week: "Week",
  month: "Month",
  year: "Year",
  custom: "Custom",
};

// Inline preview counts on the hub — deliberately small, "See more" opens
// the dedicated full list (/community/wins, /community/activity) rather
// than growing this page into an infinite scroll.
const MAX_WINS_PREVIEW = 3;
const MAX_ACTIVITY_PREVIEW = 5;

function SuggestedMemberRow({
  userId,
  fullName,
  isLast,
  onFollow,
  pending,
}: {
  userId: string;
  fullName: string;
  isLast: boolean;
  onFollow: () => void;
  pending: boolean;
}) {
  const styles = useStyles();
  const router = useRouter();
  return (
    <View style={[styles.suggestedRow, !isLast && styles.suggestedRowDivider]}>
      <Pressable
        style={{ flex: 1 }}
        onPress={() => router.push({ pathname: "/community/profile/[userId]", params: { userId } })}
        accessibilityRole="button"
        accessibilityLabel={`Open ${fullName}'s profile`}
      >
        <Text style={styles.suggestedName} numberOfLines={1}>
          {fullName}
        </Text>
      </Pressable>
      <Button title="Follow" onPress={onFollow} loading={pending} style={styles.suggestedFollowButton} />
    </View>
  );
}

const DISCOVERABILITY_NOTICE_KEY_PREFIX = "community-discoverability-notice-seen-v1-";

// Shown at most once per account, ever — the honesty mechanism that makes
// discoverable-by-default defensible: a plain fact, not a buried setting.
// Same backdrop+card weight as MemberSearchSheet/CommentSheet, but with a
// neutral "Got it" as the primary action (acknowledge, don't push toward
// opting out) and an equally-reachable text link into the real control.
function DiscoverabilityNotice({
  visible,
  onDismiss,
  onManageSettings,
}: {
  visible: boolean;
  onDismiss: () => void;
  onManageSettings: () => void;
}) {
  const styles = useStyles();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onDismiss}>
      <View style={styles.noticeBackdrop}>
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>You&apos;re visible to other members</Text>
          <Text style={styles.noticeBody}>
            By default, other members can find your name, follow you, and see you on leaderboards.
            You can turn any of this off in Settings → Community.
          </Text>
          <Button title="Got it" onPress={onDismiss} style={{ marginTop: Spacing.md }} />
          <Pressable onPress={onManageSettings} hitSlop={8} style={styles.noticeSecondary}>
            <Text style={styles.noticeSecondaryText}>Manage settings</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export default function CommunityScreen() {
  const styles = useStyles();
  const { season } = useSeason();
  const Color = useLegacyColors();
  const router = useRouter();
  const { user } = useAuth();
  // The visibility notice waits until the page tour is out of the way, so it never opens on top of a tour step.
  const { holdTips } = useTour();
  const params = useLocalSearchParams<{ tab?: string; scope?: string }>();
  const [metric, setMetric] = useState<LeaderboardMetric>("volume");
  const [range, setRange] = useState<LeaderboardRange>("all");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  // Just the session id being commented on — every card/row that can open
  // the sheet only ever needs this, so neither WinRow nor FeedCard has to
  // hand back a full CommunityFeedItem just to identify which one it was.
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  useTourScroll("community", scrollRef);
  const leaderboardY = useRef(0);
  const hasScrolledToLeaderboard = useRef(false);

  const feed = useCommunityFeed();
  // Full-history wins (see gym-app's wins route) — not derived from the
  // capped Activity feed, so a win from further back than the last 20
  // sessions still shows up here instead of Community Wins going quiet
  // just because nobody's most recent activity happens to include one.
  const wins = useCommunityWins(20);
  // The leaderboard is free for everyone. "auto" lets the server choose: the Friends board when the member follows anyone it can show, otherwise the
  // whole gym. The member can switch either way once they follow someone.
  const [scope, setScope] = useState<LeaderboardScope>(params.scope === "gym" ? "gym" : "auto");
  const leaderboard = useLeaderboard(metric, range, customStart || null, customEnd || null, scope);
  const shownScope = leaderboard.data?.scope ?? "global";
  const followingCount = leaderboard.data?.followingCount ?? 0;
  const hasGymCommunity = useGymCommunityAccess().allowed;
  // Friends once the member follows someone (until then it would just be themselves), Everyone always, and the gym community board for gym members.
  const scopeOptions: { key: "friends" | "global" | "gym"; label: string }[] = [
    ...(followingCount > 0 ? [{ key: "friends" as const, label: "Friends" }] : []),
    { key: "global" as const, label: "Everyone" },
    ...(hasGymCommunity ? [{ key: "gym" as const, label: "Gym community" }] : []),
  ];
  const suggested = useSuggestedMembers();
  const followUser = useFollowUser();

  const winsPreview = (wins.data?.wins ?? []).slice(0, MAX_WINS_PREVIEW);
  // The newest recipes members have shared with the community or a group; the full list and filters are one tap away.
  const sharedRecipes = useSharedRecipes();
  const recipesPreview = (sharedRecipes.data ?? []).slice(0, 3);
  const activityPreview = (feed.data?.items ?? []).slice(0, MAX_ACTIVITY_PREVIEW);

  const [noticeVisible, setNoticeVisible] = useState(false);
  const noticeKey = user ? DISCOVERABILITY_NOTICE_KEY_PREFIX + user.id : null;

  useEffect(() => {
    if (!noticeKey) return;
    let cancelled = false;
    AsyncStorage.getItem(noticeKey)
      .then((seen) => {
        if (!cancelled && !seen) setNoticeVisible(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [noticeKey]);

  function dismissNotice() {
    setNoticeVisible(false);
    if (noticeKey) AsyncStorage.setItem(noticeKey, "1").catch(() => {});
  }

  function scrollToLeaderboardIfRequested() {
    if (params.tab === "leaderboard" && !hasScrolledToLeaderboard.current && leaderboardY.current > 0) {
      hasScrolledToLeaderboard.current = true;
      scrollRef.current?.scrollTo({ y: leaderboardY.current - Spacing.lg, animated: true });
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Community</Text>
        {/* "Find people" not "People" — this opens a name search to follow
            someone, never a browsable member directory, so the label should
            say what it actually does. */}
        <Pressable
          onPress={() => setSearchOpen(true)}
          hitSlop={12}
          style={styles.followButton}
          accessibilityLabel="Find people to follow"
          {...tourTarget("community.find")}
        >
          <Ionicons name="person-add-outline" size={15} color={Color.gold} />
          <Text style={styles.followButtonText}>Find people</Text>
        </Pressable>
      </View>
      <Text style={styles.subhead}>See who&apos;s training, where you rank, and who to follow.</Text>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={feed.isRefetching} onRefresh={() => feed.refetch()} tintColor={Color.gold} />
        }
      >
        {/* Private groups (App tier) and the gym's own community (gym Membership). The gym entry is shown only to members who have it: the
            gym Membership is never sold or linked to from inside the app. */}
        {/* The snow on these two tiles rises 11 points above them, and the scroll view clips at its top edge, so at Christmas the row gets that much room above it. */}
        <View style={[styles.entryRow, season?.key === "christmas" ? { marginTop: 12 } : null]}>
          <Pressable
            onPress={() => router.push("/community/groups")}
            style={styles.entryCard}
            accessibilityRole="button"
            accessibilityLabel="Groups. Private groups with invite codes and challenges."
            {...tourTarget("community.groups")}
          >
            <SnowCap seed={2} />
            <Ionicons name="people-circle-outline" size={26} color={Color.gold} />
            <Text style={styles.entryTitle}>Groups</Text>
            <Text style={styles.entrySub}>Private, with challenges</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push("/shared-recipes" as never)}
            style={styles.entryCard}
            accessibilityRole="button"
            accessibilityLabel="Recipes. Dishes members have shared."
          >
            <SnowCap seed={3} />
            <Ionicons name="restaurant-outline" size={26} color={Color.gold} />
            <Text style={styles.entryTitle}>Recipes</Text>
            <Text style={styles.entrySub}>Shared by members</Text>
          </Pressable>
          {hasGymCommunity ? (
            <Pressable
              onPress={() => router.push("/community/gym")}
              style={styles.entryCard}
              accessibilityRole="button"
              accessibilityLabel="Your gym. Your gym's members-only community."
              {...tourTarget("community.gym")}
            >
              <SnowCap seed={4} />
              <Ionicons name="barbell-outline" size={26} color={Color.gold} />
              <Text style={styles.entryTitle}>Your gym</Text>
              <Text style={styles.entrySub}>Members only</Text>
            </Pressable>
          ) : null}
        </View>

        {recipesPreview.length > 0 ? (
          <View style={styles.section}>
            <SectionHeader label="New shared recipes" action={{ label: "See all", onPress: () => router.push("/shared-recipes" as never) }} />
            <Card style={styles.winsCard}>
              {recipesPreview.map((rec, i) => (
                <Pressable
                  key={rec.id}
                  onPress={() => router.push({ pathname: "/recipe-view", params: { kind: "shared", id: rec.id } } as never)}
                  accessibilityRole="button"
                  style={[styles.recipeRow, i < recipesPreview.length - 1 && styles.recipeRowDivider]}
                >
                  <Text style={styles.recipeTitle} numberOfLines={1}>{rec.title}</Text>
                  <Text style={styles.recipeMeta} numberOfLines={1}>
                    By {rec.authorName}
                    {rec.groupName ? ` · ${rec.groupName}` : ""} · {roundTo(rec.perServing.calories)} kcal per serving
                  </Text>
                </Pressable>
              ))}
            </Card>
          </View>
        ) : null}

        {winsPreview.length > 0 ? (
          <View style={styles.section}>
            <SectionHeader
              label="Community wins"
              action={{ label: "See more", onPress: () => router.push("/community/wins") }}
            />
            <View style={{ position: "relative" }}>
              <HalloweenCardDecor slot="Community wins" />
            <Card style={styles.winsCard}>
              {winsPreview.map((item, i) => (
                <CommunityWinRow
                  key={item.id}
                  item={item}
                  isLast={i === winsPreview.length - 1}
                  onPress={() => setActiveCommentId(item.id)}
                />
              ))}
            </Card>
            </View>
          </View>
        ) : null}

        <View
          style={styles.section}
          {...tourTarget("community.leaderboard")}
          onLayout={(e) => {
            leaderboardY.current = e.nativeEvent.layout.y;
            scrollToLeaderboardIfRequested();
          }}
        >
          <SectionHeader label="Leaderboard" />
          <>
          {/* Only offered once the member follows someone, because until then Friends would just be themselves. */}
          {scopeOptions.length > 1 ? (
            <View style={styles.metricRow} accessibilityRole="tablist">
              {scopeOptions.map((o) => (
                <Pressable
                  key={o.key}
                  onPress={() => setScope(o.key)}
                  style={[styles.metricChip, shownScope === o.key && styles.metricChipActive]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: shownScope === o.key }}
                >
                  <Text style={[styles.metricChipText, shownScope === o.key && styles.metricChipTextActive]}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={styles.metricRow}>
            {LEADERBOARD_METRICS.map((m) => (
              <Pressable
                key={m}
                onPress={() => setMetric(m)}
                style={[styles.metricChip, metric === m && styles.metricChipActive]}
              >
                <Text style={[styles.metricChipText, metric === m && styles.metricChipTextActive]}>
                  {METRIC_LABEL[m]}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Trailing windows, not calendar periods — someone who joined a
              month after everyone else still gets a genuinely equal-length
              week/month/year to be ranked within. See lib/queries/community.ts. */}
          <View style={styles.rangeRow}>
            {LEADERBOARD_RANGES.map((r) => (
              <Pressable
                key={r}
                onPress={() => setRange(r)}
                style={[styles.rangeChip, range === r && styles.rangeChipActive]}
              >
                <Text style={[styles.rangeChipText, range === r && styles.rangeChipTextActive]}>
                  {RANGE_LABEL[r]}
                </Text>
              </Pressable>
            ))}
          </View>

          {range === "custom" ? (
            <View style={styles.customRangeRow}>
              <DateField
                label="From"
                value={customStart}
                onChange={setCustomStart}
                maxDate={customEnd || todayDateString()}
                style={{ flex: 1 }}
              />
              <DateField
                label="To"
                value={customEnd}
                onChange={setCustomEnd}
                minDate={customStart || undefined}
                maxDate={todayDateString()}
                style={{ flex: 1 }}
              />
            </View>
          ) : null}

          {range === "custom" && !customStart && !customEnd ? (
            <Text style={styles.emptyLeaderboardText}>Pick a start and/or end date to see rankings for that range.</Text>
          ) : (
            <>
              {/* Repeats the selected metric + range as one plain line right
                  above the results — the chips above show which pill is
                  active, but that's easy to miss once you've scrolled past
                  them; this makes "what am I looking at" unambiguous next
                  to the actual numbers. */}
              <Text style={styles.leaderboardContextLabel}>
                {leaderboardScopeLabel(shownScope)} · {formatLeaderboardContextLabel(metric, range, customStart || null, customEnd || null)}
              </Text>
              {followingCount === 0 ? (
                <Text style={styles.followHint}>Follow people from Find people above to get a Friends board.</Text>
              ) : null}
              {leaderboard.isLoading ? (
                <ActivityIndicator color={Color.gold} style={{ marginTop: Spacing.md }} />
              ) : !leaderboard.data || leaderboard.data.entries.length === 0 ? (
                <EmptyState
                  icon="podium-outline"
                  title="No rankings yet"
                  body={
                    range === "custom"
                      ? "No one logged a qualifying workout in this date range."
                      : "Log a workout to appear on this leaderboard."
                  }
                />
              ) : (
                <View style={{ position: "relative" }}>
                  <HalloweenCardDecor slot="Leaderboard" />
                <Card style={styles.leaderboardCard}>
                  {buildLeaderboardRows(leaderboard.data.entries, leaderboard.data.myUserId).map((row, i) => (
                    <View key={row.userId} style={[styles.leaderboardRow, i > 0 && styles.leaderboardRowDivider]}>
                      <Text style={[styles.leaderboardRank, row.isMe && styles.leaderboardTextMe]}>{row.rank}</Text>
                      <Pressable
                        style={{ flex: 1 }}
                        disabled={!row.canOpenProfile}
                        onPress={() => {
                          tapFeedback();
                          router.push({ pathname: "/community/profile/[userId]", params: { userId: row.userId } });
                        }}
                        accessibilityRole={row.canOpenProfile ? "button" : undefined}
                        accessibilityLabel={row.canOpenProfile ? `Open ${row.name}'s profile` : undefined}
                      >
                        <Text style={[styles.leaderboardName, row.isMe && styles.leaderboardTextMe]} numberOfLines={1}>
                          {row.name}
                        </Text>
                        {row.note ? <Text style={styles.leaderboardPct}>{row.note}</Text> : null}
                      </Pressable>
                      <View style={styles.leaderboardValueWrap}>
                        <Text style={[styles.leaderboardValue, row.isMe && styles.leaderboardTextMe]}>
                          {row.valueLabel}
                        </Text>
                        {row.bodyweightLabel ? (
                          <Text style={styles.leaderboardPct}>{row.bodyweightLabel}</Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </Card>
                </View>
              )}
            </>
          )}
          </>
        </View>

        <View style={styles.section}>
          <SectionHeader
            label="Activity"
            action={
              activityPreview.length > 0
                ? { label: "See more", onPress: () => router.push("/community/activity") }
                : undefined
            }
          />
          {feed.isLoading ? (
            <ActivityIndicator color={Color.gold} style={{ marginTop: Spacing.md }} />
          ) : !feed.data || feed.data.items.length === 0 ? (
            <>
              <EmptyState
                icon="people-outline"
                title="Your feed is quiet"
                body="Follow members to see their sessions, PBs and progress here."
              />
              {suggested.isLoading ? (
                <ActivityIndicator color={Color.gold} style={{ marginTop: Spacing.sm }} />
              ) : suggested.data && suggested.data.length > 0 ? (
                <Card style={styles.suggestedCard}>
                  <Text style={styles.suggestedLabel}>Members to follow</Text>
                  {suggested.data.map((r, i) => (
                    <SuggestedMemberRow
                      key={r.userId}
                      userId={r.userId}
                      fullName={r.fullName}
                      isLast={i === suggested.data!.length - 1}
                      pending={followUser.isPending && followUser.variables === r.userId}
                      onFollow={() => {
                        tapFeedback();
                        followUser.mutate(r.userId);
                      }}
                    />
                  ))}
                </Card>
              ) : (
                <Text style={styles.suggestedEmptyText}>No one else to show right now.</Text>
              )}
            </>
          ) : (
            activityPreview.map((item) => (
              <CommunityFeedCard key={item.id} item={item} onOpenComments={() => setActiveCommentId(item.id)} />
            ))
          )}
        </View>
      </ScrollView>

      <MemberSearchSheet visible={searchOpen} onClose={() => setSearchOpen(false)} mode="follow" />
      <CommentSheet
        visible={activeCommentId !== null}
        onClose={() => setActiveCommentId(null)}
        workoutSessionId={activeCommentId ?? ""}
      />
      <DiscoverabilityNotice
        visible={noticeVisible && !holdTips}
        onDismiss={dismissNotice}
        onManageSettings={() => {
          dismissNotice();
          router.push("/community-privacy");
        }}
      />
      <SeasonOverlay surface="community" />
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
    },
    backButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginLeft: -8 },
    headerTitle: { fontSize: 20, fontWeight: "600", color: Color.textPrimary, flexShrink: 1, textAlign: "center" },
    followButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      borderRadius: Radius.pill,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 5, backgroundColor: Color.surface2, minHeight: 40, justifyContent: "center" },
    followButtonText: { fontSize: 14, fontWeight: "600", color: Color.gold },
    subhead: {
      fontSize: 14,
      color: Color.textMuted,
      paddingHorizontal: Spacing.lg,
      marginTop: -Spacing.xs,
      marginBottom: Spacing.md,
    },
    suggestedCard: { padding: 0, overflow: "hidden", marginTop: Spacing.sm },
    suggestedLabel: {
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.6,
      color: Color.textFaint,
      paddingHorizontal: Spacing.md,
      paddingTop: Spacing.md,
    },
    suggestedRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: Spacing.sm,
      padding: Spacing.md,
    },
    suggestedRowDivider: { borderBottomWidth: 1, borderBottomColor: Color.borderSubtle },
    suggestedName: { fontSize: 14, fontWeight: "600", color: Color.textPrimary, flex: 1 },
    suggestedFollowButton: { paddingHorizontal: Spacing.md },
    suggestedEmptyText: {
      fontSize: 13,
      color: Color.textMuted,
      textAlign: "center",
      marginTop: Spacing.sm,
    },
    noticeBackdrop: {
      flex: 1,
      backgroundColor: "rgba(4,10,20,0.72)",
      alignItems: "center",
      justifyContent: "center",
      padding: Spacing.xl,
    },
    noticeCard: {
      width: "100%",
      maxWidth: 360,
      borderRadius: Radius.lg,
      backgroundColor: Color.surface1,
      padding: Spacing.lg,
    },
    noticeTitle: { fontSize: 15, fontWeight: "700", color: Color.textPrimary },
    noticeBody: { fontSize: 13, color: Color.textSecondary, lineHeight: 19, marginTop: Spacing.sm },
    noticeSecondary: { marginTop: Spacing.md, alignSelf: "center" },
    noticeSecondaryText: { fontSize: 14, fontWeight: "500", color: Color.textFaint, textDecorationLine: "underline" },
    scroll: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl },
    section: { marginBottom: Spacing.xl },
    entryRow: { flexDirection: "row", gap: Spacing.sm, marginBottom: Spacing.xl },
    entryCard: { flex: 1, borderRadius: Radius.lg, backgroundColor: Color.surface1, padding: Spacing.md, minHeight: 88 },
    entryTitle: { fontSize: 16, fontWeight: "700", color: Color.textPrimary, marginTop: Spacing.xs },
    entrySub: { fontSize: 13, color: Color.textMuted, marginTop: 2 },
    winsCard: { padding: 0, overflow: "hidden" },
    recipeRow: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm + 2, gap: 2 },
    recipeRowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Color.borderSubtle },
    recipeTitle: { fontSize: 16, fontWeight: "700", color: Color.textPrimary },
    recipeMeta: { fontSize: 13, color: Color.textMuted },
    metricRow: {
      flexDirection: "row",
      gap: 2,
      marginBottom: Spacing.sm,
      padding: 3,
      borderRadius: Radius.pill,
      backgroundColor: Color.overlayFaint,
    },
    metricChip: {
      flex: 1,
      alignItems: "center",
      borderRadius: Radius.pill,
      paddingVertical: 7, minHeight: 40, justifyContent: "center" },
    metricChipActive: { backgroundColor: Color.gold },
    metricChipText: { fontSize: 13, fontWeight: "600", color: Color.textFaint },
    metricChipTextActive: { color: Color.goldForeground, fontWeight: "700" },
    rangeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: Spacing.sm },
    rangeChip: {
      borderRadius: Radius.pill,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 5, backgroundColor: Color.surface2, minHeight: 40, justifyContent: "center" },
    rangeChipActive: { borderColor: Color.gold, backgroundColor: Color.gold },
    rangeChipText: { fontSize: 13, fontWeight: "600", color: Color.textFaint },
    rangeChipTextActive: { color: Color.goldForeground },
    customRangeRow: { flexDirection: "row", gap: Spacing.sm, marginBottom: Spacing.sm },
    emptyLeaderboardText: { fontSize: 14, color: Color.textMuted, textAlign: "center", paddingVertical: Spacing.sm },
    leaderboardContextLabel: {
      fontSize: 13,
      fontWeight: "700",
      color: Color.textFaint,
      marginBottom: Spacing.xs,
    },
    followHint: { fontSize: 13, color: Color.textMuted, marginBottom: Spacing.xs },
    leaderboardCard: { padding: 0, overflow: "hidden" },
    leaderboardRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.sm,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
    },
    leaderboardRowDivider: { borderTopWidth: 1, borderTopColor: Color.borderSubtle },
    leaderboardRank: { fontSize: 13, fontWeight: "700", color: Color.textFaint, width: 20 },
    leaderboardName: { fontSize: 14, fontWeight: "600", color: Color.textPrimary, flex: 1 },
    leaderboardValueWrap: { alignItems: "flex-end" },
    leaderboardValue: { fontSize: 13, fontWeight: "700", color: Color.textPrimary, fontVariant: ["tabular-nums"] },
    leaderboardPct: { fontSize: 12, color: Color.textFaint, marginTop: 1 },
    leaderboardTextMe: { color: Color.gold },
  })
);
