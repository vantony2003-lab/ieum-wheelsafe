"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Coordinate } from "./pedestrian-graph";

const hazardTypes = ["계단", "단차", "노면 파손", "공사·장애물"] as const;
const photoTypes = ["image/jpeg", "image/png", "image/webp"];
const maxPhotoBytes = 5 * 1024 * 1024;

export type ReportInput = {
  type: (typeof hazardTypes)[number];
  description: string;
  photo: File | null;
};

export type HazardReport = ReportInput & {
  id: number;
  point: Coordinate;
  status: "검토 대기";
};

export type ReportDraft = { point: Coordinate | null };

function ReportPhoto({ photo }: { photo: File }) {
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    const url = URL.createObjectURL(photo);
    image.src = url;
    return () => {
      image.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [photo]);

  return <img ref={imageRef} alt="제보에 첨부한 사진" className="mt-3 max-h-64 max-w-full rounded-lg object-contain" />;
}

export function HazardReports({ draft, reports, selectedId, onCancel, onRegister, onSelect }: {
  draft: ReportDraft | null;
  reports: HazardReport[];
  selectedId: number | null;
  onCancel: () => void;
  onRegister: (input: ReportInput) => void;
  onSelect: (id: number) => void;
}) {
  const [error, setError] = useState("");
  const [photoSelected, setPhotoSelected] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const selected = reports.find((report) => report.id === selectedId);

  function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft?.point) return;
    const data = new FormData(event.currentTarget);
    const type = hazardTypes.find((value) => value === data.get("type"));
    const description = String(data.get("description") ?? "").trim();
    const attachment = data.get("photo");
    const photo = attachment instanceof File && attachment.name ? attachment : null;
    if (!type || !description) {
      setError("위험 유형을 고르고 설명을 입력해 주세요.");
      return;
    }
    if (photo && (!photoTypes.includes(photo.type) || photo.size === 0 || photo.size > maxPhotoBytes)) {
      setError("5MB 이하의 JPG, PNG 또는 WebP 사진을 선택하거나 첨부를 빼 주세요.");
      return;
    }
    setError("");
    onRegister({ type, description, photo });
  }

  return (
    <section id="hazard-reports" aria-labelledby="hazard-reports-title" className="mt-3 scroll-mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
      <h3 id="hazard-reports-title" className="text-base font-extrabold">노면 위험 제보 시연</h3>
      <p className="mt-1 text-sm leading-relaxed break-keep text-slate-700">
        제보는 이 페이지의 메모리에만 남습니다. 사진과 위치는 서버로 전송되지 않으며, 새로고침하면 지워집니다. 제보는 경로 계산이나 차단에 반영되지 않습니다.
      </p>
      {draft && (
        <div className="mt-3 rounded-lg border border-violet-200 bg-white p-3">
          {draft.point ? (
            <form aria-label="노면 위험 제보 등록" onSubmit={register} className="space-y-3">
              <p className="text-sm font-semibold break-keep text-violet-900" role="status">
                선택 위치 {draft.point.lat.toFixed(5)}, {draft.point.lng.toFixed(5)} · 지도를 다시 누르면 위치를 바꿀 수 있습니다.
              </p>
              <label className="block text-sm font-semibold">
                위험 유형
                <select name="type" required defaultValue="" className="mt-1 block min-h-11 w-full rounded-lg border border-slate-400 bg-white px-2 text-base">
                  <option value="" disabled>유형 선택</option>
                  {hazardTypes.map((type) => <option key={type}>{type}</option>)}
                </select>
              </label>
              <label className="block text-sm font-semibold">
                설명
                <textarea name="description" required maxLength={300} rows={3} placeholder="어떤 위험을 확인했는지 적어 주세요."
                  className="mt-1 block w-full rounded-lg border border-slate-400 bg-white px-2 py-2 text-base" />
              </label>
              <label className="block text-sm font-semibold">
                사진 첨부 (선택)
                <input ref={photoInput} type="file" name="photo" accept={photoTypes.join(",")}
                  onChange={(event) => { setPhotoSelected(Boolean(event.currentTarget.files?.length)); setError(""); }}
                  className="mt-1 block w-full min-w-0 text-base file:mr-2 file:min-h-11 file:rounded-lg file:border file:border-slate-400 file:bg-white file:px-2" />
              </label>
              {photoSelected && <button type="button" className="scenario-button min-h-11" onClick={() => {
                if (photoInput.current) photoInput.current.value = "";
                setPhotoSelected(false);
                setError("");
              }}>첨부 빼기</button>}
              {error && <p role="alert" className="break-keep text-sm font-medium text-rose-800">{error}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="scenario-button min-h-11 border-violet-800 bg-violet-800 text-white hover:bg-violet-900">제보 후보 등록</button>
                <button type="button" className="scenario-button min-h-11" onClick={onCancel}>제보 취소</button>
              </div>
            </form>
          ) : <button type="button" className="scenario-button min-h-11" onClick={onCancel}>제보 취소</button>}
        </div>
      )}
      {reports.length ? (
        <ul aria-label="제보 후보 목록" className="mt-3 space-y-2">
          {reports.map((report) => <li key={report.id}>
            <button type="button" onClick={() => onSelect(report.id)} aria-pressed={selectedId === report.id}
              className="scenario-button min-h-11 w-full text-left aria-pressed:border-violet-800 aria-pressed:bg-violet-100">
              제보 {report.id} · {report.type} · {report.status}
            </button>
          </li>)}
        </ul>
      ) : <p className="mt-2 text-sm text-slate-700">이 페이지에서 등록한 제보가 없습니다.</p>}
      {selected && (
        <div aria-label="선택한 제보 상세" className="mt-3 rounded-lg border border-violet-200 bg-white p-3 text-sm text-slate-800">
          <p role="status" className="font-extrabold">제보 {selected.id} · {selected.type} · {selected.status}</p>
          <p className="mt-1">위치 {selected.point.lat.toFixed(5)}, {selected.point.lng.toFixed(5)}</p>
          <p className="mt-2 whitespace-pre-wrap break-words">{selected.description}</p>
          {selected.photo && <ReportPhoto photo={selected.photo} />}
        </div>
      )}
    </section>
  );
}
