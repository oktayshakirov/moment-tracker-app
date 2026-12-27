import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

/** Native part: modules/exact-alarms. Android only. */
type ExactAlarmsModule = {
  canSchedule: () => boolean;
  openSettings: () => void;
};

const exactAlarms =
  Platform.OS === "android"
    ? requireOptionalNativeModule<ExactAlarmsModule>("ExactAlarms")
    : null;

/** False when Android may deliver a reminder up to an hour late. */
export function remindersArriveOnTime(): boolean {
  try {
    return exactAlarms?.canSchedule() ?? true;
  } catch {
    return true;
  }
}

/** Opens Android's page "Alarms & reminders" for this app. */
export function openExactAlarmSettings(): void {
  try {
    exactAlarms?.openSettings();
  } catch {
    // A few phones don't have that page; the app's own settings always exist.
    void Linking.openSettings();
  }
}

/** Follows the setting: people change it outside the app and come back. */
export function useRemindersArriveOnTime(): boolean {
  const [onTime, setOnTime] = useState(remindersArriveOnTime);
  const refresh = useCallback(() => setOnTime(remindersArriveOnTime()), []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  return onTime;
}
