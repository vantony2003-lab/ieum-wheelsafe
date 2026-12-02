import { sampleInterval, vibrationProfiles } from "./vibration-data";

const intensityTicks = [100, 75, 50, 25, 0];

type ChartRoute = { id: string; color: string; risk: number };

export function VibrationChart({ route }: { route?: ChartRoute }) {
  const profile = route && vibrationProfiles[route.id];

  return (
    <section id="vibration-analysis" aria-labelledby="vibration-title" className="mt-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 id="vibration-title" className="text-xl font-extrabold tracking-tight">노면 진동 분석</h2>
      <p className="mt-1 text-sm leading-relaxed break-keep text-slate-600">
        가상 진동 데이터 기반 시뮬레이션으로, 실제 측정 및 AI 분석 결과가 아닙니다.
      </p>
      {route && profile ? <VibrationPlot route={route} profile={profile} /> : (
        <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          경로 카드를 선택하면 해당 경로의 가상 진동 그래프를 볼 수 있습니다.
        </p>
      )}
    </section>
  );
}

function VibrationPlot({ route, profile }: {
  route: ChartRoute;
  profile: NonNullable<(typeof vibrationProfiles)[string]>;
}) {
  const { samples, spikes, summary } = profile;
  const lastIndex = samples.length - 1;
  const duration = lastIndex * sampleInterval;
  const timeTicks = [0, duration / 4, duration / 2, duration * 3 / 4, duration];
  const points = samples.map((value, index) => `${index / lastIndex * 100},${100 - value}`);

  return (
    <figure data-vibration-route={route.id} className="mt-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 className="flex items-center gap-2 font-extrabold">
          <span aria-hidden="true" className="size-2.5 rounded-full" style={{ backgroundColor: route.color }} />
          경로 {route.id} 진동 강도
        </h3>
        <span className="flex items-center gap-1.5 text-sm font-semibold text-rose-800">
          <span aria-hidden="true" className="h-1 w-4 rounded-full bg-[#b51631]" /> 진동 급증 {spikes.length}곳
        </span>
      </div>
      <div aria-hidden="true" className="mt-4">
        <p className="mb-2 text-sm font-semibold text-slate-700">진동 강도(임의 단위)</p>
        <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2">
          <div className="relative h-44 text-right text-xs tabular-nums text-slate-600 sm:h-56">
            {intensityTicks.map((tick) => (
              <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - tick}%` }}>{tick}</span>
            ))}
          </div>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="block h-44 w-full overflow-visible rounded-sm bg-slate-50 sm:h-56">
            {intensityTicks.map((tick) => (
              <line key={tick} x1="0" x2="100" y1={100 - tick} y2={100 - tick} stroke="#cbd5e1" vectorEffect="non-scaling-stroke" />
            ))}
            {timeTicks.map((tick) => (
              <line key={tick} x1={tick / duration * 100} x2={tick / duration * 100} y1="0" y2="100" stroke="#e2e8f0" vectorEffect="non-scaling-stroke" />
            ))}
            <polyline points={points.join(" ")} fill="none" stroke={route.color} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {spikes.map(([start, end]) => (
              <polyline key={start} data-vibration-spike points={points.slice(start, end + 1).join(" ")} fill="none" stroke="#b51631" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <div className="relative col-start-2 mt-2 h-4 text-xs tabular-nums text-slate-600">
            {timeTicks.map((tick) => (
              <span key={tick} className="absolute -translate-x-1/2" style={{ left: `${tick / duration * 100}%` }}>{tick}</span>
            ))}
          </div>
        </div>
        <p className="mt-2 text-center text-sm font-semibold text-slate-700">가상 주행 시간(초)</p>
      </div>
      <figcaption aria-live="polite" className="mt-4 rounded-xl bg-slate-50 px-3 py-3 text-sm leading-relaxed break-keep text-slate-700">
        <p><strong>경로 {route.id} · 진동 급증 {spikes.length}곳</strong> {summary}</p>
        <dl className="mt-3 space-y-2 border-t border-slate-200 pt-3">
          <div>
            <dt className="font-bold text-slate-900">가상 진동 데이터</dt>
            <dd>위 그래프는 시간에 따른 진동을 보여 주는 고정 합성 데이터를 사용합니다.</dd>
          </div>
          <div>
            <dt className="font-bold text-slate-900">사전 설정된 가상 노면 위험도 · {route.risk}/100</dt>
            <dd>경로 비교와 추천에 쓰이는 별도의 시연용 점수입니다. 그래프의 진동 데이터에서 계산하지 않습니다.</dd>
          </div>
        </dl>
      </figcaption>
    </figure>
  );
}
