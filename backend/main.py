from typing import Annotated
from os import getenv

from fastapi import Depends, FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from google.api_core.exceptions import GoogleAPICallError, RetryError
from pydantic import ValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from auth import get_current_user
from firebase_client import db
from dietary_schemas import MAX_REQUEST_BYTES, SaveDietaryNeedsRequest
from goal_schemas import ConfirmGoalRequest, validate_document_id
from services.dietary_service import save_dietary_needs

from services.goal_service import (
    GoalServiceError,
    confirm_goal_plan,
    validation_field_errors,
)

from services.recognition_proxy import read_photo, recognition_lifespan, rejection
from services.tfda_food_service import FoodNutritionError, FoodNutritionRequest, calculate_tfda_nutrition

app = FastAPI(lifespan=recognition_lifespan)
origins = [origin.strip() for origin in getenv("GOAL_CORS_ORIGINS", "").split(",") if origin.strip()]
if any("*" in origin for origin in origins):
    raise ValueError("GOAL_CORS_ORIGINS must contain explicit origins.")
if origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["POST", "PUT"],
        allow_headers=["Authorization", "Content-Type"],
    )

def error_response(status_code, code, message, field_errors=None, headers=None):
    return JSONResponse(
        status_code=status_code,
        content={"error": {
            "code": code,
            "message": message,
            "fieldErrors": field_errors or {},
        }},
        headers=headers,
    )

@app.exception_handler(GoalServiceError)
async def handle_goal_error(request: Request, error: GoalServiceError):
    return JSONResponse(
        status_code=error.status_code,
        content={"error": {
            "code": error.code,
            "message": error.message,
            "fieldErrors": error.field_errors,
            **error.details,
        }},
    )

@app.exception_handler(RequestValidationError)
async def handle_validation_error(request: Request, error: RequestValidationError):
    if any(issue["type"] == "timezone_unavailable" for issue in error.errors()):
        return error_response(503, "UNAVAILABLE", "Time zone data is unavailable.")
    return error_response(
        422, "VALIDATION_FAILED", "Check the request fields.",
        validation_field_errors(error.errors()),
    )


@app.exception_handler(StarletteHTTPException)
async def handle_http_error(request: Request, error: StarletteHTTPException):
    codes = {
        401: "UNAUTHORIZED", 403: "FORBIDDEN", 404: "NOT_FOUND",
        413: "REQUEST_TOO_LARGE", 415: "UNSUPPORTED_MEDIA_TYPE", 422: "INVALID_PHOTO",
        502: "INVALID_MODEL_OUTPUT", 503: "SERVICE_UNAVAILABLE", 504: "MODEL_TIMEOUT",
    }
    return error_response(
        error.status_code,
        codes.get(error.status_code, "HTTP_ERROR"),
        error.detail if isinstance(error.detail, str) else "The request failed.",
        headers=error.headers,
    )


@app.exception_handler(GoogleAPICallError)
@app.exception_handler(RetryError)
async def handle_database_error(request: Request, error: Exception):
    return error_response(
        503, "UNAVAILABLE", "The database is unavailable. Try again."
    )


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.post("/foods/tfda/nutrition")
def tfda_food_nutrition(
    body: FoodNutritionRequest,
    user: Annotated[dict, Depends(get_current_user)],
):
    uid = user.get("uid")
    if not isinstance(uid, str) or not uid:
        return error_response(401, "UNAUTHORIZED", "Sign in to continue.")
    try:
        return {"data": calculate_tfda_nutrition(body)}
    except FoodNutritionError as error:
        return JSONResponse(
            status_code=error.status_code,
            content={"error": {"code": error.code, "message": str(error),
                               "fieldErrors": {}, **error.details}},
        )


@app.post("/goal-plans", status_code=201)
def create_goal_plan(
    body: ConfirmGoalRequest,
    response: Response,
    user: Annotated[dict, Depends(get_current_user)],
):
    uid = user.get("uid")
    if not isinstance(uid, str) or not uid:
        raise GoalServiceError(401, "UNAUTHORIZED", "Sign in to continue.")

    plan, replayed = confirm_goal_plan(db, uid, body)
    response.status_code = 200 if replayed else 201
    return {"data": plan, "meta": {"replayed": replayed}}


async def read_dietary_needs(request: Request) -> SaveDietaryNeedsRequest:
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            raise GoalServiceError(413, "REQUEST_TOO_LARGE", "Dietary needs exceed the request size limit.")
        body.extend(chunk)
    try:
        return SaveDietaryNeedsRequest.model_validate_json(body)
    except ValidationError as error:
        raise RequestValidationError(error.errors()) from None


@app.put("/dietary-needs")
def put_dietary_needs(
    user: Annotated[dict, Depends(get_current_user)],
    body: Annotated[SaveDietaryNeedsRequest, Depends(read_dietary_needs)],
):
    uid = user.get("uid")
    try:
        if not isinstance(uid, str) or not uid:
            raise ValueError()
        validate_document_id(uid)
    except ValueError:
        raise GoalServiceError(401, "UNAUTHORIZED", "Sign in to continue.") from None
    return save_dietary_needs(db, uid, body)


@app.post("/recognize")
async def recognize_meal(
    request: Request,
    user: Annotated[dict, Depends(get_current_user)],
):
    uid = user.get("uid")
    if not isinstance(uid, str) or not uid:
        raise StarletteHTTPException(401, "Sign in to continue.", headers={"WWW-Authenticate": "Bearer"})
    proxy = getattr(request.app.state, "recognition_proxy", None)
    if proxy is None:
        raise rejection(503)
    photo, mime = await read_photo(request)
    return await proxy.recognize(photo, mime)
