from datetime import date, datetime, timezone
from pydantic import ValidationInfo
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


Answer = Literal["yes", "no", "unknown"]

CkdStage = Literal[
    "G1", "G2", "G3a", "G3b", "G4", "G5", "unknown"
]

Sex = Literal["male", "female", "prefer_not_to_say"]

DialysisType = Literal[
    "haemodialysis", "peritoneal", "unknown"
]

Diabetes = Literal["no", "type1", "type2", "other", "unknown"]


class ProfileInput(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        allow_inf_nan=False,
    )

    # Your measurements
    age: int | None = Field(default=None, ge=1, le=130)
    heightCm: float | None = Field(default=None, ge=1, le=300)
    weightKg: float | None = Field(default=None, ge=1, le=700)
    weightMeasuredOn: str | None = None
    sex: Sex | None = None

    # Your kidney care
    ckdStage: CkdStage | None = None
    dialysis: Answer | None = None
    dialysisType: DialysisType | None = None
    transplant: Answer | None = None

    # Recent health changes
    weightLoss: Answer | None = None
    previousWeightKg: float | None = Field(
        default=None, ge=1, le=700
    )
    previousWeightOn: str | None = None
    previousWeightUnknown: bool = False
    appetiteReduced: Answer | None = None
    swellingOrFluid: Answer | None = None
    frailtyTold: Answer | None = None
    recentIllness: Answer | None = None

    # Other health information
    diabetes: Diabetes | None = None
    pregnantOrBreastfeeding: Answer | None = None
    otherConditions: str | None = Field(
        default=None, max_length=500
    )
    activityNote: str | None = Field(
        default=None, max_length=200
    )
    weightIntentionNote: str | None = Field(
        default=None, max_length=200
    )

    @field_validator(
        "heightCm", "weightKg", "previousWeightKg"
    )
    @classmethod
    def validate_decimal_places(cls, value):
        if value is None:
            return None

        if Decimal(str(value)) % Decimal("0.1") != 0:
            raise ValueError(
                "Use a number with at most one decimal place."
            )

        return value

    @field_validator("weightMeasuredOn", "previousWeightOn")
    @classmethod
    def validate_measurement_date(cls, value, info: ValidationInfo):
        if value is None:
            return None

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
            raise ValueError("The date cannot be in the future.")

        return value

    @field_validator(
        "otherConditions",
        "activityNote",
        "weightIntentionNote",
        mode="before",
    )
    @classmethod
    def normalize_optional_text(cls, value):
        if isinstance(value, str):
            return value.strip() or None

        return value