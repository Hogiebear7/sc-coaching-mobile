import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { TimeWheelPicker } from "@/components/ui/TimeWheelPicker";
import { figure, headline, iosTallLine, Radius, Spacing } from "@/constants/theme";
import { successFeedback, tapFeedback } from "@/lib/haptics";
import { formatDuration, parseDuration } from "@/lib/workout-formatters";
import {
  useWorkoutDraft,
  type AmrapConfig,
  type ChipperConfig,
  type ChipperMovement,
  type CircuitConfig,
  type EmomConfig,
  type FormatSessionState,
  type TabataConfig,
} from "@/lib/workout-draft";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { BlurBackdrop } from "@/components/ui/BlurBackdrop";

type Phase = {
  label: string;
  kind: "work" | "rest";
  durationSecs: number;
  meta: string;
  /** Which round (circuit, tabata) or minute (EMOM) this phase belongs to, from 0, and how many there are. Unset when there is no fixed number. */
  step?: number;
  steps?: number;
};

function computeElapsed(startedAtMs: number | null, elapsedAtPauseSecs: number): number {
  if (startedAtMs === null) return elapsedAtPauseSecs;
  return elapsedAtPauseSecs + (Date.now() - startedAtMs) / 1000;
}

// A confirmation on Restart (and the header back button, see
// FormatTimerScreen) — both are easy to hit by accident mid-workout and
// both throw away real progress, so a confirm dialog is worth the one extra
// tap the rest of these controls deliberately avoid.
function confirmRestart(onConfirm: () => void) {
  Alert.alert("Restart this workout?", "This resets your progress back to the beginning.", [
    { text: "Cancel", style: "cancel" },
    { text: "Restart", style: "destructive", onPress: onConfirm },
  ]);
}

// One flat list of phases covers Circuit/EMOM/Tabata with a single countdown
// engine below — a "manual" phase (durationSecs 0, reps-based circuit
// stations) waits for a tap instead of auto-advancing. Next-phase preview is
// just phases[index + 1] — during a rest phase that's naturally the next
// work phase, which is exactly what a preview during rest should show.
function buildCircuitPhases(config: CircuitConfig): Phase[] {
  const stations = config.stations.filter((s) => s.name.trim());
  if (stations.length === 0) return [];
  const restStation = Math.max(0, parseInt(config.restBetweenStationsSecs, 10) || 0);
  const restRound = Math.max(0, parseInt(config.restBetweenSetsSecs, 10) || 0);
  // "Time cap" mode has no fixed round count — 50 rounds is far beyond any
  // realistic session and just gives the wall-clock cap room to cut it short.
  const roundsCount = config.capMode === "sets" ? Math.max(1, parseInt(config.totalSets, 10) || 1) : 50;
  const phases: Phase[] = [];
  for (let r = 0; r < roundsCount; r++) {
    stations.forEach((s, i) => {
      const dur = Math.max(1, parseInt(s.seconds, 10) || 30);
      const repSuffix = s.repTarget.trim() ? ` — ${s.repTarget.trim()} reps target` : "";
      phases.push({
        label: `${s.name}${repSuffix}`,
        kind: "work",
        durationSecs: dur,
        meta: `Round ${r + 1}${config.capMode === "sets" ? ` of ${roundsCount}` : ""} · Station ${i + 1}/${stations.length}`,
        step: r,
        steps: config.capMode === "sets" ? roundsCount : undefined,
      });
      if (restStation > 0 && i < stations.length - 1) {
        phases.push({ label: "Rest", kind: "rest", durationSecs: restStation, meta: `Round ${r + 1}`, step: r, steps: config.capMode === "sets" ? roundsCount : undefined });
      }
    });
    if (restRound > 0 && r < roundsCount - 1) {
      phases.push({ label: "Rest before next round", kind: "rest", durationSecs: restRound, meta: "", step: r, steps: config.capMode === "sets" ? roundsCount : undefined });
    }
  }
  return phases;
}

function buildTabataPhases(config: TabataConfig): Phase[] {
  const rounds = Math.max(1, parseInt(config.rounds, 10) || 8);
  const work = Math.max(1, parseInt(config.workSecs, 10) || 20);
  const rest = Math.max(0, parseInt(config.restSecs, 10) || 10);
  const movements = config.movements.length > 0 ? config.movements : ["Work"];
  const phases: Phase[] = [];
  for (let r = 0; r < rounds; r++) {
    const label = movements[r % movements.length];
    phases.push({ label, kind: "work", durationSecs: work, meta: `Round ${r + 1} of ${rounds}`, step: r, steps: rounds });
    if (rest > 0) phases.push({ label: "Rest", kind: "rest", durationSecs: rest, meta: `Round ${r + 1} of ${rounds}`, step: r, steps: rounds });
  }
  return phases;
}

function buildEmomPhases(config: EmomConfig): Phase[] {
  const interval = Math.max(5, parseInt(config.intervalSecs, 10) || 60);
  const totalSecs = Math.max(interval, (parseInt(config.totalMins, 10) || 10) * 60);
  const count = Math.max(1, Math.round(totalSecs / interval));
  const movements = config.movements.length > 0 ? config.movements : [{ key: "0", name: "Work", repsOrTime: "" }];
  const phases: Phase[] = [];
  for (let i = 0; i < count; i++) {
    const m = movements[i % movements.length];
    phases.push({
      label: m.repsOrTime.trim() ? `${m.name} — ${m.repsOrTime.trim()}` : m.name,
      kind: "work",
      durationSecs: interval,
      meta: `Minute ${i + 1} of ${count}`,
      step: i,
      steps: count,
    });
  }
  return phases;
}

// Shared timestamp-based clock, reading/writing draft.formatSession —
// phaseStartedAtMs + phaseElapsedAtPauseSecs, not a running counter, for
// the same reason every other live timer in this app works this way: a
// setInterval can't survive this screen unmounting or the app backgrounding,
// wall-clock math doesn't care. State lives in the persisted draft, so
// leaving this screen and coming back (or the app being killed and
// reopened) resumes exactly where it was, not reset to zero.
function usePhaseClock(phases: Phase[], timeCapSecs?: number) {
  const { draft, update } = useWorkoutDraft();
  const session = draft.formatSession;
  const [, forceTick] = useState(0);
  const autoAdvancedForPhaseRef = useRef(-1);

  function setSession(patch: Partial<FormatSessionState>) {
    update({ formatSession: { ...draft.formatSession, ...patch } });
  }

  useEffect(() => {
    if (session.phaseStartedAtMs === null && session.totalStartedAtMs === null) return;
    const id = setInterval(() => forceTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [session.phaseStartedAtMs, session.totalStartedAtMs]);

  const phase = phases[session.phaseIndex];
  const running = session.phaseStartedAtMs !== null;
  const manual = !!phase && phase.durationSecs === 0;

  const elapsedInPhase = computeElapsed(session.phaseStartedAtMs, session.phaseElapsedAtPauseSecs);
  const remaining = phase ? Math.max(0, phase.durationSecs - elapsedInPhase) : 0;

  const totalElapsed = computeElapsed(session.totalStartedAtMs, session.totalElapsedAtPauseSecs);

  function goToPhase(nextIndex: number) {
    if (nextIndex >= phases.length) {
      finish();
      return;
    }
    setSession({ phaseIndex: nextIndex, phaseStartedAtMs: Date.now(), phaseElapsedAtPauseSecs: 0 });
  }

  function finish() {
    setSession({ phaseStartedAtMs: null, totalStartedAtMs: null, totalElapsedAtPauseSecs: Math.round(totalElapsed) });
  }

  // Auto-advance a timed phase once it hits zero — guarded so a burst of
  // re-renders around the zero-crossing can't advance twice.
  useEffect(() => {
    if (!running || manual || !phase) return;
    if (remaining <= 0 && autoAdvancedForPhaseRef.current !== session.phaseIndex) {
      autoAdvancedForPhaseRef.current = session.phaseIndex;
      successFeedback();
      goToPhase(session.phaseIndex + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.ceil(remaining), running, manual]);

  function start() {
    const now = Date.now();
    autoAdvancedForPhaseRef.current = -1;
    setSession({ started: true, phaseStartedAtMs: now, totalStartedAtMs: now, phaseElapsedAtPauseSecs: 0, totalElapsedAtPauseSecs: 0, phaseIndex: 0 });
  }

  function togglePause() {
    tapFeedback();
    if (running) {
      setSession({
        phaseStartedAtMs: null,
        phaseElapsedAtPauseSecs: elapsedInPhase,
        totalStartedAtMs: null,
        totalElapsedAtPauseSecs: totalElapsed,
      });
    } else {
      const now = Date.now();
      setSession({ phaseStartedAtMs: now, totalStartedAtMs: now });
    }
  }

  function skipNext() {
    tapFeedback();
    goToPhase(session.phaseIndex + 1);
  }

  // A manual (reps-based) phase has no cap check, so time-capped formats
  // still need the total elapsed watched independently of phase transitions.
  useEffect(() => {
    if (!timeCapSecs || !running) return;
    if (totalElapsed >= timeCapSecs) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.ceil(totalElapsed), timeCapSecs, running]);

  return {
    session,
    phase,
    nextPhase: phases[session.phaseIndex + 1],
    index: session.phaseIndex,
    running,
    manual,
    remaining,
    elapsedInPhase,
    totalElapsed,
    start,
    restart: start,
    togglePause,
    skipNext,
    finish,
  };
}

// A manual (reps-based) phase has no fixed duration to count down from, but
// it still deserves live feedback — a bare "—" with nothing moving reads as
// broken. Show elapsed time on this station counting up instead.
function CircularClock({
  remaining,
  elapsed,
  durationSecs,
  kind,
}: {
  remaining: number;
  elapsed: number;
  durationSecs: number;
  kind: "work" | "rest";
}) {
  const styles = useStyles();
  const pct = durationSecs > 0 ? Math.max(0, Math.min(1, remaining / durationSecs)) : 0;
  return (
    <View style={styles.ringWrap}>
      <View style={styles.ringTrack} />
      <View style={[styles.ringFill, { height: `${pct * 100}%` }, kind === "rest" && styles.ringFillRest]} />
      <View style={styles.ringCenter}>
        <Text style={styles.clock}>{formatDuration(durationSecs > 0 ? Math.ceil(remaining) : Math.floor(elapsed))}</Text>
      </View>
    </View>
  );
}

// Every format counts you in for three seconds before the clock starts.
const GET_READY_SECS = 3;

function GetReadyCountdown({ onDone }: { onDone: () => void }) {
  const styles = useStyles();
  const [count, setCount] = useState(GET_READY_SECS);
  useEffect(() => {
    if (count <= 0) {
      onDone();
      return;
    }
    const id = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);
  return (
    <View style={styles.body}>
      <Text style={styles.getReadyText}>Get ready…</Text>
      <Text style={styles.countdownNumber}>{count}</Text>
    </View>
  );
}

function PhaseWorkoutCard({
  title,
  phases,
  onStart,
  needsCountdown,
}: {
  title: string;
  phases: Phase[];
  onStart: () => void;
  needsCountdown?: boolean;
}) {
  const styles = useStyles();
  const [counting, setCounting] = useState(false);

  if (counting) {
    return <GetReadyCountdown onDone={onStart} />;
  }

  const workPhases = phases.filter((p) => p.kind === "work");

  return (
    <KeyboardAwareScroll contentContainerStyle={styles.cardBody}>
      <Text style={styles.cardHint}>Review your {title.toLowerCase()} before you start.</Text>
      <View style={styles.cardList}>
        {workPhases.map((p, i) => (
          <View key={i} style={[styles.cardRow, i > 0 && styles.cardRowDivider]}>
            <Text style={styles.cardRowIndex}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardRowLabel}>{p.label}</Text>
              {p.meta ? <Text style={styles.cardRowMeta}>{p.meta}</Text> : null}
            </View>
            {p.durationSecs > 0 ? <Text style={styles.cardRowDuration}>{formatDuration(p.durationSecs)}</Text> : null}
          </View>
        ))}
      </View>
      <Button
        title={`Start ${title.toLowerCase()} timer`}
        onPress={() => (needsCountdown ? setCounting(true) : onStart())}
        disabled={phases.length === 0}
        style={{ marginTop: Spacing.lg, alignSelf: "stretch" }}
      />
    </KeyboardAwareScroll>
  );
}

// Circuit and EMOM's workout cards list the distinct stations/movements
// once each, not one row per round — a 3-station, 5-round circuit is 3 rows
// plus a round count, not 15 rows. The live view still runs the fully
// exploded phase list underneath; this is purely the review card.
function CircuitWorkoutCard({ config, onStart }: { config: CircuitConfig; onStart: () => void }) {
  const styles = useStyles();
  const [counting, setCounting] = useState(false);
  if (counting) return <GetReadyCountdown onDone={onStart} />;

  const stations = config.stations.filter((s) => s.name.trim());
  const roundsLabel =
    config.capMode === "sets"
      ? `${config.totalSets || "1"} round${config.totalSets === "1" ? "" : "s"}`
      : `${config.timeCapMins || "20"} min time cap`;
  const restLabel = [
    Number(config.restBetweenStationsSecs) > 0 ? `${config.restBetweenStationsSecs}s between stations` : null,
    Number(config.restBetweenSetsSecs) > 0 ? `${config.restBetweenSetsSecs}s between rounds` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <KeyboardAwareScroll contentContainerStyle={styles.cardBody}>
      <Text style={styles.cardHint}>
        {roundsLabel}
        {restLabel ? ` · ${restLabel}` : ""}
      </Text>
      <View style={styles.cardList}>
        {stations.map((s, i) => (
          <View key={s.key} style={[styles.cardRow, i > 0 && styles.cardRowDivider]}>
            <Text style={styles.cardRowIndex}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardRowLabel}>{s.name}</Text>
              {s.repTarget.trim() ? <Text style={styles.cardRowMeta}>{s.repTarget.trim()} reps target</Text> : null}
            </View>
            <Text style={styles.cardRowDuration}>{formatDuration(Math.max(1, parseInt(s.seconds, 10) || 30))}</Text>
          </View>
        ))}
      </View>
      <Button
        title="Start circuit timer"
        onPress={() => setCounting(true)}
        disabled={stations.length === 0}
        style={{ marginTop: Spacing.lg, alignSelf: "stretch" }}
      />
    </KeyboardAwareScroll>
  );
}

function EmomWorkoutCard({ config, onStart }: { config: EmomConfig; onStart: () => void }) {
  const styles = useStyles();
  const [counting, setCounting] = useState(false);
  if (counting) return <GetReadyCountdown onDone={onStart} />;
  const interval = Math.max(5, parseInt(config.intervalSecs, 10) || 60);
  const totalSecs = Math.max(interval, (parseInt(config.totalMins, 10) || 10) * 60);
  const roundCount = Math.max(1, Math.round(totalSecs / interval));
  const movements = config.movements.filter((m) => m.name.trim());

  return (
    <KeyboardAwareScroll contentContainerStyle={styles.cardBody}>
      <Text style={styles.cardHint}>
        Every {interval}s for {config.totalMins || "10"} min — {roundCount} round{roundCount === 1 ? "" : "s"} through your movements.
      </Text>
      <View style={styles.cardList}>
        {movements.map((m, i) => (
          <View key={m.key} style={[styles.cardRow, i > 0 && styles.cardRowDivider]}>
            <Text style={styles.cardRowIndex}>{i + 1}</Text>
            <Text style={styles.cardRowLabel}>{m.name}</Text>
            {m.repsOrTime.trim() ? <Text style={styles.cardRowDuration}>{m.repsOrTime.trim()}</Text> : null}
          </View>
        ))}
      </View>
      <Button
        title="Start EMOM timer"
        onPress={() => setCounting(true)}
        disabled={movements.length === 0}
        style={{ marginTop: Spacing.lg, alignSelf: "stretch" }}
      />
    </KeyboardAwareScroll>
  );
}

function PhaseLiveView({ phases, timeCapSecs }: { phases: Phase[]; timeCapSecs?: number }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const clock = usePhaseClock(phases, timeCapSecs);
  const { phase, nextPhase, remaining, elapsedInPhase, totalElapsed, running, manual, index } = clock;
  const upcoming = phases.slice(index + 1, index + 4);

  if (!phase) {
    return (
      <View style={styles.body}>
        <Text style={styles.doneText}>Nothing to run — add stations or movements on Log Workout first.</Text>
      </View>
    );
  }

  return (
    <View style={styles.body}>
      <Text style={styles.phaseKind}>{phase.kind === "rest" ? "REST" : "WORK"}</Text>
      <Text style={styles.phaseLabel}>{phase.label}</Text>
      {phase.meta ? <Text style={styles.phaseMeta}>{phase.meta}</Text> : null}

      {phase.steps && phase.steps > 1 && phase.steps <= 40 && phase.step !== undefined ? (
        <View style={styles.stepDashes} accessibilityLabel={`${(phase.step ?? 0) + 1} of ${phase.steps}`}>
          {Array.from({ length: phase.steps }, (_, i) => (
            <View
              key={i}
              style={[
                styles.stepDash,
                { borderColor: i <= (phase.step ?? 0) ? Color.gold : Color.textMuted },
                i < (phase.step ?? 0) && { backgroundColor: Color.gold },
                i === phase.step && { backgroundColor: Color.gold + "55", borderWidth: 2.5 },
              ]}
            />
          ))}
        </View>
      ) : null}

      <CircularClock remaining={remaining} elapsed={elapsedInPhase} durationSecs={phase.durationSecs} kind={phase.kind} />

      <Text style={styles.totalElapsed}>Total {formatDuration(Math.floor(totalElapsed))}</Text>

      {nextPhase ? (
        <View style={styles.nextPreview}>
          <Text style={styles.nextPreviewLabel}>Up next</Text>
          {upcoming.map((p, i) =>
            p.kind === "rest" ? (
              <Text key={i} style={[styles.nextPreviewText, { opacity: 0.8 }]} numberOfLines={1}>
                {p.label}
              </Text>
            ) : (
              <Text key={i} style={upcoming.findIndex((q) => q.kind === "work") === i ? styles.nextPreviewBright : styles.nextPreviewText} numberOfLines={1}>
                {p.label}
              </Text>
            )
          )}
        </View>
      ) : null}

      <View style={styles.controlsRow}>
        {manual ? (
          <Button title="Done — next station" onPress={clock.skipNext} style={{ flex: 1 }} />
        ) : (
          <>
            <Pressable onPress={() => confirmRestart(clock.restart)} style={styles.secondaryControl}>
              <Ionicons name="refresh" size={20} color={Color.textSecondary} />
            </Pressable>
            <Pressable onPress={clock.togglePause} style={styles.primaryControl}>
              <Ionicons name={running ? "pause" : "play"} size={28} color={Color.goldForeground} />
            </Pressable>
            <Pressable onPress={clock.skipNext} style={styles.secondaryControl}>
              <Ionicons name="play-skip-forward" size={20} color={Color.textSecondary} />
            </Pressable>
          </>
        )}
      </View>

      <Button title="Finish & save" variant="secondary" onPress={clock.finish} style={{ marginTop: Spacing.lg, alignSelf: "stretch" }} />
    </View>
  );
}

function AmrapWorkoutCard({ config, onStart }: { config: AmrapConfig; onStart: () => void }) {
  const styles = useStyles();
  const [counting, setCounting] = useState(false);
  if (counting) return <GetReadyCountdown onDone={onStart} />;
  return (
    <KeyboardAwareScroll contentContainerStyle={styles.cardBody}>
      <Text style={styles.cardHint}>
        {config.subMode === "rounds"
          ? "Work through these movements for as many full rounds as possible before time's up."
          : "Work through these movements for as many reps as possible before time's up."}
      </Text>
      <View style={styles.cardList}>
        {config.movements.map((m, i) => (
          <View key={m.key} style={[styles.cardRow, i > 0 && styles.cardRowDivider]}>
            <Text style={styles.cardRowIndex}>{i + 1}</Text>
            <Text style={styles.cardRowLabel}>{m.name}</Text>
            {config.subMode === "rounds" && m.targetReps ? (
              <Text style={styles.cardRowDuration}>{m.targetReps} reps</Text>
            ) : null}
          </View>
        ))}
      </View>
      <Button
        title="Start AMRAP timer"
        onPress={() => setCounting(true)}
        disabled={config.movements.length === 0}
        style={{ marginTop: Spacing.lg, alignSelf: "stretch" }}
      />
    </KeyboardAwareScroll>
  );
}

// The overall session clock for the two "one running total, no phases"
// formats (AMRAP counts down from a cap, Chipper counts up with no cap) —
// pulled into one shared hook so there is exactly one implementation of
// "start/pause/resume/restart a totalStartedAtMs-based clock" in this file,
// not two that could quietly drift apart.
function useSimpleTotalClock() {
  const { draft, update } = useWorkoutDraft();
  const session = draft.formatSession;
  const [, forceTick] = useState(0);

  function setSession(patch: Partial<FormatSessionState>) {
    update({ formatSession: { ...draft.formatSession, ...patch } });
  }

  useEffect(() => {
    if (session.totalStartedAtMs === null) return;
    const id = setInterval(() => forceTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [session.totalStartedAtMs]);

  const running = session.totalStartedAtMs !== null;
  const totalElapsed = computeElapsed(session.totalStartedAtMs, session.totalElapsedAtPauseSecs);

  function togglePause() {
    tapFeedback();
    if (running) {
      setSession({ totalStartedAtMs: null, totalElapsedAtPauseSecs: totalElapsed });
    } else {
      setSession({ totalStartedAtMs: Date.now() });
    }
  }

  function restartClock() {
    setSession({ totalStartedAtMs: Date.now(), totalElapsedAtPauseSecs: 0 });
  }

  return { draft, update, session, running, totalElapsed, setSession, togglePause, restartClock };
}

function AmrapLiveView({ config }: { config: AmrapConfig }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { update, running, totalElapsed, setSession, togglePause, restartClock } = useSimpleTotalClock();
  const capSecs = Math.max(30, (parseInt(config.timeCapMins, 10) || 12) * 60);
  const finishedRef = useRef(false);
  const [counting, setCounting] = useState(false);

  const remaining = Math.max(0, capSecs - totalElapsed);

  function finish(summary: string) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setSession({ totalStartedAtMs: null, totalElapsedAtPauseSecs: Math.round(totalElapsed) });
    update({ formatResultNote: summary });
    successFeedback();
  }

  useEffect(() => {
    if (running && remaining <= 0) {
      const totalCompletedReps = config.movements.reduce((sum, m) => sum + m.completedReps, 0);
      const rounds =
        config.subMode === "rounds"
          ? Math.min(
              ...config.movements.map((m) => {
                const target = parseInt(m.targetReps, 10) || 0;
                return target > 0 ? Math.floor(m.completedReps / target) : 0;
              })
            )
          : 0;
      finish(
        config.subMode === "rounds"
          ? `${Number.isFinite(rounds) ? rounds : 0} round${rounds === 1 ? "" : "s"} completed in ${config.timeCapMins} min.`
          : `${totalCompletedReps} total reps completed in ${config.timeCapMins} min.`
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.ceil(remaining), running]);

  function adjustReps(key: string, delta: number) {
    tapFeedback();
    update({
      amrapConfig: {
        ...config,
        movements: config.movements.map((m) => (m.key === key ? { ...m, completedReps: Math.max(0, m.completedReps + delta) } : m)),
      },
    });
  }

  function restart() {
    finishedRef.current = false;
    restartClock();
    update({
      amrapConfig: { ...config, movements: config.movements.map((m) => ({ ...m, completedReps: 0 })) },
      formatResultNote: "",
    });
  }

  // Landed here with the clock stopped at zero: nothing has started yet, so offer Start (with the 3-second count-in) rather than a bare clock.
  if (!running && totalElapsed < 1) {
    if (counting) return <GetReadyCountdown onDone={() => togglePause()} />;
    return (
      <View style={styles.body}>
        <Text style={styles.phaseKind}>AMRAP</Text>
        <Text style={styles.clock}>{formatDuration(capSecs)}</Text>
        <Button title="Start" onPress={() => setCounting(true)} style={{ marginTop: Spacing.xl, alignSelf: "stretch" }} />
      </View>
    );
  }

  return (
    <KeyboardAwareScroll contentContainerStyle={styles.body}>
      <Text style={styles.phaseKind}>AMRAP</Text>
      <Text style={styles.clock}>{formatDuration(Math.ceil(remaining))}</Text>

      <View style={styles.amrapMovements}>
        {config.movements.map((m) => (
          <View key={m.key} style={styles.amrapMovementRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.amrapMovementText}>{m.name}</Text>
              {config.subMode === "rounds" && m.targetReps ? (
                <Text style={styles.amrapMovementSub}>target {m.targetReps} / round</Text>
              ) : null}
            </View>
            <Pressable onPress={() => adjustReps(m.key, -1)} style={styles.stepperButtonSmall}>
              <Ionicons name="remove" size={16} color={Color.textPrimary} />
            </Pressable>
            <Text style={styles.amrapRepsValue}>{m.completedReps}</Text>
            <Pressable onPress={() => adjustReps(m.key, 1)} style={styles.stepperButtonSmall}>
              <Ionicons name="add" size={16} color={Color.textPrimary} />
            </Pressable>
          </View>
        ))}
      </View>

      <View style={styles.controlsRow}>
        <Pressable onPress={() => confirmRestart(restart)} style={styles.secondaryControl}>
          <Ionicons name="refresh" size={20} color={Color.textSecondary} />
        </Pressable>
        <Pressable onPress={togglePause} style={styles.primaryControl}>
          <Ionicons name={running ? "pause" : "play"} size={28} color={Color.goldForeground} />
        </Pressable>
      </View>

      <Button
        title="Finish & save"
        onPress={() => {
          const totalCompletedReps = config.movements.reduce((sum, m) => sum + m.completedReps, 0);
          finish(`${totalCompletedReps} total reps completed in ${formatDuration(Math.floor(totalElapsed))}.`);
        }}
        style={{ marginTop: Spacing.lg, alignSelf: "stretch" }}
      />
    </KeyboardAwareScroll>
  );
}

function ChipperWorkoutCard({ config, onStart }: { config: ChipperConfig; onStart: () => void }) {
  const styles = useStyles();
  const [counting, setCounting] = useState(false);
  if (counting) return <GetReadyCountdown onDone={onStart} />;
  return (
    <KeyboardAwareScroll contentContainerStyle={styles.cardBody}>
      <Text style={styles.cardHint}>
        Review your movements before you start — work through them in order, logging reps or time as you go.
      </Text>
      <View style={styles.cardList}>
        {config.movements.map((m, i) => {
          const target = m.mode === "reps" ? parseInt(m.targetReps, 10) || 0 : parseDuration(m.targetSeconds) ?? 0;
          return (
            <View key={m.key} style={[styles.cardRow, i > 0 && styles.cardRowDivider]}>
              <Text style={styles.cardRowIndex}>{i + 1}</Text>
              <Text style={styles.cardRowLabel}>{m.name}</Text>
              {target > 0 ? (
                <Text style={styles.cardRowDuration}>{m.mode === "reps" ? `${target} reps` : formatDuration(target)}</Text>
              ) : null}
            </View>
          );
        })}
      </View>
      <Button
        title="Start chipper"
        onPress={() => setCounting(true)}
        disabled={config.movements.length === 0}
        style={{ marginTop: Spacing.lg, alignSelf: "stretch" }}
      />
    </KeyboardAwareScroll>
  );
}

// A single movement on the live chipper card — its own play/pause timer (for
// time-mode movements) plus a manual "+ Add" entry, each logging a
// timestamped ChipperLogEntry so pacing within the chipper isn't lost, only
// the running total.
function ChipperMovementLive({ movement, onChange }: { movement: ChipperMovement; onChange: (patch: Partial<ChipperMovement>) => void }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const [addValue, setAddValue] = useState("");
  const [wheelOpen, setWheelOpen] = useState(false);
  const [wheelSecs, setWheelSecs] = useState(60);
  const [prepCountdown, setPrepCountdown] = useState<number | null>(null);
  const [, forceLiveTick] = useState(0);

  useEffect(() => {
    if (!movement.timerStartedAtMs) return;
    const id = setInterval(() => forceLiveTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [movement.timerStartedAtMs]);

  // Decrement (and, on the last tick, hand off to the real timer) inside the
  // setTimeout callback rather than the effect body itself — deferred, so it
  // doesn't trip the "no synchronous setState in an effect" rule.
  useEffect(() => {
    if (prepCountdown === null) return;
    const id = setTimeout(() => {
      if (prepCountdown <= 1) {
        setPrepCountdown(null);
        onChange({ timerStartedAtMs: Date.now() });
      } else {
        setPrepCountdown((c) => (c === null ? null : c - 1));
      }
    }, 1000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prepCountdown]);

  const targetSecs = parseDuration(movement.targetSeconds) ?? 0;
  const target = movement.mode === "reps" ? parseInt(movement.targetReps, 10) || 0 : targetSecs;
  const liveRunningSecs = movement.timerStartedAtMs ? Math.floor(computeElapsed(movement.timerStartedAtMs, 0)) : 0;
  const done = movement.mode === "reps" ? movement.doneReps : movement.doneSeconds + liveRunningSecs;
  const remaining = Math.max(0, target - done);
  const isComplete = target > 0 && done >= target;

  function addProgress() {
    const v = parseInt(addValue, 10);
    if (!Number.isFinite(v) || v <= 0) return;
    tapFeedback();
    const entry = { atMs: Date.now(), amount: v };
    if (movement.mode === "reps") onChange({ doneReps: movement.doneReps + v, log: [...movement.log, entry] });
    else onChange({ doneSeconds: movement.doneSeconds + v, log: [...movement.log, entry] });
    setAddValue("");
  }

  // Time done on a timed movement, picked on the wheel.
  function addSeconds(secs: number) {
    if (secs <= 0) return;
    tapFeedback();
    onChange({ doneSeconds: movement.doneSeconds + secs, log: [...movement.log, { atMs: Date.now(), amount: secs }] });
  }

  function togglePlay() {
    tapFeedback();
    if (movement.timerStartedAtMs) {
      // Pause — fold the elapsed running segment into the banked total,
      // timestamped at the moment it was folded in (not when it started).
      onChange({
        doneSeconds: movement.doneSeconds + liveRunningSecs,
        timerStartedAtMs: null,
        log: liveRunningSecs > 0 ? [...movement.log, { atMs: Date.now(), amount: liveRunningSecs }] : movement.log,
      });
    } else if (prepCountdown !== null) {
      setPrepCountdown(null);
    } else {
      setPrepCountdown(2);
    }
  }

  return (
    <View style={[styles.chipperMovement, isComplete && styles.chipperMovementComplete]}>
      <Text style={styles.chipperMovementName}>{movement.name}</Text>

      {target > 0 ? (
        <View style={styles.chipperProgressRow}>
          <Text style={styles.chipperProgressText}>
            {movement.mode === "reps" ? (
              <>
                <Text style={{ color: Color.gold, fontWeight: "700" }}>{done}</Text> / {target} reps
              </>
            ) : (
              <>
                <Text style={{ color: Color.gold, fontWeight: "700" }}>{formatDuration(done)}</Text> / {formatDuration(target)}
              </>
            )}
          </Text>
          <Text style={[styles.chipperRemainingText, isComplete && styles.chipperRemainingDone]}>
            {isComplete ? "Complete" : movement.mode === "reps" ? `${remaining} left` : `${formatDuration(remaining)} left`}
          </Text>
        </View>
      ) : null}

      <View style={styles.chipperInputRow}>
        {movement.mode === "reps" ? (
          <>
            <TextInput
              value={addValue}
              onChangeText={setAddValue}
              keyboardType="number-pad"
              placeholder="Reps just done"
              placeholderTextColor={Color.textFaint}
              style={[styles.chipperInput, { flex: 1 }]}
              onSubmitEditing={addProgress}
              returnKeyType="done"
            />
            <Pressable onPress={addProgress} style={styles.chipperAddButton}>
              <Text style={styles.chipperAddButtonText}>+ Add</Text>
            </Pressable>
          </>
        ) : (
          <Pressable onPress={() => setWheelOpen(true)} accessibilityRole="button" accessibilityLabel="Set the time done" style={[styles.chipperInput, { flex: 1, justifyContent: "center" }]}>
            <Text style={{ fontSize: 14, color: Color.textPrimary }}>Add time done</Text>
          </Pressable>
        )}
        {movement.mode === "time" ? (
          <Pressable onPress={togglePlay} style={styles.chipperPlayButton}>
            <Ionicons
              name={movement.timerStartedAtMs ? "pause" : prepCountdown !== null ? "close" : "play"}
              size={18}
              color={Color.goldForeground}
            />
          </Pressable>
        ) : null}
      </View>
      {prepCountdown !== null ? <Text style={styles.chipperPrepText}>Get ready… {prepCountdown}</Text> : null}

      <Modal visible={wheelOpen} transparent animationType="fade" onRequestClose={() => setWheelOpen(false)}>
        <Pressable style={styles.wheelBackdrop} onPress={() => setWheelOpen(false)}>
          <BlurBackdrop />
          <View style={styles.wheelCard} onStartShouldSetResponder={() => true}>
            <Text style={styles.wheelTitle}>{movement.name || "Time done"}</Text>
            <TimeWheelPicker totalSecs={wheelSecs} onChange={setWheelSecs} />
            <Button
              title="Add this time"
              onPress={() => {
                addSeconds(wheelSecs);
                setWheelOpen(false);
              }}
              style={{ marginTop: Spacing.lg }}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function ChipperLiveView({ config }: { config: ChipperConfig }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { update, running, totalElapsed, setSession, togglePause, restartClock } = useSimpleTotalClock();
  const finishedRef = useRef(false);
  const [counting, setCounting] = useState(false);

  function updateMovement(key: string, patch: Partial<ChipperMovement>) {
    update({
      chipperConfig: {
        movements: config.movements.map((m) => (m.key === key ? { ...m, ...patch } : m)),
      },
    });
  }

  function finish() {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setSession({ totalStartedAtMs: null, totalElapsedAtPauseSecs: Math.round(totalElapsed) });
    const completeCount = config.movements.filter((m) => {
      const target = m.mode === "reps" ? parseInt(m.targetReps, 10) || 0 : parseDuration(m.targetSeconds) ?? 0;
      const done = m.mode === "reps" ? m.doneReps : m.doneSeconds;
      return target > 0 && done >= target;
    }).length;
    update({
      formatResultNote: `${completeCount}/${config.movements.length} movements complete in ${formatDuration(Math.floor(totalElapsed))}.`,
    });
    successFeedback();
  }

  function restart() {
    finishedRef.current = false;
    restartClock();
    update({
      chipperConfig: {
        movements: config.movements.map((m) => ({ ...m, doneReps: 0, doneSeconds: 0, timerStartedAtMs: null, log: [] })),
      },
      formatResultNote: "",
    });
  }

  if (!running && totalElapsed < 1) {
    if (counting) return <GetReadyCountdown onDone={() => togglePause()} />;
    return (
      <View style={styles.body}>
        <Text style={styles.phaseKind}>Chipper</Text>
        <Text style={styles.clock}>{formatDuration(0)}</Text>
        <Button title="Start" onPress={() => setCounting(true)} style={{ marginTop: Spacing.xl, alignSelf: "stretch" }} />
      </View>
    );
  }

  return (
    <KeyboardAwareScroll contentContainerStyle={styles.body}>
      <Text style={styles.phaseKind}>Chipper</Text>
      <Text style={styles.clock}>{formatDuration(Math.floor(totalElapsed))}</Text>

      <View style={styles.chipperMovements}>
        {(() => {
          const isDone = (m: ChipperMovement) => {
            const target = m.mode === "reps" ? parseInt(m.targetReps, 10) || 0 : parseDuration(m.targetSeconds) ?? 0;
            const done = m.mode === "reps" ? m.doneReps : m.doneSeconds;
            return target > 0 && done >= target;
          };
          const nowKey = config.movements.find((m) => !isDone(m))?.key;
          return config.movements.map((m, i) => (
            <View key={m.key} style={[m.key === nowKey && styles.chipperNow, isDone(m) && { opacity: 0.55 }]}>
              <View style={styles.chipperTag}>
                <Text style={styles.chipperTagNumber}>{i + 1}</Text>
                <Text style={styles.chipperTagText}>{isDone(m) ? "Done" : m.key === nowKey ? "NOW" : "Up next"}</Text>
                {isDone(m) ? <Ionicons name="checkmark-circle" size={16} color={Color.success} /> : null}
              </View>
              <ChipperMovementLive movement={m} onChange={(patch) => updateMovement(m.key, patch)} />
            </View>
          ));
        })()}
      </View>

      <View style={styles.controlsRow}>
        <Pressable onPress={() => confirmRestart(restart)} style={styles.secondaryControl}>
          <Ionicons name="refresh" size={20} color={Color.textSecondary} />
        </Pressable>
        <Pressable onPress={togglePause} style={styles.primaryControl}>
          <Ionicons name={running ? "pause" : "play"} size={28} color={Color.goldForeground} />
        </Pressable>
      </View>

      <Button title="Finish & save" onPress={finish} style={{ marginTop: Spacing.lg, alignSelf: "stretch" }} />
    </KeyboardAwareScroll>
  );
}

export default function FormatTimerScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { draft, update } = useWorkoutDraft();

  function handleStart() {
    update({ formatSession: { ...draft.formatSession, started: true, phaseStartedAtMs: Date.now(), totalStartedAtMs: Date.now(), phaseIndex: 0, phaseElapsedAtPauseSecs: 0, totalElapsedAtPauseSecs: 0 } });
  }

  // A live session in progress is real progress to lose — confirm before
  // the back button throws it away. Still on the review card (not started
  // yet)? Nothing to lose, so leave immediately.
  function handleBack() {
    if (!draft.formatSession.started) {
      router.back();
      return;
    }
    Alert.alert("Leave this workout?", "Your progress won't be saved unless you finish it first.", [
      { text: "Cancel", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: () => router.back() },
    ]);
  }

  let title = "Format Timer";
  let body: React.ReactNode;

  if (draft.format === "chipper") {
    title = "Chipper";
    body = draft.formatSession.started ? (
      <ChipperLiveView config={draft.chipperConfig} />
    ) : (
      <ChipperWorkoutCard config={draft.chipperConfig} onStart={handleStart} />
    );
  } else if (draft.format === "amrap") {
    title = "AMRAP";
    body = draft.formatSession.started ? (
      <AmrapLiveView config={draft.amrapConfig} />
    ) : (
      <AmrapWorkoutCard config={draft.amrapConfig} onStart={handleStart} />
    );
  } else if (draft.format === "tabata") {
    title = "Tabata";
    const phases = buildTabataPhases(draft.tabataConfig);
    body = draft.formatSession.started ? (
      <PhaseLiveView phases={phases} />
    ) : (
      <PhaseWorkoutCard title="Tabata" phases={phases} onStart={handleStart} needsCountdown />
    );
  } else if (draft.format === "emom") {
    title = "EMOM";
    const phases = buildEmomPhases(draft.emomConfig);
    body = draft.formatSession.started ? (
      <PhaseLiveView phases={phases} />
    ) : (
      <EmomWorkoutCard config={draft.emomConfig} onStart={handleStart} />
    );
  } else if (draft.format === "circuit") {
    title = "Circuit";
    const phases = buildCircuitPhases(draft.circuitConfig);
    const capSecs =
      draft.circuitConfig.capMode === "time"
        ? Math.max(30, (parseInt(draft.circuitConfig.timeCapMins, 10) || 20) * 60)
        : undefined;
    body = draft.formatSession.started ? (
      <PhaseLiveView phases={phases} timeCapSecs={capSecs} />
    ) : (
      <CircuitWorkoutCard config={draft.circuitConfig} onStart={handleStart} />
    );
  } else {
    body = (
      <View style={styles.body}>
        <Text style={styles.doneText}>Pick a workout format on Log Workout first.</Text>
      </View>
    );
  }

  // The member's own workout title takes priority — the format name still
  // shows underneath as a subtitle so context isn't lost, and is the only
  // thing shown when no title has been typed yet.
  const headerTitle = draft.title.trim() || title;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={handleBack} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
        </Pressable>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {headerTitle}
          </Text>
          {headerTitle !== title ? <Text style={styles.headerSubtitle}>{title}</Text> : null}
        </View>
        <View style={{ width: 36 }} />
      </View>
      {body}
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
    headerTitleWrap: { flex: 1, alignItems: "center", paddingHorizontal: Spacing.sm },
    headerTitle: { fontSize: 20, fontWeight: "600", color: Color.textPrimary, flexShrink: 1, textAlign: "center" },
    headerSubtitle: { fontSize: 14, fontWeight: "600", color: Color.textFaint, marginTop: 1 },
    body: { flexGrow: 1, alignItems: "center", paddingTop: Spacing.xl, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl },
    doneText: { fontSize: 14, color: Color.textMuted, textAlign: "center", marginTop: Spacing.xl },
    getReadyText: { fontSize: 16, fontWeight: "600", color: Color.textMuted, marginTop: Spacing.xxl },
    countdownNumber: { ...figure(110, "700"), ...iosTallLine(110), color: Color.gold, marginTop: Spacing.lg },
    cardBody: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl },
    cardHint: { fontSize: 13, color: Color.textMuted, marginTop: Spacing.sm, lineHeight: 18 },
    cardList: {
      marginTop: Spacing.md,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      overflow: "hidden",
    },
    cardRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, padding: Spacing.md },
    cardRowDivider: { borderTopWidth: 1, borderTopColor: Color.borderSubtle },
    cardRowIndex: { fontSize: 14, fontWeight: "700", color: Color.gold, width: 18 },
    cardRowLabel: { fontSize: 14, fontWeight: "600", color: Color.textPrimary, flex: 1 },
    cardRowMeta: { fontSize: 13, color: Color.textFaint, marginTop: 2 },
    cardRowDuration: { fontSize: 14, color: Color.textMuted, fontVariant: ["tabular-nums"] },
    phaseKind: { fontSize: 14, fontWeight: "700", letterSpacing: 1, color: Color.gold },
    phaseLabel: { ...headline(30), color: Color.textPrimary, textAlign: "center", marginTop: Spacing.xs },
    phaseMeta: { fontSize: 14, color: Color.textMuted, marginTop: 4 },
    clock: { ...figure(64, "700"), ...iosTallLine(64), color: Color.gold, marginTop: Spacing.lg },
    ringWrap: {
      width: 240,
      height: 240,
      borderRadius: 120,
      overflow: "hidden",
      justifyContent: "flex-end",
      borderWidth: 2,
      borderColor: Color.borderDefault,
      marginTop: Spacing.lg,
    },
    ringTrack: { ...StyleSheet.absoluteFill, backgroundColor: Color.surface1 },
    ringFill: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: Color.goldWeak },
    ringFillRest: { backgroundColor: Color.surface3 },
    ringCenter: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
    totalElapsed: { fontSize: 14, color: Color.textFaint, marginTop: Spacing.md },
    nextPreview: { alignItems: "center", marginTop: Spacing.lg },
    nextPreviewBright: { fontSize: 18, fontWeight: "800", color: Color.textPrimary, marginTop: 2 },
    nextPreviewLabel: { fontSize: 12, fontWeight: "700", letterSpacing: 0.6, color: Color.textFaint },
    nextPreviewText: { fontSize: 14, fontWeight: "600", color: Color.textSecondary, marginTop: 2 },
    controlsRow: { flexDirection: "row", alignItems: "center", gap: Spacing.xl, marginTop: Spacing.xl },
    secondaryControl: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: "center",
      justifyContent: "center", backgroundColor: Color.surface2 },
    primaryControl: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", backgroundColor: Color.gold },
    amrapMovements: {
      width: "100%",
      marginTop: Spacing.lg,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    amrapMovementRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
    amrapMovementText: { fontSize: 13, fontWeight: "600", color: Color.textSecondary },
    amrapMovementSub: { fontSize: 12, color: Color.textFaint, marginTop: 1 },
    amrapRepsValue: { fontSize: 16, fontWeight: "700", color: Color.gold, fontVariant: ["tabular-nums"], minWidth: 28, textAlign: "center" },
    stepperButtonSmall: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center", backgroundColor: Color.surface2 },
    roundStepper: { flexDirection: "row", alignItems: "center", gap: Spacing.xl, marginTop: Spacing.xl },
    stepperButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center", backgroundColor: Color.surface2 },
    roundsValue: { ...figure(38), ...iosTallLine(38), color: Color.textPrimary },
    roundsLabel: { fontSize: 13, color: Color.textMuted },
    stepDashes: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6, marginBottom: Spacing.md },
    stepDash: { width: 24, height: 11, borderRadius: 6, borderWidth: 1.5, backgroundColor: "transparent" },
    chipperNow: { borderWidth: 2, borderColor: Color.gold, borderRadius: Radius.lg, padding: 2 },
    chipperTag: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4, paddingVertical: 4 },
    chipperTagNumber: { minWidth: 22, textAlign: "center", fontSize: 12, fontWeight: "800", color: Color.goldForeground, backgroundColor: Color.gold, borderRadius: 11, overflow: "hidden", paddingVertical: 2 },
    chipperTagText: { fontSize: 12, fontWeight: "800", letterSpacing: 0.8, color: Color.textMuted },
    chipperMovements: { width: "100%", marginTop: Spacing.lg, gap: Spacing.sm },
    chipperMovement: {
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      padding: Spacing.sm,
    },
    chipperMovementComplete: { borderColor: Color.gold },
    chipperMovementName: { fontSize: 14, fontWeight: "700", color: Color.textPrimary },
    chipperProgressRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: Spacing.sm },
    chipperProgressText: { fontSize: 13, color: Color.textSecondary },
    chipperRemainingText: { fontSize: 14, fontWeight: "600", color: Color.textMuted },
    chipperRemainingDone: { color: Color.gold },
    chipperInputRow: { flexDirection: "row", gap: Spacing.xs, marginTop: Spacing.sm, alignItems: "center" },
    chipperInput: {
      fontSize: 13,
      color: Color.textPrimary,
      borderWidth: 1,
      borderColor: "transparent",
      borderRadius: Radius.sm,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 8,
      backgroundColor: Color.surface2,
    },
    wheelBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.72)", alignItems: "center", justifyContent: "center", padding: Spacing.lg },
    wheelCard: { width: "100%", maxWidth: 420, backgroundColor: Color.surface1, borderRadius: 24, padding: Spacing.lg },
    wheelTitle: { fontSize: 18, fontWeight: "700", color: Color.textPrimary, textAlign: "center", marginBottom: Spacing.md },
    chipperAddButton: { borderRadius: Radius.pill, borderWidth: 1, borderColor: Color.gold, paddingHorizontal: Spacing.sm, paddingVertical: 9 },
    chipperAddButtonText: { fontSize: 14, fontWeight: "700", color: Color.gold },
    chipperPlayButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: Color.gold,
      alignItems: "center",
      justifyContent: "center",
    },
    chipperPrepText: { fontSize: 14, fontWeight: "700", color: Color.gold, marginTop: Spacing.xs },
  })
);
