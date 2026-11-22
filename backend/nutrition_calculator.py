from decimal import Decimal
from typing import Literal, TypedDict

from schemas import ProfileInput


FORMULA_VERSION = "renalplate-reference-v1.2"

BlockingStatus = Literal[
    "invalid-input",
    "outside-v1-scope",
    "review-needed",
    "incomplete",
]

STATUS_PRIORITY: tuple[BlockingStatus, ...] = (
    "invalid-input",
    "outside-v1-scope",
    "review-needed",
    "incomplete",
)

REVIEW_FIELDS = (
    "weightLoss",
    "appetiteReduced",
    "swellingOrFluid",
    "frailtyTold",
    "recentIllness",
)

REQUIRED_FIELDS = (
    "age",
    "heightCm",
    "weightKg",
    "weightMeasuredOn",
    "ckdStage",
    "dialysis",
    "transplant",
    "pregnantOrBreastfeeding",
    "diabetes",
    *REVIEW_FIELDS,
)

FIELD_SECTIONS = {
    **dict.fromkeys(
        ("age", "heightCm", "weightKg", "weightMeasuredOn"),
        "measurements",
    ),
    **dict.fromkeys(
        ("ckdStage", "dialysis", "dialysisType", "transplant"),
        "kidneyCare",
    ),
    **dict.fromkeys(
        (
            *REVIEW_FIELDS,
            "previousWeightKg",
            "previousWeightOn",
            "previousWeightUnknown",
        ),
        "recentChanges",
    ),
    "diabetes": "otherInformation",
    "pregnantOrBreastfeeding": "otherInformation",
}


class CalculationMessage(TypedDict):
    code: str
    field: str
    section: str
    message: str


def calculate_reference(profile: ProfileInput) -> dict[str, object]:
    """Calculate references from a normally validated ProfileInput."""
    blocking_statuses: set[BlockingStatus] = set()
    messages: list[CalculationMessage] = []
    field_errors: dict[str, list[str]] = {}

    def add_issue(
        status: BlockingStatus,
        field: str,
        code: str,
        message: str,
    ) -> None:
        blocking_statuses.add(status)

        messages.append({
            "code": code,
            "field": field,
            "section": FIELD_SECTIONS[field],
            "message": message,
        })

        if status == "invalid-input":
            field_errors.setdefault(field, []).append(message)

    # 1. Cross-field consistency.
    # Basic types, ranges and date formats belong to ProfileInput.
    if profile.dialysis != "yes" and profile.dialysisType is not None:
        add_issue(
            "invalid-input",
            "dialysisType",
            "inconsistent-dialysis-type",
            "Clear the dialysis type unless dialysis is Yes.",
        )

    previous_values = {
        "previousWeightKg": profile.previousWeightKg,
        "previousWeightOn": profile.previousWeightOn,
    }

    if profile.previousWeightUnknown:
        for field, value in previous_values.items():
            if value is not None:
                add_issue(
                    "invalid-input",
                    field,
                    "previous-weight-marked-unknown",
                    "Clear this field when previous weight is unknown.",
                )

    if profile.weightLoss == "no":
        for field, value in previous_values.items():
            if value is not None:
                add_issue(
                    "invalid-input",
                    field,
                    "previous-weight-not-applicable",
                    "Clear this field when recent weight loss is No.",
                )

        if profile.previousWeightUnknown:
            add_issue(
                "invalid-input",
                "previousWeightUnknown",
                "previous-weight-not-applicable",
                "Clear this option when recent weight loss is No.",
            )

    has_previous_weight = profile.previousWeightKg is not None
    has_previous_date = profile.previousWeightOn is not None

    if has_previous_weight != has_previous_date:
        missing_field = (
            "previousWeightOn"
            if has_previous_weight
            else "previousWeightKg"
        )

        add_issue(
            "invalid-input",
            missing_field,
            "previous-weight-pair-required",
            "Provide both the previous weight and its measurement date.",
        )

    if (
        profile.previousWeightOn is not None
        and profile.weightMeasuredOn is not None
        and profile.previousWeightOn > profile.weightMeasuredOn
    ):
        add_issue(
            "invalid-input",
            "previousWeightOn",
            "previous-date-after-current",
            "The previous measurement date cannot be after the current date.",
        )

    # 2. Known conditions outside the automatic reference scope.
    if profile.age is not None and profile.age < 18:
        add_issue(
            "outside-v1-scope",
            "age",
            "adult-reference-only",
            "Automatic references are available for adults aged 18 or older.",
        )

    for field in (
        "dialysis",
        "transplant",
        "pregnantOrBreastfeeding",
    ):
        if getattr(profile, field) == "yes":
            add_issue(
                "outside-v1-scope",
                field,
                "outside-reference-scope",
                "This answer is outside the automatic reference scope. "
                "You can enter a care team recommendation or your own goal.",
            )

    # 3. Recent health changes requiring review.
    for field in REVIEW_FIELDS:
        if getattr(profile, field) == "yes":
            add_issue(
                "review-needed",
                field,
                "health-change-needs-review",
                "Discuss this health change with your care team before "
                "using an automatic reference.",
            )

    # 4. Missing or uncertain answers.
    for field in REQUIRED_FIELDS:
        value = getattr(profile, field)

        if value is None:
            add_issue(
                "incomplete",
                field,
                "required-for-reference",
                "Answer this question to calculate a reference.",
            )

        elif value == "unknown" and field != "diabetes":
            add_issue(
                "incomplete",
                field,
                "answer-needs-confirmation",
                "Confirm this answer before calculating a reference.",
            )

    # 5. Select the main status while retaining every message.
    status = next(
        (
            item
            for item in STATUS_PRIORITY
            if item in blocking_statuses
        ),
        "reference-available",
    )

    result: dict[str, object] = {
        "status": status,
        "formulaVersion": FORMULA_VERSION,
        "fieldErrors": field_errors,
        "messages": messages,
        "calculationWeight": None,
        "bmi": None,
        "energyReference": None,
        "proteinReference": None,
        "sources": {
            "energy": None,
            "protein": None,
        },
        "profileSnapshot": None,
    }

    if status == "invalid-input":
        return result

    result["profileSnapshot"] = profile.model_dump(mode="json")

    # 6. Weight and BMI can be shown independently of goal eligibility.
    weight = (
        Decimal(str(profile.weightKg))
        if profile.weightKg is not None
        else None
    )

    if weight is not None:
        if profile.weightMeasuredOn is not None:
            result["calculationWeight"] = {
                "valueKg": float(weight),
                "basis": "current-weight",
                "measurementDate": profile.weightMeasuredOn,
            }

        if profile.heightCm is not None:
            height_m = (
                Decimal(str(profile.heightCm)) / Decimal("100")
            )
            result["bmi"] = float(
                weight / (height_m * height_m)
            )

    if status != "reference-available" or weight is None:
        return result

    # 7. Energy reference for eligible G1–G5 profiles.
    result["energyReference"] = {
        "min": float(weight * Decimal("25")),
        "max": float(weight * Decimal("35")),
        "unit": "kcal/day",
    }

    # 8. Protein reference depends on CKD stage.
    protein_source: dict[str, str | int] | None = None

    if profile.ckdStage in ("G3a", "G3b", "G4", "G5"):
        result["proteinReference"] = {
            "value": float(weight * Decimal("0.8")),
            "unit": "g/day",
        }

        protein_source = {
            "guidelineId": "KDIGO",
            "guidelineYear": 2024,
            "section": "3.3.1.1",
        }

    elif profile.ckdStage in ("G1", "G2"):
        # Information only: no blocking status or field error.
        messages.append({
            "code": "protein-reference-not-set",
            "field": "ckdStage",
            "section": "kidneyCare",
            "message": (
                "This tool does not set an additional protein "
                "restriction for CKD G1 or G2. "
                "Follow your care team's advice if provided."
            ),
        })

    result["sources"] = {
        "energy": {
            "guidelineId": "KDOQI",
            "guidelineYear": 2020,
            "section": "3.1.1",
        },
        "protein": protein_source,
    }

    return result