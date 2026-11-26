from typing import Annotated
from os import getenv

from fastapi import Depends, FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from google.api_core.exceptions import GoogleAPICallError, RetryError
from starlette.exceptions import HTTPException as StarletteHTTPException

from auth import get_current_user
from firebase_client import db
from goal_schemas import ConfirmGoalRequest

from services.goal_service import (
    GoalServiceError,
    confirm_goal_plan,
    validation_field_errors,
)

app = FastAPI()
origins = [origin.strip() for origin in getenv("GOAL_CORS_ORIGINS", "").split(",") if origin.strip()]
if any("*" in origin for origin in origins):
    raise ValueError("GOAL_CORS_ORIGINS must contain explicit origins.")
if origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["POST"],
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
    codes = {401: "UNAUTHORIZED", 403: "FORBIDDEN", 404: "NOT_FOUND"}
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
