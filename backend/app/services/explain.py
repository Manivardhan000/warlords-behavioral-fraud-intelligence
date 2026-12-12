from __future__ import annotations

"""Plain-language "why was this flagged" explanations for the manager portal.

Built deterministically from the risk assessment evidence the engine already
records (rule and feature explanations are written in plain English), so the
manager can read the reason without any LLM dependency.
"""

SEVERITY_RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3}

HEADLINES = {
    "critical": "The money was stopped before it left the bank because this transfer matches serious fraud patterns.",
    "high": "This transfer was held because it looks quite different from how this customer normally banks.",
    "medium": "This transfer raised a few concerns, so it was held for a quick human check.",
    "low": "A small anomaly was noticed, so this transfer was held briefly for a check.",
}


def _clean_reasons(evidence: list[dict] | None) -> list[dict]:
    reasons: list[dict] = []
    for item in evidence or []:
        detail = (item.get("detail") or "").strip()
        if not detail:
            continue
        reasons.append(
            {
                "code": item.get("code"),
                "title": item.get("label") or "Risk signal",
                "detail": detail,
                "severity": item.get("severity") or "medium",
                "contribution": float(item.get("contribution") or 0),
            }
        )
    reasons.sort(key=lambda r: (SEVERITY_RANK.get(r["severity"], 9), -r["contribution"]))
    seen: set[str] = set()
    unique: list[dict] = []
    for reason in reasons:
        key = reason["title"].lower()
        if key in seen:
            continue
        seen.add(key)
        unique.append(reason)
    return unique[:5]


def _join_titles(titles: list[str]) -> str:
    lowered = [title.lower() for title in titles]
    if len(lowered) == 1:
        return lowered[0]
    return ", ".join(lowered[:-1]) + " and " + lowered[-1]


def explain_flagged(assessment: dict | None) -> dict:
    if not assessment:
        return {
            "headline": "No automated risk assessment is available for this transfer.",
            "summary": "Review the transaction and case notes before deciding.",
            "risk_score": None,
            "classification": None,
            "reasons": [],
        }

    reasons = _clean_reasons(assessment.get("evidence"))
    classification = assessment.get("classification") or "medium"
    score = assessment.get("risk_score")
    headline = HEADLINES.get(classification, HEADLINES["medium"])

    if reasons:
        summary = f"It was flagged because of {_join_titles([r['title'] for r in reasons[:3]])}."
        if len(reasons) > 3:
            summary += f" {len(reasons) - 3} more signal(s) also contributed to the score."
    else:
        summary = "The combined risk signals pushed the score above the bank's review threshold."

    return {
        "headline": headline,
        "summary": summary,
        "risk_score": score,
        "classification": classification,
        "reasons": reasons,
    }
