"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CameraAnalysis } from "./camera-analysis";

type CameraStatus = "idle" | "starting" | "live";

function cameraError(error: unknown) {
  switch (error instanceof DOMException ? error.name : "") {
    case "NotAllowedError":
    case "SecurityError":
      return "카메라 권한이 차단되었습니다. 브라우저의 사이트 설정에서 카메라를 허용한 뒤 다시 시작해 주세요.";
    case "NotFoundError":
      return "사용할 수 있는 카메라가 없습니다. 기기의 카메라 연결을 확인해 주세요.";
    case "NotReadableError":
    case "AbortError":
      return "카메라를 열 수 없습니다. 카메라를 사용하는 다른 앱이나 탭을 닫고 다시 시도해 주세요.";
    default:
      return "카메라 영상을 시작하지 못했습니다. 카메라를 다시 시작해 주세요.";
  }
}

export default function CameraTestPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestRef = useRef(0);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [error, setError] = useState("");
  const [cameraLabel, setCameraLabel] = useState("");

  function releaseCamera() {
    requestRef.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }

  useEffect(() => {
    function onPageHide() {
      releaseCamera();
      setStatus("idle");
    }

    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      releaseCamera();
    };
  }, []);

  async function startCamera() {
    setError("");
    if (!window.isSecureContext) {
      setError("카메라를 사용하려면 HTTPS 주소로 접속해 주세요. PC에서는 localhost도 사용할 수 있습니다.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("이 브라우저는 카메라 기능을 지원하지 않습니다. 기기의 기본 브라우저에서 다시 시도해 주세요.");
      return;
    }

    const request = ++requestRef.current;
    setStatus("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      const video = videoRef.current;
      if (request !== requestRef.current || !video) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      track.addEventListener("ended", () => {
        if (request !== requestRef.current) return;
        releaseCamera();
        setStatus("idle");
        setError("카메라 연결이 끊겼습니다. 카메라를 다시 시작해 주세요.");
      }, { once: true });
      video.srcObject = stream;
      await video.play();
      if (request !== requestRef.current) return;

      const facing = track.getSettings().facingMode;
      setCameraLabel(facing === "environment" ? "후면 카메라 작동 중" :
        facing === "user" ? "전면 카메라 작동 중 · 후면 카메라 선택 여부를 확인해 주세요" :
        "카메라 작동 중 · 영상에서 카메라 방향을 확인해 주세요");
      setStatus("live");
    } catch (cause) {
      if (request !== requestRef.current) return;
      releaseCamera();
      setStatus("idle");
      setError(cameraError(cause));
    }
  }

  function stopCamera() {
    releaseCamera();
    setStatus("idle");
  }

  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <span className="text-xl font-extrabold tracking-tight">이음</span>
          <Link href="/" className="scenario-button inline-flex min-h-11 items-center">홈으로</Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-6 pb-10 sm:px-8">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">노면 AI 탐지</h1>
        <p className="mt-2 text-sm leading-relaxed break-keep text-slate-700">
          카메라로 노면을 미리 볼 수 있습니다. 개발 PC에서 확인한 AI 탐지 후보는 현장에서 직접 확인해 주세요.
        </p>
        <section aria-label="카메라 미리보기" className="mt-5 rounded-xl border border-slate-300 bg-white p-3 shadow-sm sm:p-5">
          <div className="relative aspect-[4/3] max-h-[60dvh] w-full overflow-hidden rounded-lg bg-slate-950">
            <video ref={videoRef} autoPlay muted playsInline
              aria-label="실시간 카메라 영상" className="absolute inset-0 h-full w-full object-contain" />
            {status !== "live" && (
              <p className="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-sm font-medium text-slate-200">
                {status === "starting" ? "카메라 연결을 기다리는 중입니다." : "카메라가 꺼져 있습니다."}
              </p>
            )}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" disabled={status !== "idle"} onClick={startCamera}
              className="scenario-button min-h-11 border-emerald-800 bg-emerald-800 text-white hover:bg-emerald-900">
              카메라 시작
            </button>
            <button type="button" disabled={status === "idle"} onClick={stopCamera}
              className="scenario-button min-h-11">
              카메라 중지
            </button>
          </div>
          <p role="status" className="mt-2 text-sm break-keep text-slate-700">
            {status === "live" ? cameraLabel : status === "starting" ? "권한 요청이 표시되면 카메라를 허용해 주세요." : ""}
          </p>
          {error && <p role="alert" className="mt-2 rounded-lg bg-rose-50 p-3 text-sm break-keep text-rose-900">{error}</p>}
        </section>
        <CameraAnalysis videoRef={videoRef} cameraReady={status === "live"} />
      </main>
    </>
  );
}
