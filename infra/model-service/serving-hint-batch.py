"""Run the two serving-hint conditions inside the pinned diagnostic image."""

import hashlib
import json
import os
import time
import traceback
from io import BytesIO
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

from PIL import Image
from pydantic import ValidationError

from inference import MealRecognizer


SAMPLES = {
    "indonesia": "The user reports that this meal has separately served components.",
    "bento": "The user reports that this meal has separately served components.",
    "mixed": "The user reports that this is a mixed dish.",
    "set": "The user reports that this meal has separately served components.",
    "grocery": "The user reports that this meal has separately served components.",
}


def emit(record):
    print(json.dumps(record, ensure_ascii=True), flush=True)


def download(name):
    metadata = Request(
        "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
        headers={"Metadata-Flavor": "Google"},
    )
    with urlopen(metadata, timeout=10) as response:
        token = json.load(response)["access_token"]
    bucket = os.environ["BATCH_BUCKET"]
    obj = quote(f"{os.environ['BATCH_PREFIX']}/{name}.jpg", safe="")
    request = Request(
        f"https://storage.googleapis.com/storage/v1/b/{bucket}/o/{obj}?alt=media",
        headers={"Authorization": f"Bearer {token}"},
    )
    with urlopen(request, timeout=30) as response:
        return response.read()


def main():
    recognizer = MealRecognizer()
    base_prompt = recognizer.prompt
    generate = recognizer.model.generate
    trace = {}

    def observed_generate(**kwargs):
        trace["generationStarted"] = True
        output = generate(**kwargs)
        ids = output[0, kwargs["input_ids"].shape[1]:]
        trace["generatedTokens"] = ids.numel()
        trace["tokenLimit"] = kwargs["max_new_tokens"]
        eos = recognizer.model.generation_config.eos_token_id
        eos_ids = eos if isinstance(eos, list) else [eos]
        if ids.numel():
            trace["lastToken"] = ids[-1]
        trace["eosIds"] = eos_ids
        return output

    recognizer.model.generate = observed_generate
    selected = os.environ.get("BATCH_SAMPLE")
    samples = {selected: SAMPLES[selected]} if selected else SAMPLES
    for index, (sample, hint) in enumerate(samples.items()):
        photo = download(sample)
        conditions = (False, True) if index % 2 == 0 else (True, False)
        for hinted in conditions:
            trace.clear()
            recognizer.prompt = f"{base_prompt}\n\n{hint}" if hinted else base_prompt
            started = time.perf_counter()
            record = {
                "sample": sample,
                "hinted": hinted,
                "photoSha256": hashlib.sha256(photo).hexdigest(),
            }
            try:
                with Image.open(BytesIO(photo)) as image:
                    image.load()
                    result, seconds = recognizer.recognize(image)
                record.update(status="ok", data=result.model_dump(), inferenceSeconds=round(seconds, 2))
            except ValidationError as error:
                errors = error.errors(include_input=False, include_url=False, include_context=False)
                record.update(
                    status="invalid_json" if any(item["type"] == "json_invalid" for item in errors) else "invalid_schema",
                    errors=[{"type": item["type"], "location": item["loc"]} for item in errors],
                )
            except Exception as error:
                origin = traceback.extract_tb(error.__traceback__)[-1]
                record.update(
                    status="inference_exception",
                    exceptionType=type(error).__name__,
                    exceptionSource=f"{Path(origin.filename).name}:{origin.lineno}",
                )
            total_seconds = time.perf_counter() - started
            if "eosIds" in trace:
                last_token = trace.pop("lastToken", None)
                eos_ids = trace.pop("eosIds")
                trace["endedWithEos"] = last_token is not None and last_token.item() in eos_ids
            record.update(trace, totalSeconds=round(total_seconds, 2))
            emit(record)


if __name__ == "__main__":
    main()
