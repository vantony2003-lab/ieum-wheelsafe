type Tags = Record<string, string>;

const highwayTypes: Record<string, string> = {
  footway: "일반 보행로",
  path: "용도가 세분화되지 않은 소로",
  pedestrian: "보행자 중심 도로",
  living_street: "보행자와 차량이 공유하는 생활도로",
  corridor: "실내 통로",
  service: "시설 진입·내부 도로",
};

export function isExplicitFootAllowed(value?: string) {
  return value === "yes" || value === "designated" || value === "permissive";
}

export function isOsmStairway(tags: Tags) {
  return tags.highway === "steps" || tags.steps === "yes" || Number(tags.step_count) > 0;
}

export function isOsmCrossing(tags: Tags) {
  return (tags.highway === "footway" || tags.highway === "path") && tags.footway === "crossing";
}

export function describeOsmWay(tags: Tags) {
  if (isOsmStairway(tags)) return "등록 계단";
  if (tags.highway === "footway" || tags.highway === "path") {
    if (tags.footway === "sidewalk") return "독립 보도";
    if (isOsmCrossing(tags)) return "횡단보도";
    if (tags.footway === "traffic_island") return "횡단보도 교통섬 통로";
  }
  return highwayTypes[tags.highway] ?? (tags.highway ? "기타 도로·통로" : "도로 유형 미기록");
}

export function describeFootAccess(tags: Tags) {
  switch (tags.foot) {
    case "yes": return "보행 허용 기록";
    case "designated": return "보행용으로 지정된 기록";
    case "permissive": return "관리자가 보행을 허용한 기록";
    case "no": return "보행 금지 기록";
    case "use_sidepath": return "별도 보행로 이용 지시";
    default: return tags.foot ? "원본 보행 조건 확인 필요" : "보행 접근 태그 미기록";
  }
}
