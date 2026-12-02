"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  assessRoute, clockTime, locationLabel, projectFixes, readCombinedCsv, relativeTime,
  type Fix, type MotionMapData, type Sample,
} from "./motion-map-data";
import { AccelerationPlot, GpsPlot } from "./motion-map-plots";

type Selection = { sample: Sample } | { fix: Fix };

function SelectedRecord({ sample, fix }: { sample?: Sample; fix?: Fix }) {
  const gpsTime = sample ? sample.gpsTime : fix?.time;
  const status = sample ? locationLabel[sample.status] : "GPS 관측";
  return (
    <section aria-labelledby="selected-record-title" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="selected-record-title" className="text-lg font-extrabold">선택한 기록</h2>
        <p className={`rounded-full px-2.5 py-1 text-sm font-bold ${sample && sample.status !== "current" ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}`}>
          {status}
        </p>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["진동 측정", sample ? `${relativeTime(sample.elapsed)} · ${clockTime(sample.motionTime)}` : "—"],
          ["진동 크기", sample?.magnitude == null ? "—" : `${sample.magnitude.toFixed(3)} m/s²`],
          ["GPS 측정", gpsTime == null ? "—" : clockTime(gpsTime)],
          ["GPS 수평 정확도", (sample?.accuracy ?? fix?.coords?.accuracy) == null
            ? "—" : `${(sample?.accuracy ?? fix?.coords?.accuracy).toFixed(1)} m`],
          ["시각 차이 (진동 − GPS)", sample?.age == null ? "—" : relativeTime(sample.age / 1000)],
          ["좌표", fix?.coords ? `${fix.coords.lat.toFixed(6)}°, ${fix.coords.lon.toFixed(6)}°` : "—"],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-lg bg-slate-50 px-3 py-2.5">
            <dt className="text-xs font-semibold text-slate-600">{label}</dt>
            <dd className="mt-1 text-sm font-bold break-words tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {sample && sample.status !== "current" && (
        <p className="mt-3 text-sm break-keep text-amber-900">
          이 진동은 지도 좌표에 연결되지 않았습니다.
          {sample.status === "stale" && sample.accuracy > 30 ? " GPS 수평 정확도도 30m를 초과했습니다." : ""}
        </p>
      )}
      {!sample && <p className="mt-3 text-sm text-slate-600">연결 가능한 진동 샘플이 없는 GPS 관측입니다.</p>}
      {sample?.status === "current" && !sample.receiptKnown && (
        <p className="mt-3 text-xs text-slate-600">이전 형식의 CSV로, 위치 수신 시각은 파일에 없습니다.</p>
      )}
    </section>
  );
}

export function MotionMapReview() {
  const [loaded, setLoaded] = useState<{ name: string; data: MotionMapData } | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const attempt = useRef(0);
  const data = loaded?.data;
  const points = useMemo(() => data ? projectFixes(data.fixes) : [], [data]);
  const route = useMemo(() => data ? assessRoute(data.fixes, points) : null, [data, points]);
  const pickedFix = selection && "fix" in selection ? selection.fix : undefined;
  const sample = selection && "sample" in selection ? selection.sample : pickedFix?.firstSample;
  const fix = pickedFix ?? (sample?.status === "current" ? data?.fixesByTime.get(sample.gpsTime) : undefined);
  const focusTime = sample?.elapsed ?? pickedFix?.elapsed;

  async function openFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    const id = ++attempt.current;
    setLoaded(null);
    setSelection(null);
    setError("");
    setReading(true);
    try {
      const content = await file.text();
      if (id !== attempt.current) return;
      const result = readCombinedCsv(content);
      setLoaded({ name: file.name, data: result });
      setSelection({ sample: result.maximum });
    } catch (cause) {
      if (id === attempt.current) setError(cause instanceof Error ? cause.message : "CSV 파일을 읽을 수 없습니다.");
    } finally {
      if (id === attempt.current) setReading(false);
    }
  }

  return (
    <div className="mt-5 space-y-4">
      <section aria-label="분석용 파일 불러오기" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <label className="scenario-button inline-flex min-h-11 cursor-pointer items-center border-emerald-800 bg-emerald-800 text-white hover:bg-emerald-900 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-slate-900">
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={openFile} />
            분석용 CSV 선택
          </label>
          <p role="status" className="min-w-0 text-sm font-semibold break-all text-slate-700">
            {reading ? "CSV를 읽고 있습니다." : loaded?.name ?? "wheelsafe-combined-*.csv"}
          </p>
        </div>
        <p className="mt-2 text-sm leading-relaxed break-keep text-slate-600">파일은 이 브라우저에서 처리합니다. 지도 타일과 위치 전송 없이 좌표를 표시합니다.</p>
        {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm break-keep text-rose-950">{error}</p>}
        {data?.skipped > 0 && (
          <p className="mt-2 text-sm text-amber-900">시간 또는 열 형식이 맞지 않는 {data.skipped}개 행을 제외했습니다.</p>
        )}
      </section>

      {data && (
        <>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["가속도 샘플", `${data.acceleration.length.toLocaleString("ko-KR")}개`],
              ["고유 GPS 갱신", `${data.fixes.length.toLocaleString("ko-KR")}회`],
              ["표시 가능한 좌표", `${points.length.toLocaleString("ko-KR")}개`],
              ["RMS 가속도", `${data.rms.toFixed(3)} m/s²`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 sm:p-4">
                <dt className="text-xs font-semibold text-slate-600">{label}</dt>
                <dd className="mt-1 text-lg font-extrabold text-slate-950 tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <section aria-labelledby="review-acceleration-title" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <h2 id="review-acceleration-title" className="text-lg font-extrabold">가속도 그래프</h2>
              <div className="my-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
                <span className="text-amber-900"><span aria-hidden="true">● </span>최대 피크</span>
                <span className="text-violet-800"><span aria-hidden="true">● </span>큰 진동</span>
              </div>
              <AccelerationPlot data={data} selected={sample} focusTime={focusTime} onSelect={(next) => setSelection({ sample: next })} />
              <p className="mt-2 text-xs leading-relaxed break-keep text-slate-600">
                최대값과 RMS의 두 배 이상인 국소 피크를 표시합니다. 점이나 아래 버튼을 선택하면 같은 시각의 기록을 볼 수 있습니다.
              </p>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="진동 피크 선택">
                {data.peaks.map((peak, index) => (
                  <button key={peak.id} type="button" className="scenario-button aria-pressed:border-emerald-800 aria-pressed:bg-emerald-50"
                    onClick={() => setSelection({ sample: peak })} aria-pressed={sample?.id === peak.id}>
                    {index ? "큰 진동" : "최대 피크"} {relativeTime(peak.elapsed)}
                  </button>
                ))}
              </div>
            </section>

            <div className="min-w-0 lg:col-start-1 lg:row-start-2">
              <SelectedRecord sample={sample} fix={fix} />
            </div>
            <section aria-labelledby="review-gps-title" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
              <h2 id="review-gps-title" className="text-lg font-extrabold">GPS 좌표</h2>
              <p className="my-2 text-xs text-slate-600">오프라인 상대 좌표 · 원의 반지름은 수평 정확도</p>
              <GpsPlot points={points} segments={route.segments} selection={fix?.coords ? fix.time : null}
                onSelect={(next) => setSelection({ fix: next })} />
              <div className={`mt-3 rounded-lg px-3 py-2 text-sm leading-relaxed break-keep ${route.reason ? "bg-amber-50 text-amber-950" : "bg-emerald-50 text-emerald-950"}`}>
                <strong>{route.reason ? "경로 신뢰 불가" : "GPS 관측 순서"}</strong>
                <p>{route.reason || "점선은 오차 범위를 벗어나 연속 수신된 관측 위치의 시간 순서입니다."}</p>
              </div>
              {data.fixes.length > 0 && (
                <ul className="mt-3 max-h-36 space-y-1 overflow-auto" aria-label="고유 GPS 갱신 목록">
                  {data.fixes.map((item, index) => (
                    <li key={item.time}>
                      <button type="button" className="scenario-button flex w-full flex-wrap justify-between gap-x-2 text-left aria-pressed:border-emerald-800 aria-pressed:bg-emerald-50"
                        aria-pressed={fix?.time === item.time} onClick={() => setSelection({ fix: item })}>
                        <span>GPS {index + 1} · {clockTime(item.time)}</span>
                        <span className="shrink-0 text-xs text-slate-600">
                          {item.coords ? `정확도 ${item.coords.accuracy.toFixed(1)} m` : "표시할 좌표 없음"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
