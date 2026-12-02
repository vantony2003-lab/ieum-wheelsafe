// 시연 전용 가상 데이터. 좌표는 SVG 지도 안의 단위로만 사용합니다.
export const mapSize = { width: 800, height: 380 };

export const places = [
  { name: "경북대학교 정문", mapLabel: "정문", x: 96, y: 270 },
  { name: "경북대학교 중앙도서관", mapLabel: "중앙도서관", x: 704, y: 110 },
] as const;

export const buildings = [
  { name: "학생회관", x: 110, y: 77, width: 132, height: 65 },
  { name: "강의동", x: 320, y: 55, width: 134, height: 86 },
  { name: "연구동", x: 551, y: 30, width: 96, height: 65 },
  { name: "체육관", x: 78, y: 166, width: 118, height: 64 },
  { name: "본관", x: 298, y: 211, width: 141, height: 68 },
  { name: "복지관", x: 509, y: 229, width: 151, height: 60 },
  { name: "", x: 666, y: 40, width: 91, height: 60 },
];

export const lawns = [
  { x: 208, y: 200, width: 65, height: 77 },
  { x: 518, y: 151, width: 145, height: 62, label: "잔디광장" },
  { x: 327, y: 338, width: 234, height: 27 },
  { x: 95, y: 338, width: 163, height: 27 },
];

const connectingWalkways = [
  "M48 270 H96 M96 322 H52",
  "M93 154 H490 V110 H704 V356",
  "M252 154 V175 M252 270 V322 M490 175 V322",
];

type Hazard = {
  id: string;
  type: string;
  description: string;
  segment: string;
  x: number;
  y: number;
};

type Route = {
  id: string;
  label: string;
  color: string;
  tint: string;
  distance: number;
  risk: number;
  path: string;
  hazards: Hazard[];
};

export const routes: Route[] = [
  {
    id: "A",
    label: "짧은 거리",
    color: "#215bd6",
    tint: "#edf3ff",
    distance: 420,
    risk: 75,
    path: "M96 270 H252 V175 H490 V110 H704",
    hazards: [
      {
        id: "A-1",
        type: "보도블록 단차",
        description: "체육관 옆 보행로의 보도블록 경계에 높이 차가 있는 것으로 설정했습니다.",
        segment: "M252 241 V210",
        x: 252,
        y: 226,
      },
      {
        id: "A-2",
        type: "노면 파손",
        description: "본관 북쪽 보행로의 표면이 갈라져 바퀴가 흔들릴 수 있는 구간입니다.",
        segment: "M351 175 H391",
        x: 371,
        y: 175,
      },
      {
        id: "A-3",
        type: "진동 발생",
        description: "연구동 앞 보행로에 요철이 반복되어 주행 중 진동이 발생하는 구간입니다.",
        segment: "M563 110 H605",
        x: 584,
        y: 110,
      },
    ],
  },
  {
    id: "B",
    label: "낮은 노면 위험도",
    color: "#087858",
    tint: "#e6f5ed",
    distance: 530,
    risk: 16,
    path: "M96 270 V322 H704 V110",
    hazards: [
      {
        id: "B-1",
        type: "진동 발생",
        description: "복지관 남쪽 보행로의 포장 이음매를 지날 때 짧은 진동이 발생하는 구간입니다.",
        segment: "M491 322 H531",
        x: 511,
        y: 322,
      },
    ],
  },
  {
    id: "C",
    label: "가상 대체 경로",
    color: "#7134ad",
    tint: "#f5edff",
    distance: 610,
    risk: 28,
    path: "M96 270 H48 V17 H771 V110 H704",
    hazards: [
      {
        id: "C-1",
        type: "진동 발생",
        description: "가상 캠퍼스 서쪽 보행로의 포장 이음매에서 짧은 진동이 발생하는 것으로 설정했습니다.",
        segment: "M48 96 V136",
        x: 48,
        y: 116,
      },
    ],
  },
];

export const walkways = [...connectingWalkways, ...routes.map((route) => route.path)];

export const constructionZones = [
  { routeId: "B", x: 704, y: 246, segment: "M704 223 V269" },
  { routeId: "C", x: 771, y: 70, segment: "M771 49 V91" },
];

export const demoRiskLimit = 60;

export const scenarios = {
  normal: { blocked: [] },
  construction: { blocked: ["B"] },
  detourClosed: { blocked: ["B", "C"] },
} satisfies Record<string, { blocked: string[] }>;

export type Scenario = keyof typeof scenarios;

export function getScenarioRoutes(scenario: Scenario) {
  const { blocked } = scenarios[scenario];
  return routes.map((route) => ({ ...route, passable: !blocked.includes(route.id) }));
}

export function recommendRoute(available: ReturnType<typeof getScenarioRoutes>) {
  return available
    .filter((route) => route.passable && route.risk < demoRiskLimit)
    .sort((a, b) => a.risk - b.risk)[0];
}
