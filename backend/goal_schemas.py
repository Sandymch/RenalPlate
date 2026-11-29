from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pydantic_core import PydanticCustomError
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Annotated, Literal, Self

from pydantic import (
    AfterValidator,
    ValidationInfo,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)


def validate_protein_precision(value: float) -> float:
    if Decimal(str(value)) % Decimal("0.1") != 0:
        raise ValueError(
            "Use a protein value with at most one decimal place."
        )

    return value


EnergyKcal = Annotated[
    int,
    Field(gt=0),
]

ProteinGrams = Annotated[
    float,
    Field(gt=0),
    AfterValidator(validate_protein_precision),
]


class GoalInputBase(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        allow_inf_nan=False,
    )


class CalculatedGoalInput(GoalInputBase):
    source: Literal["calculated"]

    # Nutrition values come from the backend calculator.
    # The user does not submit values for this source.


class CareTeamGoalInput(GoalInputBase):
    source: Literal["care_team"]

    energyKcal: EnergyKcal | None = None
    proteinG: ProteinGrams | None = None
    recommendedOn: str
    note: str | None = Field(default=None, max_length=1000)

    @field_validator("recommendedOn")
    @classmethod
    def validate_recommendation_date(cls, value: str, info: ValidationInfo) -> str:
        try:
            parsed = date.fromisoformat(value)
        except ValueError:
            raise ValueError(
                "Enter a valid date in YYYY-MM-DD format."
            ) from None

        if parsed.isoformat() != value:
            raise ValueError("Use YYYY-MM-DD format.")

        today = (info.context or {}).get("today") or datetime.now(timezone.utc).date()

        if parsed > today:
            raise ValueError(
                "The recommendation date cannot be in the future."
            )

        return value

    @field_validator("note", mode="before")
    @classmethod
    def normalize_note(cls, value):
        if isinstance(value, str):
            return value.strip() or None

        return value

    @model_validator(mode="after")
    def require_at_least_one_target(self) -> Self:
        if self.energyKcal is None and self.proteinG is None:
            raise ValueError(
                "Enter an energy or protein target from your care team."
            )

        return self


class CustomGoalInput(GoalInputBase):
    source: Literal["custom"]

    energyKcal: EnergyKcal
    proteinG: ProteinGrams
    note: str | None = Field(default=None, max_length=1000)

    @field_validator("note", mode="before")
    @classmethod
    def normalize_note(cls, value):
        if isinstance(value, str):
            return value.strip() or None

        return value

GoalInput = Annotated[
    CalculatedGoalInput | CareTeamGoalInput | CustomGoalInput,
    Field(discriminator="source"),
]

def validate_document_id(value: str) -> str:
    if (
        value.strip() != value
        or "/" in value
        or value in (".", "..")
        or len(value.encode("utf-8")) > 1500
    ):
        raise ValueError("Provide a document ID, not a path.")

    return value


DocumentId = Annotated[
    str,
    Field(min_length=1),
    AfterValidator(validate_document_id),
]


class CareTeamSourceRef(GoalInputBase):
    careTeamRecommendationId: DocumentId


def validate_iana_timezone(value: str) -> str:
    try:
        ZoneInfo("UTC")
    except ZoneInfoNotFoundError:
        raise PydanticCustomError("timezone_unavailable", "Time zone data is unavailable.") from None
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError):
        raise ValueError("Provide a supported IANA time zone.") from None
    return value


def validate_request_uuid(value: str) -> str:
    try:
        return str(UUID(value))
    except ValueError:
        raise ValueError("Provide a valid UUID for requestId.") from None


class ConfirmGoalRequest(GoalInputBase):
    requestId: str = Field(min_length=36, max_length=36)
    sourceType: Literal["calculated", "care_team", "custom"]
    # Omission is accepted by the parser solely to recognize old committed requests.
    timeZone: str | None = Field(default=None, min_length=1, max_length=128)

    @field_validator("timeZone")
    @classmethod
    def validate_timezone(cls, value: str | None) -> str | None:
        return validate_iana_timezone(value) if value is not None else None

    # Required; null means there is no active plan.
    expectedActivePlanId: DocumentId | None

    # Calculated references only.
    rulesVersion: str | None = Field(default=None, min_length=1)
    expectedProfileVersion: int | None = Field(default=None, ge=1)

    # Saved care-team or custom sources.
    sourceRef: CareTeamSourceRef | None = None
    expectedSourceVersion: int | None = Field(default=None, ge=1)

    @field_validator("requestId")
    @classmethod
    def validate_request_id(cls, value: str) -> str:
        return validate_request_uuid(value)

    @model_validator(mode="after")
    def validate_source_requirements(self) -> Self:
        if self.sourceType == "calculated":
            if (
                self.rulesVersion is None
                or self.expectedProfileVersion is None
            ):
                raise ValueError(
                    "Calculated goals require rulesVersion "
                    "and expectedProfileVersion."
                )

            if (
                self.sourceRef is not None
                or self.expectedSourceVersion is not None
            ):
                raise ValueError(
                    "Calculated goals must not include source references."
                )

        else:
            if self.expectedSourceVersion is None:
                raise ValueError("Provide expectedSourceVersion.")

            if (
                self.rulesVersion is not None
                or self.expectedProfileVersion is not None
            ):
                raise ValueError(
                    "Care-team and custom goals must not include "
                    "calculation parameters."
                )

            if (
                self.sourceType == "care_team"
                and self.sourceRef is None
            ):
                raise ValueError(
                    "Select a saved care-team recommendation."
                )

            if (
                self.sourceType == "custom"
                and self.sourceRef is not None
            ):
                raise ValueError(
                    "Custom goals must not include sourceRef."
                )

        return self