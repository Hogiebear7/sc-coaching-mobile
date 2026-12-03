import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, AppState, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SectionTitle } from "@/components/app/primitives";
import { classBorder, ClassExtras, ClassTint } from "@/components/ClassExtras";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { TextField } from "@/components/ui/TextField";
import { AppRadius, AppSpace, appTitle, Spacing } from "@/constants/theme";
import { ApiError } from "@/lib/auth-context";
import { selectionFeedback } from "@/lib/haptics";
import {
  cancellationRule,
  euro,
  useBookTreatment,
  useCancelAppointment,
  useConfirmDetails,
  useTreatments,
  type Appointment,
  type Treatment,
  type TreatmentsData,
} from "@/lib/queries/treatments";
import { makeStyles, useAppTheme } from "@/lib/theme";

const dayLabel = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short" });
const problem = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Try again.");

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={() => {
        selectionFeedback();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function AppointmentCard({ item }: { item: Appointment }) {
  const styles = useStyles();
  const cancel = useCancelAppointment();
  const [error, setError] = useState<string | null>(null);

  function ask() {
    const money = !item.paid
      ? ""
      : item.refundIfCancelled
        ? ` ${euro(item.priceCents)} will be refunded.`
        : ` It is too close to the time: your ${euro(item.priceCents)} will not be refunded.`;
    Alert.alert("Cancel this appointment?", `${item.name}, ${item.label}.${money}`, [
      { text: "Keep it", style: "cancel" },
      {
        text: "Cancel appointment",
        style: "destructive",
        onPress: () => {
          setError(null);
          cancel.mutate(item.id, { onError: (e) => setError(problem(e)) });
        },
      },
    ]);
  }

  return (
    <Card style={styles.card}>
      <Text style={styles.name}>
        {item.name} with {item.providerName}
      </Text>
      <Text style={styles.meta}>
        {item.label} · {item.durationMins} min · {euro(item.priceCents)}
      </Text>
      {item.status === "booked" ? <ClassExtras location={item.location} /> : null}
      {item.status === "held" ? <Text style={styles.waiting}>Waiting for payment to be confirmed. To try again, pick the time below.</Text> : null}
      {item.status === "cancelled" ? (
        <Text style={styles.meta}>Cancelled{item.refund === "refunded" ? " · refunded" : item.refund === "due" ? " · refund on the way" : " · not refunded"}</Text>
      ) : null}
      {item.upcoming && item.status === "booked" ? (
        <Button title="Cancel appointment" variant="secondary" loading={cancel.isPending} onPress={ask} style={styles.action} />
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Card>
  );
}

function TreatmentCard({ item }: { item: Treatment }) {
  const styles = useStyles();
  const book = useBookTreatment();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const day = item.days.find((d) => d.date === date);
  const chosen = day?.times.includes(time) ? time : "";
  const limit = item.priceCents === 0 && item.freeLimit ? ` · up to ${item.freeLimit.count} a ${item.freeLimit.period}` : "";

  async function submit() {
    setNotice(null);
    try {
      const res = await book.mutateAsync({ treatmentId: item.id, date, startTime: chosen, priceCents: item.priceCents });
      setTime("");
      const url = res.data?.checkoutUrl;
      if (url) {
        setNotice({ ok: true, message: "Finish paying on the page that opens. Your appointment shows here once the payment is confirmed." });
        await WebBrowser.openBrowserAsync(url);
        return;
      }
      setOpen(false);
      setNotice({ ok: res.success, message: res.message });
    } catch (e) {
      setNotice({ ok: false, message: problem(e) });
    }
  }

  return (
    <Card style={[styles.card, classBorder(item.colour)]}>
      <ClassTint colour={item.colour} />
      <View style={styles.headRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{item.name}</Text>
          <Text style={styles.meta}>
            {item.providerName} · {item.durationMins} min{limit}
          </Text>
        </View>
        <Text style={styles.price}>{euro(item.priceCents)}</Text>
      </View>
      <ClassExtras description={item.description} location={item.location} isOnline={item.isOnline} />

      {!open ? (
        <Button
          title={item.days.length === 0 ? "No free times" : "Choose a time"}
          variant="secondary"
          disabled={item.days.length === 0}
          onPress={() => setOpen(true)}
          style={styles.action}
        />
      ) : (
        <View style={styles.action}>
          <Text style={styles.label}>Day</Text>
          <View style={styles.choices}>
            {item.days.map((d) => (
              <Choice
                key={d.date}
                label={dayLabel(d.date)}
                selected={date === d.date}
                onPress={() => {
                  setDate(d.date);
                  setTime("");
                }}
              />
            ))}
          </View>
          {day ? (
            <>
              <Text style={styles.label}>Time</Text>
              <View style={styles.choices}>
                {day.times.map((t) => (
                  <Choice key={t} label={t} selected={chosen === t} onPress={() => setTime(t)} />
                ))}
              </View>
            </>
          ) : null}
          <Button
            title={item.priceCents === 0 ? "Book" : `Pay ${euro(item.priceCents)} and book`}
            loading={book.isPending}
            disabled={!chosen}
            onPress={() => void submit()}
          />
        </View>
      )}
      {notice ? <Text style={notice.ok ? styles.success : styles.error}>{notice.message}</Text> : null}
    </Card>
  );
}

function DetailsForm({ gymName, form }: { gymName: string; form: NonNullable<TreatmentsData["detailsForm"]> }) {
  const styles = useStyles();
  const { colors } = useAppTheme();
  const confirm = useConfirmDetails();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function save() {
    setError(null);
    confirm.mutate({ answers, agreed }, { onError: (e) => setError(problem(e)) });
  }

  return (
    <Card style={styles.card}>
      <Text style={styles.name}>Your details</Text>
      <Text style={styles.meta}>{gymName} needs these before you can book. Check them carefully: you can&apos;t change them afterwards.</Text>
      <View style={styles.action}>
        {form.questions.map((q) =>
          q.type === "choice" ? (
            <View key={q.id}>
              <Text style={styles.label}>{q.label}</Text>
              <View style={styles.choices}>
                {q.options.map((o) => (
                  <Choice key={o} label={o} selected={answers[q.id] === o} onPress={() => setAnswers((a) => ({ ...a, [q.id]: o }))} />
                ))}
              </View>
            </View>
          ) : (
            <TextField key={q.id} label={q.label} value={answers[q.id] ?? ""} maxLength={80} onChangeText={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
          )
        )}
        <Pressable onPress={() => setAgreed((v) => !v)} style={styles.tickRow} accessibilityRole="checkbox" accessibilityState={{ checked: agreed }}>
          <Ionicons name={agreed ? "checkbox" : "square-outline"} size={24} color={agreed ? colors.text : colors.textMuted} />
          <Text style={styles.tickText}>{form.warning}</Text>
        </Pressable>
        <Button title="Confirm my details" loading={confirm.isPending} disabled={!agreed} onPress={save} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    </Card>
  );
}

export default function TreatmentsScreen() {
  const styles = useStyles();
  const { colors } = useAppTheme();
  const router = useRouter();
  const { data, isLoading, isError, refetch, isRefetching } = useTreatments();

  // Coming back from the payment page (or from anywhere else): look again.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refetch();
    });
    return () => sub.remove();
  }, [refetch]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Text style={appTitle(30, colors.text)}>Treatments</Text>
      </View>

      <KeyboardAwareScroll
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => refetch()} tintColor={colors.text} />}
      >
        {isLoading ? (
          <ActivityIndicator color={colors.text} size="large" style={styles.spinner} />
        ) : isError ? (
          <Card style={styles.card}>
            <Text style={styles.meta}>Couldn&apos;t load treatments.</Text>
            <Button title="Retry" variant="secondary" onPress={() => refetch()} style={styles.action} />
          </Card>
        ) : !data ? (
          <Card style={styles.card}>
            <Text style={styles.meta}>There is nothing to book at the moment.</Text>
          </Card>
        ) : (
          <>
            {data.appointments.length > 0 ? (
              <View style={styles.section}>
                <SectionTitle title="Your appointments" />
                {data.appointments.map((a) => (
                  <AppointmentCard key={a.id} item={a} />
                ))}
              </View>
            ) : null}

            {data.detailsForm ? <DetailsForm gymName={data.gymName} form={data.detailsForm} /> : null}

            {data.hasDetails ? (
              <View style={styles.section}>
                <SectionTitle title="Book" />
                {data.treatments.length === 0 ? <Text style={styles.meta}>There is nothing to book at the moment.</Text> : null}
                {data.treatments.map((t) => (
                  <TreatmentCard key={t.id} item={t} />
                ))}
                <Text style={styles.rule}>{cancellationRule(data.noticeHours)}</Text>
                {data.policyNote ? <Text style={styles.rule}>{data.policyNote}</Text> : null}
              </View>
            ) : null}
          </>
        )}
      </KeyboardAwareScroll>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c, _dc, Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: AppSpace.gutter, paddingTop: 8, paddingBottom: 12 },
    back: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -10 },
    scroll: { paddingHorizontal: AppSpace.gutter, paddingBottom: 40 },
    spinner: { marginTop: 40 },
    section: { marginBottom: AppSpace.section },
    card: { padding: 16, marginBottom: 10 },
    headRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
    name: { fontSize: 17, fontWeight: "600", color: c.text },
    price: { fontSize: 17, fontWeight: "600", color: c.text },
    meta: { fontSize: 14, lineHeight: 20, color: c.textMuted, marginTop: 3 },
    waiting: { fontSize: 14, lineHeight: 20, color: Color.warning, marginTop: 6 },
    action: { marginTop: 14 },
    label: { fontSize: 14, fontWeight: "600", color: c.textSecondary, marginBottom: 8 },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: Spacing.md },
    choice: { minHeight: 44, minWidth: 64, paddingHorizontal: 14, borderRadius: AppRadius.control, alignItems: "center", justifyContent: "center", backgroundColor: c.control },
    choiceSelected: { backgroundColor: c.primary },
    choiceText: { fontSize: 15, fontWeight: "600", color: c.text, fontVariant: ["tabular-nums"] },
    choiceTextSelected: { color: c.onPrimary },
    tickRow: { flexDirection: "row", gap: Spacing.sm, alignItems: "flex-start", minHeight: 44, marginBottom: Spacing.md },
    tickText: { flex: 1, fontSize: 14, lineHeight: 20, color: c.textSecondary },
    rule: { fontSize: 14, lineHeight: 20, color: c.textMuted, marginTop: 6 },
    success: { fontSize: 14, lineHeight: 20, color: Color.success, marginTop: 10 },
    error: { fontSize: 14, lineHeight: 20, color: c.danger, marginTop: 10 },
  })
);
