import asyncio
import logging
import ssl
from contextlib import asynccontextmanager
from io import BytesIO
from os import getenv
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException, Request
from google.auth import compute_engine
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from PIL import Image, UnidentifiedImageError
from pillow_heif import is_supported as is_heif, open_heif
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from python_multipart import MultipartParser
from python_multipart.exceptions import MultipartParseError
from python_multipart.multipart import parse_options_header
from starlette.concurrency import run_in_threadpool

from recognition_schemas import RecognitionOutput

logger = logging.getLogger(__name__)

MAX_PHOTO = 10 * 1024 * 1024
MAX_BODY = 11 * 1024 * 1024
MAX_RESPONSE = 512 * 1024
MAX_PIXELS = 20_000_000
FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
MIME_BY_FORMAT = {format_name: mime for mime, format_name in FORMATS.items()}
GENERIC_PHOTO_TYPES = {"", "application/octet-stream"}
HEIF_PHOTO_TYPES = {"image/heif", "image/heic"}

MESSAGES = {
    413: "This photo or upload exceeds the size limit.",
    415: "Upload a JPEG, PNG, or WebP image.",
    422: "Upload one readable, still photo.",
    502: "The photo service returned an unusable result.",
    503: "Photo analysis is not available right now.",
    504: "Photo analysis took too long.",
}


def rejection(status):
    return HTTPException(status, MESSAGES[status])


class PhotoForm:
    """Bounded in-memory multipart parser. No UploadFile or spool is created."""

    def __init__(self, boundary):
        self.photo = bytearray()
        self.headers = {}
        self.header = bytearray()
        self.value = bytearray()
        self.header_size = 0
        self.started = False
        self.complete = False
        self.parser = MultipartParser(boundary, {
            "on_part_begin": self.begin, "on_part_data": self.data,
            "on_header_field": lambda buf, start, end: self.metadata(self.header, buf, start, end),
            "on_header_value": lambda buf, start, end: self.metadata(self.value, buf, start, end),
            "on_header_end": self.end_header, "on_headers_finished": self.check_headers,
            "on_end": self.end,
        })

    def begin(self):
        if self.started:
            raise rejection(422)
        self.started = True

    def data(self, buf, start, end):
        if len(self.photo) + end - start > MAX_PHOTO:
            raise rejection(413)
        self.photo.extend(memoryview(buf)[start:end])

    def metadata(self, target, buf, start, end):
        self.header_size += end - start
        if self.header_size > 2048:
            raise rejection(422)
        target.extend(memoryview(buf)[start:end])

    def end_header(self):
        key = bytes(self.header).lower()
        if key not in (b"content-disposition", b"content-type") or key in self.headers:
            raise rejection(422)
        self.headers[key] = bytes(self.value)
        self.header.clear()
        self.value.clear()

    def check_headers(self):
        kind, params = parse_options_header(self.headers.get(b"content-disposition"))
        if (kind != b"form-data" or params.get(b"name") != b"photo"
                or not 1 <= len(params.get(b"filename", b"")) <= 255
                or set(params) != {b"name", b"filename"}):
            raise rejection(422)

    def end(self):
        self.complete = True


async def read_photo(request: Request):
    content_length = request.headers.get("content-length")
    if content_length is not None:
        if not content_length.isascii() or not content_length.isdecimal():
            raise rejection(422)
        if len(content_length) > 16 or int(content_length) > MAX_BODY:
            raise rejection(413)
    content_type = request.headers.get("content-type", "")
    if len(content_type) > 512:
        raise rejection(422)
    kind, params = parse_options_header(content_type)
    if kind.lower() != b"multipart/form-data":
        logger.warning("Recognition rejected: request is not multipart")
        raise rejection(415)
    boundary = params.get(b"boundary", b"")
    if not 1 <= len(boundary) <= 70 or any(byte < 32 or byte >= 127 for byte in boundary):
        raise rejection(422)

    form = PhotoForm(boundary)
    received = 0
    try:
        async for chunk in request.stream():
            received += len(chunk)
            if received > MAX_BODY:
                raise rejection(413)
            form.parser.write(chunk)
        form.parser.finalize()
    except MultipartParseError:
        raise rejection(422) from None
    if not form.complete or not form.photo:
        raise rejection(422)
    mime = form.headers.get(b"content-type", b"").decode("latin-1").strip().lower()
    if mime == "image/jpg":
        mime = "image/jpeg"
    if mime not in FORMATS and mime not in GENERIC_PHOTO_TYPES and mime not in HEIF_PHOTO_TYPES:
        logger.warning("Recognition rejected: unsupported photo content type")
        raise rejection(415)
    photo = bytes(form.photo)
    return await run_in_threadpool(prepare_photo, photo, mime)


def prepare_photo(photo, mime):
    if mime in HEIF_PHOTO_TYPES or (mime in GENERIC_PHOTO_TYPES and is_heif(BytesIO(photo))):
        try:
            source = open_heif(BytesIO(photo))
            width, height = source.size
            if width * height > MAX_PIXELS:
                raise rejection(413)
            with source.to_pillow() as decoded, decoded.convert("RGB") as image, BytesIO() as output:
                image.thumbnail((1920, 1920))
                image.save(output, format="JPEG", quality=90)
                return output.getvalue(), "image/jpeg"
        except (OSError, ValueError, SyntaxError, RuntimeError):
            logger.warning("Recognition rejected: HEIF decoding failed")
            raise rejection(422) from None
    return photo, validate_photo(photo, mime)


def validate_photo(photo, mime):
    try:
        with BytesIO(photo) as source, Image.open(source) as image:
            actual_mime = MIME_BY_FORMAT.get(image.format)
            if actual_mime is None or (mime not in GENERIC_PHOTO_TYPES and mime != actual_mime):
                logger.warning("Recognition rejected: unsupported or mismatched image encoding")
                raise rejection(415)
            if image.width * image.height > MAX_PIXELS:
                raise rejection(413)
            if getattr(image, "is_animated", False):
                raise rejection(422)
            image.load()
            return actual_mime
    except Image.DecompressionBombError:
        raise rejection(413) from None
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError):
        raise rejection(422) from None


class ModelMeta(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False, str_strip_whitespace=True)
    model: str = Field(min_length=1, max_length=128)
    inferenceSeconds: float = Field(ge=0)


class ModelResult(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    data: RecognitionOutput
    meta: ModelMeta


def https_origin(value):
    url = urlsplit(value)
    if (url.scheme != "https" or not url.hostname or url.username or url.password
            or url.path not in ("", "/") or url.query or url.fragment
            or any(char.isspace() for char in value)):
        raise ValueError("Model service settings require an HTTPS origin.")
    _ = url.port
    return value.rstrip("/")


def model_settings():
    mode = getenv("MODEL_SERVICE_AUTH_MODE", "disabled")
    if mode == "disabled":
        return None
    url = getenv("MODEL_SERVICE_URL", "")
    if mode == "iam":
        url = https_origin(url)
        audience = getenv("MODEL_SERVICE_AUDIENCE", "")
        https_origin(audience)
    elif mode == "loopback":
        target = urlsplit(url)
        if (target.scheme != "http" or target.hostname not in {"127.0.0.1", "::1"}
                or not target.port or target.username or target.password or target.path not in ("", "/")
                or target.query or target.fragment or any(char.isspace() for char in url)):
            raise ValueError("Local model service must use an explicit HTTP loopback address and port.")
        url, audience = url.rstrip("/"), None
    else:
        raise ValueError("Unsupported MODEL_SERVICE_AUTH_MODE.")
    timeout = float(getenv("MODEL_SERVICE_TIMEOUT_SECONDS", "150"))
    connect = float(getenv("MODEL_SERVICE_CONNECT_SECONDS", "5"))
    if not 0 < connect <= timeout <= 1800:
        raise ValueError("Invalid model service timeout settings.")
    return url + "/recognize", audience, timeout, connect


async def runtime_token(audience):
    class MetadataRequest(GoogleRequest):
        def __call__(self, *args, **kwargs):
            kwargs["timeout"] = min(kwargs.get("timeout") or 5, 5)
            return super().__call__(*args, **kwargs)

    def acquire():
        transport = MetadataRequest()
        transport.session.trust_env = False
        try:
            credentials = compute_engine.IDTokenCredentials(
                transport, audience, use_metadata_identity_endpoint=True,
            )
            credentials.refresh(transport)
            if not credentials.token:
                raise GoogleAuthError("Model service token is unavailable.")
            return credentials.token
        finally:
            transport.session.close()

    return await asyncio.to_thread(acquire)


class RecognitionProxy:
    def __init__(self, client, url, audience, timeout, token_provider=runtime_token):
        self.client = client
        self.url = url
        self.audience = audience
        self.timeout = timeout
        self.token_provider = token_provider

    async def recognize(self, photo, mime):
        try:
            async with asyncio.timeout(self.timeout):
                headers = {"Accept-Encoding": "identity"}
                if self.audience:
                    token = await self.token_provider(self.audience)
                    if not token:
                        raise rejection(503)
                    headers["Authorization"] = f"Bearer {token}"
                async with self.client.stream(
                    "POST", self.url, files={"photo": ("photo", photo, mime)},
                    headers=headers, follow_redirects=False,
                ) as response:
                    if response.status_code != 200:
                        status = response.status_code
                        if status == 415:
                            logger.warning("Recognition rejected: model declined image format")
                        raise rejection(status if status in {413, 415, 422, 502, 504} else 503)
                    if response.headers.get("content-encoding", "identity").lower() != "identity":
                        raise rejection(502)
                    body = bytearray()
                    async for chunk in response.aiter_bytes(chunk_size=16384):
                        if len(body) + len(chunk) > MAX_RESPONSE:
                            raise rejection(502)
                        body.extend(chunk)
                result = ModelResult.model_validate_json(body)
                if any(item.photoIndex != 0 for item in result.data.items):
                    raise rejection(502)
                return result.model_dump()
        except (TimeoutError, httpx.TimeoutException):
            raise rejection(504) from None
        except (httpx.DecodingError, ValidationError):
            raise rejection(502) from None
        except (httpx.HTTPError, GoogleAuthError):
            raise rejection(503) from None


def model_transport_tls(audience):
    certificate = getenv("MODEL_SERVICE_TLS_CERT")
    if not certificate:
        return True
    if audience is None:
        raise ValueError("An upstream TLS certificate requires IAM authentication.")
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_verify_locations(cadata=certificate)
    return context


@asynccontextmanager
async def recognition_lifespan(app):
    settings = model_settings()
    if settings is None:
        app.state.recognition_proxy = None
        yield
        return
    url, audience, timeout, connect = settings
    async with httpx.AsyncClient(
        timeout=httpx.Timeout(timeout, connect=connect), follow_redirects=False, trust_env=False,
        verify=model_transport_tls(audience),
    ) as client:
        app.state.recognition_proxy = RecognitionProxy(client, url, audience, timeout)
        yield
