import { CHART_WINDOW_MS, type MotionReading } from "./motion-data";

const axes = [
  { key: "x", label: "X축", color: "#1d4ed8", dash: undefined },
  { key: "y", label: "Y축", color: "#047857", dash: "6 3" },
  { key: "z", label: "Z축", color: "#7e22ce", dash: "2 3" },
] as const;

export function MotionChart({ fromMs, readings, peakMs }: { fromMs: number; readings: MotionReading[]; peakMs?: number }) {
  const visible = readings.filter((reading) => reading.acceleration !== null);
  const from = fromMs;
  const showPeak = peakMs !== undefined && peakMs >= from && peakMs <= from + CHART_WINDOW_MS;
  const left = 51;
  const right = 462;
  const top = 12;
  const bottom = 167;
  const peak = visible.reduce((max, { acceleration }) => {
    if (!acceleration) return max;
    return Math.max(max, Math.abs(acceleration.x), Math.abs(acceleration.y), Math.abs(acceleration.z));
  }, 0);
  const limit = Math.max(0.5, Math.ceil(2.2 * peak) / 2);
  const px = (ms: number) => left + (ms - from) / CHART_WINDOW_MS * (right - left);
  const py = (value: number) => top + (limit - value) / (2 * limit) * (bottom - top);
  const timeMarks = [from, from + CHART_WINDOW_MS / 2, from + CHART_WINDOW_MS];

  return (
    <>
      <ul aria-label="그래프 범례" className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
        {axes.map(({ label, color, dash }) => (
          <li key={label} className="flex items-center gap-1.5" style={{ color }}>
            <svg width="20" height="10" aria-hidden="true">
              <line x1="0" y1="5" x2="20" y2="5" stroke="currentColor" strokeWidth="2.5" strokeDasharray={dash} />
            </svg>
            {label}
          </li>
        ))}
        {showPeak && (
          <li className="flex items-center gap-1.5 text-amber-900">
            <span aria-hidden="true">▼</span> 최대 피크
          </li>
        )}
      </ul>
      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-2 py-3 sm:px-4">
        <p className="ml-1 text-xs font-medium text-slate-600">가속도 (m/s²)</p>
        {visible.length === 0 ? (
          <p className="grid min-h-36 place-items-center px-2 text-center text-sm break-keep text-slate-600 sm:min-h-44">
            표시할 가속도 샘플이 없습니다.
          </p>
        ) : (
          <svg viewBox="0 0 480 195" role="img"
            aria-label={`기기 X·Y·Z축 가속도, ${(from / 1000).toFixed(1)}초부터 8초간${showPeak ? ", 최대 피크 표시" : ""}`}
            className="mx-auto mt-1 block w-full max-w-3xl text-slate-700">
            {[-limit, 0, limit].map((value) => (
              <g key={value}>
                <line x1={left} y1={py(value)} x2={right} y2={py(value)}
                  stroke={value === 0 ? "#94a3b8" : "#cbd5e1"} />
                <text x={left - 6} y={py(value)} dy=".33em" textAnchor="end" fontSize="15" fill="currentColor">{value}</text>
              </g>
            ))}
            {timeMarks.map((time, index) => (
              <text key={time} x={px(time)} y={bottom + 22} fontSize="15" fill="currentColor"
                textAnchor={index === 0 ? "start" : index === timeMarks.length - 1 ? "end" : "middle"}>
                {(time / 1000).toFixed(from === 0 ? 0 : 1)}
              </text>
            ))}
            {axes.map(({ key, color, dash }) => {
              let previous: number | null = null;
              const path: string[] = [];
              for (const reading of readings) {
                if (!reading.acceleration) {
                  previous = null;
                  continue;
                }
                const command = previous === null || reading.elapsedMs - previous > 450 ? "M" : "L";
                path.push(`${command}${px(reading.elapsedMs).toFixed(2)},${py(reading.acceleration[key]).toFixed(2)}`);
                previous = reading.elapsedMs;
              }
              const latest = visible.at(-1)!;
              return (
                <g key={key}>
                  <path d={path.join(" ")} fill="none" stroke={color} strokeWidth="2"
                    strokeDasharray={dash} strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx={px(latest.elapsedMs)} cy={py(latest.acceleration![key])} r="2.4" fill={color} />
                </g>
              );
            })}
            {showPeak && (
              <g transform={`translate(${px(peakMs)} 0)`}>
                <title>최대 피크 · {(peakMs / 1000).toFixed(3)}초</title>
                <line x1="0" x2="0" y1={top} y2={bottom} stroke="#92400e" strokeWidth="2" strokeDasharray="4 4" />
                <path d={`M-5 ${top} H5 L0 ${top + 8} Z`} fill="#92400e" />
              </g>
            )}
          </svg>
        )}
        <p className="text-center text-xs font-medium text-slate-600">측정 경과 시간 (초)</p>
      </div>
    </>
  );
}
