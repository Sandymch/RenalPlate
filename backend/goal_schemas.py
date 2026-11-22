from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Annotated, Literal, Self

from pydantic import (
    AfterValidator,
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
    note: str | None = Field(default=None, max_length=500)

    @field_validator("recommendedOn")
    @classmethod
    def validate_recommendation_date(cls, value: str) -> str:
        try:
            parsed = date.fromisoformat(value)
        except ValueError:
            raise ValueError(
                "Enter a valid date in YYYY-MM-DD format."
            ) from None

        if parsed.isoformat() != value:
            raise ValueError("Use YYYY-MM-DD format.")

        today = datetime.now(timezone.utc).date()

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


GoalInput = Annotated[
    CalculatedGoalInput | CareTeamGoalInput | CustomGoalInput,
    Field(discriminator="source"),
]