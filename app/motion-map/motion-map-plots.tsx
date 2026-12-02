import { clockTime, relativeTime, type Fix, type MotionMapData, type Sample, type projectFixes } from "./motion-map-data";

const width = 560;
const height = 292;

export function AccelerationPlot({
  data, selected, focusTime, onSelect,
}: {
  data: MotionMapData;
  selected?: Sample | null;
  focusTime?: number;
  onSelect: (sample: Sample) => void;
}) {
  const left = 49, right = 540, top = 27, bottom = 249;
  const span = data.samples.at(-1).elapsed || 1;
  const ceiling = Math.max(0.5, data.maximum.magnitude * 1.12);
  const x = (time: number) => left + time / span * (right - left);
  const y = (value: number) => bottom - value / ceiling * (bottom - top);
  let previous: Sample | null = null;
  const path = data.samples.map((sample) => {
    if (sample.magnitude === null) { previous = null; return ""; }
    const command = previous && sample.elapsed - previous.elapsed < 0.25 ? "L" : "M";
    previous = sample;
    return `${command}${x(sample.elapsed).toFixed(2)},${y(sample.magnitude).toFixed(2)}`;
  }).join(" ");

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="block w-full cursor-crosshair text-slate-600"
        aria-label="측정 시간별 가속도 크기와 선택 가능한 피크"
        onClick={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const svgX = (event.clientX - bounds.left) / bounds.width * width;
          if (svgX < left || svgX > right) return;
          const time = (svgX - left) / (right - left) * span;
          onSelect(data.acceleration.reduce((closest, sample) =>
            Math.abs(sample.elapsed - time) < Math.abs(closest.elapsed - time) ? sample : closest));
        }}>
        <text x={left} y="16" fontSize="14" fill="currentColor">가속도 크기 (m/s²)</text>
        {[0, 0.5, 1].map((fraction) => {
          const value = ceiling * fraction;
          return <g key={fraction}>
            <line x1={left} x2={right} y1={y(value)} y2={y(value)} stroke="#cbd5e1" />
            <text x={left - 8} y={y(value)} dy=".33em" fontSize="14" textAnchor="end" fill="currentColor">{value.toFixed(1)}</text>
          </g>;
        })}
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => (
          <text key={fraction} x={x(span * fraction)} y="271" fontSize="14" textAnchor={fraction === 1 ? "end" : "middle"} fill="currentColor">
            {(span * fraction).toFixed(span >= 30 ? 0 : 1)}초
          </text>
        ))}
        <path d={path} fill="none" stroke="#0f766e" strokeWidth="2" strokeLinejoin="round" />
        {focusTime !== undefined && focusTime >= 0 && focusTime <= span && (
          <line x1={x(focusTime)} x2={x(focusTime)} y1={top} y2={bottom} stroke="#334155" strokeDasharray="5 4" />
        )}
        {selected?.magnitude != null && (
          <circle cx={x(selected.elapsed)} cy={y(selected.magnitude)} r="7" fill="white" stroke="#334155" strokeWidth="2" />
        )}
        {data.peaks.map((peak, index) => (
          <g key={peak.id} role="button" tabIndex={0} className="cursor-pointer outline-offset-2"
            aria-pressed={selected?.id === peak.id}
            aria-label={`${index === 0 ? "최대 피크" : "큰 진동"} ${relativeTime(peak.elapsed)}`}
            onClick={(event) => { event.stopPropagation(); onSelect(peak); }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(peak); }
            }}>
            <circle cx={x(peak.elapsed)} cy={y(peak.magnitude)} r="13" fill="transparent" />
            <circle cx={x(peak.elapsed)} cy={y(peak.magnitude)} r={index === 0 ? 5.5 : 4.5}
              fill={index === 0 ? "#b45309" : "#7c3aed"} stroke="white" strokeWidth="1.2" />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function GpsPlot({
  points, segments, selection, onSelect,
}: {
  points: ReturnType<typeof projectFixes>;
  segments: [number, number][];
  selection: number | null;
  onSelect: (fix: Fix) => void;
}) {
  if (!points.length) return (
    <div className="grid min-h-56 place-items-center rounded-xl border border-slate-200 bg-slate-50 px-5 text-center text-sm leading-relaxed break-keep text-slate-600">
      이 CSV에서 표시할 GPS 좌표를 찾지 못했습니다.
    </div>
  );
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x - point.accuracy);
    maxX = Math.max(maxX, point.x + point.accuracy);
    minY = Math.min(minY, point.y - point.accuracy);
    maxY = Math.max(maxY, point.y + point.accuracy);
  }
  const scale = Math.min((width - 68) / Math.max(12, maxX - minX), (height - 68) / Math.max(12, maxY - minY));
  const x = (value: number) => width / 2 + (value - (minX + maxX) / 2) * scale;
  const y = (value: number) => height / 2 - (value - (minY + maxY) / 2) * scale;
  const pointByTime = new Map(points.map((point) => [point.fix.time, point]));
  const selected = pointByTime.get(selection);
  const scaleLength = 10 ** Math.floor(Math.log10(105 / scale));
  const grids = [50, 100, 150, 200, 250];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="block w-full rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
      aria-label={`표시 가능한 GPS 좌표 ${points.length}개와 수평 정확도 원`}>
      {grids.map((v) => (
        <g key={v} stroke="#e2e8f0">
          <line x1={v * 2} x2={v * 2} y1="0" y2={height} />
          <line x1="0" x2={width} y1={v} y2={v} />
        </g>
      ))}
      {points.map(({ fix, accuracy, x: east, y: north }) => (
        <circle key={fix.time} cx={x(east)} cy={y(north)} r={accuracy * scale}
          fill={fix.firstSample ? "#0d9488" : "#b45309"} fillOpacity="0.10"
          stroke={fix.firstSample ? "#0f766e" : "#a16207"} strokeOpacity="0.55" />
      ))}
      {segments.map(([a, b]) => {
        const start = pointByTime.get(a), end = pointByTime.get(b);
        return <line key={a} x1={x(start.x)} x2={x(end.x)} y1={y(start.y)} y2={y(end.y)}
          stroke="#0f766e" strokeWidth="2" strokeDasharray="5 4" />;
      })}
      {points.map(({ fix, x: east, y: north }, index) => (
        <g key={fix.time} role="button" tabIndex={0} className="cursor-pointer"
          aria-label={`GPS 좌표 ${index + 1} · ${clockTime(fix.time)}`}
          aria-pressed={selection === fix.time} onClick={() => onSelect(fix)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(fix); }
          }}>
          <circle cx={x(east)} cy={y(north)} r="13" fill="transparent" />
          <circle cx={x(east)} cy={y(north)} r="5" fill={fix.firstSample ? "#0f766e" : "#b45309"} stroke="white" strokeWidth="1.5" />
        </g>
      ))}
      {selected && <circle cx={x(selected.x)} cy={y(selected.y)} r="9" fill="none" stroke="#0f172a" strokeWidth="2" pointerEvents="none" />}
      <text x={width - 16} y="22" textAnchor="end" fontSize="15" fontWeight="600" fill="currentColor">북 ↑</text>
      <line x1="17" x2={17 + scaleLength * scale} y1="270" y2="270" stroke="#475569" strokeWidth="2" />
      <text x="17" y="262" fontSize="14" fill="currentColor">{scaleLength}m</text>
    </svg>
  );
}
