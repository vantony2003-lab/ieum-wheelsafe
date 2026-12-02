"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

const ANALYSIS_URL = "http://127.0.0.1:8768/analyze";
const LOCAL_ORIGINS = ["http://127.0.0.1:3001", "http://localhost:3001"];
const MAX_SIDE = 1280;
const MAX_BYTES = 2 * 1024 * 1024;

type Detection = { label: string; color: string; confidence: number };
type AnalysisResult = {
  width: number;
  height: number;
  detections: Detection[];
  maskPng: string | null;
};
type AnalysisState =
  | { stage: "idle" | "preparing" | "running" }
  | { stage: "finished"; result: AnalysisResult }
  | { stage: "error"; message: string };
type Photo = { source: "camera" } | { source: "file"; name: string };

function isLocalAnalysisOrigin() {
  return LOCAL_ORIGINS.includes(window.location.origin);
}

// The origin only changes when the document is replaced.
const subscribeToOrigin = () => () => {};

function drawPhoto(canvas: HTMLCanvasElement, image: CanvasImageSource, width: number, height: number) {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("사진 미리보기를 만들 수 없습니다.");

  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  // Use the same background for transparent PNG previews and their JPEG requests.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
}

async function encodeJpeg(canvas: HTMLCanvasElement) {
  for (const quality of [0.9, 0.75, 0.5]) {
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!jpeg) throw new Error("사진을 만들 수 없습니다. 다시 시도해 주세요.");
    if (jpeg.size <= MAX_BYTES) return jpeg;
  }
  throw new Error("사진을 2 MiB 이하로 줄일 수 없습니다. 다른 사진을 선택해 주세요.");
}

export function CameraAnalysis({
  videoRef,
  cameraReady,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  cameraReady: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const [state, setState] = useState<AnalysisState>({ stage: "idle" });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const localAnalysis = useSyncExternalStore(subscribeToOrigin, isLocalAnalysisOrigin, () => false);

  function clearPhoto() {
    requestRef.current?.abort();
    requestRef.current = null;
    if (canvasRef.current) canvasRef.current.width = 0;
    setPhoto(null);
    setState({ stage: "idle" });
  }

  useEffect(() => {
    window.addEventListener("pagehide", clearPhoto);
    return () => {
      window.removeEventListener("pagehide", clearPhoto);
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, []);

  async function loadPhoto(file: File) {
    if (requestRef.current) return;
    clearPhoto();
    const operation = new AbortController();
    requestRef.current = operation;
    setState({ stage: "preparing" });

    let bitmap: ImageBitmap | undefined;
    try {
      const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      if (operation.signal.aborted) return;
      const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
      const isPng = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => header[index] === byte);
      if (!isJpeg && !isPng) {
        setState({ stage: "error", message: "JPG 또는 PNG 사진을 선택해 주세요." });
        return;
      }

      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      if (operation.signal.aborted || !canvasRef.current) return;
      drawPhoto(canvasRef.current, bitmap, bitmap.width, bitmap.height);
      setPhoto({ source: "file", name: file.name });
      setState({ stage: "idle" });
    } catch {
      if (!operation.signal.aborted) {
        setState({ stage: "error", message: "사진을 열 수 없습니다. 다른 JPG 또는 PNG 사진을 선택해 주세요." });
      }
    } finally {
      bitmap?.close();
      if (requestRef.current === operation) requestRef.current = null;
    }
  }

  function captureAndAnalyze() {
    if (requestRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
        !video.videoWidth || !video.videoHeight) {
      setState({ stage: "error", message: "카메라 영상이 표시된 뒤 다시 촬영해 주세요." });
      return;
    }
    try {
      drawPhoto(canvas, video, video.videoWidth, video.videoHeight);
      setPhoto({ source: "camera" });
      void analyzePhoto(canvas);
    } catch {
      clearPhoto();
      setState({ stage: "error", message: "카메라 사진을 만들 수 없습니다. 다시 촬영해 주세요." });
    }
  }

  async function analyzePhoto(canvas: HTMLCanvasElement | null) {
    if (requestRef.current || !canvas?.width) return;
    if (!isLocalAnalysisOrigin()) {
      setState({ stage: "error", message: "AI 분석은 이음이 실행 중인 PC에서 할 수 있습니다. PC에서 http://127.0.0.1:3001/camera-test 를 열어 주세요." });
      return;
    }

    const request = new AbortController();
    requestRef.current = request;
    const timeout = window.setTimeout(() => request.abort(), 60_000);
    setState({ stage: "running" });

    try {
      const jpeg = await encodeJpeg(canvas);
      if (requestRef.current !== request) return;

      const response = await fetch(ANALYSIS_URL, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: jpeg,
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        signal: request.signal,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.detail === "string" ? body.detail : "AI 분석에 실패했습니다.");
      }
      const result: AnalysisResult = await response.json();
      if (requestRef.current !== request) return;
      if (result.width !== canvas.width || result.height !== canvas.height) {
        throw new Error("사진과 마스크의 크기가 일치하지 않습니다. 다시 시도해 주세요.");
      }
      setState({ stage: "finished", result });
    } catch (cause) {
      if (requestRef.current !== request) return;
      const message = request.signal.aborted
        ? "AI 분석 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요."
        : cause instanceof TypeError
          ? "PC에서 AI 분석 서버에 연결하지 못했습니다. 이음 AI 서버를 실행한 뒤 같은 사진으로 다시 시도해 주세요."
          : cause instanceof Error ? cause.message : "AI 분석에 실패했습니다.";
      setState({ stage: "error", message });
    } finally {
      window.clearTimeout(timeout);
      if (requestRef.current === request) requestRef.current = null;
    }
  }

  if (!localAnalysis) {
    return (
      <section aria-labelledby="analysis-title" className="mt-5 rounded-xl border border-slate-300 bg-white p-3 shadow-sm sm:p-5">
        <h2 id="analysis-title" className="text-lg font-extrabold">사진 AI 분석 지원 상태</h2>
        <p className="mt-1 text-sm leading-relaxed break-keep text-slate-700">
          이 주소에서는 사진 AI 분석을 지원하지 않습니다. 사진 AI 분석은 이음 AI 서버를 함께 실행한 개발 PC에서 사용할 수 있습니다.
        </p>
      </section>
    );
  }

  const result = state.stage === "finished" ? state.result : null;
  const busy = state.stage === "preparing" || state.stage === "running";
  return (
    <section aria-labelledby="analysis-title" className="mt-5 rounded-xl border border-slate-300 bg-white p-3 shadow-sm sm:p-5">
      <h2 id="analysis-title" className="text-lg font-extrabold">사진 AI 분석</h2>
      <p className="mt-1 text-sm leading-relaxed break-keep text-slate-700">
        스마트폰에서는 카메라를 미리 볼 수 있습니다. 사진 분석은 이음이 실행 중인 PC에서 진행합니다.
      </p>
      <details className="mt-2 text-sm text-slate-700">
        <summary className="cursor-pointer font-semibold">PC에서 AI 분석하는 방법</summary>
        <p className="mt-1 leading-relaxed break-keep">
          이음 AI 서버를 실행한 PC에서 <a href="http://127.0.0.1:3001/camera-test" className="font-semibold text-emerald-900 underline">PC용 분석 화면</a>을
          열고 JPG·PNG를 선택한 뒤 AI 분석을 누르세요.
        </p>
      </details>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={captureAndAnalyze} disabled={!cameraReady || busy}
          className="scenario-button min-h-11 border-emerald-800 bg-emerald-800 text-white hover:bg-emerald-900">
          촬영 및 AI 분석
        </button>
      </div>
      <div className="mt-4 border-t border-slate-200 pt-4">
        <h3 className="text-sm font-extrabold">사진 업로드 및 AI 분석</h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="scenario-button relative inline-flex min-h-11 items-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-slate-900">
            JPG·PNG 사진 선택
            <input type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" disabled={busy}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void loadPhoto(file);
              }} />
          </label>
          <button type="button" onClick={() => void analyzePhoto(canvasRef.current)}
            disabled={photo?.source !== "file" || busy}
            className="scenario-button min-h-11 border-emerald-800 bg-emerald-800 text-white hover:bg-emerald-900">
            AI 분석
          </button>
          {(photo || state.stage === "preparing") && (
            <button type="button" onClick={clearPhoto} className="scenario-button min-h-11">
              사진 지우기
            </button>
          )}
        </div>
        {photo?.source === "file" && <p className="mt-2 text-sm break-all text-slate-700">{photo.name}</p>}
      </div>
      <div hidden={!photo} className="relative mt-3 overflow-hidden rounded-lg bg-slate-950">
        <canvas ref={canvasRef} role="img" aria-label={photo?.source === "file" ? "선택한 사진 미리보기" : "촬영한 사진"}
          className="block h-auto w-full" />
        {result?.maskPng && (
          <img src={`data:image/png;base64,${result.maskPng}`} alt="탐지 후보의 색상 마스크"
            className="pointer-events-none absolute inset-0 h-full w-full" />
        )}
      </div>
      {state.stage === "error" && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm break-keep text-rose-900">{state.message}</p>
      )}
      <div role="status" className="text-sm text-slate-700">
        {state.stage === "preparing" && <p className="mt-3">사진 미리보기를 준비 중입니다…</p>}
        {state.stage === "running" && <p className="mt-3">PC에서 사진을 분석 중입니다…</p>}
        {result && (result.detections.length === 0 ? (
          <p className="mt-3 font-bold">탐지된 후보 없음 · 안전함을 의미하지 않음</p>
        ) : (
          <>
            <p className="mt-3 font-bold">탐지 후보 {result.detections.length}개</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {result.detections.map(({ label, color, confidence }, index) => (
                <li key={index} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5">
                  <span aria-hidden="true" className="size-3 rounded-sm" style={{ backgroundColor: color }} />
                  <span>{label} · 신뢰도 {(confidence * 100).toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          </>
        ))}
      </div>
    </section>
  );
}
