from contextlib import asynccontextmanager
from io import BytesIO
import logging

import torch
from fastapi import FastAPI, File, HTTPException, Request, UploadFile, status
from PIL import Image, UnidentifiedImageError
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from inference import MODEL_ID, MealRecognizer

logger = logging.getLogger(__name__)

MAX_FILE_BYTES = 10 * 1024 * 1024 #10 MiB

MAX_IMAGE_PIXELS = 20_000_000

ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
}


ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}

@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.recognizer = await run_in_threadpool(MealRecognizer)

    yield

    del app.state.recognizer

app = FastAPI(
    title="RenalPlate Model Service",
    version="0.1.0",
    lifespan=lifespan,
)

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/recognize")
def recognize_meal(
    request: Request,
    photo: UploadFile = File(...),
):
    try:
        if photo.content_type not in ALLOWED_CONTENT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, 
                detail="Upload a JPED, PNG, or WebP image.",
            )

        image_bytes = photo.file.read(MAX_FILE_BYTES + 1)

        if not image_bytes:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="The upload image is empty.",
            )

        if len(image_bytes) > MAX_FILE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_431_REQUEST_ENTITY_TOO_LARGE,
                detail="The image must be no larger than 10 MiB.",
            )

        try:
            with Image.open(BytesIO(image_bytes)) as image:
                if image.format not in ALLOWED_IMAGE_FORMATS:
                    raise HTTPException(
                        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                        detail="The actual image format is not supported.",
                    )

                width, hight = image.size

                if width * hight > MAX_IMAGE_PIXELS:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail="The image must not exceed 20 million pixels.",
                    )

                if getattr(image, "is_animated", False):
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail="Upload a still image rather than an animation."
                    )

                image.load()

                recognizer: MealRecognizer = request.app.state.recognizer
                result, elapsed = recognizer.recognize(image)

        except(UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="The image is invalid or cloud not be read.",
            ) from None

        except ValidationError:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="The model returned an invalid response. Please try again.",
            ) from None

        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="The model could not produce a usable result.",
            ) from None

        except torch.cuda.OutOfMemoryError:
            logger.error("GPU memory was insufficient for meal recognition.")

            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Image recognition is temporarily unavailable.",
            ) from None

        return {
            "data": result.model_dump(),
            "meta": {
                "model": MODEL_ID,
                "inferenceSeconds": round(elapsed, 2),
            },
        }

    finally:
        photo.file.close()