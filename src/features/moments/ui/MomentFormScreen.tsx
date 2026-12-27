import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { format } from "date-fns";
import { usePreventRemove } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ColorPicker, {
  HueSlider,
  Panel1,
  Preview,
} from "reanimated-color-picker";
import type { MomentFormScreenProps } from "@/app/navigation/types";
import { useRepositories } from "@/app/database/AppDataProvider";
import type { Category } from "@/features/categories/domain/category";
import { defaultDisplayUnitForCategory } from "@/features/categories/domain/defaults";
import { CategoryEditorModal } from "@/features/categories/ui/CategoryEditorModal";
import { KeyboardDismissScrollView } from "@/shared/ui/KeyboardDismissScrollView";
import { Screen } from "@/shared/ui/Screen";
import { useAppTheme } from "@/shared/theme/ThemeContext";
import { radii, space, typography, type Theme } from "@/shared/theme/tokens";
import { SHEET_MAX_WIDTH, useContentPadding } from "@/shared/ui/tablet";
import type {
  BackgroundValue,
  DisplayUnit,
  Moment,
  Reminder,
  ReminderInterval,
  ReminderOffsetUnit,
} from "../domain/moment";
import { modeFromTargetDate } from "../domain/momentFormatters";
import {
  describeReminder,
  describeReminderSchedule,
} from "@/features/reminders/reminderTrigger";
import {
  ensureNotificationPermission,
  notificationsSupported,
} from "@/features/reminders/notifications";
import {
  openExactAlarmSettings,
  useRemindersArriveOnTime,
} from "@/features/reminders/exactAlarms";
import { syncMomentReminder } from "@/features/reminders/reminderScheduler";
import { syncAllWidgets } from "@/widgets/syncWidgets";
import { usePro } from "@/app/pro/ProContext";
import {
  copyImageToAppStorage,
  resolveMomentImageUri,
} from "../data/imageFileService";
import {
  getUnsplashAccessKey,
  listPopularPhotos,
  searchPhotos,
  trackPhotoDownload,
  unsplashHomeUrl,
  withUnsplashReferral,
  type UnsplashPhoto,
} from "../data/unsplashApi";
import { MomentCard } from "./MomentCard";

const DISPLAY_UNITS: DisplayUnit[] = [
  "auto",
  "seconds",
  "minutes",
  "hours",
  "days",
  "weeks",
  "months",
  "years",
];
const DEFAULT_SOLID_COLOR = "#0A84FF";

const REMINDER_OFFSET_UNITS: ReminderOffsetUnit[] = [
  "minutes",
  "hours",
  "days",
  "weeks",
  "months",
  "years",
];
const REMINDER_INTERVALS: ReminderInterval[] = [
  "hour",
  "day",
  "week",
  "month",
  "year",
];

type ReminderMode = "off" | "before" | "repeat" | "milestones";

/** Drop seconds so pickers and labels stay minute-precision only. */
function trimToMinute(d: Date): Date {
  const x = new Date(d.getTime());
  x.setSeconds(0, 0);
  return x;
}

function randomSolidHex(): string {
  const h = (u: number) => u.toString(16).padStart(2, "0");
  return `#${h(Math.floor(Math.random() * 256))}${h(
    Math.floor(Math.random() * 256),
  )}${h(Math.floor(Math.random() * 256))}`;
}

export function MomentFormScreen({ navigation, route }: MomentFormScreenProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const hPad = useContentPadding();
  const chromeHPad = useContentPadding(space.md);
  const { moments, categories } = useRepositories();
  const { isPro, showPaywall } = usePro();
  const momentId = route.params?.momentId;

  const [title, setTitle] = useState("");
  const [date, setDate] = useState(() => new Date());
  const [categoryId, setCategoryId] = useState<string | null>(null);
  type ImageValue = Extract<BackgroundValue, { kind: "image" }>;
  const [imageValue, setImageValue] = useState<ImageValue | null>(null);
  const [accentColor, setAccentColor] = useState(DEFAULT_SOLID_COLOR);
  const [displayUnit, setDisplayUnit] = useState<DisplayUnit>("auto");
  const [reminder, setReminder] = useState<Reminder | null>(null);
  const [showReminderModal, setShowReminderModal] = useState(false);
  const reminderScrollRef = useRef<ScrollView>(null);

  const [catList, setCatList] = useState<
    Awaited<ReturnType<typeof categories.listAll>>
  >([]);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [showCategoryEditor, setShowCategoryEditor] = useState(false);
  const [categoryEditorMode, setCategoryEditorMode] = useState<
    "create" | "edit"
  >("create");
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showDisplayUnitPicker, setShowDisplayUnitPicker] = useState(false);
  const [showOnlineImagePicker, setShowOnlineImagePicker] = useState(false);
  const [onlineQuery, setOnlineQuery] = useState("");
  const [onlineResults, setOnlineResults] = useState<UnsplashPhoto[]>([]);
  const [loadingOnlineResults, setLoadingOnlineResults] = useState(false);
  const [showColorPickerModal, setShowColorPickerModal] = useState(false);
  const [saving, setSaving] = useState(false);

  // Leaving with changes asks first: on Android one swipe from the edge is
  // enough to lose a whole typed moment.
  const formState = JSON.stringify([
    title.trim(),
    date.getTime(),
    categoryId,
    imageValue,
    accentColor,
    displayUnit,
    reminder,
  ]);
  const [untouched, setUntouched] = useState(momentId ? null : formState);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
  if (loaded && untouched === null) {
    setUntouched(formState);
  }
  usePreventRemove(
    untouched !== null && formState !== untouched && !saved,
    ({ data }) => {
      Alert.alert(
        "Leave without saving?",
        "Your changes to this moment will be lost.",
        [
          { text: "Keep editing", style: "cancel" },
          {
            text: "Leave",
            style: "destructive",
            onPress: () => navigation.dispatch(data.action),
          },
        ],
      );
    },
  );
  useEffect(() => {
    if (saved) navigation.goBack();
  }, [saved, navigation]);

  const uiAccent = theme.accent;
  const uiAccentButton = theme.accentButton;
  const previewAccent = accentColor;
  const previewAccentSubtle = `${previewAccent}1F`;

  const selectedCategory = catList.find((c) => c.id === categoryId) ?? null;
  const selectedCategoryTitle = selectedCategory?.title ?? "None";

  const loadCategories = useCallback(async () => {
    setCatList(await categories.listAll());
  }, [categories]);

  // Picking a category applies its default "Show as" unit (Habits → Days as a
  // streak counter, everything else → Automatic). The user can still override
  // the unit per moment afterwards.
  const chooseCategory = useCallback((id: string | null) => {
    setCategoryId(id);
    setDisplayUnit(defaultDisplayUnitForCategory(id));
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    if (!momentId) return;
    void (async () => {
      const m = await moments.getById(momentId);
      if (!m) return;
      setTitle(m.title);
      setDate(trimToMinute(new Date(m.targetDateTime)));
      setCategoryId(m.categoryId);
      setImageValue(
        m.backgroundValue.kind === "image" ? m.backgroundValue : null,
      );
      setAccentColor(m.accentColor);
      setDisplayUnit(m.displayUnit);
      setReminder(m.reminder);
      setLoaded(true);
    })();
  }, [momentId, moments]);

  const onSave = useCallback(async () => {
    const t = title.trim();
    if (!t) {
      Alert.alert("Title required", "Give this moment a name.");
      return;
    }
    setSaving(true);
    try {
      const iso = date.toISOString();
      const mode = modeFromTargetDate(date);
      const backgroundValue: BackgroundValue = imageValue ?? {
        kind: "solid",
        color: accentColor,
      };
      const backgroundType = imageValue ? "image" : "solid";
      let savedId = momentId;
      if (momentId) {
        await moments.update(momentId, {
          title: t,
          targetDateTime: iso,
          mode,
          categoryId,
          backgroundType,
          backgroundValue,
          accentColor,
          displayUnit,
          reminder,
        });
      } else {
        const created = await moments.create({
          title: t,
          targetDateTime: iso,
          mode,
          categoryId,
          backgroundType,
          backgroundValue,
          accentColor,
          displayUnit,
          reminder,
        });
        savedId = created.id;
      }
      const stored = savedId ? await moments.getById(savedId) : null;
      if (stored) await syncMomentReminder(stored);
      await syncAllWidgets(moments);
      setSaved(true);
    } catch (e) {
      Alert.alert(
        "Could not save",
        e instanceof Error ? e.message : "Unknown error",
      );
    } finally {
      setSaving(false);
    }
  }, [
    title,
    date,
    categoryId,
    imageValue,
    accentColor,
    displayUnit,
    reminder,
    momentId,
    moments,
  ]);

  const pickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        "Permission needed",
        "Allow photo library access to set a background.",
      );
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (res.canceled || !res.assets[0]) return;
    const uri = await copyImageToAppStorage(res.assets[0].uri);
    setImageValue({ kind: "image", uri });
  };

  const queryForTitle = useCallback(() => title.trim(), [title]);

  const fetchOnlinePhotos = useCallback(async (query: string) => {
    const accessKey = getUnsplashAccessKey();
    if (!accessKey) {
      Alert.alert(
        "Unsplash access key missing",
        "Create an application at unsplash.com/oauth/applications, copy the Access Key, add EXPO_PUBLIC_UNSPLASH_ACCESS_KEY to a .env file in the project root, then restart Expo. See https://unsplash.com/documentation (Authorization — Public).",
      );
      return;
    }
    setLoadingOnlineResults(true);
    try {
      const trimmed = query.trim();
      const photos = trimmed
        ? (await searchPhotos({ accessKey, query: trimmed, perPage: 30 }))
            .results
        : await listPopularPhotos({ accessKey, perPage: 30 });
      setOnlineResults(photos);
    } catch (e) {
      Alert.alert(
        "Unsplash search failed",
        e instanceof Error ? e.message : "Unknown error",
      );
      setOnlineResults([]);
    } finally {
      setLoadingOnlineResults(false);
    }
  }, []);

  const openOnlineImagePicker = useCallback(() => {
    setOnlineQuery("");
    setShowOnlineImagePicker(true);
    void fetchOnlinePhotos(queryForTitle());
  }, [fetchOnlinePhotos, queryForTitle]);

  const runOnlineSearch = useCallback(() => {
    void fetchOnlinePhotos(onlineQuery);
  }, [fetchOnlinePhotos, onlineQuery]);

  const pickOnlineImage = useCallback(async (photo: UnsplashPhoto) => {
    const accessKey = getUnsplashAccessKey();
    if (!accessKey) return;
    try {
      await trackPhotoDownload(accessKey, photo.id);
      const uri = await copyImageToAppStorage(photo.urls.regular);
      const photographerHtmlUrl = withUnsplashReferral(
        photo.user.links?.html ??
          `https://unsplash.com/@${photo.user.username}`,
      );
      setImageValue({
        kind: "image",
        uri,
        unsplashAttribution: {
          photographerName: photo.user.name,
          photographerHtmlUrl,
          photoHtmlUrl: withUnsplashReferral(photo.links.html),
        },
      });
      setShowOnlineImagePicker(false);
    } catch (e) {
      Alert.alert(
        "Could not use image",
        e instanceof Error ? e.message : "Unknown error",
      );
    }
  }, []);

  const removeAttachedImage = useCallback(() => {
    setImageValue(null);
  }, []);

  // A moment background is either an image or a color, never both.
  const pickRandomColor = useCallback(() => {
    setAccentColor(randomSolidHex());
    setImageValue(null);
  }, []);

  const remindersArriveOnTime = useRemindersArriveOnTime();
  const reminderMode: ReminderMode = reminder?.kind ?? "off";
  const isAnniversary = modeFromTargetDate(date) === "since";

  const requestReminderPermission = useCallback(async (): Promise<boolean> => {
    if (!notificationsSupported()) {
      Alert.alert(
        "Not available here",
        "Reminders need a development or production build — they don't work in Expo Go.",
      );
      return false;
    }
    const granted = await ensureNotificationPermission();
    if (!granted) {
      Alert.alert(
        "Notifications off",
        "Enable notifications for Moment Tracker in Settings to use reminders.",
      );
    }
    return granted;
  }, []);

  const chooseReminderMode = useCallback(
    async (next: ReminderMode) => {
      if (next === "off") {
        setReminder(null);
        return;
      }
      // Repeating and milestone reminders are Pro; free users only get one-time.
      if ((next === "repeat" || next === "milestones") && !isPro) {
        void showPaywall();
        return;
      }
      const ok = await requestReminderPermission();
      if (!ok) return;
      if (next === "before") {
        setReminder({ kind: "before", value: 1, unit: "days" });
      } else if (next === "milestones") {
        setReminder({ kind: "milestones" });
      } else {
        setReminder({
          kind: "repeat",
          interval: isAnniversary ? "year" : "day",
        });
      }
    },
    [requestReminderPermission, isAnniversary, isPro, showPaywall],
  );

  const previewMoment: Moment = {
    id: momentId ?? "preview",
    title: title.trim() || "New moment",
    targetDateTime: date.toISOString(),
    mode: modeFromTargetDate(date),
    categoryId,
    backgroundType: imageValue ? "image" : "solid",
    backgroundValue: imageValue ?? { kind: "solid", color: accentColor },
    accentColor,
    displayUnit,
    reminder,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const setDatePart = (picked: Date) => {
    const next = new Date(date);
    next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
    setDate(trimToMinute(next));
  };

  const setTimePart = (picked: Date) => {
    const next = new Date(date);
    next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    setDate(trimToMinute(next));
  };

  return (
    <Screen edges={["left", "right", "bottom"]}>
      <View style={styles.shell}>
        <FormChromeBar
          theme={theme}
          topInset={insets.top}
          hPad={chromeHPad}
          title={momentId ? "Edit moment" : "New moment"}
          saveLabel="Save"
          saving={saving}
          onBack={() => navigation.goBack()}
          onSave={() => void onSave()}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <KeyboardDismissScrollView
            contentContainerStyle={[styles.scroll, { paddingHorizontal: hPad }]}
            showsVerticalScrollIndicator={false}
          >
            <MomentCard moment={previewMoment} onPress={() => {}} />
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Title
            </Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Moment name"
              placeholderTextColor={theme.textTertiary}
              returnKeyType="done"
              blurOnSubmit
              onSubmitEditing={Keyboard.dismiss}
              style={[
                styles.input,
                {
                  color: theme.text,
                  borderColor: theme.separator,
                  backgroundColor: theme.bgElevated,
                },
              ]}
            />
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Date
            </Text>
            <Pressable
              style={[
                styles.rowBtn,
                {
                  borderColor: theme.separator,
                  backgroundColor: theme.bgElevated,
                },
              ]}
              onPress={() => setShowDatePicker(true)}
            >
              <Ionicons
                name="calendar-outline"
                size={20}
                color={theme.textSecondary}
              />
              <View style={styles.rowBtnCopy}>
                <Text style={[styles.rowBtnText, { color: theme.text }]}>
                  {format(date, "PP")}
                </Text>
                <Text
                  style={[styles.rowBtnHint, { color: theme.textSecondary }]}
                >
                  Tap to change
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.textTertiary}
              />
            </Pressable>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Time
            </Text>
            <Pressable
              style={[
                styles.rowBtn,
                {
                  borderColor: theme.separator,
                  backgroundColor: theme.bgElevated,
                },
              ]}
              onPress={() => setShowTimePicker(true)}
            >
              <Ionicons
                name="time-outline"
                size={20}
                color={theme.textSecondary}
              />
              <View style={styles.rowBtnCopy}>
                <Text style={[styles.rowBtnText, { color: theme.text }]}>
                  {format(date, "p")}
                </Text>
                <Text
                  style={[styles.rowBtnHint, { color: theme.textSecondary }]}
                >
                  Tap to change
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.textTertiary}
              />
            </Pressable>
            {Platform.OS === "android" && showDatePicker && (
              <DateTimePicker
                value={date}
                mode="date"
                display="default"
                onChange={(_, selected) => {
                  setShowDatePicker(false);
                  if (selected) setDatePart(selected);
                }}
              />
            )}
            {Platform.OS === "android" && showTimePicker && (
              <DateTimePicker
                value={date}
                mode="time"
                display="default"
                minuteInterval={1}
                onChange={(_, selected) => {
                  setShowTimePicker(false);
                  if (selected) setTimePart(selected);
                }}
              />
            )}

            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Category
            </Text>
            <Pressable
              style={[
                styles.rowBtn,
                {
                  borderColor: theme.separator,
                  backgroundColor: theme.bgElevated,
                },
              ]}
              onPress={() => setShowCategoryPicker(true)}
            >
              <View
                style={[
                  styles.categoryDot,
                  {
                    backgroundColor:
                      selectedCategory?.colorHex ?? theme.textTertiary,
                  },
                ]}
              />
              <View style={styles.rowBtnCopy}>
                <Text style={[styles.rowBtnText, { color: theme.text }]}>
                  {selectedCategoryTitle}
                </Text>
                <Text
                  style={[styles.rowBtnHint, { color: theme.textSecondary }]}
                >
                  Tap to choose category
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.textTertiary}
              />
            </Pressable>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Show as
            </Text>
            <Pressable
              style={[
                styles.rowBtn,
                {
                  borderColor: theme.separator,
                  backgroundColor: theme.bgElevated,
                },
              ]}
              onPress={() => setShowDisplayUnitPicker(true)}
            >
              <Ionicons name="timer-outline" size={20} color={uiAccent} />
              <View style={styles.rowBtnCopy}>
                <Text style={[styles.rowBtnText, { color: theme.text }]}>
                  {formatDisplayUnitName(displayUnit)}
                </Text>
                <Text
                  style={[styles.rowBtnHint, { color: theme.textSecondary }]}
                >
                  Tap to choose unit
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.textTertiary}
              />
            </Pressable>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Reminder
            </Text>
            <Pressable
              style={[
                styles.rowBtn,
                {
                  borderColor: theme.separator,
                  backgroundColor: theme.bgElevated,
                },
              ]}
              onPress={() => setShowReminderModal(true)}
            >
              <Ionicons
                name="notifications-outline"
                size={20}
                color={reminder ? uiAccent : theme.textSecondary}
              />
              <View style={styles.rowBtnCopy}>
                <Text style={[styles.rowBtnText, { color: theme.text }]}>
                  {reminder ? describeReminder(reminder) : "Off"}
                </Text>
                <Text
                  style={[styles.rowBtnHint, { color: theme.textSecondary }]}
                >
                  Tap to set a notification
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.textTertiary}
              />
            </Pressable>

            {/* ── Image (optional) ── */}
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Image
            </Text>
            <View style={styles.imageActionsRow}>
              <Pressable
                style={[
                  styles.imageActionTile,
                  {
                    borderColor: theme.separator,
                    backgroundColor: theme.bgElevated,
                  },
                ]}
                onPress={() => void pickGallery()}
              >
                <Ionicons name="images-outline" size={28} color={uiAccent} />
                <Text style={[styles.imageActionTitle, { color: theme.text }]}>
                  Gallery
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.imageActionTile,
                  {
                    borderColor: theme.separator,
                    backgroundColor: theme.bgElevated,
                  },
                ]}
                onPress={openOnlineImagePicker}
              >
                <Ionicons name="globe-outline" size={28} color={uiAccent} />
                <Text style={[styles.imageActionTitle, { color: theme.text }]}>
                  Online
                </Text>
              </Pressable>
            </View>
            {imageValue ? (
              <View style={styles.attachedImagePreviewWrap}>
                <View
                  style={[
                    styles.attachedImageFrame,
                    { borderColor: theme.separator, backgroundColor: theme.bg },
                  ]}
                >
                  <Image
                    source={{ uri: resolveMomentImageUri(imageValue.uri) }}
                    style={styles.attachedImage}
                    contentFit="cover"
                    transition={160}
                  />
                  <Pressable
                    style={styles.attachedImageRemoveBtn}
                    onPress={removeAttachedImage}
                    hitSlop={8}
                    accessibilityLabel="Remove image"
                  >
                    <Ionicons name="trash-outline" size={18} color="#fff" />
                  </Pressable>
                </View>
              </View>
            ) : null}

            {/* ── Color (always, used for widget + fallback) ── */}
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Color
            </Text>
            <View style={styles.imageActionsRow}>
              <Pressable
                style={[
                  styles.imageActionTile,
                  {
                    borderColor: theme.separator,
                    backgroundColor: theme.bgElevated,
                  },
                ]}
                onPress={pickRandomColor}
              >
                <Ionicons name="shuffle-outline" size={28} color={uiAccent} />
                <Text style={[styles.imageActionTitle, { color: theme.text }]}>
                  Random
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.imageActionTile,
                  {
                    borderColor: theme.separator,
                    backgroundColor: theme.bgElevated,
                  },
                ]}
                onPress={() => setShowColorPickerModal(true)}
              >
                <Ionicons
                  name="color-palette-outline"
                  size={28}
                  color={uiAccent}
                />
                <Text style={[styles.imageActionTitle, { color: theme.text }]}>
                  Pick color
                </Text>
              </Pressable>
            </View>
            {!imageValue ? (
              <View style={styles.colorPreviewWrap}>
                <View
                  style={[
                    styles.colorPreviewFrame,
                    { borderColor: theme.separator },
                  ]}
                >
                  <View
                    style={[
                      styles.colorPreviewBar,
                      { backgroundColor: accentColor },
                    ]}
                  />
                </View>
              </View>
            ) : null}
            <View style={{ height: space.xl }} />
          </KeyboardDismissScrollView>
        </KeyboardAvoidingView>

        <CategoryEditorModal
          visible={showCategoryEditor}
          onClose={() => {
            setShowCategoryEditor(false);
            setEditingCategory(null);
          }}
          mode={categoryEditorMode}
          category={categoryEditorMode === "edit" ? editingCategory : null}
          onSave={async (payload) => {
            if (categoryEditorMode === "create") {
              const c = await categories.create({
                title: payload.title,
                colorHex: payload.colorHex,
              });
              await loadCategories();
              setCategoryId(c.id);
            } else if (editingCategory) {
              await categories.update(editingCategory.id, payload);
              await loadCategories();
            }
          }}
        />

        <Modal
          visible={showCategoryPicker}
          animationType="fade"
          transparent
          onRequestClose={() => setShowCategoryPicker(false)}
        >
          <Pressable
            accessible={false}
            style={[styles.dateBackdrop, { backgroundColor: theme.bg }]}
            onPress={() => setShowCategoryPicker(false)}
          >
            <Pressable
              style={[styles.dateSheet, { backgroundColor: theme.bgElevated }]}
              accessible={false}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.dateSheetHeader}>
                <Text style={[styles.dateSheetTitle, { color: theme.text }]}>
                  Category
                </Text>
                <Pressable
                  onPress={() => setShowCategoryPicker(false)}
                  hitSlop={12}
                >
                  <Text
                    style={{
                      color: uiAccent,
                      fontSize: typography.body,
                      fontWeight: "600",
                    }}
                  >
                    Done
                  </Text>
                </Pressable>
              </View>
              <KeyboardDismissScrollView
                style={[
                  styles.categoryPickerScroll,
                  { maxHeight: windowHeight * 0.52 },
                ]}
                persistTaps="handled"
                showsVerticalScrollIndicator
              >
                <Pressable
                  onPress={() => {
                    setCategoryEditorMode("create");
                    setEditingCategory(null);
                    setShowCategoryPicker(false);
                    setShowCategoryEditor(true);
                  }}
                  style={[
                    styles.addCategoryRow,
                    { borderColor: theme.separator },
                  ]}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={22}
                    color={uiAccent}
                  />
                  <Text style={[styles.addCategoryLabel, { color: uiAccent }]}>
                    Add category
                  </Text>
                </Pressable>
                {/* None option */}
                <View
                  style={[
                    styles.categoryManageRow,
                    { borderColor: theme.separator },
                    categoryId === null && {
                      backgroundColor: previewAccentSubtle,
                    },
                  ]}
                >
                  <Pressable
                    style={styles.categoryManageMain}
                    onPress={() => {
                      chooseCategory(null);
                      setShowCategoryPicker(false);
                    }}
                  >
                    <View
                      style={[
                        styles.categoryDotSmall,
                        { backgroundColor: theme.textTertiary },
                      ]}
                    />
                    <Text
                      style={[
                        styles.optionLabel,
                        { color: theme.textSecondary, flex: 1 },
                      ]}
                      numberOfLines={1}
                    >
                      None
                    </Text>
                  </Pressable>
                  <View style={styles.categoryIconSpacer} />
                  <View style={styles.categoryIconSpacer} />
                </View>
                {catList.map((c) => {
                  const isSelected = c.id === categoryId;
                  return (
                    <View
                      key={c.id}
                      style={[
                        styles.categoryManageRow,
                        { borderColor: theme.separator },
                        isSelected && { backgroundColor: previewAccentSubtle },
                      ]}
                    >
                      <Pressable
                        style={styles.categoryManageMain}
                        onPress={() => {
                          chooseCategory(c.id);
                          setShowCategoryPicker(false);
                        }}
                      >
                        <View
                          style={[
                            styles.categoryDotSmall,
                            { backgroundColor: c.colorHex },
                          ]}
                        />
                        <Text
                          style={[
                            styles.optionLabel,
                            { color: theme.text, flex: 1 },
                          ]}
                          numberOfLines={1}
                        >
                          {c.title}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setCategoryEditorMode("edit");
                          setEditingCategory(c);
                          setShowCategoryPicker(false);
                          setShowCategoryEditor(true);
                        }}
                        hitSlop={10}
                        style={styles.categoryIconBtn}
                        accessibilityLabel={`Edit ${c.title}`}
                      >
                        <Ionicons
                          name="create-outline"
                          size={22}
                          color={theme.textSecondary}
                        />
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          Alert.alert(
                            "Delete category?",
                            `Moments in "${c.title}" will become uncategorized.`,
                            [
                              { text: "Cancel", style: "cancel" },
                              {
                                text: "Delete",
                                style: "destructive",
                                onPress: () =>
                                  void (async () => {
                                    await categories.delete(c.id);
                                    await loadCategories();
                                    if (categoryId === c.id) {
                                      setCategoryId(null);
                                    }
                                  })(),
                              },
                            ],
                          )
                        }
                        hitSlop={10}
                        style={styles.categoryIconBtn}
                        accessibilityLabel={`Delete ${c.title}`}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={22}
                          color="#FF3B30"
                        />
                      </Pressable>
                    </View>
                  );
                })}
              </KeyboardDismissScrollView>
            </Pressable>
          </Pressable>
        </Modal>

        <Modal
          visible={Platform.OS === "ios" && showDatePicker}
          animationType="fade"
          transparent
        >
          <Pressable
            accessible={false}
            style={[styles.dateBackdrop, { backgroundColor: theme.bg }]}
            onPress={() => setShowDatePicker(false)}
          >
            <Pressable
              style={[styles.dateSheet, { backgroundColor: theme.bgElevated }]}
              accessible={false}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.dateSheetHeader}>
                <Text style={[styles.dateSheetTitle, { color: theme.text }]}>
                  Choose date
                </Text>
                <Pressable
                  onPress={() => setShowDatePicker(false)}
                  hitSlop={12}
                >
                  <Text
                    style={{
                      color: uiAccent,
                      fontSize: typography.body,
                      fontWeight: "600",
                    }}
                  >
                    Done
                  </Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={date}
                mode="date"
                display="spinner"
                onChange={(_, selected) => {
                  if (selected) setDatePart(selected);
                }}
              />
            </Pressable>
          </Pressable>
        </Modal>

        <Modal
          visible={Platform.OS === "ios" && showTimePicker}
          animationType="fade"
          transparent
        >
          <Pressable
            accessible={false}
            style={[styles.dateBackdrop, { backgroundColor: theme.bg }]}
            onPress={() => setShowTimePicker(false)}
          >
            <Pressable
              style={[styles.dateSheet, { backgroundColor: theme.bgElevated }]}
              accessible={false}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.dateSheetHeader}>
                <Text style={[styles.dateSheetTitle, { color: theme.text }]}>
                  Choose time
                </Text>
                <Pressable
                  onPress={() => setShowTimePicker(false)}
                  hitSlop={12}
                >
                  <Text
                    style={{
                      color: uiAccent,
                      fontSize: typography.body,
                      fontWeight: "600",
                    }}
                  >
                    Done
                  </Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={date}
                mode="time"
                display="spinner"
                minuteInterval={1}
                onChange={(_, selected) => {
                  if (selected) setTimePart(selected);
                }}
              />
            </Pressable>
          </Pressable>
        </Modal>

        <Modal
          visible={showDisplayUnitPicker}
          animationType="fade"
          transparent
          onRequestClose={() => setShowDisplayUnitPicker(false)}
        >
          <Pressable
            accessible={false}
            style={[styles.dateBackdrop, { backgroundColor: theme.bg }]}
            onPress={() => setShowDisplayUnitPicker(false)}
          >
            <Pressable
              style={[styles.dateSheet, { backgroundColor: theme.bgElevated }]}
              accessible={false}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.dateSheetHeader}>
                <Text style={[styles.dateSheetTitle, { color: theme.text }]}>
                  Show counter as
                </Text>
                <Pressable
                  onPress={() => setShowDisplayUnitPicker(false)}
                  hitSlop={12}
                >
                  <Text
                    style={{
                      color: uiAccent,
                      fontSize: typography.body,
                      fontWeight: "600",
                    }}
                  >
                    Done
                  </Text>
                </Pressable>
              </View>
              <View style={styles.optionList}>
                {DISPLAY_UNITS.map((unit) => {
                  const isSelected = unit === displayUnit;
                  return (
                    <Pressable
                      key={unit}
                      onPress={() => {
                        setDisplayUnit(unit);
                        setShowDisplayUnitPicker(false);
                      }}
                      style={[
                        styles.optionRow,
                        { borderColor: theme.separator },
                        isSelected && { backgroundColor: previewAccentSubtle },
                      ]}
                    >
                      <Text style={[styles.optionLabel, { color: theme.text }]}>
                        {formatDisplayUnitName(unit)}
                      </Text>
                      {isSelected && (
                        <Ionicons
                          name="checkmark-circle"
                          size={22}
                          color={uiAccent}
                        />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </Pressable>
          </Pressable>
        </Modal>

        <Modal
          visible={showReminderModal}
          animationType="fade"
          transparent
          onRequestClose={() => setShowReminderModal(false)}
        >
          <KeyboardAvoidingView
            behavior="padding"
            style={{ flex: 1 }}
          >
          <Pressable
            accessible={false}
            style={[styles.dateBackdrop, { backgroundColor: theme.bg }]}
            onPress={() => setShowReminderModal(false)}
          >
            <Pressable
              style={[
                styles.dateSheet,
                styles.reminderSheet,
                { backgroundColor: theme.bgElevated },
              ]}
              accessible={false}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.dateSheetHeader}>
                <Text style={[styles.dateSheetTitle, { color: theme.text }]}>
                  Reminder
                </Text>
                <Pressable
                  onPress={() => setShowReminderModal(false)}
                  hitSlop={12}
                >
                  <Text
                    style={{
                      color: uiAccent,
                      fontSize: typography.body,
                      fontWeight: "600",
                    }}
                  >
                    Done
                  </Text>
                </Pressable>
              </View>

              {/* Scrolls on small phones, and moves the message above the keyboard */}
              <KeyboardDismissScrollView
                ref={reminderScrollRef}
                persistTaps="handled"
                style={styles.reminderScroll}
                showsVerticalScrollIndicator={false}
              >
              {/* Mode selector */}
              <View style={styles.optionList}>
                {(
                  [
                    { value: "off", label: "Off" },
                    { value: "before", label: "One time" },
                    { value: "repeat", label: "Repeating" },
                    { value: "milestones", label: "Milestones" },
                  ] as { value: ReminderMode; label: string }[]
                ).map((opt) => {
                  const isSelected = reminderMode === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => void chooseReminderMode(opt.value)}
                      style={[
                        styles.optionRow,
                        { borderColor: theme.separator },
                        isSelected && { backgroundColor: previewAccentSubtle },
                      ]}
                    >
                      <Text style={[styles.optionLabel, { color: theme.text }]}>
                        {opt.label}
                      </Text>
                      {(opt.value === "repeat" || opt.value === "milestones") &&
                        !isPro && (
                        <Ionicons
                          name="lock-closed"
                          size={16}
                          color={theme.textSecondary}
                          style={{ marginLeft: "auto", marginRight: isSelected ? 8 : 0 }}
                        />
                      )}
                      {isSelected && (
                        <Ionicons
                          name="checkmark-circle"
                          size={22}
                          color={uiAccent}
                        />
                      )}
                    </Pressable>
                  );
                })}
              </View>

              {/* "Before" detail: amount + unit */}
              {reminder?.kind === "before" && (
                <View style={styles.reminderDetail}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    How far before
                  </Text>
                  <View style={styles.reminderStepperRow}>
                    <Pressable
                      onPress={() =>
                        setReminder((r) =>
                          r?.kind === "before"
                            ? { ...r, value: Math.max(1, r.value - 1) }
                            : r,
                        )
                      }
                      style={[
                        styles.reminderStepBtn,
                        { borderColor: theme.separator },
                      ]}
                    >
                      <Ionicons name="remove" size={22} color={theme.text} />
                    </Pressable>
                    <Text
                      style={[styles.reminderValueText, { color: theme.text }]}
                    >
                      {reminder.value}
                    </Text>
                    <Pressable
                      onPress={() =>
                        setReminder((r) =>
                          r?.kind === "before"
                            ? { ...r, value: r.value + 1 }
                            : r,
                        )
                      }
                      style={[
                        styles.reminderStepBtn,
                        { borderColor: theme.separator },
                      ]}
                    >
                      <Ionicons name="add" size={22} color={theme.text} />
                    </Pressable>
                  </View>
                  <View style={styles.reminderChipRow}>
                    {REMINDER_OFFSET_UNITS.map((unit) => {
                      const isSelected = reminder.unit === unit;
                      return (
                        <Pressable
                          key={unit}
                          onPress={() =>
                            setReminder((r) =>
                              r?.kind === "before" ? { ...r, unit } : r,
                            )
                          }
                          style={[
                            styles.reminderChip,
                            { borderColor: theme.separator },
                            isSelected && {
                              backgroundColor: previewAccentSubtle,
                              borderColor: uiAccent,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.reminderChipText,
                              { color: isSelected ? uiAccent : theme.text },
                            ]}
                          >
                            {unit}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* "Repeat" detail: interval */}
              {reminder?.kind === "repeat" && (
                <View style={styles.reminderDetail}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    Repeat every
                  </Text>
                  <View style={styles.reminderChipRow}>
                    {REMINDER_INTERVALS.map((interval) => {
                      const isSelected = reminder.interval === interval;
                      return (
                        <Pressable
                          key={interval}
                          onPress={() =>
                            setReminder({ kind: "repeat", interval })
                          }
                          style={[
                            styles.reminderChip,
                            { borderColor: theme.separator },
                            isSelected && {
                              backgroundColor: previewAccentSubtle,
                              borderColor: uiAccent,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.reminderChipText,
                              { color: isSelected ? uiAccent : theme.text },
                            ]}
                          >
                            {interval}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}

              {reminder ? (
                <View style={styles.reminderDetail}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    Message (optional)
                  </Text>
                  <TextInput
                    value={reminder.message ?? ""}
                    onChangeText={(text) =>
                      setReminder((r) => (r ? { ...r, message: text } : r))
                    }
                    placeholder={title.trim() || "Moment name"}
                    placeholderTextColor={theme.textTertiary}
                    returnKeyType="done"
                    onFocus={() =>
                      setTimeout(
                        () => reminderScrollRef.current?.scrollToEnd(),
                        300,
                      )
                    }
                    style={[
                      styles.input,
                      {
                        color: theme.text,
                        borderColor: theme.separator,
                        backgroundColor: theme.bg,
                      },
                    ]}
                  />
                </View>
              ) : null}

              {reminder ? (
                <View
                  style={[
                    styles.reminderHint,
                    { borderColor: theme.separator },
                  ]}
                >
                  <Ionicons
                    name={
                      describeReminderSchedule(previewMoment, reminder)
                        ? "information-circle-outline"
                        : "warning-outline"
                    }
                    size={18}
                    color={
                      describeReminderSchedule(previewMoment, reminder)
                        ? theme.textSecondary
                        : "#FF9F0A"
                    }
                  />
                  <Text
                    style={[
                      styles.reminderHintText,
                      { color: theme.textSecondary },
                    ]}
                  >
                    {describeReminderSchedule(previewMoment, reminder) ??
                      "That time has already passed. Pick a shorter lead time or a later date."}
                  </Text>
                </View>
              ) : null}

              {reminder && !remindersArriveOnTime ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={openExactAlarmSettings}
                  style={[
                    styles.reminderHint,
                    { borderColor: theme.separator },
                  ]}
                >
                  <Ionicons name="time-outline" size={18} color="#FF9F0A" />
                  <Text
                    style={[
                      styles.reminderHintText,
                      { color: theme.textSecondary },
                    ]}
                  >
                    Android may deliver this up to an hour late.{" "}
                    <Text style={{ color: uiAccent, fontWeight: "600" }}>
                      Allow exact times
                    </Text>
                  </Text>
                </Pressable>
              ) : null}
              </KeyboardDismissScrollView>
            </Pressable>
          </Pressable>
          </KeyboardAvoidingView>
        </Modal>

        <Modal
          visible={showColorPickerModal}
          animationType="fade"
          transparent
          onRequestClose={() => setShowColorPickerModal(false)}
        >
          <Pressable
            accessible={false}
            style={[styles.dateBackdrop, { backgroundColor: theme.bg }]}
            onPress={() => setShowColorPickerModal(false)}
          >
            <Pressable
              style={[
                styles.dateSheet,
                {
                  backgroundColor: theme.bgElevated,
                  maxHeight: windowHeight * 0.88,
                },
              ]}
              accessible={false}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.dateSheetHeader}>
                <Text style={[styles.dateSheetTitle, { color: theme.text }]}>
                  Pick a color
                </Text>
                <Pressable
                  onPress={() => setShowColorPickerModal(false)}
                  hitSlop={12}
                >
                  <Text
                    style={{
                      color: uiAccent,
                      fontSize: typography.body,
                      fontWeight: "600",
                    }}
                  >
                    Done
                  </Text>
                </Pressable>
              </View>
              <KeyboardDismissScrollView
                persistTaps="handled"
                showsVerticalScrollIndicator={false}
                style={{ maxHeight: windowHeight * 0.72 }}
                contentContainerStyle={styles.colorPickerModalScroll}
              >
                <ColorPicker
                  value={accentColor}
                  style={styles.colorPicker}
                  onChangeJS={(c) => {
                    setAccentColor(c.hex);
                    setImageValue(null);
                  }}
                >
                  <Preview hideInitialColor style={styles.colorPickerPreview} />
                  <Panel1 style={styles.colorPickerPanel} />
                  <HueSlider style={styles.colorPickerSlider} />
                </ColorPicker>
              </KeyboardDismissScrollView>
            </Pressable>
          </Pressable>
        </Modal>

        <Modal
          visible={showOnlineImagePicker}
          animationType="fade"
          transparent
          onRequestClose={() => setShowOnlineImagePicker(false)}
        >
          <Pressable
            accessible={false}
            style={[styles.dateBackdrop, { backgroundColor: theme.bg }]}
            onPress={() => setShowOnlineImagePicker(false)}
          >
            <Pressable
              style={[
                styles.dateSheet,
                {
                  backgroundColor: theme.bgElevated,
                  maxHeight: windowHeight * 0.88,
                },
              ]}
              accessible={false}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.dateSheetHeader}>
                <Text style={[styles.dateSheetTitle, { color: theme.text }]}>
                  Search
                </Text>
                <Pressable
                  onPress={() => setShowOnlineImagePicker(false)}
                  hitSlop={12}
                >
                  <Text
                    style={{
                      color: uiAccent,
                      fontSize: typography.body,
                      fontWeight: "600",
                    }}
                  >
                    Done
                  </Text>
                </Pressable>
              </View>
              <View style={styles.onlineSearchRow}>
                <TextInput
                  value={onlineQuery}
                  onChangeText={setOnlineQuery}
                  onSubmitEditing={runOnlineSearch}
                  placeholder=""
                  accessibilityLabel="Search Unsplash photos"
                  placeholderTextColor={theme.textTertiary}
                  returnKeyType="search"
                  style={[
                    styles.onlineSearchInput,
                    {
                      color: theme.text,
                      borderColor: theme.separator,
                      backgroundColor: theme.bg,
                    },
                  ]}
                />
                <Pressable
                  onPress={runOnlineSearch}
                  style={[
                    styles.onlineSearchBtn,
                    { backgroundColor: uiAccentButton },
                  ]}
                >
                  <Ionicons name="search-outline" size={20} color="#fff" />
                </Pressable>
              </View>
              <Pressable
                style={styles.unsplashLink}
                onPress={() => void Linking.openURL(unsplashHomeUrl())}
              >
                <Text style={[styles.unsplashLinkText, { color: uiAccent }]}>
                  Photos by Unsplash
                </Text>
              </Pressable>
              <KeyboardDismissScrollView
                style={{ maxHeight: windowHeight * 0.56 }}
                persistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.onlineGrid}>
                  {loadingOnlineResults ? (
                    <ActivityIndicator
                      color={uiAccent}
                      style={styles.onlineLoading}
                    />
                  ) : onlineResults.length === 0 ? (
                    <Text style={{ color: theme.textSecondary }}>
                      No photos found. Try another search.
                    </Text>
                  ) : (
                    onlineResults.map((photo) => (
                      <Pressable
                        key={photo.id}
                        style={[
                          styles.onlineImageTile,
                          {
                            borderColor: theme.separator,
                            backgroundColor: theme.bg,
                          },
                        ]}
                        onPress={() => void pickOnlineImage(photo)}
                      >
                        <Image
                          source={{ uri: photo.urls.small }}
                          style={styles.onlineImage}
                          contentFit="cover"
                          transition={120}
                        />
                      </Pressable>
                    ))
                  )}
                </View>
              </KeyboardDismissScrollView>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    </Screen>
  );
}

type FormChromeBarProps = {
  theme: Theme;
  topInset: number;
  hPad: number;
  title: string;
  saveLabel: string;
  saving: boolean;
  onBack: () => void;
  onSave: () => void;
};

function FormChromeBar({
  theme,
  topInset,
  hPad,
  title,
  saveLabel,
  saving,
  onBack,
  onSave,
}: FormChromeBarProps) {
  return (
    <View
      style={[
        styles.formChromeBar,
        {
          paddingTop: topInset,
          paddingHorizontal: hPad,
          backgroundColor: theme.bg,
          borderBottomColor: theme.separator,
        },
      ]}
    >
      <View style={styles.formChromeRow}>
        <View style={styles.formChromeSide}>
          <Pressable
            onPress={onBack}
            hitSlop={12}
            style={({ pressed }) => [
              styles.formChromeBackBtn,
              pressed && styles.formChromePillPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Back to Moments"
          >
            <Ionicons name="chevron-back" size={22} color={theme.text} />
            <Text
              style={[styles.formChromeBackLabel, { color: theme.text }]}
              numberOfLines={1}
            >
              Moments
            </Text>
          </Pressable>
        </View>

        <Text
          style={[styles.formChromeTitle, { color: theme.text }]}
          numberOfLines={1}
          pointerEvents="none"
        >
          {title}
        </Text>

        <View style={[styles.formChromeSide, styles.formChromeSideEnd]}>
          <Pressable
            onPress={onSave}
            disabled={saving}
            hitSlop={8}
            style={({ pressed }) => [
              styles.formChromeSaveBtn,
              pressed && !saving && styles.formChromePillPressed,
              saving && styles.formChromeSaveBtnDisabled,
            ]}
            accessibilityRole="button"
            accessibilityLabel={saveLabel}
          >
            {saving ? (
              <ActivityIndicator size="small" color={theme.accent} />
            ) : (
              <Text
                style={[styles.formChromeSaveLabel, { color: theme.accent }]}
              >
                {saveLabel}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function formatDisplayUnitName(unit: DisplayUnit): string {
  if (unit === "auto") return "Automatic";
  return unit[0].toUpperCase() + unit.slice(1);
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  formChromeBar: {
    paddingHorizontal: space.md,
    paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  formChromeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
    position: "relative",
  },
  formChromeSide: {
    flex: 1,
    zIndex: 1,
  },
  formChromeSideEnd: {
    alignItems: "flex-end",
  },
  formChromeBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    marginLeft: -6,
  },
  formChromeTitle: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    textAlign: "center",
    lineHeight: 44,
    fontSize: 17,
    fontWeight: "600",
  },
  formChromeSaveBtn: {
    flexShrink: 0,
    minWidth: 52,
    minHeight: 44,
    alignItems: "flex-end",
    justifyContent: "center",
    paddingHorizontal: space.xs,
  },
  formChromeSaveBtnDisabled: {
    opacity: 0.55,
  },
  formChromeSaveLabel: {
    fontSize: 17,
    fontWeight: "600",
  },
  formChromePillPressed: {
    opacity: 0.82,
  },
  formChromeBackLabel: {
    fontSize: 17,
    fontWeight: "600",
    marginLeft: -2,
  },
  scroll: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xxl,
  },
  label: {
    fontSize: typography.caption,
    fontWeight: "600",
    marginBottom: space.sm,
    marginTop: space.lg,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    fontSize: typography.body,
  },
  segment: {
    flexDirection: "row",
    gap: space.sm,
  },
  backgroundSegment: {
    marginBottom: space.md,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
  },
  segText: {
    fontWeight: "600",
    fontSize: typography.body,
  },
  rowBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.md,
    paddingHorizontal: space.md,
    paddingVertical: 14,
    marginBottom: space.sm,
  },
  rowBtnText: {
    fontSize: typography.body,
    fontWeight: "500",
  },
  rowBtnCopy: {
    flex: 1,
    gap: 2,
  },
  rowBtnHint: {
    fontSize: typography.caption,
  },
  categoryDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  categoryPickerScroll: {
    marginBottom: space.sm,
  },
  addCategoryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingVertical: 14,
    paddingHorizontal: space.md,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: space.sm,
  },
  addCategoryLabel: {
    fontSize: typography.body,
    fontWeight: "600",
  },
  categoryManageRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: space.sm,
    overflow: "hidden",
  },
  categoryManageMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingLeft: space.md,
    paddingVertical: 12,
    minHeight: 52,
  },
  categoryDotSmall: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  categoryIconBtn: {
    paddingHorizontal: 10,
    paddingVertical: 12,
    justifyContent: "center",
  },
  categoryIconSpacer: {
    width: 42,
  },
  colorPickerModalScroll: {
    paddingBottom: space.lg,
    gap: space.sm,
  },
  colorPicker: {
    gap: space.sm,
  },
  colorPickerPreview: {
    alignSelf: "stretch",
  },
  colorPickerPanel: {
    borderRadius: radii.md,
    minHeight: 180,
  },
  colorPickerSlider: {
    borderRadius: 999,
    minHeight: 28,
  },
  imageActionsRow: {
    flexDirection: "row",
    gap: space.sm,
  },
  imageActionTile: {
    flex: 1,
    minHeight: 92,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  imageActionTitle: {
    fontSize: typography.body,
    fontWeight: "600",
  },
  colorPreviewWrap: {
    marginTop: space.sm,
    marginBottom: space.sm,
  },
  colorPreviewFrame: {
    width: "100%",
    height: 36,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  colorPreviewBar: {
    flex: 1,
    width: "100%",
  },
  attachedImagePreviewWrap: {
    marginTop: space.sm,
    marginBottom: space.sm,
  },
  attachedImageFrame: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  attachedImage: {
    ...StyleSheet.absoluteFillObject,
  },
  attachedImageRemoveBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.52)",
    alignItems: "center",
    justifyContent: "center",
  },
  dateBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  dateSheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xl,
    width: "100%",
    maxWidth: SHEET_MAX_WIDTH,
    alignSelf: "center",
  },
  reminderSheet: {
    flexShrink: 1,
    maxHeight: "92%",
  },
  reminderScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  dateSheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: space.sm,
  },
  dateSheetTitle: {
    fontSize: typography.title2,
    fontWeight: "700",
  },
  onlineSearchRow: {
    flexDirection: "row",
    gap: space.sm,
    marginBottom: space.sm,
  },
  onlineSearchInput: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    fontSize: typography.body,
  },
  onlineSearchBtn: {
    width: 48,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  unsplashLink: {
    marginBottom: space.sm,
  },
  unsplashLinkText: {
    fontSize: typography.caption,
    fontWeight: "600",
  },
  onlineGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.sm,
    paddingBottom: space.md,
    justifyContent: "center",
  },
  onlineLoading: {
    width: "100%",
    paddingVertical: space.lg,
  },
  onlineImageTile: {
    width: "48%",
    borderRadius: radii.md,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  onlineImage: {
    width: "100%",
    aspectRatio: 0.65,
  },
  optionList: {
    gap: space.sm,
  },
  reminderDetail: {
    marginTop: space.xs,
  },
  reminderStepperRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.lg,
    marginBottom: space.md,
  },
  reminderStepBtn: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  reminderValueText: {
    fontSize: 28,
    fontWeight: "700",
    minWidth: 48,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  reminderChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.sm,
  },
  reminderChip: {
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  reminderChipText: {
    fontSize: typography.body,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  reminderHint: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.sm,
    marginTop: space.lg,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  reminderHintText: {
    flex: 1,
    fontSize: typography.caption,
    lineHeight: 18,
  },
  optionRow: {
    minHeight: 52,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  optionLabel: {
    fontSize: typography.body,
    fontWeight: "600",
  },
});
