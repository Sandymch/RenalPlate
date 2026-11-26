from collections.abc import Iterable
from pydantic_core import ErrorDetails

from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
import hashlib
import json

from google.api_core.exceptions import Aborted
from google.cloud import firestore
from pydantic import ValidationError

from functions.goal_plan_builder import (
    GoalReferenceUnavailable,
    build_goal_plan,
)

from functions.nutrition_calculator import FORMULA_VERSION

from goal_schemas import (
    CareTeamGoalInput,
    ConfirmGoalRequest,
    CustomGoalInput,
)

from schemas import ProfileInput


class GoalServiceError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        field_errors: dict[str, list[str]] | None = None,
        details: dict | None = None,
    ):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.field_errors = field_errors or {}
        self.details = details or {}


def validation_field_errors(
    errors: Iterable[ErrorDetails],
) -> dict[str, list[str]]:
    result: dict[str, list[str]] = {}

    for error in errors:
        path = [
            str(part)
            for part in error["loc"]
            if part != "body"
        ]
        field = ".".join(path) or "request"
        result.setdefault(field, []).append(error["msg"])

    return result


def _request_fingerprint(request: ConfirmGoalRequest) -> str:
    serialized = json.dumps(
        request.model_dump(mode="json", exclude={"timeZone"} if request.timeZone is None else None),
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def _read_source(snapshot, expected_version: int | None):
    if not snapshot.exists:
        raise GoalServiceError(
            404, "NOT_FOUND", "The saved goal source was not found."
        )

    document = snapshot.to_dict()
    version = document.get("version")

    if type(version) is not int or version < 1:
        raise GoalServiceError(
            409, "CONFLICT",
            "Save the source with a valid version before confirming a goal.",
        )

    if version != expected_version:
        raise GoalServiceError(
            409, "CONFLICT",
            "The source has changed. Review your goal again before saving.",
        )

    metadata_fields = {"id", "version", "createdAt", "updatedAt"}
    payload = {
        key: value for key, value in document.items()
        if key not in metadata_fields
    }
    return payload, version


def _confirm_goal_transaction(transaction, db, uid, request):
    user_ref = db.collection("users").document(uid)
    plan_ref = user_ref.collection("goalPlans").document(request.requestId)
    fingerprint = _request_fingerprint(request)

    # Check an earlier successful request before checking current versions.
    # A retry must not reactivate an older plan or create another plan.
    existing_snapshot = plan_ref.get(transaction=transaction)

    if existing_snapshot.exists:
        existing = existing_snapshot.to_dict()
        if existing.get("requestFingerprint") != fingerprint:
            raise GoalServiceError(
                409, "CONFLICT",
                "This requestId was already used for a different request.",
            )
        existing.pop("requestFingerprint", None)
        return existing, True

    if request.timeZone is None:
        raise GoalServiceError(422, "VALIDATION_FAILED", "Provide your time zone and review again.",
                               {"timeZone": ["Provide a supported IANA time zone."]})
    try:
        context = {"today": datetime.now(ZoneInfo(request.timeZone)).date()}
    except (ZoneInfoNotFoundError, ValueError):
        raise GoalServiceError(503, "UNAVAILABLE", "Time zone data is unavailable.") from None

    user_snapshot = user_ref.get(transaction=transaction)
    user_data = user_snapshot.to_dict() or {}

    if user_data.get("activePlanId") != request.expectedActivePlanId:
        raise GoalServiceError(
            409, "CONFLICT",
            "Your current goal has changed. Review the change again.",
        )
    user_version = user_data.get("version", 0)
    if type(user_version) is not int or user_version < 0:
        raise GoalServiceError(
            409, "CONFLICT", "The account data has an invalid version."
        )

    if request.sourceType == "calculated":
        if request.rulesVersion != FORMULA_VERSION:
            raise GoalServiceError(
                409, "CONFLICT",
                "The calculation rules have changed. Review your goal again.",
            )
        source_ref = user_ref.collection("settings").document("profile")
        expected_version = request.expectedProfileVersion

    elif request.sourceType == "care_team":
        # ConfirmGoalRequest already requires sourceRef for this branch.
        if request.sourceRef is None:
            raise GoalServiceError(
                422, "VALIDATION_FAILED", "Select a care-team recommendation."
            )
        source_ref = user_ref.collection("careTeamRecommendations").document(
            request.sourceRef.careTeamRecommendationId
        )
        expected_version = request.expectedSourceVersion

    else:
        source_ref = user_ref.collection("settings").document("customGoal")
        expected_version = request.expectedSourceVersion

    source_snapshot = source_ref.get(transaction=transaction)
    payload, source_version = _read_source(source_snapshot, expected_version)

    try:
        if request.sourceType == "calculated":
            source = ProfileInput.model_validate(payload, context=context)
        elif request.sourceType == "care_team":
            source = CareTeamGoalInput.model_validate({
                **payload, "source": "care_team",
            }, context=context)
        else:
            source = CustomGoalInput.model_validate({
                **payload, "source": "custom",
            })

        plan = build_goal_plan(
            request.requestId,
            source,
            care_team_id=(
                request.sourceRef.careTeamRecommendationId
                if request.sourceRef is not None else None
            ),
        )

    except ValidationError as error:
        raise GoalServiceError(
            422, "VALIDATION_FAILED",
            "Review the saved source and correct the highlighted fields.",
            validation_field_errors(error.errors()),
        ) from None

    except GoalReferenceUnavailable as error:
        field_errors = error.result.get("fieldErrors")
        raise GoalServiceError(
            422, "REFERENCE_UNAVAILABLE",
            "The calculated reference is not available. Review your health details.",
            field_errors=field_errors if isinstance(field_errors, dict) else None,
            details={"calculation": error.result},
        ) from None

    plan["sourceVersion"] = source_version

    # All transaction reads are complete before the first write.
    transaction.create(plan_ref, {
        **plan,
        "requestFingerprint": fingerprint,
    })

    account_update = {
        "activePlanId": request.requestId,
        "version": user_version + 1,
        "updatedAt": firestore.SERVER_TIMESTAMP,
    }
    if not user_snapshot.exists:
        account_update["createdAt"] = firestore.SERVER_TIMESTAMP

    transaction.set(user_ref, account_update, merge=True)
    return plan, False


def confirm_goal_plan(db, uid: str, request: ConfirmGoalRequest):
    transaction = db.transaction()
    run_transaction = firestore.transactional(_confirm_goal_transaction)
    try:
        return run_transaction(transaction, db, uid, request)
    except ValueError as error:
        # The SDK wraps exhausted Aborted retries in ValueError.
        if isinstance(error.__cause__, Aborted):
            raise GoalServiceError(
                409, "CONFLICT",
                "The data changed repeatedly while saving. Try again.",
            ) from None
        raise
