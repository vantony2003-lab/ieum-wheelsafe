import type { Metadata } from "next";
import Link from "next/link";
import { MotionMapReview } from "./motion-map-review";

export const metadata: Metadata = {
  title: "진동 지도 | 이음",
  description: "진동과 GPS 기록을 시간 기준으로 살펴봅니다.",
};

export default function MotionMapPage() {
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <span className="text-xl font-extrabold tracking-tight">이음</span>
          <Link href="/motion-test" className="scenario-button inline-flex items-center">진동 측정으로 돌아가기</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-10 sm:px-8 sm:pt-8">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">진동 지도</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed break-keep text-slate-700">
          진동 측정에서 저장한 분석용 CSV를 열어 GPS 관측 위치와 가속도 피크를 같은 시간 기준으로 확인합니다.
        </p>
        <MotionMapReview />
      </main>
    </>
  );
}
