import asyncio
from io import BytesIO
import json
from threading import Event, Lock
import unittest
from unittest.mock import Mock, patch

import httpx
from PIL import Image
from pydantic import ValidationError

from recognition_fixture import RESULT, MealRecognizer, create_app
import inference


def image_bytes():
    with Image.new("RGB", (2, 2)) as image, BytesIO() as out:
        image.save(out, "PNG")
        return out.getvalue()


class InferenceTests(unittest.TestCase):
    def test_cpu_uses_float32_without_entering_cuda(self):
        loader = Mock()
        processor = Mock()
        dtype = object()
        with (
            patch.dict("os.environ", {"MODEL_DEVICE": "cpu"}),
            patch.object(inference.torch, "float32", dtype, create=True),
            patch.object(inference, "Qwen3VLForConditionalGeneration", loader),
            patch.object(inference, "AutoProcessor", processor),
        ):
            recognizer = MealRecognizer()
        self.assertEqual(recognizer.device, "cpu")
        self.assertEqual(loader.from_pretrained.call_args.kwargs["device_map"], "cpu")
        self.assertIs(loader.from_pretrained.call_args.kwargs["dtype"], dtype)

    def test_gpu_image_default_still_uses_cuda_float16(self):
        loader = Mock()
        dtype = object()
        with (
            patch.dict("os.environ", {"MODEL_DEVICE": "cuda"}),
            patch.object(inference.torch.cuda, "is_available", return_value=True, create=True),
            patch.object(inference.torch, "float16", dtype, create=True),
            patch.object(inference, "Qwen3VLForConditionalGeneration", loader),
            patch.object(inference, "AutoProcessor"),
        ):
            recognizer = MealRecognizer()
        self.assertEqual(recognizer.device, "cuda")
        self.assertEqual(loader.from_pretrained.call_args.kwargs["device_map"], {"": 0})
        self.assertIs(loader.from_pretrained.call_args.kwargs["dtype"], dtype)

    def test_actual_processor_and_model_methods_and_release_on_failure(self):
        recognizer = MealRecognizer.__new__(MealRecognizer)
        recognizer.lock = Lock()
        recognizer.device = "cpu"
        recognizer.prompt = "Fixture prompt"
        recognizer.model = Mock(device="fixture")
        inputs = {"input_ids": Mock(shape=(1, 3))}
        recognizer.processor = Mock(spec=["apply_chat_template", "batch_decode"])
        recognizer.processor.apply_chat_template.return_value.to.return_value = inputs
        # Use a small tensor double for the output slicing performed by the real method.
        class Tensor:
            def __getitem__(self, section):
                assert section == (slice(None), slice(3, None))
                return "generated"
        recognizer.model.generate.return_value = Tensor()
        recognizer.processor.batch_decode.return_value = [json.dumps(RESULT)]
        with Image.new("RGB", (1100, 2)) as image, patch.object(
            inference.torch.cuda, "synchronize", side_effect=AssertionError("CPU must not synchronize CUDA")
        ):
            output, _ = recognizer.recognize(image)
            self.assertEqual(output.items[0].name, "Fixture rice")
            recognizer.processor.apply_chat_template.assert_called_once()
            recognizer.model.generate.assert_called_once_with(**inputs, max_new_tokens=1536, do_sample=False)
            recognizer.processor.batch_decode.assert_called_once_with(
                "generated", skip_special_tokens=True, clean_up_tokenization_spaces=False,
            )
            item = RESULT["items"][0]
            missing_index = {key: value for key, value in item.items() if key != "photoIndex"}
            generated_items = [item | {"photoIndex": 1}, item | {"photoIndex": "invalid"}, missing_index]
            recognizer.processor.batch_decode.return_value = [json.dumps({"items": generated_items})]
            output, _ = recognizer.recognize(image)
            self.assertEqual([item.photoIndex for item in output.items], [0, 0, 0])
            self.assertEqual([entry["photoIndex"] for entry in output.model_dump()["items"]], [0, 0, 0])

            invalid = {"items": [item | {"photoIndex": 1, "estimatedGrams": {"min": "100", "max": 200}}]}
            recognizer.processor.batch_decode.return_value = [json.dumps(invalid)]
            with self.assertRaisesRegex(ValidationError, "estimatedGrams.min"):
                recognizer.recognize(image)
            self.assertFalse(recognizer.lock.locked())


class AdmissionTests(unittest.IsolatedAsyncioTestCase):
    async def test_busy_and_cancelled_wait_does_not_release_active_worker(self):
        started = Event()
        release = Event()
        result = Mock(model_dump=lambda: RESULT)

        class BlockingRecognizer:
            def recognize(self, image):
                started.set()
                if not release.wait(4):
                    raise RuntimeError("Test worker did not release")
                return result, 0.0

        app = create_app(BlockingRecognizer, model_id="cpu-test-double")
        files = {"photo": ("photo.png", image_bytes(), "image/png")}
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                initial = asyncio.create_task(client.post("/recognize", files=files))
                try:
                    self.assertTrue(await asyncio.to_thread(started.wait, 2))
                    inference = app.state.inference_task
                    initial.cancel()
                    with self.assertRaises(asyncio.CancelledError):
                        await initial
                    for _ in range(3):
                        response = await asyncio.wait_for(client.post("/recognize", files=files), timeout=1)
                        self.assertEqual(response.status_code, 503)
                    self.assertTrue(app.state.admission.locked())
                finally:
                    release.set()
                    if app.state.inference_task:
                        await app.state.inference_task
                self.assertIsNotNone(inference)
                self.assertFalse(app.state.admission.locked())
                self.assertEqual((await client.post("/recognize", files=files)).status_code, 200)

    async def test_invalid_file_releases_admission_and_file_limit_is_413(self):
        app = create_app(lambda: None)
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                bad = await client.post("/recognize", files={"photo": ("x", b"fake", "image/png")})
                self.assertEqual(bad.status_code, 422)
                too_big = await client.post("/recognize", files={"photo": ("x", b"x" * (10 * 1024 * 1024 + 1), "image/png")})
                self.assertEqual(too_big.status_code, 413)
                self.assertFalse(app.state.admission.locked())
