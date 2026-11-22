from datetime import datetime, timezone

from goal_schemas import CareTeamGoalInput, CustomGoalInput
from functions.nutrition_calculator import calculate_reference
from schemas import ProfileInput

class GoalReferenceUnavailable(ValueError):
    def __init__(self, result: dict[str, object]):
        super().__init__(
            "The calculated reference is not available."
        )
        self.result = result


def build_goal_plan(
    plan_id: str,
    source: ProfileInput | CareTeamGoalInput | CustomGoalInput,
    *,
    care_team_id: str | None = None,
) -> dict[str, object]:
    """Build a snapshot from validated source data."""
    stamp = datetime.now(timezone.utc).isoformat()

    plan: dict[str, object] = {
        "id": plan_id,
        "sourceType": None,
        "sourceRef": None,
        "sourceSnapshot": None,
        "calculation": None,
        "computedBy": "server",
        "legacySources": None,
        "note": None,
        "effectiveAt": stamp,
        "createdAt": stamp,
        "updatedAt": stamp,
    }

    # Calculated: recompute from the validated saved Profile.
    if isinstance(source, ProfileInput):
        calculation = calculate_reference(source)

        if calculation["status"] != "reference-available":
            raise GoalReferenceUnavailable(calculation)

        energy = calculation["energyReference"]
        protein = calculation["proteinReference"]

        if not isinstance(energy, dict):
            raise ValueError(
                "An available reference must include energy."
            )

        if protein is not None and not isinstance(protein, dict):
            raise ValueError(
                "Unexpected protein reference format."
            )

        plan.update({
            "sourceType": "calculated",
            "energy": {
                "kind": "range",
                "min": energy["min"],
                "max": energy["max"],
            },
            "protein": (
                {"kind": "value", "value": protein["value"]}
                if protein is not None
                else {"kind": "none"}
            ),
            "nutrientSources": {
                "energy": "calculated",
                "protein": (
                    "calculated" if protein is not None else None
                ),
            },
            "calculation": calculation,
        })

        return plan

    # Care-team and custom goals: preserve the supplied values.
    if isinstance(source, CareTeamGoalInput):
        if care_team_id is None:
            raise ValueError(
                "A care-team recommendation ID is required."
            )

        source_type = "care_team"

        plan["sourceRef"] = {
            "careTeamRecommendationId": care_team_id,
            "recommendedOn": source.recommendedOn,
        }

    elif isinstance(source, CustomGoalInput):
        source_type = "custom"

    else:
        raise TypeError("Unsupported goal source.")

    plan.update({
        "sourceType": source_type,
        "sourceSnapshot": source.model_dump(mode="json"),
        "note": source.note,
        "energy": (
            {"kind": "value", "value": source.energyKcal}
            if source.energyKcal is not None
            else {"kind": "none"}
        ),
        "protein": (
            {"kind": "value", "value": source.proteinG}
            if source.proteinG is not None
            else {"kind": "none"}
        ),
        "nutrientSources": {
            "energy": (
                source_type if source.energyKcal is not None else None
            ),
            "protein": (
                source_type if source.proteinG is not None else None
            ),
        },
    })

    return plan