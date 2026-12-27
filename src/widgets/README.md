# Home screen widgets

## Architecture

| Platform | Configuration | Data |
|----------|---------------|------|
| **iOS 17+** | Long press → Edit Widget (`AppIntentConfiguration`) | App Group: `moments-catalog.json`, `snapshots/{id}.json` |
| **Android** | Long press → Configure activity, or tap placeholder | AsyncStorage bindings + snapshots |

The main app calls `syncAllWidgets()` after load and when moments change. That rebuilds the catalog and snapshot files, then reloads widget UIs.

## iOS flow

1. `syncWidgetCatalog` writes catalog + per-moment JSON into the App Group.
2. `WidgetMomentConfigurationIntent` stores **Display** (recent / specific) and optional **Moment** per widget instance.
3. `PreviewProvider` resolves the moment id and loads the matching snapshot file.
4. Unconfigured placeholders: iOS — “Press and hold, then Edit Widget…”; Android — “Tap or press and hold, then Widget settings…”. iOS placeholders are not tappable; configured widgets open `momenttracker://moment/{id}`.

## Android flow

1. `widgetBindings` maps `widgetId` → `momentId`.
2. `previewWidgetHandler` renders from cached snapshots.
3. `WidgetConfigurationEntry` binds a moment when the user configures.

## Native bridge (iOS)

`WidgetSnapshotBridge`: `setSnapshotForMoment`, `removeSnapshotForMoment`, `setCatalogJson`, `setImageForMoment`, `removeImageForMoment`, `reloadTimelines`, `setProState`.

Background images: the picked photo is downscaled (`widgetImageService`) and, on
iOS, copied into the App Group `widget-images/` dir (the widget can't read the
app's private storage); on Android it's embedded as a base64 `data:` URI in the
snapshot. The widget draws it with a dark scrim so white text stays readable.

Rebuild native code after bridge changes: `yarn ios`.

## Pro gating (multiple widgets)

Free users get one widget (`FREE_WIDGET_LIMIT`); more is a Pro feature.

- **Android:** `WidgetSlotGate` wraps the config picker. Re-configuring an
  already-bound widget is allowed; binding a *new* widget beyond the limit shows
  an upgrade notice instead of the picker. Pro state is read from the cached
  entitlement (`isProCached`).
- **iOS:** the widget extension can't run the picker, so the widget itself
  decides. `setProState(isPro)` stores the entitlement in the App Group
  (`ProProvider` → `setWidgetProStateOnIos`). For non-Pro users
  `WidgetSnapshotSharedStorage.widgetsLocked()` counts the placed widgets **that
  have a moment**; if there is more than one, they render an upgrade notice.
  Empty widgets must not count: iOS keeps reporting the empty one from before
  the moment was chosen, which used to lock a free user's only widget.

## Refresh cadence

Seconds are never shown in a widget. **Minutes is the smallest unit**; seconds
appear only on the moment detail screen.

A snapshot holds the finished text *and* `targetDateTime` + `displayUnit`, so a
widget can count on by itself while the app is closed. The counting rules live
in `src/features/moments/domain/momentSpan.ts`; the iOS widget has the same
rules in `ios/MomentTrackerWidget/MomentClock.swift`. **Change both together.**

- **iOS (WidgetKit):** `PreviewProvider` hands the system a list of entries, one
  for every moment the number changes (up to 120, or 30 with a photo because
  each entry stores the photo again). The number then changes on time without a
  refresh. The next list is requested when the last entry is due.
- **Android:** the system calls the widget every 30 minutes
  (`updatePeriodMillis`, the shortest it allows), and `recountPayload()` counts
  again from the stored date. A minutes widget can be up to 30 minutes behind.
- Both also refresh through `syncAllWidgets()`: when the app starts, when it
  comes back from the background and when moments change.

Snapshots written by older versions have no date. They keep their stored text
until the app is opened once; only for them `widgetRefreshSeconds()` still sets
the refresh time on iOS.

Because exact-minute precision isn't guaranteed, the widget rounds up to a
minimum of **"1 minute"** rather than ever showing "0".
