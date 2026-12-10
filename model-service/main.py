import asyncio
from contextlib import asynccontextmanager
from io import BytesIO
import logging
from threading import Lock

import torch
from fastapi import FastAPI, HTTPException, Request
from PIL import Image, UnidentifiedImageError
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from inference import MODEL_ID, MealRecognizer, RecognizerBusy

logger = logging.getLogger(__name__)
MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}


def create_app(recognizer_factory=MealRecognizer, *, model_id=MODEL_ID):
    @asynccontextmanager
    async def lifespan(app):
        app.state.recognizer = await run_in_threadpool(recognizer_factory)
        app.state.admission = Lock()
        app.state.inference_task = None
        try:
            yield
        finally:
            if app.state.inference_task is not None:
                await asyncio.gather(app.state.inference_task, return_exceptions=True)
            del app.state.recognizer

    app = FastAPI(title="RenalPlate Model Service", version="0.1.0", lifespan=lifespan)

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.post("/recognize")
    async def recognize_meal(request: Request):
        # Admit one request before parsing or handing work to the thread pool.
        admission = request.app.state.admission
        if not admission.acquire(blocking=False):
            raise HTTPException(503, "Image recognition is busy. Try again.")
        try:
            # Starlette can briefly spool the upload. Close it before inference begins.
            async with request.form(max_files=1, max_fields=0) as form:
                photo = form.get("photo")
                if not isinstance(photo, UploadFile):
                    raise HTTPException(422, "Upload one still image.")
                mime = photo.content_type
                if mime not in FORMATS:
                    raise HTTPException(415, "Upload a JPEG, PNG, or WebP image.")
                image_bytes = await photo.read(MAX_FILE_BYTES + 1)
                if len(image_bytes) > MAX_FILE_BYTES:
                    raise HTTPException(413, "The image must be no larger than 10 MiB.")
                if not image_bytes:
                    raise HTTPException(422, "The uploaded image is empty.")

            # Keep a strong task reference after a request is cancelled.
            task = asyncio.create_task(run_in_threadpool(
                infer_photo, request.app.state.recognizer, image_bytes, mime, model_id,
            ))
        except BaseException:
            admission.release()
            raise
        app.state.inference_task = task

        def finished(job):
            admission.release()
            app.state.inference_task = None
            if not job.cancelled():
                job.exception()

        task.add_done_callback(finished)
        return await asyncio.shield(task)

    return app


def infer_photo(recognizer, image_bytes, mime, model_id):
    try:
        with BytesIO(image_bytes) as source, Image.open(source) as image:
            if image.format != FORMATS[mime]:
                raise HTTPException(415, "The actual image format does not match the upload.")
            if image.width * image.height > MAX_IMAGE_PIXELS:
                raise HTTPException(413, "The image must not exceed 20 million pixels.")
            if getattr(image, "is_animated", False):
                raise HTTPException(422, "Upload a still image rather than an animation.")
            image.load()
            result, elapsed = recognizer.recognize(image)
    except Image.DecompressionBombError:
        raise HTTPException(413, "The image must not exceed 20 million pixels.") from None
    except (UnidentifiedImageError, OSError):
        raise HTTPException(422, "The image is invalid or could not be read.") from None
    except (ValidationError, ValueError):
        raise HTTPException(502, "The model could not produce a usable result.") from None
    except RecognizerBusy:
        raise HTTPException(503, "Image recognition is busy. Try again.") from None
    except torch.cuda.OutOfMemoryError:
        logger.error("GPU memory was insufficient for meal recognition.")
        raise HTTPException(503, "Image recognition is temporarily unavailable.") from None

    return {"data": result.model_dump(), "meta": {"model": model_id, "inferenceSeconds": round(elapsed, 2)}}


app = create_app()
