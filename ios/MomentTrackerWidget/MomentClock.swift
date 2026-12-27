import Foundation

/// Counts a moment inside the widget, so the numbers move on while the app is
/// closed. Same rules as in the app: src/features/moments/domain/momentSpan.ts
/// and buildWidgetText in src/widgets/widgetSnapshot.ts. Change them together.
struct MomentClock {
  struct Text: Equatable {
    var primary: String
    var primaryUnit: String
    var subLabel: String
    var sinceUntil: String
  }

  struct Tick {
    let date: Date
    let text: Text
  }

  enum Unit: String, CaseIterable {
    case years, months, weeks, days, hours, minutes, seconds

    func name(for count: Int) -> String {
      let plural = rawValue.prefix(1).uppercased() + rawValue.dropFirst()
      return count == 1 ? String(plural.dropLast()) : plural
    }
  }

  let target: Date
  /// nil means "auto": the largest parts, such as "2 weeks, 3 days, 4 hours".
  let unit: Unit?
  let calendar: Calendar

  init?(targetDateTime: String?, displayUnit: String?, calendar: Calendar = .current) {
    guard
      let targetDateTime, let displayUnit,
      let target = Self.parse(targetDateTime)
    else {
      return nil
    }
    let unit = Unit(rawValue: displayUnit)
    guard unit != nil || displayUnit == "auto" else { return nil }
    self.target = target
    // Seconds would always look stale in a widget; minutes are the smallest unit.
    self.unit = unit == .seconds ? .minutes : unit
    self.calendar = calendar
  }

  private static func parse(_ value: String) -> Date? {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let date = formatter.date(from: value) { return date }
    formatter.formatOptions = [.withInternetDateTime]
    return formatter.date(from: value)
  }

  // MARK: - Text

  func text(at now: Date) -> Text {
    let sinceUntil = target <= now ? "Since" : "Until"
    let atLeastOneMinute = Text(
      primary: "1", primaryUnit: "Minute", subLabel: "", sinceUntil: sinceUntil)

    guard let unit else {
      let rows = parts(at: now).filter { $0.count > 0 }
      guard let first = rows.first else { return atLeastOneMinute }
      return Text(
        primary: Self.format(first.count),
        primaryUnit: first.unit.name(for: first.count),
        subLabel: rows.dropFirst().prefix(2)
          .map { "\(Self.format($0.count)) \($0.unit.name(for: $0.count).lowercased())" }
          .joined(separator: ", "),
        sinceUntil: sinceUntil)
    }

    let count = count(in: unit, at: now)
    if unit == .minutes && count == 0 { return atLeastOneMinute }
    return Text(
      primary: Self.format(count),
      primaryUnit: unit.name(for: count),
      subLabel: "",
      sinceUntil: sinceUntil)
  }

  private static func format(_ count: Int) -> String {
    count.formatted(.number)
  }

  // MARK: - Counting

  /// 31 Jan to 28 Feb is one month, as February ends there.
  private func fullMonths(from start: Date, to end: Date) -> Int {
    let a = calendar.dateComponents([.year, .month], from: start)
    let b = calendar.dateComponents([.year, .month], from: end)
    let months = (b.year! - a.year!) * 12 + (b.month! - a.month!)
    return adding(months, .month, to: start) > end ? months - 1 : months
  }

  /// By the local clock, so a day with a time change is still one day.
  private func fullDays(from start: Date, to end: Date) -> Int {
    let days = calendar.dateComponents(
      [.day], from: calendar.startOfDay(for: start), to: calendar.startOfDay(for: end)
    ).day!
    return adding(days, .day, to: start) > end ? days - 1 : days
  }

  private func adding(_ count: Int, _ component: Calendar.Component, to date: Date) -> Date {
    calendar.date(byAdding: component, value: count, to: date) ?? date
  }

  private func parts(at now: Date) -> [(unit: Unit, count: Int)] {
    let start = min(target, now)
    let end = max(target, now)
    let months = fullMonths(from: start, to: end)
    let afterMonths = adding(months, .month, to: start)
    let days = fullDays(from: afterMonths, to: end)
    let rest = Int(end.timeIntervalSince(adding(days, .day, to: afterMonths)) + 0.0005)
    return [
      (.years, months / 12),
      (.months, months % 12),
      (.weeks, days / 7),
      (.days, days % 7),
      (.hours, rest / 3600),
      (.minutes, rest % 3600 / 60),
    ]
  }

  /// A countdown in days or longer compares dates only: the evening before, the
  /// event is "1 day" away, not "0 days".
  private func count(in unit: Unit, at now: Date) -> Int {
    let isPast = target <= now
    let seconds = Int(abs(now.timeIntervalSince(target)) + 0.0005)
    let start = isPast ? target : calendar.startOfDay(for: now)
    let end = isPast ? now : calendar.startOfDay(for: target)
    switch unit {
    case .seconds: return seconds
    case .minutes: return seconds / 60
    case .hours: return seconds / 3600
    case .days: return fullDays(from: start, to: end)
    case .weeks: return fullDays(from: start, to: end) / 7
    case .months: return fullMonths(from: start, to: end)
    case .years: return fullMonths(from: start, to: end) / 12
    }
  }

  // MARK: - Timeline

  /// The text now and at each later point where it changes: at most `limit`
  /// entries, and not further ahead than a week.
  func ticks(from now: Date, limit: Int) -> [Tick] {
    var ticks = [Tick(date: now, text: text(at: now))]
    let horizon = now.addingTimeInterval(7 * 86400)
    var date = now
    while ticks.count < limit {
      date = nextPossibleChange(after: date)
      guard date <= horizon else { break }
      let next = text(at: date)
      if next != ticks[ticks.count - 1].text {
        ticks.append(Tick(date: date, text: next))
      }
    }
    return ticks
  }

  /// The numbers can only change a whole number of minutes (or hours) away from
  /// the target, or at midnight. Always later than `date`.
  func nextPossibleChange(after date: Date) -> Date {
    let step: TimeInterval = showsMinutes(at: date) ? 60 : 3600
    let offset = date.timeIntervalSince(target)
    var next = target.addingTimeInterval((offset / step + 1e-6).rounded(.down) * step + step)
    // A countdown still says "5 minutes" with exactly 5 left; it changes right after.
    if next < target { next.addTimeInterval(1) }
    if next <= date { next.addTimeInterval(step) }
    let midnight = adding(1, .day, to: calendar.startOfDay(for: date))
    return min(next, midnight)
  }

  private func showsMinutes(at date: Date) -> Bool {
    guard let unit else {
      return parts(at: date).filter { $0.unit != .minutes && $0.count > 0 }.count < 3
    }
    return unit == .minutes
  }
}
