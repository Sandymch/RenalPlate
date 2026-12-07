"""Build local nutrition JSON and an audit report from a TFDA CSV or ZIP."""

import argparse
import csv
import hashlib
import io
import json
import re
from collections import Counter
from contextlib import contextmanager
from decimal import Decimal
from pathlib import Path
from zipfile import BadZipFile, ZipFile


NUTRIENTS = {"熱量": ("energyKcal", "kcal"), "粗蛋白": ("crudeProteinG", "g")}
METADATA = {
    "樣品名稱": "name",
    "內容物描述": "description",
    "俗名": "aliases",
    "樣品英文名稱": "englishName",
    "食品分類": "category",
    "資料類別": "dataType",
}
REQUIRED = {*METADATA, "整合編號", "分析項", "含量單位", "每100克含量"}
SAMPLE_STATE = re.compile(r"(?:^|[;；])\s*樣品狀態\s*[:：]\s*([^;；\r\n]+)")
STATE_RULES = {
    "raw": re.compile(r"^生(?=$|[\s,，(（、])"),
    "cooked": re.compile(r"^(?:熟|水煮|蒸熟|煮熟|已煮熟|烘烤過|加鹽水煮|以紅茶葉薰烤)(?=$|[\s,，(（、])"),
    "ready_to_eat": re.compile(r"^即食(?=$|[\s,，(（、])"),
    "requires_preparation": re.compile(r"^(?:沖泡|快煮)即食(?=$|[\s,，(（、])"),
}


@contextmanager
def open_csv(path):
    if path.suffix.lower() == ".zip":
        with ZipFile(path) as archive:
            members = [m for m in archive.infolist()
                       if not m.is_dir() and m.filename.lower().endswith(".csv")]
            if len(members) != 1:
                raise ValueError("ZIP must contain exactly one CSV")
            with io.TextIOWrapper(archive.open(members[0]), encoding="utf-8-sig", newline="") as stream:
                yield members[0].filename, stream
    else:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            yield path.name, stream


def explicit_statuses(label):
    depth = 0
    outside_parentheses = []
    for char in label:
        if char in "(（":
            depth += 1
        elif char in ")）":
            depth = max(depth - 1, 0)
        elif depth == 0:
            outside_parentheses.append(char)
    fields = re.split(r"[,，、]", "".join(outside_parentheses))
    return {status for status, pattern in STATE_RULES.items()
            if any(pattern.search(field.strip()) for field in fields)}


def sample_status(descriptions):
    evidence = sorted({match.strip() for description in descriptions
                       for match in SAMPLE_STATE.findall(description)})
    statuses = {
        status
        for label in evidence
        for status in explicit_statuses(label) or {"needs_review"}
    }
    status = statuses.pop() if len(statuses) == 1 else "needs_review"
    return status, evidence


def read_foods(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    report = {"rawRows": 0, "rowsWithoutId": [], "nutritionConflicts": [],
              "invalidNutritionRows": [], "metadataConflicts": [], "unitCounts": {}}
    report["unitCounts"] = {label: Counter() for label in NUTRIENTS}
    groups = {}
    with open_csv(path) as (member, stream):
        source = {"publisher": "衛生福利部食品藥物管理署", "dataset": "食品營養成分資料庫",
                  "inputFile": path.name, "csvMember": member, "inputSha256": digest.hexdigest(),
                  "version": f"sha256:{digest.hexdigest()}"}
        reader = csv.DictReader(stream, strict=True)
        headers = reader.fieldnames or []
        if REQUIRED.difference(headers) or len(headers) != len(set(headers)):
            raise ValueError(f"Invalid CSV header. Missing fields: {sorted(REQUIRED.difference(headers))}")
        for row in reader:
            report["rawRows"] += 1
            record = report["rawRows"]
            if None in row or None in row.values():
                raise ValueError(f"CSV record {record} has an unexpected number of columns")
            key = row["整合編號"].strip()
            if not key:
                report["rowsWithoutId"].append(record)
            else:
                group = groups.setdefault(key, {"metadata": {}, "nutrition": {}, "unitWeights": {}})
                for label, field in METADATA.items():
                    if row[label].strip():
                        group["metadata"].setdefault(field, {}).setdefault(row[label], record)
                raw_weight = row.get("每單位重", "").strip()
                if raw_weight:
                    observation = group["unitWeights"].setdefault(
                        raw_weight, {"raw": raw_weight, "firstRecord": record, "rowCount": 0})
                    observation["rowCount"] += 1

            label = row["分析項"].strip()
            if label not in NUTRIENTS:
                continue
            unit = row["含量單位"].strip()
            raw_value = row["每100克含量"].strip()
            field, expected_unit = NUTRIENTS[label]
            observation = {"record": record, "unit": unit, "rawValue": raw_value}
            report["unitCounts"][label][unit] += 1
            if unit != expected_unit:
                reason = "unexpected_unit"
            elif raw_value and not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", raw_value):
                reason = "invalid_value"
            else:
                if key:
                    group["nutrition"].setdefault(field, []).append(observation)
                continue
            report["invalidNutritionRows"].append(
                {"id": key or None, "nutrient": label, "reason": reason, **observation})

    foods = []
    for key, group in sorted(groups.items()):
        food = {"id": key}
        food["metadataConflict"] = False
        for field in METADATA.values():
            variants = group["metadata"].get(field, {})
            food[field] = next(iter(variants)) if len(variants) == 1 else None
            if len(variants) > 1:
                food["metadataConflict"] = True
                report["metadataConflicts"].append({
                    "id": key, "field": field,
                    "variants": [{"value": value, "record": record} for value, record in variants.items()],
                })
        food["status"], food["statusEvidence"] = sample_status(group["metadata"].get("description", {}))
        food["unitWeightObservations"] = list(group["unitWeights"].values())
        food["per100g"] = {}
        food["nutritionStatus"] = {}
        for label, (field, _) in NUTRIENTS.items():
            observations = group["nutrition"].get(field, [])
            values = {Decimal(obs["rawValue"]) for obs in observations if obs["rawValue"]}
            if len(values) > 1:
                report["nutritionConflicts"].append({
                    "id": key, "name": food["name"], "nutrient": label, "rows": observations,
                })
            value = next(iter(values)) if len(values) == 1 else None
            if value is not None:
                value = int(value) if value == value.to_integral_value() else float(value)
            food["per100g"][field] = value
            food["nutritionStatus"][field] = (
                "conflict" if len(values) > 1 else "missing" if value is None else "available"
            )
        food["sourceRecords"] = {
            field: [obs["record"] for obs in observations]
            for field, observations in group["nutrition"].items()
        }
        foods.append(food)

    report.update({
        "source": source,
        "recordNumbering": "1-based CSV data records, excluding the header",
        "distinctItems": len(foods),
        "completeness": {
            field: {"unit": unit, "present": sum(food["per100g"][field] is not None for food in foods),
                    "total": len(foods)}
            for field, unit in NUTRIENTS.values()
        },
        "statusCounts": dict(Counter(food["status"] for food in foods)),
        "candidates": [
            {field: food[field] for field in ("id", "name", "status", "statusEvidence", "per100g")}
            for food in foods if food["status"] in {"cooked", "ready_to_eat", "requires_preparation"}
        ],
    })
    return {"source": source, "items": foods}, report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="UTF-8 CSV or ZIP containing one CSV")
    parser.add_argument("--out-dir", required=True, type=Path)
    args = parser.parse_args()
    try:
        outputs = (args.out_dir / "foods.json", args.out_dir / "report.json")
        if any(output.exists() and output.samefile(args.input) for output in outputs):
            raise ValueError("Output would overwrite the source")
        foods, report = read_foods(args.input)
        args.out_dir.mkdir(parents=True, exist_ok=True)
        for output, payload in zip(outputs, (foods, report)):
            output.write_text(json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
                              encoding="utf-8")
    except (OSError, ValueError, csv.Error, BadZipFile) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
