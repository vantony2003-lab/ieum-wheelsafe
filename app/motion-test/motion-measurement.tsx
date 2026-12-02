"use client";

import { useState } from "react";
import { formatSampleTime, GpsMotionTiming, GpsRecording } from "./gps-recording";
import { MotionChart } from "./motion-chart";
import { CHART_WINDOW_MS, SAMPLE_GAP_MS } from "./motion-data";
import { useMotionMeasurement } from "./use-motion-measurement";

const statusLabel = {
  idle: "측정 대기",
  permission: "센서 권한 확인 중",
  waiting: "센서 신호 대기 중",
  measuring: "측정 중",
  stopped: "측정 중지",
  unavailable: "센서 신호를 사용할 수 없음",
};

function formatNumber(value: number | null | undefined, unit: string) {
  return value == null ? "—" : `${value.toFixed(2)} ${unit}`;
}

export function MotionMeasurement() {
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [chartChoice, setChartChoice] = useState<"auto" | "recent" | "peak">("auto");
  const { status, message, measurement, gps, start, stop, reset, download } = useMotionMeasurement();
  const collecting = status === "waiting" || status === "measuring";
  const busy = collecting || status === "permission";
  const count = measurement?.count ?? 0;
  const peak = measurement?.peakReading;
  const peakWindow = measurement?.peakWindow;
  const showPeakWindow = peakWindow && (chartChoice === "peak" || (chartChoice === "auto" && !busy));
  const chartFrom = showPeakWindow ? peakWindow.fromMs : Math.max(0, (measurement?.elapsedMs ?? 0) - CHART_WINDOW_MS);
  const chartReadings = showPeakWindow ? peakWindow.readings : measurement?.recent ?? [];
  const accelerationStale = collecting && (measurement?.accelerationAgeMs ?? 0) > 1_000;
  const acceleration = accelerationStale ? null : measurement?.latest?.acceleration;
  const magnitude = accelerationStale ? null : measurement?.latest?.magnitude;
  const rotation = measurement?.latest?.rotation;
  const sources = measurement?.sources ?? [];
  const sourceText = sources.length === 0 ? "기록된 가속도 없음"
    : sources.length === 2 ? "기기 제공 · 중력 성분 추정 혼용"
    : sources[0] === "native" ? "기기가 중력을 제외한 가속도"
    : "중력 성분을 추정해 뺀 가속도";
  const missingAcceleration = (measurement?.accelerationAgeMs ?? 0) >= 4_000 && status === "measuring";

  const metrics = [
    { label: "측정 시간", value: measurement ? `${(measurement.elapsedMs / 1000).toFixed(1)} 초` : "—" },
    { label: "실측 샘플링", value: formatNumber(measurement?.hz, "Hz") },
    { label: "순간 가속도", value: formatNumber(magnitude, "m/s²") },
    { label: "최대 가속도", value: formatNumber(measurement?.peak, "m/s²") },
    { label: "RMS 가속도", value: formatNumber(measurement?.rms, "m/s²") },
  ];
  const axisValues = [
    { label: "X축", value: acceleration?.x, unit: "m/s²" },
    { label: "Y축", value: acceleration?.y, unit: "m/s²" },
    { label: "Z축", value: acceleration?.z, unit: "m/s²" },
    { label: "α (alpha)", value: rotation?.alpha, unit: "°/s" },
    { label: "β (beta)", value: rotation?.beta, unit: "°/s" },
    { label: "γ (gamma)", value: rotation?.gamma, unit: "°/s" },
  ];

  return (
    <>
      <section aria-label="측정 제어" className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <p role="status" className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <span aria-hidden="true" className={`size-2 rounded-full ${status === "measuring" ? "bg-emerald-700" : "bg-slate-400"}`} />
          {statusLabel[status]}
        </p>
        <label className="mt-3 flex min-h-11 items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-800">
          <input type="checkbox" checked={gpsEnabled} disabled={busy} aria-describedby="gps-option-help"
            onChange={(event) => setGpsEnabled(event.target.checked)} className="size-4 shrink-0 accent-emerald-800" />
          GPS 위치 기록
        </label>
        <p id="gps-option-help" className="mt-1.5 text-xs leading-relaxed break-keep text-slate-600">
          이 옵션을 켜고 측정을 시작하면 위치 권한을 요청합니다. 측정 전이나 중지 후에 설정할 수 있습니다.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button type="button" onClick={() => { setChartChoice("auto"); start(gpsEnabled); }} disabled={busy}
            className="scenario-button min-h-11 border-emerald-800 bg-emerald-800 text-white hover:bg-emerald-900">
            측정 시작
          </button>
          <button type="button" onClick={stop} disabled={!busy} className="scenario-button min-h-11">
            측정 중지
          </button>
          <button type="button" onClick={() => { reset(); setGpsEnabled(false); }} disabled={status === "idle" && !gpsEnabled} className="scenario-button min-h-11">
            초기화
          </button>
          <button type="button" onClick={() => download("motion")} disabled={count === 0} className="scenario-button min-h-11">
            진동 CSV 저장
          </button>
        </div>
        {message && (
          <p role={status === "unavailable" ? "alert" : "status"}
            className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-relaxed break-keep text-amber-950">
            {message}
          </p>
        )}
        {status === "permission" && (
          <p className="mt-3 text-sm break-keep text-slate-700">권한 요청이 표시되면 동작 센서를 허용해 주세요.</p>
        )}
        <p className="mt-3 text-xs leading-relaxed break-keep text-slate-600">
          측정값은 이 페이지의 브라우저 메모리에만 보관됩니다. 다시 시작하거나 페이지를 닫기 전에 CSV로 저장할 수 있습니다.
        </p>
      </section>

      {(gpsEnabled || gps) && (
        <GpsRecording gps={gps} collecting={busy} latestMotionTime={measurement?.latest?.timestampMs}
          canSaveCombined={count > 0} save={download} />
      )}

      <section aria-labelledby="motion-chart-title" className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="motion-chart-title" className="text-lg font-extrabold">실시간 가속도</h2>
          <p className="text-sm text-slate-600">{showPeakWindow ? "최대 피크 주변 8초" : "최근 8초"}</p>
        </div>
        {peakWindow && (
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="가속도 표시 구간">
            <button type="button" className="scenario-button aria-pressed:border-emerald-800 aria-pressed:bg-emerald-50"
              aria-pressed={!showPeakWindow} onClick={() => setChartChoice("recent")}>최근 8초</button>
            <button type="button" className="scenario-button aria-pressed:border-emerald-800 aria-pressed:bg-emerald-50"
              aria-pressed={Boolean(showPeakWindow)} onClick={() => setChartChoice("peak")}>피크 구간</button>
          </div>
        )}
        <MotionChart fromMs={chartFrom} readings={chartReadings} peakMs={peak?.elapsedMs} />
        {peak && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
            <h3 className="text-sm font-extrabold text-amber-950">
              최대 피크 · {formatNumber(peak.magnitude, "m/s²")} · 시작 후 {(peak.elapsedMs / 1000).toFixed(3)}초
            </h3>
            <p className="mt-1 text-sm text-slate-700 tabular-nums">진동 측정 {formatSampleTime(peak.timestampMs)}</p>
            <GpsMotionTiming match={gps?.peakMatch ?? null} />
          </div>
        )}
        <p className="mt-3 text-sm leading-relaxed break-keep text-slate-700">
          <strong>중력 처리 방식</strong> · {sourceText}
        </p>
        {sources.includes("estimated") && (
          <p className="mt-1 text-xs leading-relaxed break-keep text-slate-600">
            기울기가 빠르게 바뀌거나 가속이 오래 지속되면 중력 추정에 오차가 생길 수 있습니다.
          </p>
        )}
        {missingAcceleration && (
          <p role="status" className="mt-2 text-sm break-keep text-amber-900">
            가속도 값이 비어 있어 그래프에 그릴 수 없습니다. 회전 속도는 값이 있는 경우에 기록합니다.
          </p>
        )}
      </section>

      <section aria-labelledby="motion-metrics-title" className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 id="motion-metrics-title" className="text-lg font-extrabold">측정값</h2>
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {metrics.map(({ label, value }) => (
            <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:p-3" key={label}>
              <dt className="text-xs font-semibold text-slate-600">{label}</dt>
              <dd className="mt-1 text-sm font-bold break-words text-slate-900 tabular-nums sm:text-base">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs leading-relaxed break-keep text-slate-600">
          순간·최대·RMS는 세 축을 합친 가속도 크기입니다. RMS는 측정 중 가속도 크기의 제곱평균제곱근이며,
          Hz는 실제로 수신한 가속도 샘플 간격의 평균으로 계산합니다.
        </p>
        {count > 0 && (
          <p className="mt-2 text-xs leading-relaxed break-keep text-slate-600">
            {SAMPLE_GAP_MS}ms 이상 간격 · 전체 센서 기록 {measurement.sampleGapCount}회 · 가속도 {measurement.accelerationGapCount}회
          </p>
        )}
        <div className="mt-4 grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2 sm:gap-5">
          {["가속도", "자이로 회전 속도"].map((label, index) => (
            <div key={label} className="min-w-0">
              <h3 className="text-sm font-bold text-slate-800">{label}</h3>
              <dl className="mt-2 grid grid-cols-3 gap-2">
                {axisValues.slice(3 * index, 3 * index + 3).map((axis) => (
                  <div key={axis.label} className="min-w-0 rounded-lg bg-slate-50 p-2">
                    <dt className="text-xs font-semibold text-slate-600">{axis.label}</dt>
                    <dd className="mt-1 text-sm font-bold break-words tabular-nums">{formatNumber(axis.value, axis.unit)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        {count > 0 && !measurement?.receivedRotation && (
          <p className="mt-3 text-sm break-keep text-slate-700">이 기기 또는 브라우저에서 회전 속도 값이 제공되지 않았습니다.</p>
        )}
      </section>
      <p className="mt-4 text-sm leading-relaxed break-keep text-slate-600">
        이 화면의 센서 측정값은 기록과 비교에 사용합니다. 지도 추천과 통행 안전 판정에는 사용하지 않습니다.
      </p>
    </>
  );
}
