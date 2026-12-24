#!/usr/bin/env python3
"""Build pinned, offline sky-map datasets from HYG and OpenNGC CSV files.

Usage:
  python3 scripts/build-sky-map-data.py \
    --hyg /path/to/hygdata_v41.csv \
    --openngc /path/to/NGC.csv \
    --openngc-addendum /path/to/addendum.csv \
    --output src/data/map

The input catalogs are CC BY-SA 4.0. The generated subsets are derivative
works and must retain the attribution and share-alike notices in DATA_SOURCES.md.
No galaxy distance is inferred from a foreground-star parallax. Galaxies only
get a Hubble-law estimate when redshift is large enough to be useful; other
records retain a null distance and are drawn as direction-only markers.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
from pathlib import Path
from typing import Any

LIGHT_YEARS_PER_PARSEC = 3.261563777
SPEED_OF_LIGHT_KM_S = 299792.458
HUBBLE_CONSTANT_KM_S_PER_MPC = 70.0
MIN_USABLE_REDSHIFT = 0.003
MAX_PARALLAX_DISTANCE_PC = 100_000.0

GALAXY_TYPES = {"G", "GPair", "GTrpl", "GGroup"}
STRUCTURE_TYPES = GALAXY_TYPES | {
    "OCl", "GCl", "PN", "HII", "DrkN", "EmN", "Neb", "RfN", "SNR", "Cl+N", "*Ass",
}


def number(value: str | None) -> float | None:
    try:
        result = float((value or "").strip())
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def clean_number(value: float | None, digits: int = 6) -> float | None:
    return round(value, digits) if value is not None else None


def parse_ra(value: str) -> float | None:
    """OpenNGC sexagesimal RA (hours) to degrees; numeric input is degrees."""
    text = (value or "").strip()
    if not text:
        return None
    if ":" not in text:
        result = number(text)
        return result % 360 if result is not None else None
    parts = text.split(":")
    try:
        hours = float(parts[0])
        minutes = float(parts[1]) if len(parts) > 1 else 0
        seconds = float(parts[2]) if len(parts) > 2 else 0
    except ValueError:
        return None
    return ((hours + minutes / 60 + seconds / 3600) * 15) % 360


def parse_dec(value: str) -> float | None:
    """OpenNGC sexagesimal Dec to degrees."""
    text = (value or "").strip()
    if not text:
        return None
    sign = -1 if text.startswith("-") else 1
    text = text.lstrip("+-")
    if ":" not in text:
        result = number(text)
        return sign * result if result is not None else None
    parts = text.split(":")
    try:
        degrees = float(parts[0])
        minutes = float(parts[1]) if len(parts) > 1 else 0
        seconds = float(parts[2]) if len(parts) > 2 else 0
    except ValueError:
        return None
    return sign * (degrees + minutes / 60 + seconds / 3600)


def read_hyg(path: Path) -> list[dict[str, Any]]:
    named: list[dict[str, Any]] = []
    nearby: list[dict[str, Any]] = []
    bright: list[dict[str, Any]] = []
    sun: dict[str, Any] | None = None
    with path.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            # HYG stores right ascension in hours (J2000), unlike the
            # degree-valued RA used by our map schema.
            ra_hours = number(row.get("ra"))
            ra = (ra_hours * 15) % 360 if ra_hours is not None else None
            dec = number(row.get("dec"))
            distance_pc = number(row.get("dist"))
            magnitude = number(row.get("mag"))
            if None in (ra, dec, distance_pc, magnitude):
                continue
            assert ra is not None and dec is not None and distance_pc is not None and magnitude is not None
            proper = (row.get("proper") or "").strip()
            bayer = (row.get("bf") or "").strip()
            hip_text = (row.get("hip") or "").strip()
            hip = int(float(hip_text)) if hip_text else None
            raw_id = (row.get("id") or proper or bayer or str(hip or "")).strip()
            if distance_pc == 0 and proper == "Sol":
                sun = {
                    "id": "HYG-Sol",
                    "name": "Güneş",
                    "alias": "Sol",
                    "kind": "star",
                    "ra": clean_number(ra),
                    "dec": clean_number(dec),
                    "distancePc": 0,
                    "distanceLy": 0,
                    "distanceMethod": "catalog",
                    "mag": clean_number(magnitude, 3),
                    "ci": clean_number(number(row.get("ci")), 4),
                    "spect": (row.get("spect") or "").strip() or None,
                    "constellation": None,
                    "source": "HYG v4.1",
                }
                continue
            # HYG uses very large values for missing/dubious parallax distances.
            if distance_pc <= 0 or distance_pc >= 100_000:
                continue
            name = proper or bayer or (f"HIP {hip}" if hip is not None else f"HYG {raw_id}")
            alias_parts = []
            if hip is not None:
                alias_parts.append(f"HIP {hip}")
            if bayer and bayer != name:
                alias_parts.append(bayer)
            item: dict[str, Any] = {
                "id": f"HYG-{raw_id}",
                "name": name,
                "alias": ", ".join(alias_parts) or None,
                "kind": "star",
                "ra": clean_number(ra),
                "dec": clean_number(dec),
                "distancePc": clean_number(distance_pc, 4),
                "distanceLy": clean_number(distance_pc * LIGHT_YEARS_PER_PARSEC, 4),
                "distanceMethod": "catalog",
                "mag": clean_number(magnitude, 3),
                "ci": clean_number(number(row.get("ci")), 4),
                "spect": (row.get("spect") or "").strip() or None,
                "constellation": (row.get("con") or "").strip() or None,
                "source": "HYG v4.1",
            }
            if proper and magnitude <= 7 and distance_pc <= 50_000:
                named.append(item)
            elif distance_pc <= 50:
                nearby.append(item)
            elif magnitude <= 6.5 and distance_pc <= 10_000:
                bright.append(item)
    named.sort(key=lambda item: (item["mag"], item["distancePc"]))
    nearby.sort(key=lambda item: (item["distancePc"], item["mag"]))
    bright.sort(key=lambda item: (item["mag"], item["distancePc"]))
    # Keep the complete useful subset (about 16k rows), with named stars first.
    # The cap is only a safeguard for future upstream catalog growth.
    stars = (named + nearby + bright)[:16_000]
    return ([sun] if sun else []) + stars


def galaxy_distance(kind: str, redshift: float | None, parallax: float | None) -> tuple[float | None, str | None]:
    is_galaxy = kind in GALAXY_TYPES
    if not is_galaxy and parallax is not None and 0 < parallax:
        distance = 1000 / parallax
        if math.isfinite(distance) and distance <= MAX_PARALLAX_DISTANCE_PC:
            return distance, "parallax"
    # A small positive redshift is dominated by peculiar velocities. In
    # particular, it must never be used to place the Local Group.
    if redshift is not None and redshift >= MIN_USABLE_REDSHIFT:
        distance = (SPEED_OF_LIGHT_KM_S * redshift / HUBBLE_CONSTANT_KM_S_PER_MPC) * 1_000_000
        return distance, "redshift"
    return None, None


def read_openngc(path: Path, addendum_path: Path | None) -> list[dict[str, Any]]:
    candidates: list[tuple[int, float, dict[str, Any]]] = []
    seen: set[str] = set()
    paths = [path] + ([addendum_path] if addendum_path and addendum_path.exists() else [])
    for source_path in paths:
        with source_path.open(newline="", encoding="utf-8") as handle:
            for row in csv.DictReader(handle, delimiter=";"):
                object_type = (row.get("Type") or "").strip()
                if object_type not in STRUCTURE_TYPES:
                    continue
                identifier = (row.get("Name") or "").strip()
                if not identifier or identifier in seen:
                    continue
                common = (row.get("Common names") or "").strip()
                messier_raw = (row.get("M") or "").strip()
                try:
                    messier = f"M{int(messier_raw)}" if messier_raw else None
                except ValueError:
                    messier = messier_raw or None
                v_mag = number(row.get("V-Mag"))
                b_mag = number(row.get("B-Mag"))
                magnitude = v_mag if v_mag is not None else b_mag
                # All Messier objects and named objects, plus bright objects
                # that a visitor can reasonably look for in a small atlas.
                if not messier and not common and (magnitude is None or magnitude > 9):
                    continue
                ra = parse_ra(row.get("RA") or "")
                dec = parse_dec(row.get("Dec") or "")
                if ra is None or dec is None:
                    continue
                parallax = number(row.get("Pax"))
                redshift = number(row.get("Redshift"))
                distance_pc, distance_method = galaxy_distance(object_type, redshift, parallax)
                if object_type in GALAXY_TYPES:
                    kind = "galaxy"
                elif object_type in {"OCl", "GCl", "*Ass"}:
                    kind = "cluster"
                else:
                    kind = "nebula"
                name = common.split(",")[0].strip() if common else (messier or identifier)
                alias_parts = [identifier]
                if messier and messier not in alias_parts:
                    alias_parts.insert(0, messier)
                if common and common.split(",")[0].strip() != name:
                    alias_parts.append(common.split(",")[0].strip())
                item: dict[str, Any] = {
                    "id": f"OpenNGC-{identifier}",
                    "catalogId": identifier,
                    "name": name,
                    "alias": ", ".join(alias_parts) or identifier,
                    "kind": kind,
                    "ra": clean_number(ra),
                    "dec": clean_number(dec),
                    "distancePc": clean_number(distance_pc, 4),
                    "distanceLy": clean_number(distance_pc * LIGHT_YEARS_PER_PARSEC, 4) if distance_pc is not None else None,
                    "distanceMethod": distance_method,
                    "mag": clean_number(magnitude, 3),
                    "magV": clean_number(v_mag, 3),
                    "magB": clean_number(b_mag, 3),
                    "angularSizeArcmin": clean_number(number(row.get("MajAx")), 3),
                    "minorAxisArcmin": clean_number(number(row.get("MinAx")), 3),
                    "constellation": (row.get("Const") or "").strip() or None,
                    "messier": messier,
                    "hubble": (row.get("Hubble") or "").strip() or None,
                    "redshift": clean_number(redshift, 7),
                    "parallax": clean_number(parallax, 5),
                    "source": "OpenNGC",
                }
                # Messier/named records are always retained; bright anonymous
                # records fill the remaining useful atlas entries.
                priority = 0 if messier else 1 if common else 2
                candidates.append((priority, magnitude if magnitude is not None else 99, item))
                seen.add(identifier)
    candidates.sort(key=lambda entry: (entry[0], entry[1], entry[2]["id"]))
    # 478 notable records in the pinned catalog; retain a generous cap for
    # future updates without turning the atlas into an unbounded DOM list.
    return [entry[2] for entry in candidates][:800]


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        json.dump(value, handle, ensure_ascii=False, separators=(",", ":"))
        handle.write("\n")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--hyg", required=True, type=Path)
    parser.add_argument("--openngc", required=True, type=Path)
    parser.add_argument("--openngc-addendum", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()

    stars = read_hyg(args.hyg)
    structures = read_openngc(args.openngc, args.openngc_addendum)
    write_json(args.output / "stars.json", {"source": "HYG v4.1", "license": "CC BY-SA 4.0", "stars": stars})
    write_json(args.output / "structures.json", {"source": "OpenNGC", "license": "CC BY-SA 4.0", "structures": structures})
    write_json(args.output / "manifest.json", {
        "stars": {"count": len(stars), "source": "HYG v4.1", "license": "CC BY-SA 4.0"},
        "structures": {"count": len(structures), "source": "OpenNGC", "license": "CC BY-SA 4.0"},
        "notes": [
            "HYG distances are parsecs; OpenNGC distances are null unless a defensible distance can be derived.",
            "OpenNGC direction-only records are not assigned invented distances.",
            "Redshift distances use H0=70 km/s/Mpc and are estimates, not direct measurements.",
            "Known deep-sky distances are log-compressed only for rendering; catalog distance fields are unchanged.",
            "Generated subsets are derivative works under CC BY-SA 4.0; see DATA_SOURCES.md.",
        ],
    })
    print(f"Wrote {len(stars)} stars and {len(structures)} structures to {args.output}")


if __name__ == "__main__":
    main()
