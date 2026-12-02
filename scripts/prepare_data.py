"""Rebuild the College Lens data from a pinned, public College Scorecard archive.

The dashboard is fully static; this script is only needed to reproduce analysis.
Missing/suppressed values remain null in visualization data. PCA uses complete
cases and fixed, global coordinates; imputation is a separate sensitivity check.
"""

#AI scaffold for data preparation and analysis script.
#Overall shows how the data and analytical results were produced.
from __future__ import annotations
import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
# project-local dependencies used by the bundled desktop Python.
if (ROOT / ".python-deps").is_dir():
    sys.path.insert(0, str(ROOT / ".python-deps"))

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.impute import SimpleImputer
from sklearn.metrics import adjusted_rand_score, silhouette_score
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

#AI implementation
COMMIT = "db52eb63396d4c9bb5fa52dac0a23e97ff9b6ed3"
FILENAME = "Most-Recent-Cohorts-Institution_05192025.csv"
SOURCE_URL = f"https://raw.githubusercontent.com/chhuang216/student-outcomes-reporting/{COMMIT}/data/raw/{FILENAME}"
SOURCE_SHA256 = "458657d8ebf95360a4849f561689ea5918859f1bd819c661131083d4e797f36b"
STATES = set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split())
CONTROLS = {1: "Public", 2: "Private nonprofit", 3: "For-profit"}
REGIONS = {0: "U.S. service schools", 1: "New England", 2: "Mid East", 3: "Great Lakes", 4: "Plains", 5: "Southeast", 6: "Southwest", 7: "Rocky Mountains", 8: "Far West"}
LOCALES = {1: "City", 2: "Suburb", 3: "Town", 4: "Rural"}
DIRECT = {
    "enrollment": "UGDS", "cost": "COSTT4_A", "tuitionIn": "TUITIONFEE_IN",
    "tuitionOut": "TUITIONFEE_OUT", "admission": "ADM_RATE", "sat": "SAT_AVG",
    "completion": "C150_4", "retention": "RET_FT4", "pell": "PCTPELL",
    "loans": "PCTFLOAN", "debt": "GRAD_DEBT_MDN", "earnings6": "MD_EARN_WNE_P6",
    "earnings10": "MD_EARN_WNE_P10",
}
NET_PRICES = {"netPrice": "NPT4", "netPriceLow": "NPT41", "netPriceHigh": "NPT45"}
METRICS = list(DIRECT) + list(NET_PRICES)
RATES = {"admission", "completion", "retention", "pell", "loans"}
FEATURES = ["netPrice", "debt", "earnings10", "completion", "retention", "pell", "enrollment"]
LOG_FEATURES = ["netPrice", "debt", "earnings10", "enrollment"]
RANDOM_SEED = 332


def download(destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(".download")
    with urlopen(SOURCE_URL, timeout=120) as response, temporary.open("wb") as stream:
        while chunk := response.read(1024 * 1024):
            stream.write(chunk)
    actual = hashlib.sha256(temporary.read_bytes()).hexdigest()
    if actual != SOURCE_SHA256:
        temporary.unlink()
        raise ValueError(f"Archive hash mismatch: expected {SOURCE_SHA256}; received {actual}")
    temporary.replace(destination)


def clean_frame(raw: pd.DataFrame) -> pd.DataFrame:
    """Select the proposed population and validate canonical fields."""
    raw = raw.replace(["NULL", "PrivacySuppressed", "PS", "", "NA"], np.nan)
    for column in ["CURROPER", "PREDDEG", "UGDS", "CONTROL", "REGION", "LOCALE", "UNITID"]:
        raw[column] = pd.to_numeric(raw[column], errors="coerce")
    keep = (raw["CURROPER"].eq(1) & raw["PREDDEG"].eq(3)
            & raw["UGDS"].gt(0) & raw["STABBR"].isin(STATES))
    frame = raw.loc[keep].copy()
    if frame["UNITID"].isna().any() or frame["UNITID"].duplicated().any():
        raise ValueError("Institution IDs must be present and unique")
    if not frame["CONTROL"].isin(CONTROLS).all():
        raise ValueError("Unknown institution control code")
    if not frame["REGION"].isin(REGIONS).all():
        raise ValueError("Unknown region code")
    if not frame["LOCALE"].isin([11, 12, 13, 21, 22, 23, 31, 32, 33, 41, 42, 43]).all():
        raise ValueError("Unknown locale code")
    output = pd.DataFrame({
        "id": frame["UNITID"].astype(int), "name": frame["INSTNM"], "state": frame["STABBR"],
        "control": frame["CONTROL"].map(CONTROLS), "region": frame["REGION"].map(REGIONS),
        "locale": (frame["LOCALE"] // 10).map(LOCALES),
    })
    for key, source in DIRECT.items():
        output[key] = pd.to_numeric(frame[source], errors="coerce")
    for key, prefix in NET_PRICES.items():
        # Public net price only applies to public schools; private covers both
        # nonprofit and for-profit schools. Do not mix the population definitions.
        output[key] = pd.to_numeric(frame[f"{prefix}_PRIV"].where(
            frame["CONTROL"].ne(1), frame[f"{prefix}_PUB"]), errors="coerce")
    for key in RATES:
        invalid = output[key].notna() & ~output[key].between(0, 1)
        if invalid.any():
            raise ValueError(f"Invalid proportion in {key}: {output.loc[invalid, 'id'].tolist()}")
    if not np.isfinite(output[METRICS].to_numpy(dtype=float)[output[METRICS].notna()]).all():
        raise ValueError("Non-finite numeric data")
    return output.sort_values(["name", "id"]).reset_index(drop=True)


def transformed(frame: pd.DataFrame) -> pd.DataFrame:
    result = frame[FEATURES].copy()
    if (result[LOG_FEATURES] < 0).any().any():
        raise ValueError("Cannot log-transform negative dollar/count values")
    result[LOG_FEATURES] = np.log1p(result[LOG_FEATURES])
    return result


def correlation(frame: pd.DataFrame, x: str, y: str) -> dict:
    valid = frame[[x, y]].dropna()
    rho = valid[x].corr(valid[y], method="spearman") if len(valid) > 2 else np.nan
    return {"x": x, "y": y, "n": len(valid), "rho": float(rho) if pd.notna(rho) else None}


def analyze(frame: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    result = frame.copy()
    complete = frame[FEATURES].notna().all(axis=1)
    raw_matrix = transformed(frame)
    standardizer = StandardScaler()
    z = standardizer.fit_transform(raw_matrix.loc[complete])
    pca = PCA(n_components=len(FEATURES), svd_solver="full")
    scores = pca.fit_transform(z)
    diagnostics = []
    models = {}
    for k in range(2, 7):
        model = KMeans(n_clusters=k, n_init=30, random_state=RANDOM_SEED).fit(z)
        models[k] = model
        diagnostics.append({"k": k, "inertia": float(model.inertia_),
                            "silhouette": float(silhouette_score(z, model.labels_))})
    chosen = max(diagnostics, key=lambda row: row["silhouette"])["k"]
    model = models[chosen]
    # Canonicalize labels by median net price, so displayed cluster numbers are stable.
    original_labels = model.labels_
    order = sorted(range(chosen), key=lambda label: frame.loc[complete].loc[original_labels == label, "netPrice"].median())
    label_map = {old: new + 1 for new, old in enumerate(order)}
    labels = np.array([label_map[label] for label in original_labels])
    result["pca"] = pd.Series([None] * len(result), dtype=object)
    for index, xy in zip(result.index[complete], scores[:, :2]):
        result.at[index, "pca"] = [round(float(xy[0]), 8), round(float(xy[1]), 8)]
    result["cluster"] = pd.Series([None] * len(result), dtype=object)
    result.loc[complete, "cluster"] = labels
    profiles = []
    for label in range(1, chosen + 1):
        group = result.loc[result["cluster"].eq(label)]
        profiles.append({"cluster": label, "n": len(group), "medians": group[FEATURES].median().to_dict()})

    imputed = SimpleImputer(strategy="median").fit_transform(raw_matrix)
    imputed_z = StandardScaler().fit_transform(imputed)
    imputed_pca = PCA(n_components=2, svd_solver="full").fit(imputed_z)
    imputed_kmeans = KMeans(n_clusters=chosen, n_init=30, random_state=RANDOM_SEED).fit(imputed_z)
    sensitivity = {
        "method": "Median imputation of log-transformed features across all eligible institutions, followed by refitted standardization, PCA and K-means.",
        "nIncluded": len(result), "nWithImputedInputs": int((~complete).sum()),
        "explainedVariance": imputed_pca.explained_variance_ratio_.tolist(),
        "componentAbsoluteCosines": [float(abs(np.dot(pca.components_[i], imputed_pca.components_[i]))) for i in range(2)],
        "adjustedRandOnComplete": float(adjusted_rand_score(original_labels, imputed_kmeans.labels_[complete])),
        "warning": "PCA component signs are arbitrary. Stability measures describe aggregate sensitivity, not individual college quality.",
    }
    pairs = [("netPrice", "earnings10"), ("netPrice", "completion"), ("debt", "earnings10"), ("netPriceLow", "completion")]
    subgroup_control = [{"group": name, **correlation(group, "netPrice", "earnings10")}
                        for name, group in frame.groupby("control", sort=True)]
    bands = pd.cut(frame["admission"], bins=[-0.001, .25, .5, .75, 1],
                   labels=["0–25% admitted", "25–50% admitted", "50–75% admitted", "75–100% admitted"])
    subgroup_admission = [{"group": str(name), **correlation(frame.loc[bands.eq(name)], "netPrice", "earnings10")}
                          for name in bands.cat.categories]
    analysis = {
        "schemaVersion": 1,
        "quality": {
            "institutions": len(frame), "referenceFields": 2, "categoricalFields": 4, "numericFields": 16,
            "totalCells": int(frame.size), "presentCells": int(frame.notna().sum().sum()),
            "completeAllFields": int(frame.notna().all(axis=1).sum()),
            "missing": {column: int(frame[column].isna().sum()) for column in frame.columns},
        },
        "pca": {
            "features": FEATURES, "logFeatures": LOG_FEATURES,
            "nComplete": int(complete.sum()), "nExcluded": int((~complete).sum()),
            "explainedVariance": pca.explained_variance_ratio_.tolist(),
            "loadings": [{"feature": feature, "pc1": float(pca.components_[0, i]), "pc2": float(pca.components_[1, i])}
                         for i, feature in enumerate(FEATURES)],
            "standardization": {"mean": standardizer.mean_.tolist(), "scale": standardizer.scale_.tolist()},
            "transform": "log(1 + x) for dollars/counts, then population-standardize each of seven features; PCA fit once on all complete eligible institutions. Coordinates stay fixed under filters.",
        },
        "clustering": {
            "chosenK": chosen, "selectionRule": "Largest silhouette among K=2..6; inspect group medians for interpretability. Seed=332, n_init=30.",
            "diagnostics": diagnostics, "profiles": profiles,
            "highlyOverlappingMeasures": [{"x": x, "y": y, "rho": correlation(frame, x, y)["rho"]}
                                         for i, x in enumerate(FEATURES) for y in FEATURES[i + 1:]
                                         if abs(correlation(frame, x, y)["rho"] or 0) >= .8],
        },
        "sensitivity": sensitivity,
        "correlations": {"pairs": [correlation(frame, x, y) for x, y in pairs],
                         "byControl": subgroup_control, "byAdmission": subgroup_admission},
        "caveats": [
            "Observational institution-level associations do not identify causal effects or predict an individual student's earnings.",
            "Institutions receive equal weight. Group medians describe colleges rather than the typical student.",
            "The most-recent-cohorts file combines measures from different underlying years and populations; it is not one entering cohort.",
            "Net price covers full-time, first-time Title IV-aided undergraduates; public net prices use in-state students. Low-income means family income $0–$30,000; high-income means above $110,000.",
            "Earnings cover federally aided former students working and not enrolled, ten or six years after entry; these are not graduate-only salaries.",
            "Graduate debt is median cumulative federal debt among borrowers completing credentials, excluding Parent PLUS; it is not annual tuition or all students' debt.",
            "Six-year completion is 150% of normal time for first-time, full-time bachelor's-seeking students at the original institution.",
            "Suppressed or unavailable values remain null; each view reports valid cases. PCA and clusters exclude incomplete profiles from their primary analysis.",
        ],
    }
    return result, analysis


def write_json(path: Path, value: object) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=ROOT / "data/raw" / FILENAME)
    parser.add_argument("--download", action="store_true", help="Download and verify the pinned public source archive")
    args = parser.parse_args()
    if args.download:
        download(args.input)
    if not args.input.exists():
        parser.error("Raw file missing. Re-run with --download, or supply --input FILE.")
    digest = hashlib.sha256(args.input.read_bytes()).hexdigest()
    if digest != SOURCE_SHA256:
        parser.error("Input is not the pinned proposal archive (SHA256 differs). Use --download to obtain it.")
    header = pd.read_csv(args.input, nrows=0)
    required = {"UNITID", "INSTNM", "STABBR", "CURROPER", "PREDDEG", "CONTROL", "REGION", "LOCALE", *DIRECT.values()}
    required |= {f"{prefix}_{suffix}" for prefix in NET_PRICES.values() for suffix in ["PUB", "PRIV"]}
    missing = required - set(header.columns)
    if missing:
        raise ValueError(f"Required source columns missing: {sorted(missing)}")
    raw = pd.read_csv(args.input, usecols=sorted(required), low_memory=False,
                      na_values=["NULL", "PrivacySuppressed", "PS"])
    frame = clean_frame(raw)
    # Bound numerical library concurrency for consistent portable runs.
    with threadpool_limits(limits=2):
        result, analysis = analyze(frame)
    provenance = {
        "title": "College Scorecard: Most Recent Cohorts, Institution, May 19 2025",
        "publisher": "U.S. Department of Education", "release": "2025-05-19",
        "mirrorRepository": "https://github.com/chhuang216/student-outcomes-reporting",
        "commit": COMMIT, "url": SOURCE_URL, "sha256": digest,
        "rawRows": len(raw), "rawColumns": len(header.columns),
        "preparedInstitutions": len(frame),
        "population": "CURROPER=1; PREDDEG=3; UGDS>0; STABBR is a U.S. state or Washington DC",
        "missingTokens": ["NULL", "PrivacySuppressed", "PS", "empty/NA"],
        "documentation": "https://collegescorecard.ed.gov/assets/InstitutionDataDocumentation.pdf",
        "dataDictionary": "https://collegescorecard.ed.gov/assets/CollegeScorecardDataDictionary.xlsx",
        "retrievedDate": "2026-11-05",
        "software": {"python": sys.version.split()[0], "pandas": pd.__version__, "numpy": np.__version__},
    }
    output = ROOT / "data"
    output.mkdir(exist_ok=True)
    # pandas round-trip converts NaN to standards-compliant null and numpy scalars.
    records = json.loads(result.to_json(orient="records", double_precision=10))
    write_json(output / "colleges.json", records)
    write_json(output / "analysis.json", analysis)
    write_json(output / "provenance.json", provenance)
    frame.to_csv(output / "colleges.csv", index=False)
    print(f"Prepared {len(frame):,} institutions from {len(raw):,} rows / {len(header.columns):,} columns")
    print(f"Complete 22-field records: {analysis['quality']['completeAllFields']:,}")
    print(f"PCA complete profiles: {analysis['pca']['nComplete']:,}; excluded: {analysis['pca']['nExcluded']:,}")
    print(f"Selected K={analysis['clustering']['chosenK']} by silhouette. Source SHA256: {digest}")


if __name__ == "__main__":
    main()
