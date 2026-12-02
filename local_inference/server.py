"""Loopback-only inference for a single camera frame."""

import asyncio
import base64
import hashlib
import io
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from PIL import Image, UnidentifiedImageError

ALLOWED_ORIGINS = ("http://127.0.0.1:3001", "http://localhost:3001")
MAX_BYTES = 2 * 1024 * 1024
MAX_SIDE = 1280
MODEL_SHA256 = "e6029e0253317a6423dc3bc6bf6b7bac72b60ca96a500516d987f73dd24115df"
CLASSES = {
    0: ("sidegap_out", "단차 후보", "#c95b0b", (201, 91, 11, 144)),
    1: ("outcurb_rectangle", "연석", "#1d63d8", (29, 99, 216, 144)),
    2: ("block_state_broken", "보도블록 파손", "#792ac7", (121, 42, 199, 144)),
    3: ("paved_state_broken", "포장도로 파손", "#c91b45", (201, 27, 69, 144)),
}
LOGGER = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(app: FastAPI):
    local_dir = Path(os.environ["LOCALAPPDATA"]) / "WheelSafe"
    default_model = (
        local_dir / "ai-training/local/west186-runs/main30-20261124-004838/train/weights/best.pt"
    )
    model_path = Path(os.environ.get("WHEELSAFE_MODEL_PATH", str(default_model)))
    with model_path.open("rb") as weights:
        if hashlib.file_digest(weights, "sha256").hexdigest() != MODEL_SHA256:
            raise RuntimeError("The weights do not match the selected WheelSafe 30-epoch model.")

    config_dir = local_dir / "inference" / "config"
    config_dir.mkdir(parents=True, exist_ok=True)
    os.environ["YOLO_CONFIG_DIR"] = str(config_dir)
    os.environ["YOLO_OFFLINE"] = "true"
    os.environ["MPLCONFIGDIR"] = str(config_dir / "matplotlib")

    import torch
    from ultralytics import YOLO, settings

    settings.update({"sync": False})
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    model = YOLO(str(model_path), task="segment")
    if model.names != {index: entry[0] for index, entry in CLASSES.items()}:
        raise RuntimeError("The model class names do not match the WheelSafe mask palette.")

    app.state.model = model
    app.state.inference_lock = asyncio.Lock()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1"])
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["POST"],
    allow_headers=["Content-Type"],
)


@app.get("/health")
def health():
    return {"status": "ok", "service": "wheelsafe-inference", "device": "cpu"}


def predict(model, jpeg: bytearray):
    try:
        with Image.open(io.BytesIO(jpeg), formats=["JPEG"]) as source:
            width, height = source.size
            if max(width, height) > MAX_SIDE:
                raise HTTPException(413, "사진의 가로 또는 세로 길이가 너무 큽니다.")
            photo = source.convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(400, "JPEG 사진을 읽을 수 없습니다. 다시 촬영해 주세요.") from None

    try:
        result = model.predict(
            photo, device="cpu", imgsz=640, conf=0.25, retina_masks=True,
            max_det=20, save=False, verbose=False,
        )[0]
    finally:
        # Ultralytics reuses its predictor, which also holds the last input and result.
        predictor = model.predictor
        if predictor is not None:
            predictor.dataset = None
            predictor.batch = None
            predictor.results = None
    if len(result.boxes) == 0:
        return {"width": width, "height": height, "detections": [], "maskPng": None}

    if result.masks is None:
        raise RuntimeError("The segmentation model returned detections without masks")
    masks = result.masks.data.cpu().numpy().astype(bool)
    scores = result.boxes.conf.cpu().tolist()
    class_ids = result.boxes.cls.int().cpu().tolist()
    if masks.shape != (len(scores), height, width):
        raise RuntimeError("Unexpected segmentation mask shape")

    overlay = np.zeros((height, width, 4), dtype=np.uint8)
    detections = []
    # Paint higher-confidence masks last where candidates overlap.
    for index in sorted(range(len(scores)), key=scores.__getitem__):
        _, label, color, rgba = CLASSES[class_ids[index]]
        overlay[masks[index]] = rgba
        detections.append({"label": label, "color": color, "confidence": scores[index]})

    with io.BytesIO() as png:
        Image.fromarray(overlay).save(png, format="PNG")
        return {
            "width": width, "height": height,
            "detections": detections[::-1],
            "maskPng": base64.b64encode(png.getvalue()).decode("ascii"),
        }


@app.post("/analyze")
async def analyze(request: Request):
    if request.client is None or request.client.host != "127.0.0.1":
        raise HTTPException(403, "PC에서만 분석할 수 있습니다.")
    if request.headers.get("origin") not in ALLOWED_ORIGINS:
        raise HTTPException(403, "WheelSafe 로컬 페이지에서만 분석할 수 있습니다.")
    if request.headers.get("content-type") != "image/jpeg":
        raise HTTPException(415, "JPEG 사진만 분석할 수 있습니다.")

    size = request.headers.get("content-length")
    if size is not None and int(size) > MAX_BYTES:
        raise HTTPException(413, "사진이 너무 큽니다. 다시 촬영해 주세요.")

    lock = request.app.state.inference_lock
    if lock.locked():
        raise HTTPException(409, "다른 사진을 분석 중입니다. 잠시 후 다시 시도해 주세요.")
    async with lock:
        jpeg = bytearray()
        async for chunk in request.stream():
            if len(jpeg) + len(chunk) > MAX_BYTES:
                raise HTTPException(413, "사진이 너무 큽니다. 다시 촬영해 주세요.")
            jpeg.extend(chunk)

        try:
            result = await run_in_threadpool(predict, request.app.state.model, jpeg)
        except HTTPException:
            raise
        except Exception as error:
            LOGGER.error("WheelSafe inference failed (%s)", type(error).__name__)
            raise HTTPException(500, "AI 분석에 실패했습니다. 잠시 후 다시 시도해 주세요.") from None

    return JSONResponse(result, headers={"Cache-Control": "no-store"})
