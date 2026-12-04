from contextlib import ExitStack, nullcontext
from pathlib import Path
from threading import Lock
import logging
import time
import torch
from PIL import Image, ImageOps
from transformers import AutoProcessor, Qwen3VLForConditionalGeneration
import os
from recognition_schemas import RecognitionOutput

logger = logging.getLogger("uvicorn.error")

MODEL_ID = "Qwen/Qwen3-VL-4B-Instruct"
MODEL_PATH = os.getenv("MODEL_PATH", MODEL_ID)
PROMPT_PATH = Path(__file__).resolve().parent / "prompt.txt"

class RecognizerBusy(Exception):
    pass


class MealRecognizer:
    def __init__(self):
        self.device = os.getenv("MODEL_DEVICE", "cuda")
        if self.device not in {"cpu", "cuda"}:
            raise RuntimeError("MODEL_DEVICE must be cpu or cuda.")
        if self.device == "cuda" and not torch.cuda.is_available():
            raise RuntimeError("A CUDA GPU is required for this service.")

        diagnostic = self.device == "cpu" and os.getenv("MODEL_STARTUP_DIAGNOSTICS") == "1"
        trace = None
        if diagnostic:
            from startup_diagnostics import StartupTrace

            trace = StartupTrace(logger)

        def phase(name):
            return trace.phase(name) if trace else nullcontext()

        started = time.perf_counter()
        with ExitStack() as startup:
            if trace:
                logger.info("startup model_path=%s device=cpu target_dtype=float32 local_files_only=true", MODEL_PATH)
                startup.enter_context(trace.heartbeat())

            with phase("prompt_read"):
                self.prompt = PROMPT_PATH.read_text(encoding="utf-8").strip()
            if not self.prompt:
                raise RuntimeError("prompt.txt is empty.")

            with phase("from_pretrained"), trace.transformers(Qwen3VLForConditionalGeneration) if trace else nullcontext():
                self.model = Qwen3VLForConditionalGeneration.from_pretrained(
                    MODEL_PATH,
                    dtype=torch.float32 if self.device == "cpu" else torch.float16,
                    device_map="cpu" if self.device == "cpu" else {"": 0},
                    attn_implementation="sdpa",
                    local_files_only=True,
                )

            with phase("model_eval"):
                self.model.eval()

            with phase("processor_from_pretrained"):
                self.processor = AutoProcessor.from_pretrained(MODEL_PATH, local_files_only=True)

        self.lock = Lock()
        logger.info("Model and processor loaded on %s in %.2f seconds.", self.device, time.perf_counter() - started)

    def recognize(
            self,
            image: Image.Image,
    ) -> tuple[RecognitionOutput, float]:
        # Only one inference runs at a time on this model instance.
        if not self.lock.acquire(blocking=False):
            raise RecognizerBusy()
        try:
            with ImageOps.exif_transpose(image) as oriented, oriented.convert("RGB") as prepared:
                prepared.thumbnail((1024, 1024))

                message = [
                    {
                        "role": "user",
                        "content": [
                            {"type": "image", "image": prepared},
                            {"type": "text", "text": self.prompt},
                        ],
                    }
                ]

                inputs = self.processor.apply_chat_template(
                    message,
                    tokenize=True,
                    add_generation_prompt=True,
                    return_dict=True,
                    return_tensors="pt",
                ).to(self.model.device)

            if self.device == "cuda":
                torch.cuda.synchronize()
            started_at = time.perf_counter()

            with torch.inference_mode():
                generated_ids = self.model.generate(
                    **inputs,
                    max_new_tokens=1536,
                    do_sample=False,
                )

            if self.device == "cuda":
                torch.cuda.synchronize()
            elapsed = time.perf_counter() - started_at

            answer_ids = generated_ids[
                :, inputs["input_ids"].shape[1] :
            ]

            raw_output = self.processor.batch_decode(
                answer_ids,
                skip_special_tokens=True,
                clean_up_tokenization_spaces=False,
            )[0]

            result = RecognitionOutput.model_validate_json(raw_output)

            # This first service version accepts one photo per request.

            if any(item.photoIndex != 0 for item in result.items):
                raise ValueError("Invalid photoIndex for a single photo.")

            return result, elapsed
        finally:
            self.lock.release()