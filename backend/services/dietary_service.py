import hashlib
import json
from datetime import date, datetime, timezone
from uuid import UUID, uuid5
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from google.api_core.exceptions import Aborted, GoogleAPICallError, RetryError
from google.cloud import firestore

from dietary_schemas import MAX_VERSION, SaveDietaryNeedsRequest
from services.goal_service import GoalServiceError


def _iso(timestamp):
    return timestamp.isoformat(timespec="milliseconds").replace("+00:00", "Z") if timestamp else None


def _result(document, uid, request_id, *, replayed=False, refresh_pending=False):
    return {
        "data": {
            "allergies": document["allergies"],
            "avoidFoods": document["avoidFoods"],
            "restrictions": document["restrictions"],
            "updatedAt": _iso(document["updatedAt"]),
        },
        "meta": {
            "uid": uid,
            "dietaryNeedsVersion": document["version"],
            "requestId": request_id,
            "replayed": replayed,
            **({"refreshPending": True} if refresh_pending else {}),
        },
    }


def _save_transaction(transaction, reference, request, fingerprint, submitted_at):
    snapshot = reference.get(transaction=transaction)
    previous = snapshot.to_dict() or {}
    version = previous.get("version") if snapshot.exists else 0
    if snapshot.exists and (
        type(version) is not int or not 1 <= version <= MAX_VERSION
        or not isinstance(previous.get("createdAt"), datetime)
    ):
        raise GoalServiceError(409, "CONFLICT", "The saved dietary needs metadata is invalid.")

    # The record and operation receipt commit together. Later versions can supersede
    # the receipt, but the original expectedVersion then still prevents replay writes.
    if previous.get("lastRequestId") == request.requestId:
        if previous.get("lastRequestFingerprint") != fingerprint:
            raise GoalServiceError(409, "CONFLICT", "This requestId was already used for a different save.")
        return previous, True
    if version != request.expectedVersion or version == MAX_VERSION:
        raise GoalServiceError(
            409, "CONFLICT", "Dietary needs changed. Load the latest version and review your draft before saving.",
        )

    try:
        today = submitted_at.astimezone(ZoneInfo(request.timeZone)).date()
    except (ZoneInfoNotFoundError, ValueError):
        raise GoalServiceError(503, "UNAVAILABLE", "Time zone data is unavailable.") from None
    future_dates = {
        f"restrictions.{index}.effectiveDate": ["The date cannot be in the future."]
        for index, row in enumerate(request.restrictions)
        if date.fromisoformat(row.effectiveDate) > today
    }
    if future_dates:
        raise GoalServiceError(422, "VALIDATION_FAILED", "Check the highlighted fields.", future_dates)

    saved_rows = {row["id"]: row for row in previous.get("restrictions", [])}
    row_stamp = _iso(submitted_at)
    restrictions = []
    for index, row in enumerate(request.restrictions):
        if row.id is not None and row.id not in saved_rows:
            raise GoalServiceError(
                422, "VALIDATION_FAILED", "Check the highlighted fields.",
                {f"restrictions.{index}.id": ["Use a restriction ID from the saved dietary needs."]},
            )
        row_id = row.id or str(uuid5(UUID(request.requestId), str(index)))
        restrictions.append({
            **row.model_dump(), "id": row_id,
            "createdAt": saved_rows.get(row_id, {}).get("createdAt") or row_stamp,
            "updatedAt": row_stamp,
        })

    document = {
        "allergies": request.allergies.model_dump(),
        "avoidFoods": [food.model_dump() for food in request.avoidFoods],
        "restrictions": restrictions,
        "version": version + 1,
        "lastRequestId": request.requestId,
        "lastRequestFingerprint": fingerprint,
    }
    transaction.set(reference, {
        **document,
        "createdAt": previous["createdAt"] if snapshot.exists else firestore.SERVER_TIMESTAMP,
        "updatedAt": firestore.SERVER_TIMESTAMP,
    })
    return {**document, "updatedAt": None}, False


def save_dietary_needs(db, uid: str, request: SaveDietaryNeedsRequest):
    reference = db.collection("users").document(uid).collection("settings").document("dietaryNeeds")
    fingerprint = hashlib.sha256(json.dumps(
        request.model_dump(mode="json"), sort_keys=True, separators=(",", ":"),
    ).encode()).hexdigest()
    run = firestore.transactional(_save_transaction)
    try:
        committed, replayed = run(db.transaction(), reference, request, fingerprint, datetime.now(timezone.utc))
    except ValueError as error:
        if isinstance(error.__cause__, Aborted):
            raise GoalServiceError(409, "CONFLICT", "Dietary needs changed repeatedly. Load the latest version.") from None
        raise
    if replayed:
        return _result(committed, uid, request.requestId, replayed=True)

    try:
        saved = reference.get(timeout=3, retry=None).to_dict() or {}
        if saved.get("version") == committed["version"]:
            return _result(saved, uid, request.requestId)
    except (GoogleAPICallError, RetryError):
        pass
    return _result(committed, uid, request.requestId, refresh_pending=True)
