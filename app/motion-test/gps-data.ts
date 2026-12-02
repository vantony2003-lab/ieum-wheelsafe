import {
  csvFile, finite, milliseconds, MOTION_CSV_COLUMNS, motionCsvRow, utc, type MotionReading, type MotionSnapshot,
} from "./motion-data";

export const GPS_STALE_AFTER_MS = 5_000;
export const GPS_ACCURACY_LIMIT_M = 30;
const GPS_GAP_MS = 10_000;

type GpsIssue = "denied" | "timeout" | "unavailable" | "unsupported" | "invalid" | "stale";
type GpsStatus = "waiting" | "received" | GpsIssue;

type GpsFix = {
  timestampMs: number;
  receivedAtMs: number;
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number | null;
  intervalMs: number | null;
  issueCountAtReceipt: number;
};

export function createGpsSession(startedAtMs: number) {
  return {
    startedAtMs,
    status: "waiting" as GpsStatus,
    fixes: [] as GpsFix[],
    issues: [] as { timestampMs: number; status: GpsIssue }[],
  };
}

export type GpsSession = ReturnType<typeof createGpsSession>;

export function recordGpsIssue(session: GpsSession, status: GpsIssue, now: number) {
  if (session.status !== status) {
    session.issues.push({ timestampMs: now, status });
  }
  session.status = status;
}

export function recordGpsPosition(session: GpsSession, position: GeolocationPosition, receivedAtMs: number) {
  const timestampMs = finite(position.timestamp);
  const latitude = finite(position.coords.latitude);
  const longitude = finite(position.coords.longitude);
  const accuracy = finite(position.coords.accuracy);
  const speed = finite(position.coords.speed);
  if (timestampMs === null || timestampMs > receivedAtMs + 1000 ||
      latitude === null || Math.abs(latitude) > 90 ||
      longitude === null || Math.abs(longitude) > 180 ||
      accuracy === null || accuracy < 0) {
    recordGpsIssue(session, "invalid", receivedAtMs);
    return;
  }
  if (timestampMs < session.startedAtMs) {
    recordGpsIssue(session, "stale", receivedAtMs);
    return;
  }
  const previous = session.fixes.at(-1);
  if (previous && timestampMs <= previous.timestampMs) return;

  const fix = {
    timestampMs, receivedAtMs, latitude, longitude, accuracy,
    speed: speed !== null && speed >= 0 ? speed : null,
    intervalMs: previous ? timestampMs - previous.timestampMs : null,
    issueCountAtReceipt: session.issues.length,
  };
  session.fixes.push(fix);
  session.status = "received";
}

function freshnessOf(ageMs: number | null) {
  if (ageMs === null) return "not_received";
  return ageMs >= GPS_STALE_AFTER_MS ? "stale" : "fresh";
}

function lastBefore<T>(items: T[], time: number, timeOf: (item: T) => number): T | undefined {
  let start = 0;
  let end = items.length;
  while (start < end) {
    const index = Math.floor((start + end) / 2);
    if (timeOf(items[index]) <= time) start = index + 1;
    else end = index;
  }
  return items[start - 1];
}

export function gpsMatchAt(session: GpsSession, time: number) {
  // Both acquisition and receipt must precede the sensor sample.
  const fix = lastBefore(session.fixes, time, (item) => Math.max(item.timestampMs, item.receivedAtMs));
  const issue = lastBefore(session.issues, time, (item) => item.timestampMs);
  const ageMs = fix ? time - fix.timestampMs : null;
  const freshness = freshnessOf(ageMs);
  const lowAccuracy = fix ? fix.accuracy > GPS_ACCURACY_LIMIT_M : null;
  const firstIssueAfterFix = fix && session.issues[fix.issueCountAtReceipt];
  const status = issue && (!fix || (firstIssueAfterFix && firstIssueAfterFix.timestampMs <= time)) ? issue.status
    : !fix ? "no_position"
    : freshness === "stale" ? "stale"
    : lowAccuracy ? "low_accuracy" : "matched";
  return { fix, ageMs, freshness, lowAccuracy, status };
}

export type GpsMatch = ReturnType<typeof gpsMatchAt>;

export function gpsSnapshot(session: GpsSession, now: number, motion: MotionSnapshot) {
  const latest = session.fixes.at(-1) ?? null;
  const ageMs = latest ? Math.max(0, now - latest.timestampMs) : null;
  const status = session.status === "waiting" && now - session.startedAtMs > GPS_GAP_MS ? "no_signal"
    : session.status;
  return {
    status, count: session.fixes.length, latest, freshness: freshnessOf(ageMs), ageMs,
    motionMatch: motion.latest ? gpsMatchAt(session, motion.latest.timestampMs) : null,
    peakMatch: motion.peakReading ? gpsMatchAt(session, motion.peakReading.timestampMs) : null,
  };
}

export type GpsSnapshot = ReturnType<typeof gpsSnapshot>;

const FIX_COLUMNS = [
  "gps_timestamp_utc", "gps_time_epoch_ms", "gps_age_ms",
  "latitude_deg", "longitude_deg", "horizontal_accuracy_m", "speed_m_s",
];

export function gpsCsv(session: GpsSession) {
  return csvFile(
    ["elapsed_s", "gps_quality_at_receive", ...FIX_COLUMNS, "gps_received_utc", "gps_interval_ms", "gps_gap"],
    session.fixes.map((fix) => [
      ((fix.timestampMs - session.startedAtMs) / 1000).toFixed(6),
      freshnessOf(fix.receivedAtMs - fix.timestampMs) === "stale" ? "stale"
        : fix.accuracy > GPS_ACCURACY_LIMIT_M ? "low_accuracy" : "valid",
      utc(fix.timestampMs), milliseconds(fix.timestampMs), milliseconds(Math.max(0, fix.receivedAtMs - fix.timestampMs)),
      fix.latitude, fix.longitude, fix.accuracy, fix.speed,
      utc(fix.receivedAtMs), milliseconds(fix.intervalMs),
      fix.intervalMs === null ? null : Number(fix.intervalMs > GPS_GAP_MS),
    ]),
  );
}

export function joinedCsv(readings: MotionReading[], session: GpsSession) {
  return csvFile(
    [...MOTION_CSV_COLUMNS, "gps_match_status", ...FIX_COLUMNS, "gps_received_utc", "gps_freshness", "gps_accuracy_status"],
    readings.map((reading) => {
      const { fix, ageMs, freshness, lowAccuracy, status } = gpsMatchAt(session, reading.timestampMs);
      const matched = status === "matched";
      return [
        ...motionCsvRow(reading), status,
        fix ? utc(fix.timestampMs) : null, fix ? milliseconds(fix.timestampMs) : null,
        milliseconds(ageMs),
        matched ? fix.latitude : null, matched ? fix.longitude : null,
        fix?.accuracy, matched ? fix.speed : null,
        fix ? utc(fix.receivedAtMs) : null, freshness, lowAccuracy === null ? null : lowAccuracy ? "low_accuracy" : "within_limit",
      ];
    }),
  );
}
