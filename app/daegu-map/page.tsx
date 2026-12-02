import type { Metadata } from "next";
import Link from "next/link";
import { DaeguRouting } from "./daegu-routing";

export const metadata: Metadata = {
  title: "계단 회피 길찾기 | 이음",
  description: "경북대 주변의 지도에 기록된 보행로에서 계단을 제외한 후보를 찾습니다.",
};

export default async function DaeguMapPage({ searchParams }: PageProps<"/daegu-map">) {
  const { demo } = await searchParams;
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <span className="text-xl font-extrabold tracking-tight">이음</span>
          <Link href="/" className="scenario-button inline-flex min-h-11 items-center">홈으로</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-10 sm:px-8 sm:pt-8">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">계단 회피 길찾기</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed break-keep text-slate-700">
          경북대 주변의 실제 보행로를 탐색합니다. 네이버 지도에서 지점을 고르면 아래 OpenStreetMap 보행로 지도에 결과가 표시됩니다.
        </p>
        <DaeguRouting clientId={process.env.NEXT_PUBLIC_NAVER_MAPS_CLIENT_ID?.trim()} demoRequested={demo === "stairs"} />
      </main>
    </>
  );
}
