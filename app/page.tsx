import Link from "next/link";

const features = [
  { href: "/daegu-map", title: "계단 회피 길찾기", description: "경북대 주변에서 지도에 기록된 계단을 피하는 보행 경로를 찾아보세요.", mode: "실제 지도 · 경북대 주변", primary: true },
  { href: "/camera-test", title: "노면 AI 탐지", description: "카메라로 노면을 미리 보세요. 사진 AI 분석은 개발 PC에서 지원합니다.", mode: "공개 사이트는 카메라 미리보기 지원" },
  { href: "/motion-test", title: "진동·GPS 측정", description: "스마트폰으로 진동과 위치를 기록하고 CSV로 저장하세요.", mode: "스마트폰 센서" },
];

export default function Home() {
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-4 sm:px-8">
          <span className="text-xl font-extrabold tracking-tight">이음</span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-6 pb-10 sm:px-8 sm:pt-10">
        <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance break-keep text-slate-950 sm:text-5xl">
          이동의 장벽을 넘어, 더 나은 길을 잇다.
        </h1>
        <p className="mt-3 max-w-xl text-base leading-relaxed text-pretty break-keep text-slate-600">
          지도에 등록된 계단을 피하는 경로를 탐색하고, AI와 스마트폰 센서로 노면 상태를 분석합니다.
        </p>
        <nav aria-label="주요 기능" className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4">
          {features.map(({ href, title, description, mode, primary }) => (
            <Link key={href} href={href} className={`relative block rounded-2xl border p-4 pr-12 shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 sm:p-5 sm:pr-12 ${primary
              ? "border-emerald-900 bg-emerald-900 text-white hover:bg-emerald-950 sm:col-span-2"
              : "border-slate-200 bg-white text-slate-950 hover:border-emerald-600 hover:bg-emerald-50"}`}>
              <span className={`block text-xs font-bold ${primary ? "text-emerald-100" : "text-slate-600"}`}>{mode}</span>
              <span className={`mt-1 block font-extrabold tracking-tight ${primary ? "text-2xl sm:text-3xl" : "text-xl"}`}>{title}</span>
              <span className={`mt-1 block text-sm leading-relaxed break-keep ${primary ? "text-emerald-50" : "text-slate-600"}`}>{description}</span>
              <span aria-hidden="true" className="absolute top-4 right-4 text-xl sm:top-5 sm:right-5">→</span>
            </Link>
          ))}
        </nav>
        <p className="mt-5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed break-keep text-slate-700">
          경로와 AI 결과는 이동 전 참고 정보입니다. 실제 출입구, 연석과 노면 상태는 현장에서 확인해 주세요.
        </p>
        <Link href="/route-demo" className="mt-2 inline-flex min-h-11 items-center rounded text-sm font-semibold text-slate-600 underline underline-offset-4 hover:text-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
          가상 경로 시뮬레이션(발표용)
        </Link>
      </main>
    </>
  );
}
