# 이음 · WheelSafe

**전동휠체어 이용자가 이동 전에 계단, 노면 손상, 진동을 확인할 수 있도록 만든 웹 프로토타입입니다.** 경북대 주변의 OpenStreetMap 보행로 탐색, 사진 속 노면 손상 표시, 스마트폰 진동·GPS 기록을 한 서비스에 구현했습니다.

[공개 데모](https://three-ivory-89.vercel.app/) · [계단 회피 길찾기](https://three-ivory-89.vercel.app/daegu-map?demo=stairs) · [보행망 진단](https://three-ivory-89.vercel.app/daegu-map/diagnostics)

**Next.js 16 · TypeScript · Tailwind CSS · OpenStreetMap · FastAPI · YOLO11n-seg**

## 데모에서 바로 확인하기

1. **계단 회피 길찾기**에서 **경로 시연**을 선택합니다. 등록 계단을 피하는 약 139m 경로 후보와 각 구간의 OSM 태그를 확인할 수 있습니다. **구간 차단 시연**을 누르면 후보가 약 226m로 바뀝니다.
2. **노면 AI 탐지**에서 카메라 미리보기를 열 수 있습니다. 사진에서 단차·연석·보도블록 파손·포장도로 파손 후보를 찾고 색 마스크와 신뢰도를 표시하는 추론 기능은 Windows PC의 로컬 AI 서버에서 실행합니다.
3. 스마트폰으로 **진동·GPS 측정**을 열면 가속도를 기록하고 위치 기록을 선택할 수 있습니다. 기록은 CSV로 내보내고 **진동 지도**에서 다시 열어 진동 피크와 위치를 확인할 수 있습니다.

## 구현에서 중점을 둔 세 가지

| 문제 | 구현 및 확인한 동작 |
| --- | --- |
| **경로가 없을 때 이유를 설명하기** | OSM의 보행 방향, 통행 제한, 계단, 층위를 보행 그래프에 반영했습니다. 연결 실패 시 가까운 선분, 보행망 번호, 스냅 거리를 표시해 경로가 단절된 이유를 조사할 수 있습니다. 정문에서 도서관까지 연결할 때 쓰인 내부 도로에는 통행 미확인 표시를 붙였습니다. |
| **사진의 크기가 달라도 마스크 위치 유지하기** | 카메라 한 프레임 또는 JPG·PNG를 브라우저에서 변환하고 2MiB 이하로 줄입니다. FastAPI가 CPU에서 추론하고 원본 프레임과 같은 좌표계의 마스크를 반환합니다. 서버는 PC의 루프백 주소에서만 연결을 받으며 사진은 메모리에서 처리합니다. |
| **GPS 오차가 큰 진동 기록을 구분하기** | 센서 시각까지 수신된 GPS를 연결하고, 위치가 5초 이상 오래됐거나 수평 오차가 30m를 넘으면 분석용 좌표를 비웁니다. 센서 간격과 GPS 품질을 CSV에도 남겨 나중에 어떤 관측을 쓸 수 있는지 확인할 수 있습니다. |

위험 제보 화면은 지도에서 위치·유형·설명·사진을 입력하는 시연입니다. 제보는 현재 페이지의 메모리에 보관됩니다.

## 검증에서 배운 점

- **경로 데이터** · 경북대 시범 추출본의 462개 OSM way와 1,829개 노드를 원본과 대조했습니다. 통행 제한과 층위를 확인하고, 등록 계단을 피하는 시연과 현장 확인이 필요한 후보를 화면에서 구분했습니다. [보행망 연결과 데이터 검증](docs/daegu-routing.md)
- **AI 데이터 품질** · 560장 학습 모델과 584장 학습 모델을 동일한 검증 120장으로 비교했습니다. 전체 Mask mAP50은 **15.92% → 15.65%**였고, 두 모델 모두 신뢰도 0.25에서 보도블록 파손 정답 33건을 탐지하지 못했습니다. 이후 학습 폴리곤 157개를 검수해 실제 파손과 정상 블록을 함께 감싼 라벨, 학습·검증 간 장소 중복을 찾아냈습니다. 재학습 전에 정답 범위와 장소 단위 분리를 먼저 점검할 수 있도록 검수 절차를 마련했습니다.

현재는 경북대 주변의 제한된 시범 데이터로 동작합니다. 경로 후보와 AI 탐지 결과는 현장 확인을 돕는 정보이며 실제 통행 가능 여부를 보증하지 않습니다.

## 로컬에서 실행하기

Node.js 20.9 이상이 필요합니다. Windows PowerShell에서 npm 실행이 제한되면 `npm.cmd`를 사용합니다.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3001
```

[로컬 홈](http://127.0.0.1:3001/)에서 시작합니다. 사전 설정 없이 OSM 경로 시연을 사용할 수 있습니다. 네이버 지도에서 지점을 고르는 기능은 별도 Maps Client ID가 필요합니다. 스마트폰 모션·GPS 측정에는 브라우저가 신뢰하는 HTTPS가 필요합니다. [네이버 지도 환경 설정](docs/daegu-routing.md#네이버-클라우드-설정)

<details>
<summary>로컬 AI 서버와 검사 명령</summary>

사진 분석은 기존 학습 가중치와 CPU용 PyTorch, Ultralytics, Pillow, NumPy 및 FastAPI 의존성이 있는 환경에서 실행합니다. 공개 저장소에는 소스 코드가 포함되며, AI-Hub 원본 데이터와 학습 가중치는 로컬에서 관리합니다. 추론 서버는 기존 모델의 해시와 클래스 순서를 확인합니다. 다른 경로에 보관한 같은 모델은 `WHEELSAFE_MODEL_PATH`로 지정할 수 있습니다. [서버 의존성](local_inference/requirements.txt) · [추론 서버 코드](local_inference/server.py)

```sh
python -m uvicorn local_inference.server:app --host 127.0.0.1 --port 8768
npx tsc --noEmit --incremental false
npm run build
```

서버를 시작한 뒤 [로컬 AI 분석 화면](http://127.0.0.1:3001/camera-test)에서 JPG·PNG를 선택하거나 카메라로 촬영합니다.

</details>

## 코드 보기

| 기능 | 읽기 시작할 파일 |
| --- | --- |
| 계단 회피 탐색과 연결 진단 | [보행 그래프](app/daegu-map/pedestrian-graph.ts) · [출발·도착 연결](app/daegu-map/endpoint-routing.ts) |
| 사진 전처리와 로컬 추론 | [브라우저 분석 화면](app/camera-test/camera-analysis.tsx) · [FastAPI 서버](local_inference/server.py) |
| 진동·위치 연결과 기록 재생 | [센서 기록](app/motion-test/motion-data.ts) · [GPS 품질 규칙](app/motion-test/gps-data.ts) · [진동 지도](app/motion-map/motion-map-review.tsx) |

보행로 데이터는 **© OpenStreetMap contributors**, ODbL 1.0입니다. [OSM 저작권과 출처](https://www.openstreetmap.org/copyright) · [프로젝트 데이터 설명](docs/daegu-routing.md)
