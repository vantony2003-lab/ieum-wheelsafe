type VibrationProfile = {
  // 각 값은 5초 간격의 고정 합성 샘플입니다.
  samples: readonly number[];
  // 인덱스 범위는 급증 구간의 양쪽 끝을 포함합니다.
  spikes: readonly (readonly [start: number, end: number])[];
  summary: string;
};

export const sampleInterval = 5;

export const vibrationProfiles: Readonly<Partial<Record<string, VibrationProfile>>> = {
  A: {
    samples: [13, 16, 14, 18, 24, 82, 29, 17, 14, 19, 26, 91, 33, 18, 15, 19, 16, 24, 38, 86, 30, 17, 19, 15, 14],
    spikes: [[4, 6], [10, 12], [18, 20]],
    summary: "평소에는 진동이 낮지만, 보도블록 단차, 노면 파손, 요철이 있는 구간을 지날 때마다 진동이 크게 증가합니다.",
  },
  B: {
    samples: [9, 10, 8, 11, 9, 10, 8, 9, 11, 8, 10, 9, 10, 12, 15, 38, 14, 10, 9, 11, 8, 9, 10, 8, 9],
    spikes: [[14, 16]],
    summary: "대부분의 구간에서 진동이 낮고 일정합니다. 복지관 남쪽 보행로의 포장 이음매에서만 진동이 짧게 증가합니다.",
  },
  C: {
    samples: [12, 14, 13, 16, 20, 27, 54, 25, 17, 15, 17, 16, 19, 16, 14, 18, 15, 17, 16, 14, 16, 15, 13, 14, 12],
    spikes: [[5, 7]],
    summary: "가상 대체 경로에서는 캠퍼스 서쪽 보행로의 포장 이음매에서 진동이 한 차례 증가한 뒤 낮은 수준으로 돌아옵니다.",
  },
};
