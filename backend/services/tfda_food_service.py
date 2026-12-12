from decimal import Decimal, ROUND_HALF_UP, localcontext
from functools import lru_cache
from math import isfinite
from os import getenv
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StringConstraints, model_validator


Identifier = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]
PositiveNumber = Annotated[float, Field(strict=True, gt=0, allow_inf_nan=False)]
NutrientValue = Annotated[float, Field(strict=True, ge=0, allow_inf_nan=False)]
NutritionState = Literal["available", "missing", "conflict"]
PortionUnit = Literal["piece", "bowl", "serving", "ml", "plate", "cup", "tbsp", "tsp"]
NUTRIENT_PRECISION = Decimal("0.000001")


class FoodNutritionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    foodId: Identifier
    version: Identifier
    quantity: PositiveNumber
    unit: Literal["g"] | PortionUnit


class Source(BaseModel):
    version: Identifier
    publisher: Identifier
    dataset: Identifier
    inputFile: str
    csvMember: str
    inputSha256: str


class Per100g(BaseModel):
    energyKcal: NutrientValue | None
    crudeProteinG: NutrientValue | None


class NutritionStatus(BaseModel):
    energyKcal: NutritionState
    crudeProteinG: NutritionState


class Serving(BaseModel):
    grams: PositiveNumber
    evidence: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class Portion(Serving):
    label: Identifier
    sourceUrl: Annotated[str, StringConstraints(pattern=r"^https://")]


class Food(BaseModel):
    id: Identifier
    approved: StrictBool = False
    metadataConflict: StrictBool
    per100g: Per100g
    nutritionStatus: NutritionStatus
    serving: Serving | None = None
    portions: dict[PortionUnit, Portion] = Field(default_factory=dict)

    @model_validator(mode="after")
    def check_status(self):
        if self.serving is not None and "serving" in self.portions:
            raise ValueError("Serving has two definitions")
        for nutrient, value in self.per100g:
            if (value is not None) != (getattr(self.nutritionStatus, nutrient) == "available"):
                raise ValueError(f"{nutrient} value does not match its status")
        return self


class Catalog(BaseModel):
    source: Source
    items: list[Food]


@lru_cache(maxsize=1)
def load_catalog(path: str):
    catalog = Catalog.model_validate_json(Path(path).read_bytes())
    foods = {(food.id, catalog.source.version): food for food in catalog.items}
    if len(foods) != len(catalog.items):
        raise ValueError("Duplicate food IDs in catalog")
    return catalog.source, foods


class FoodNutritionError(Exception):
    def __init__(self, status_code, code, message, **details):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.details = details


def calculate_tfda_nutrition(request: FoodNutritionRequest):
    path = getenv("TFDA_FOOD_CATALOG")
    key = (request.foodId, request.version)
    try:
        source, foods = load_catalog(path) if path else (None, {})
    except (OSError, ValueError) as error:
        raise FoodNutritionError(503, "CATALOG_UNAVAILABLE", "TFDA catalog is unavailable.") from error

    food = foods.get(key)
    if food is None:
        raise FoodNutritionError(404, "FOOD_VERSION_NOT_FOUND", "Food ID and version were not found.")
    identity = {"foodId": food.id, "version": source.version, "source": source.model_dump()}
    statuses = food.nutritionStatus.model_dump()
    if food.metadataConflict or "conflict" in statuses.values():
        raise FoodNutritionError(
            409, "FOOD_DATA_CONFLICT", "Food data has an unresolved conflict.",
            **identity, nutritionStatus=statuses, metadataConflict=food.metadataConflict,
        )
    if not food.approved:
        raise FoodNutritionError(404, "FOOD_VERSION_NOT_FOUND", "Food ID and version were not found.")

    serving = food.portions.get("serving") or food.serving
    portion = None
    if request.unit != "g":
        portion = serving if request.unit == "serving" else food.portions.get(request.unit)
        if portion is None:
            code = "SERVING_UNAVAILABLE" if request.unit == "serving" else "PORTION_UNAVAILABLE"
            raise FoodNutritionError(422, code, "This food has no documented conversion for that unit.")
    with localcontext() as context:
        # A quantity, portion weight, and nutrient can each carry 17 digits as floats.
        context.prec = 54
        edible_grams = Decimal(str(request.quantity)) * (Decimal(str(portion.grams)) if portion else 1)
        grams = float(edible_grams)
        totals = {}
        for nutrient, value in food.per100g:
            total = None if value is None else Decimal(str(value)) * edible_grams / 100
            if total is not None and total.as_tuple().exponent < NUTRIENT_PRECISION.as_tuple().exponent:
                total = total.quantize(NUTRIENT_PRECISION, rounding=ROUND_HALF_UP)
            totals[nutrient] = None if total is None else float(total)
    if grams <= 0 or not isfinite(grams) or any(value is not None and not isfinite(value) for value in totals.values()):
        raise FoodNutritionError(422, "QUANTITY_OUT_OF_RANGE", "Quantity is out of range.")
    return {
        **identity, "quantity": request.quantity, "unit": request.unit, "edibleGrams": grams,
        "per100g": food.per100g.model_dump(), "nutritionStatus": statuses, "nutrition": totals,
        "portion": portion.model_dump() if portion else None,
        "serving": serving.model_dump() if serving else None,
    }
