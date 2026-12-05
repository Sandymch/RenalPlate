import ipaddress
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path


def create_certificate(ip, directory):
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

    key_path = directory / "tls.key"
    cert_path = directory / "tls.crt"
    if key_path.exists() and cert_path.exists():
        return

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, ip)])
    now = datetime.now(timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=365))
        .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address(ip))]), False)
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), True)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), False)
        .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(key.public_key()), False)
        .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), False)
        .sign(key, hashes.SHA256())
    )
    os.umask(0o077)
    key_path.write_bytes(key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption(),
    ))
    cert_path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))


if __name__ == "__main__":
    create_certificate(sys.argv[1], Path(sys.argv[2]))
else:
    import httpx
    import requests
    from cachecontrol import CacheControl
    from fastapi import Depends, FastAPI, HTTPException, Request, Response
    from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
    from google.auth.exceptions import GoogleAuthError, TransportError
    from google.auth.transport.requests import Request as GoogleRequest
    from google.oauth2.id_token import verify_oauth2_token

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    bearer = HTTPBearer(auto_error=False)
    certificate_session = requests.Session()
    certificate_session.trust_env = False
    certificate_request = GoogleRequest(session=CacheControl(certificate_session))
    audience = os.environ["MODEL_AUDIENCE"]
    backend_sub = os.environ["BACKEND_SUB"]
    max_body = 11 * 1024 * 1024
    max_response = 512 * 1024

    def authorize(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
        if credentials is None:
            raise HTTPException(401, "Authentication required.")
        try:
            claims = verify_oauth2_token(
                credentials.credentials, lambda *a, **kw: certificate_request(*a, timeout=5, **kw), audience,
            )
        except (TransportError, requests.RequestException):
            raise HTTPException(503, "Identity verification unavailable.") from None
        except (ValueError, GoogleAuthError):
            raise HTTPException(401, "Invalid identity token.") from None
        if claims.get("sub") != backend_sub:
            raise HTTPException(403, "Service identity is not allowed.")

    @app.post("/recognize", dependencies=[Depends(authorize)])
    async def recognize(request: Request):
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > max_body:
                raise HTTPException(413, "Photo upload is too large.")
            body.extend(chunk)
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(870, connect=5), trust_env=False) as client:
                async with client.stream(
                    "POST", "http://model:8080/recognize", content=bytes(body), headers={
                        "Content-Type": request.headers.get("content-type", ""),
                        "Accept-Encoding": "identity",
                    },
                ) as upstream:
                    result = bytearray()
                    async for chunk in upstream.aiter_bytes(chunk_size=16384):
                        if len(result) + len(chunk) > max_response:
                            raise HTTPException(502, "Model response is too large.")
                        result.extend(chunk)
                    return Response(bytes(result), status_code=upstream.status_code, media_type="application/json")
        except httpx.TimeoutException:
            raise HTTPException(504, "Model request timed out.") from None
        except httpx.HTTPError:
            raise HTTPException(503, "Model is unavailable.") from None
