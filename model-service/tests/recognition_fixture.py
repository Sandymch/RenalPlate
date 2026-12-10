"""Loopback-only fixture for testing recognition without Torch, a GPU or weights."""

from contextlib import nullcontext
from pathlib import Path
import sys
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
fake_torch = SimpleNamespace(
    cuda=SimpleNamespace(OutOfMemoryError=type("OutOfMemoryError", (Exception,), {}), synchronize=lambda: None),
    inference_mode=nullcontext,
)
fake_transformers = SimpleNamespace(AutoProcessor=object, Qwen3VLForConditionalGeneration=object)
doubles = {"torch": fake_torch, "transformers": fake_transformers}
previous = {name: sys.modules.get(name) for name in doubles}
try:
    sys.modules.update(doubles)
    from inference import MealRecognizer
    from main import create_app
finally:
    for name, module in previous.items():
        if module is None:
            sys.modules.pop(name, None)
        else:
            sys.modules[name] = module
from recognition_schemas import RecognitionOutput

RESULT = {
    "items": [{
        "name": "Fixture rice", "foodCandidates": [], "portionDescription": "A fixture bowl",
        "estimatedGrams": {"min": 100, "max": 200}, "portionUncertainty": "Test data",
        "uncertainIngredients": [], "photoIndex": 0,
    }],
}


class StubRecognizer:
    def recognize(self, image):
        return RecognitionOutput.model_validate(RESULT), 0.0


app = create_app(StubRecognizer, model_id="cpu-recognition-test-double")
