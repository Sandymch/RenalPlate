import asyncio
from io import BytesIO
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException
from fastapi.testclient import TestClient
from google.auth.exceptions import GoogleAuthError
from PIL import Image
from services.recognition_proxy import MAX_BODY, MAX_PHOTO, MAX_RESPONSE, RecognitionProxy, model_settings
from test_goal_api import app, unauthenticated_user


ITEM = {
    "name": "Rice", "foodCandidates": [], "portionDescription": "A bowl",
    "estimatedGrams": {"min": 100, "max": 200}, "portionUncertainty": "No scale",
    "uncertainIngredients": [], "photoIndex": 0,
}
RESULT = {"data": {"items": [ITEM]}, "meta": {"model": "cpu-test-double", "inferenceSeconds": 0}}


def image_bytes(fmt="PNG", size=(2, 2), **options):
    with Image.new("RGB", size) as image, BytesIO() as output:
        image.save(output, fmt, **options)
        return output.getvalue()


class UploadTests(unittest.TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(app))
        app.state.recognition_proxy = AsyncMock()
        app.state.recognition_proxy.recognize.return_value = RESULT
        self.proxy = app.state.recognition_proxy
        self.addCleanup(app.dependency_overrides.clear)

    def authorize(self):
        app.dependency_overrides[unauthenticated_user] = lambda: {"uid": "fixture"}

    def upload(self, data, mime="image/png", name="image.png"):
        return self.client.post("/recognize", files={"photo": (name, data, mime)})

    def test_auth_runs_before_multipart_and_cors(self):
        origin = "http://localhost:5173"
        preflight = self.client.options("/recognize", headers={
            "Origin": origin, "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Authorization, Content-Type",
        })
        self.assertEqual(preflight.status_code, 200)
        self.assertEqual(preflight.headers["access-control-allow-origin"], origin)
        # Invalid metadata would fail the parser if it were reached.
        response = self.client.post("/recognize", headers={"Origin": origin, "Content-Length": str(MAX_BODY + 1)})
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.headers["access-control-allow-origin"], origin)
        self.proxy.recognize.assert_not_called()

    def test_images_and_parts(self):
        self.authorize()
        photo = image_bytes()
        for fmt in ("JPEG", "PNG", "WEBP"):
            self.assertEqual(self.upload(image_bytes(fmt), "image/" + fmt.lower()).status_code, 200)
        with Image.new("RGB", (2, 2), "red") as frame:
            animated = image_bytes(save_all=True, append_images=[frame], duration=50, loop=0)
        cases = [
            (self.upload(photo, "image/jpeg"), 415),
            (self.upload(photo, "image/gif"), 415),
            (self.upload(b"broken"), 422),
            (self.upload(b""), 422),
            (self.upload(animated), 422),
            (self.upload(image_bytes(size=(5000, 4001))), 413),
            (self.upload(photo, name="n" * 256), 422),
            (self.client.post("/recognize", files={"other": ("x.png", photo, "image/png")}), 422),
            (self.client.post("/recognize", files=[("photo", ("x", photo, "image/png"))] * 2), 422),
            (self.client.post("/recognize", data={"extra": "x"}, files={"photo": ("x", photo, "image/png")}), 422),
            (self.client.post("/recognize", content=b"--truncated", headers={"Content-Type": "multipart/form-data; boundary=truncated"}), 422),
        ]
        for response, expected in cases:
            self.assertEqual(response.status_code, expected, response.text)
            self.assertIn("error", response.json())
        self.assertEqual(self.proxy.recognize.call_count, 3)

    def test_accepts_generic_photo_type_only_for_supported_image_bytes(self):
        self.authorize()
        photo = image_bytes("JPEG")
        for mime in ("application/octet-stream", "image/jpg"):
            self.assertEqual(self.upload(photo, mime).status_code, 200)
            self.proxy.recognize.assert_awaited_with(photo, "image/jpeg")
        self.assertEqual(self.upload(image_bytes("GIF"), "application/octet-stream").status_code, 415)

    def test_decodes_heif_and_forwards_jpeg(self):
        from pillow_heif import from_pillow

        self.authorize()
        with Image.new("RGB", (32, 24), "red") as image, BytesIO() as encoded:
            from_pillow(image).save(encoded)
            photo = encoded.getvalue()
        for mime in ("image/heif", "image/heic", "application/octet-stream"):
            response = self.upload(photo, mime, "meal.heif")
            self.assertEqual(response.status_code, 200, response.text)
            jpeg, forwarded_mime = self.proxy.recognize.await_args.args
            self.assertEqual(forwarded_mime, "image/jpeg")
            with Image.open(BytesIO(jpeg)) as converted:
                self.assertEqual((converted.format, converted.size), ("JPEG", (32, 24)))

    def test_length_header_and_actual_stream_are_bounded(self):
        self.authorize()
        self.assertEqual(self.upload(b"x" * (MAX_PHOTO + 1)).status_code, 413)
        self.assertEqual(self.client.post("/recognize", headers={"Content-Length": str(MAX_BODY + 1)}).status_code, 413)
        prefix = b'--test\r\nContent-Disposition: form-data; name="photo"; filename="x"\r\nContent-Type: image/png\r\n\r\n'
        # A legal photo part followed by an oversized epilogue exercises the body limit,
        # even when the async/chunked request has no Content-Length.
        photo = image_bytes()
        for claimed in ({}, {"Content-Length": "1"}):
            response = self.client.post("/recognize", content=iter([
                prefix + photo + b"\r\n--test--\r\n", b"x" * MAX_BODY,
            ]), headers={"Content-Type": "multipart/form-data; boundary=test", **claimed})
            self.assertEqual(response.status_code, 413)
        self.proxy.recognize.assert_not_called()


class ProxyTests(unittest.IsolatedAsyncioTestCase):
    async def call_proxy(self, handler, timeout=1, token_provider=None):
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            kwargs = {"token_provider": token_provider} if token_provider else {}
            proxy = RecognitionProxy(client, "https://model.test/recognize", "https://model.test", timeout, **kwargs)
            return await proxy.recognize(b"image fixture", "image/png")

    async def test_uses_service_token_and_preserves_valid_output(self):
        async def handle(request):
            self.assertEqual(str(request.url), "https://model.test/recognize")
            self.assertEqual(request.headers["Authorization"], "Bearer test-double")
            self.assertIn(b'name="photo"', await request.aread())
            return httpx.Response(200, json=RESULT)

        token = AsyncMock(return_value="test-double")
        self.assertEqual(await self.call_proxy(handle, token_provider=token), RESULT)
        token.assert_awaited_once_with("https://model.test")

    async def test_empty_food_list_is_forwarded(self):
        result = {"data": {"items": []}, "meta": RESULT["meta"]}
        response = await self.call_proxy(
            lambda _: httpx.Response(200, json=result),
            token_provider=AsyncMock(return_value="test-double"),
        )
        self.assertEqual(response, result)

    async def test_invalid_output_busy_auth_timeout_and_network(self):
        failures = [
            (httpx.Response(200, content=b"not json"), 502),
            (httpx.Response(200, content=b" " * (MAX_RESPONSE + 1)), 502),
            (httpx.Response(200, json=RESULT | {"meta": {"model": "x"}}), 502),
            (httpx.Response(200, json=RESULT | {"data": {"items": [ITEM | {"photoIndex": 1}]}}), 502),
            (httpx.Response(302, headers={"Location": "https://other.test"}), 503),
            (httpx.Response(401, text="private"), 503),
            (httpx.Response(403, text="private"), 503),
            (httpx.Response(503), 503),
        ]
        for response, status in failures:
            calls = []
            def handle(request):
                calls.append(request)
                return response
            with self.assertRaises(HTTPException) as error:
                await self.call_proxy(handle, token_provider=AsyncMock(return_value="test-double"))
            self.assertEqual(error.exception.status_code, status)
            self.assertEqual(len(calls), 1)
            self.assertNotIn("private", error.exception.detail)

        class SlowBody(httpx.AsyncByteStream):
            async def __aiter__(self):
                yield b"{"
                await asyncio.sleep(1)

            async def aclose(self):
                closed.append(True)

        closed = []
        def disconnected(request):
            raise httpx.ReadError("private")

        for handler, status in [
            (lambda _: httpx.Response(200, stream=SlowBody()), 504),
            (disconnected, 503),
        ]:
            with self.assertRaises(HTTPException) as error:
                await self.call_proxy(handler, timeout=.02, token_provider=AsyncMock(return_value="test-double"))
            self.assertEqual(error.exception.status_code, status)
        self.assertEqual(closed, [True])

    async def test_token_provider_failure_stays_a_service_error(self):
        def handle(_):
            self.fail("A failed identity request must not send a photo")
        with self.assertRaises(HTTPException) as error:
            await self.call_proxy(handle, token_provider=AsyncMock(side_effect=GoogleAuthError("fixture failure")))
        self.assertEqual(error.exception.status_code, 503)
        self.assertNotIn("fixture failure", error.exception.detail)

    def test_settings_require_explicit_loopback_or_iam(self):
        with patch.dict("os.environ", {}, clear=True):
            self.assertIsNone(model_settings())
        for mode, url, audience in [
            ("loopback", "http://example.test:8080", ""),
            ("loopback", "http://localhost:8080", ""),
            ("iam", "http://example.test:8080", "https://example.test"),
            ("iam", "https://example.test", ""),
        ]:
            with patch.dict("os.environ", {
                "MODEL_SERVICE_AUTH_MODE": mode, "MODEL_SERVICE_URL": url, "MODEL_SERVICE_AUDIENCE": audience,
            }, clear=True), self.assertRaises(ValueError):
                model_settings()
        with patch.dict("os.environ", {
            "MODEL_SERVICE_AUTH_MODE": "loopback", "MODEL_SERVICE_URL": "http://127.0.0.1:8080",
        }, clear=True):
            self.assertEqual(model_settings(), ("http://127.0.0.1:8080/recognize", None, 150, 5))


    def test_cloud_run_cpu_budget_can_exceed_gpu_default(self):
        with patch.dict("os.environ", {
            "MODEL_SERVICE_AUTH_MODE": "iam",
            "MODEL_SERVICE_URL": "https://cpu-model.example.test",
            "MODEL_SERVICE_AUDIENCE": "https://cpu-model.example.test",
            "MODEL_SERVICE_TIMEOUT_SECONDS": "900",
        }, clear=True):
            self.assertEqual(model_settings(), (
                "https://cpu-model.example.test/recognize", "https://cpu-model.example.test", 900, 5,
            ))
