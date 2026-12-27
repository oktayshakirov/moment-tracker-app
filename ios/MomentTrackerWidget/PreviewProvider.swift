import AppIntents
import WidgetKit

struct PreviewProvider: AppIntentTimelineProvider {
  typealias Entry = PreviewEntry
  typealias Intent = WidgetMomentConfigurationIntent

  func placeholder(in context: Context) -> PreviewEntry {
    entry(from: WidgetSnapshotStorage.placeholder())
  }

  func snapshot(for configuration: WidgetMomentConfigurationIntent, in context: Context) async -> PreviewEntry {
    await entry(for: configuration)
  }

  func timeline(for configuration: WidgetMomentConfigurationIntent, in context: Context) async -> Timeline<PreviewEntry> {
    let payload = payload(for: configuration)
    let locked = await WidgetSnapshotSharedStorage.widgetsLocked()

    // Count ahead, so the widget keeps moving while the app is closed. A photo is
    // stored again with every entry, so widgets with one get fewer entries.
    if let clock = MomentClock(
      targetDateTime: payload.targetDateTime, displayUnit: payload.displayUnit)
    {
      let hasPhoto = !(payload.backgroundImageName ?? "").isEmpty
      let ticks = clock.ticks(from: Date(), limit: hasPhoto ? 30 : 120)
      let entries = ticks.map { entry(from: payload, date: $0.date, text: $0.text, locked: locked) }
      let nextUpdate = clock.nextPossibleChange(after: ticks[ticks.count - 1].date)
      return Timeline(entries: entries, policy: .after(nextUpdate))
    }

    let nextUpdate = Date().addingTimeInterval(TimeInterval(max(60, payload.refreshIntervalSeconds)))
    return Timeline(entries: [entry(from: payload, locked: locked)], policy: .after(nextUpdate))
  }

  private func entry(for configuration: WidgetMomentConfigurationIntent) async -> PreviewEntry {
    let payload = payload(for: configuration)
    let clock = MomentClock(
      targetDateTime: payload.targetDateTime, displayUnit: payload.displayUnit)
    let now = Date()
    return entry(
      from: payload, date: now, text: clock?.text(at: now),
      locked: await WidgetSnapshotSharedStorage.widgetsLocked())
  }

  private func payload(for configuration: WidgetMomentConfigurationIntent) -> WidgetSnapshotPayload {
    WidgetConfigurationResolver.momentId(for: configuration)
      .flatMap { WidgetSnapshotStorage.load(momentId: $0) }
      ?? WidgetSnapshotStorage.placeholder()
  }

  private func entry(
    from payload: WidgetSnapshotPayload,
    date: Date = Date(),
    text: MomentClock.Text? = nil,
    locked: Bool = false
  ) -> PreviewEntry {
    PreviewEntry(
      date: date,
      configured: payload.configured,
      momentId: payload.momentId,
      title: payload.title,
      primary: text?.primary ?? payload.primary,
      primaryUnit: text?.primaryUnit ?? payload.primaryUnit,
      subLabel: text?.subLabel ?? payload.subLabel,
      sinceUntil: text?.sinceUntil ?? payload.sinceUntil,
      backgroundColor: payload.backgroundColor,
      backgroundImageName: payload.backgroundImageName,
      locked: locked
    )
  }
}
