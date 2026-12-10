FROM python:3.11-slim-bookworm AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /build

RUN python -m pip install --upgrade pip

RUN python -m pip install \
    --timeout 120 \
    --retries 10 \
    --resume-retries 10 \
    torch==2.9.1 torchvision==0.24.1 \
    --index-url https://download.pytorch.org/whl/cu128

COPY requirements.txt .

RUN python -m pip install -r requirements.txt \
    && python -m pip check

# 只清除 bytecode，保留標頭檔及 GPU 函式庫。
RUN find /usr/local/lib/python3.11/site-packages \
    -type d -name __pycache__ -prune -exec rm -rf {} + \
    && find /usr/local/lib/python3.11/site-packages \
    -type f -name '*.pyc' -delete


FROM python:3.11-slim-bookworm AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MODEL_PATH=/opt/models/qwen3-vl-4b \
    HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    PORT=8080

WORKDIR /app

COPY --from=builder \
    /usr/local/lib/python3.11/site-packages/ \
    /usr/local/lib/python3.11/site-packages/

COPY main.py inference.py recognition_schemas.py prompt.txt ./

RUN useradd --create-home --uid 10001 appuser

USER appuser

EXPOSE 8080

CMD ["sh", "-c", "exec python -m uvicorn main:app --host 0.0.0.0 --port \"$PORT\" --workers 1"]
