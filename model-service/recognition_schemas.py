from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ShortText = Annotated[
    str,
    Field(min_length=1, max_length=200),
]

class RecognitionBase(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        allow_inf_nan=False,
        str_strip_whitespace=True,
    )

class EstimatedGrams(RecognitionBase):
    min: float = Field(gt=0)
    max: float = Field(gt=0)

    @model_validator(mode="after")
    def validate_range(self):
        if self.min > self.max:
            raise ValueError("Minimum weight cannot exceed maximum weight.")
        return self

class RecognizedFood(RecognitionBase):
    name: str = Field(min_length=1, max_length=100)
    foodCandidates: list[ShortText] = Field(max_length=2)
    portionDescription: str = Field(min_length=1, max_length=1000)

    estimatedGrams: EstimatedGrams | None
    portionUncertainty: str = Field(min_length=1, max_length=1000)

    uncertainIngredients: list[ShortText] = Field(max_length=20)
    photoIndex: int = 0

    @field_validator("photoIndex", mode="before")
    @classmethod
    def assign_single_photo_index(cls, _model_index):
        # The request contains one photo, so its index comes from the service.
        return 0


class RecognitionOutput(RecognitionBase):
    items: list[RecognizedFood] = Field(min_length=1, max_length=30)
