import type { Metadata } from "next";
import Link from "next/link";
import { DiagnosticMap } from "./diagnostic-map";

export const metadata: Metadata = {
  title: "경북대 연결 단절 진단 | 이음",
  description: "경북대 정문과 중앙도서관 사이의 보행망 단절 근거를 확인합니다.",
};

export default function DiagnosticsPage() {
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <span className="text-xl font-extrabold tracking-tight">이음</span>
          <Link href="/daegu-map" className="scenario-button inline-flex items-center">대구 보행로로 돌아가기</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-10 sm:px-8 sm:pt-8">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">경북대 연결 단절 진단</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed break-keep text-slate-700">
          정문에서 중앙도서관까지 연결되지 않는 이유를 원본 OSM 기록으로 살펴봅니다.
        </p>
        <DiagnosticMap />
      </main>
    </>
  );
}
