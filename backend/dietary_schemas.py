from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AfterValidator, Field, StringConstraints, field_validator

from goal_schemas import GoalInputBase, validate_iana_timezone, validate_request_uuid


ALLERGEN_CODES = frozenset({
    "crustaceans", "mango", "peanuts", "milk", "eggs", "tree_nuts",
    "sesame", "gluten", "soy", "fish", "sulphites",
})
MAX_VERSION = 2**53 - 1
MAX_REQUEST_BYTES = 128 * 1024

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Unit = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=12)]
RestrictionId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]


def validate_threshold(value: float) -> float:
    if Decimal(str(value)).as_tuple().exponent < -1:
        raise ValueError("Use a number with up to one decimal place.")
    return value


Threshold = Annotated[float, Field(ge=0.1), AfterValidator(validate_threshold)]


class Allergen(GoalInputBase):
    label: Label
    custom: bool = False
    code: Annotated[str, Field(max_length=20)]

    @field_validator("code")
    @classmethod
    def check_code(cls, code, info):
        allowed = {"other"} if info.data.get("custom") is True else ALLERGEN_CODES
        if code not in allowed:
            raise ValueError("Select a listed item or add your own.")
        return code


class Allergies(GoalInputBase):
    status: Literal["unanswered", "unknown", "none_known", "specified"]
    items: list[Allergen]

    @field_validator("items")
    @classmethod
    def check_items(cls, items, info):
        status = info.data.get("status")
        if status == "specified" and not items:
            raise ValueError("Add at least one allergy, or choose another option.")
        if status and status != "specified" and items:
            raise ValueError("Remove the listed allergies, or choose that you have food allergies.")
        return items


class AvoidFood(GoalInputBase):
    label: Label


class Restriction(GoalInputBase):
    id: RestrictionId | None = None
    item: Label
    type: Literal["limit", "avoid"]
    threshold: Threshold | None
    unit: Unit | None
    source: Literal["care_team", "other"]
    confirmed: bool
    effectiveDate: str
    note: None = None

    @field_validator("unit")
    @classmethod
    def check_unit(cls, unit, info):
        if info.data.get("threshold") is not None and unit is None:
            raise ValueError("Enter a unit for the amount.")
        return unit if info.data.get("threshold") is not None else None

    @field_validator("effectiveDate")
    @classmethod
    def check_calendar_date(cls, value: str) -> str:
        try:
            if len(value) == 10 and date.fromisoformat(value).isoformat() == value:
                return value
        except ValueError:
            pass
        raise ValueError("Enter a valid date in YYYY-MM-DD format.")


class SaveDietaryNeedsRequest(GoalInputBase):
    requestId: Annotated[str, Field(min_length=36, max_length=36), AfterValidator(validate_request_uuid)]
    expectedVersion: int = Field(ge=0, le=MAX_VERSION)
    timeZone: Annotated[str, Field(min_length=1, max_length=128), AfterValidator(validate_iana_timezone)]
    allergies: Allergies
    avoidFoods: list[AvoidFood]
    restrictions: list[Restriction]

    @field_validator("restrictions")
    @classmethod
    def check_ids(cls, rows: list[Restriction]) -> list[Restriction]:
        ids = [row.id for row in rows if row.id is not None]
        if len(set(ids)) != len(ids):
            raise ValueError("Restriction IDs must be unique.")
        return rows
