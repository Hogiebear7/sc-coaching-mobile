import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { figure, iosTallLine, Radius, Spacing } from "@/constants/theme";
import { tapFeedback, warningFeedback } from "@/lib/haptics";
import { useRestTimer } from "@/lib/rest-timer";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { useTickingValue } from "@/lib/use-ticker";

const LABEL = "Class timer";
// Countdown presets, in seconds.
const PRESETS = [60, 120, 180, 300, 600];

export function formatClock(secs: number): string {
  const safe = Math.max(0, Math.floor(secs));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

function presetLabel(secs: number): string {
  return secs % 60 === 0 ? `${secs / 60} min` : `${secs}s`;
}

/**
 * A stopwatch / countdown timer pinned to the bottom of the coach's class workout screen, so a coach can time a
 * block, a rest or a whole class without leaving the page. It uses the app's shared timer (lib/rest-timer), which is
 * based on wall-clock time, so it keeps counting when the phone is locked or the coach moves to another screen, and a
 * countdown sends a notification when it reaches zero. It steps out of the way while the keyboard is open.
 */
export function ClassTimerBar() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const insets = useSafeAreaInsets();
  const timer = useRestTimer();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardOpen(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const mode = timer.state.mode;
  const stopwatch = useTickingValue(() => timer.stopwatchElapsedNow(), timer.isStopwatchRunning, 250);
  const remaining = useTickingValue(() => timer.remainingNow(), timer.isRunning, 250);
  const getReady = useTickingValue(() => timer.preCountdownRemaining(), timer.isPreCountingDown, 250);

  const running = mode === "countdown" ? timer.isRunning : timer.isStopwatchRunning;
  const busy = running || timer.isPreCountingDown;
  const finished = mode === "countdown" && timer.isRunning && remaining <= 0;

  // When a countdown reaches zero, buzz once and stop it at 0:00 (the notification covers the locked-phone case).
  const buzzed = useRef(false);
  useEffect(() => {
    if (finished && !buzzed.current) {
      buzzed.current = true;
      warningFeedback();
      timer.pause();
    }
    if (!finished && !(mode === "countdown" && timer.state.remainingAtPauseSecs === 0)) buzzed.current = false;
  }, [finished, mode, timer]);

  if (keyboardOpen) return null;

  const shown = mode === "countdown" ? (timer.isRunning ? remaining : timer.state.remainingAtPauseSecs) : stopwatch;
  const countdownFresh = timer.state.remainingAtPauseSecs === timer.state.durationSecs;
  const timesUp = mode === "countdown" && !timer.isRunning && timer.state.remainingAtPauseSecs === 0;

  function chooseMode(next: "countdown" | "stopwatch") {
    if (busy || next === mode) return;
    tapFeedback();
    timer.setMode(next);
  }

  function handlePlayPause() {
    tapFeedback();
    if (timer.isPreCountingDown) {
      timer.pause();
      return;
    }
    if (mode === "stopwatch") {
      if (timer.isStopwatchRunning) timer.pauseStopwatch();
      else timer.startStopwatch(LABEL);
      return;
    }
    if (timer.isRunning) {
      timer.pause();
    } else if (countdownFresh || timesUp) {
      timer.start(timer.state.durationSecs, LABEL);
    } else {
      timer.resume();
    }
  }

  function handleReset() {
    tapFeedback();
    if (mode === "stopwatch") timer.resetStopwatch(LABEL);
    else timer.reset(timer.state.durationSecs, LABEL);
  }

  function choosePreset(secs: number) {
    tapFeedback();
    timer.reset(secs, LABEL);
  }

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, Spacing.sm) }]}>
      <View style={styles.topRow}>
        <View style={styles.segment}>
          {(["stopwatch", "countdown"] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => chooseMode(m)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === m, disabled: busy }}
              accessibilityLabel={m === "stopwatch" ? "Stopwatch" : "Countdown timer"}
              style={[styles.segmentButton, mode === m && styles.segmentButtonActive, busy && mode !== m && styles.segmentDisabled]}
            >
              <Text style={[styles.segmentText, mode === m && styles.segmentTextActive]}>{m === "stopwatch" ? "Stopwatch" : "Timer"}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.clockWrap} accessibilityLiveRegion="polite">
          {timer.isPreCountingDown ? (
            <Text style={styles.getReady}>Get ready {getReady}</Text>
          ) : (
            <Text style={[styles.clock, timesUp && styles.clockDone]} accessibilityLabel={timesUp ? "Time's up" : `Time ${formatClock(shown)}`}>
              {timesUp ? "Time's up" : formatClock(shown)}
            </Text>
          )}
        </View>

        <Pressable
          onPress={handlePlayPause}
          accessibilityRole="button"
          accessibilityLabel={busy ? "Pause" : "Start"}
          hitSlop={6}
          style={styles.playButton}
        >
          <Ionicons name={busy ? "pause" : "play"} size={20} color={Color.goldForeground} />
        </Pressable>
        <Pressable onPress={handleReset} accessibilityRole="button" accessibilityLabel="Reset" hitSlop={6} style={styles.resetButton}>
          <Ionicons name="refresh" size={18} color={Color.textSecondary} />
        </Pressable>
      </View>

      {mode === "countdown" && !busy ? (
        <View style={styles.presetRow}>
          {PRESETS.map((p) => (
            <Pressable
              key={p}
              onPress={() => choosePreset(p)}
              accessibilityRole="button"
              accessibilityLabel={`Set timer to ${presetLabel(p)}`}
              style={[styles.preset, timer.state.durationSecs === p && countdownFresh && styles.presetActive]}
            >
              <Text style={[styles.presetText, timer.state.durationSecs === p && countdownFresh && styles.presetTextActive]}>{presetLabel(p)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {mode === "countdown" && busy && !timer.isPreCountingDown ? (
        <View style={styles.presetRow}>
          <Pressable onPress={() => { tapFeedback(); timer.adjust(-15); }} accessibilityRole="button" accessibilityLabel="Take 15 seconds off" style={styles.preset}>
            <Text style={styles.presetText}>−15s</Text>
          </Pressable>
          <Pressable onPress={() => { tapFeedback(); timer.adjust(15); }} accessibilityRole="button" accessibilityLabel="Add 15 seconds" style={styles.preset}>
            <Text style={styles.presetText}>+15s</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    bar: {
      paddingHorizontal: Spacing.md,
      paddingTop: Spacing.sm,
      gap: Spacing.xs,
      borderTopWidth: 1,
      borderTopColor: Color.goldBorder,
      backgroundColor: Color.surface1,
    },
    topRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
    segment: { flexDirection: "row", borderRadius: Radius.pill, backgroundColor: Color.surface2, padding: 2 },
    segmentButton: { paddingHorizontal: Spacing.sm, minHeight: 36, justifyContent: "center", borderRadius: Radius.pill },
    segmentButtonActive: { backgroundColor: Color.gold },
    segmentDisabled: { opacity: 0.45 },
    segmentText: { fontSize: 13, fontWeight: "600", color: Color.textMuted },
    segmentTextActive: { color: Color.goldForeground },
    clockWrap: { flex: 1, alignItems: "center" },
    clock: { ...figure(28, "700"), ...iosTallLine(28), color: Color.gold },
    clockDone: { color: Color.success },
    getReady: { fontSize: 16, fontWeight: "700", color: Color.textMuted },
    playButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: Color.gold },
    resetButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: Color.surface2 },
    presetRow: { flexDirection: "row", justifyContent: "center", gap: Spacing.xs, paddingBottom: Spacing.xs },
    preset: { paddingHorizontal: Spacing.sm, minHeight: 36, justifyContent: "center", borderRadius: Radius.pill, backgroundColor: Color.surface2 },
    presetActive: { backgroundColor: Color.goldWeak },
    presetText: { fontSize: 13, fontWeight: "600", color: Color.textSecondary },
    presetTextActive: { color: Color.gold },
  })
);
