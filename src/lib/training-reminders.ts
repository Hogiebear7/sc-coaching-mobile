import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import type { WeeklyTrainingSession } from "@/lib/queries/weekly-training";
import { dateThisWeek, reminderTime } from "@/lib/training-week";

// Reminders an hour before planned sessions, scheduled on this phone. Rebuilt whenever the weekly plan loads or is saved.
const PREFIX = "training-reminder-";
// iOS allows 64 scheduled notifications per app; goals and check-ins use up to 47.
const CAP = 14;

export async function cancelTrainingReminders(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(scheduled.filter((n) => n.identifier.startsWith(PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  } catch {
    // Best-effort.
  }
}

/** Never throws and never asks for permission: the screen asks when the member switches a reminder on. */
export async function syncTrainingReminders(sessions: WeeklyTrainingSession[]): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await cancelTrainingReminders();
    if ((await Notifications.getPermissionsAsync()).status !== "granted") return;
    const wanted = sessions.filter((s) => s.remind && s.startTime).slice(0, CAP);
    for (let i = 0; i < wanted.length; i++) {
      const s = wanted[i];
      const at = reminderTime(s.dayOfWeek, s.startTime!);
      const content = { title: `${s.label} at ${s.startTime}`, body: "Starts in an hour.", data: { linkHref: "/weekly-training" } };
      if (s.recurring) {
        // expo counts weekdays 1 (Sunday) to 7.
        await Notifications.scheduleNotificationAsync({
          identifier: `${PREFIX}${i}`,
          content,
          trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: at.day + 1, hour: at.hour, minute: at.minute },
        });
      } else {
        const date = new Date(`${dateThisWeek(s.dayOfWeek, new Date())}T${s.startTime}:00`);
        date.setHours(date.getHours() - 1);
        if (date.getTime() > Date.now()) {
          await Notifications.scheduleNotificationAsync({ identifier: `${PREFIX}${i}`, content, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date } });
        }
      }
    }
  } catch {
    // A reminder is never a reason for anything else to fail.
  }
}
