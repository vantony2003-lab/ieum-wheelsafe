import type { Metadata } from "next";
import Link from "next/link";
import { MotionMeasurement } from "./motion-measurement";

export const metadata: Metadata = {
  title: "진동·GPS 측정 | 이음",
  description: "스마트폰의 가속도와 회전 속도를 실시간으로 측정합니다.",
};

export default function MotionTestPage() {
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <span className="text-xl font-extrabold tracking-tight">이음</span>
          <div className="flex flex-wrap justify-end gap-2">
            <Link href="/motion-map" className="scenario-button inline-flex items-center">진동 지도</Link>
            <Link href="/" className="scenario-button inline-flex min-h-11 items-center">홈으로</Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 pt-6 pb-10 sm:px-8 sm:pt-8">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">진동·GPS 측정</h1>
        <p className="mt-2 text-sm leading-relaxed break-keep text-slate-700">
          스마트폰의 진동을 기록합니다. 위치도 남기려면 GPS 위치 기록을 켜세요. 방향이나 거치 위치가 바뀌면 값이 달라지므로,
          휴대폰을 단단히 고정하고 처음 1초는 움직이지 마세요.
        </p>
        <MotionMeasurement />
      </main>
    </>
  );
}
