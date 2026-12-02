import { GPS_ACCURACY_LIMIT_M, GPS_STALE_AFTER_MS, type GpsMatch, type GpsSnapshot } from "./gps-data";

const statusText = {
  waiting: "위치 권한 또는 첫 위치 갱신을 기다리고 있습니다.",
  stale: "이 측정이 시작되기 전의 위치가 도착했습니다. 새 위치를 기다리고 있습니다.",
  no_signal: "아직 위치를 받지 못했습니다. 위치 권한과 수신 환경을 확인해 주세요.",
  denied: "위치 권한이 거부됐습니다. 진동 측정은 계속 사용할 수 있습니다.",
  timeout: "위치 갱신 시간이 초과됐습니다. 새 위치를 기다리고 있습니다.",
  unavailable: "위치 신호를 사용할 수 없습니다. 기기의 위치 서비스와 수신 환경을 확인해 주세요.",
  unsupported: "이 브라우저는 위치 기록을 지원하지 않습니다.",
  invalid: "받은 위치의 좌표 또는 시각이 유효하지 않습니다.",
};

const freshnessLabel = { not_received: "GPS 미수신", fresh: "GPS 최신", stale: "GPS 오래됨" };

export function formatSampleTime(timestampMs: number) {
  return new Date(timestampMs).toLocaleTimeString("ko-KR", {
    hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3,
  });
}

export function GpsMotionTiming({ match }: { match: GpsMatch | null }) {
  if (!match) return <p className="mt-2 text-sm text-slate-600">이 측정의 GPS 위치 기록이 꺼져 있습니다.</p>;
  const { fix, ageMs, freshness, lowAccuracy, status } = match;
  return (
    <div className="mt-2 space-y-1 text-sm leading-relaxed break-keep tabular-nums">
      <p className="font-semibold">{freshnessLabel[freshness]} · {status === "matched" ? "시간 기준 연결" : "위치 미연결"}</p>
      {fix && (
        <p className="text-slate-700">
          GPS 측정 {formatSampleTime(fix.timestampMs)} · 시각 차이(위치 나이) {(ageMs / 1000).toFixed(3)}초
          {" · "}수평 정확도 {fix.accuracy.toFixed(1)}m
        </p>
      )}
      {!fix && <p className="text-slate-600">해당 시점까지 수신한 위치가 없습니다.</p>}
      {lowAccuracy && <p className="font-medium text-amber-900">수평 정확도가 낮아 분석용 좌표를 비웠습니다.</p>}
      {freshness === "stale" && <p className="font-medium text-amber-900">오래된 위치의 분석용 좌표를 비웠습니다.</p>}
      {status in statusText && status !== "stale" && <p className="text-amber-900">{statusText[status as keyof typeof statusText]}</p>}
    </div>
  );
}

export function GpsRecording({
  gps, collecting, latestMotionTime, canSaveCombined, save,
}: {
  gps: GpsSnapshot | null;
  collecting: boolean;
  latestMotionTime?: number;
  canSaveCombined: boolean;
  save: (kind: "gps" | "combined") => void;
}) {
  const fix = gps?.latest;
  const status = gps?.status;
  const freshness = gps?.freshness ?? "not_received";
  const lowAccuracy = fix && fix.accuracy > GPS_ACCURACY_LIMIT_M;
  const message = !status ? "측정을 시작하면 위치 권한을 요청합니다."
    : status === "received" ? "" : statusText[status];

  return (
    <section aria-labelledby="gps-title" className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="gps-title" className="text-lg font-extrabold">GPS 위치</h2>
        <p className="text-sm text-slate-600">위치 기록 {gps?.count ?? 0}개</p>
      </div>
      <div role="status" className="mt-2 text-sm leading-relaxed break-keep">
        <p className={`font-bold ${freshness === "stale" || lowAccuracy ? "text-amber-900" : "text-slate-800"}`}>
          {gps && !collecting ? "종료 시 상태 · " : ""}{freshnessLabel[freshness]}
        </p>
        {message && <p className="mt-1 text-slate-700">{message}</p>}
        {freshness === "stale" && <p className="mt-1 text-amber-900">오래된 좌표는 분석에 연결하지 않습니다.</p>}
        {lowAccuracy && <p className="mt-1 text-amber-900">수평 정확도가 낮아 이 좌표는 분석에 연결하지 않습니다.</p>}
      </div>
      {fix && (
        <>
          <p className="mt-3 text-xs font-semibold text-slate-600">마지막으로 받은 GPS 원본</p>
          <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-2.5">
              <dt className="text-xs font-semibold text-slate-600">위도</dt>
              <dd className="mt-1 text-sm font-bold tabular-nums">{fix.latitude.toFixed(6)}°</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <dt className="text-xs font-semibold text-slate-600">경도</dt>
              <dd className="mt-1 text-sm font-bold tabular-nums">{fix.longitude.toFixed(6)}°</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <dt className="text-xs font-semibold text-slate-600">수평 정확도</dt>
              <dd className="mt-1 text-sm font-bold tabular-nums">{fix.accuracy.toFixed(1)} m</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <dt className="text-xs font-semibold text-slate-600">위치 갱신 시각</dt>
              <dd className="mt-1 text-sm font-bold tabular-nums">
                {formatSampleTime(fix.timestampMs)}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <dt className="text-xs font-semibold text-slate-600">{collecting ? "위치 경과 시간" : "종료 시 위치 경과"}</dt>
              <dd className="mt-1 text-sm font-bold tabular-nums">{(gps.ageMs / 1000).toFixed(1)}초</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <dt className="text-xs font-semibold text-slate-600">속도</dt>
              <dd className="mt-1 text-sm font-bold tabular-nums">{fix.speed === null ? "제공 안 됨" : `${fix.speed.toFixed(2)} m/s`}</dd>
            </div>
          </dl>
        </>
      )}
      {gps?.motionMatch && latestMotionTime !== undefined && (
        <div className="mt-3 rounded-lg border border-slate-200 px-3 py-2.5">
          <p className="text-sm font-bold">최근 센서 측정 {formatSampleTime(latestMotionTime)}</p>
          <GpsMotionTiming match={gps.motionMatch} />
        </div>
      )}
      <p className="mt-3 text-xs leading-relaxed break-keep text-slate-600">
        분석용 CSV는 센서 측정 시점까지 수신된 위치를 연결합니다. 위치가 {GPS_STALE_AFTER_MS / 1000}초 이상 지났거나
        수평 정확도가 {GPS_ACCURACY_LIMIT_M}m를 초과하면 분석용 좌표를 비웁니다. GPS CSV에는 받은 위치를 보관합니다.
      </p>
      <p id="gps-csv-notice" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm leading-relaxed break-keep text-amber-950">
        <strong>위치 정보 포함</strong> · GPS CSV와 분석용 CSV에는 위도·경도가 포함될 수 있습니다. 측정을 중지한 뒤 저장할 수 있습니다.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className="scenario-button min-h-11" aria-describedby="gps-csv-notice"
          disabled={collecting || !fix} onClick={() => save("gps")}>
          GPS CSV 저장
        </button>
        <button type="button" className="scenario-button min-h-11" aria-describedby="gps-csv-notice"
          disabled={collecting || !gps || !canSaveCombined} onClick={() => save("combined")}>
          분석용 CSV 저장
        </button>
      </div>
    </section>
  );
}
