from __future__ import annotations

import json
import logging

import httpx

from app.config import settings

logger = logging.getLogger("warlords.llm")


def available() -> bool:
    return settings.llm_provider != "none" and bool(settings.llm_api_key)


def generate_investigation_narrative(payload: dict) -> dict:
    """Optional narrative generation. Deterministic analysis must never depend on this."""
    if not available():
        return {"available": False, "reason": "LLM provider not configured"}
    system = (
        "You are a fraud investigation assistant inside a bank's fraud operations platform. "
        "You may ONLY interpret the structured evidence supplied by the platform. "
        "Never invent transactions, amounts, people, or evidence that are not present. "
        "Never state a probability of fraud. If evidence is insufficient, say so. "
        "Write a concise, factual investigation summary (max 160 words) in plain professional English."
    )
    user = (
        "Structured evidence bundle (JSON):\n"
        + json.dumps(payload, ensure_ascii=False, default=str)
        + "\n\nWrite the investigation summary referencing only this evidence."
    )
    try:
        response = httpx.post(
            f"{settings.llm_base_url.rstrip('/')}/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.llm_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": settings.llm_model,
                "temperature": 0.2,
                "max_tokens": 320,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            },
            timeout=settings.llm_timeout_seconds,
        )
        response.raise_for_status()
        data = response.json()
        text = data["choices"][0]["message"]["content"].strip()
        return {
            "available": True,
            "text": text,
            "provider": settings.llm_provider,
            "model": settings.llm_model,
        }
    except Exception as exc:  # noqa: BLE001 - LLM must never break the pipeline
        logger.warning("LLM narrative unavailable: %s", exc)
        return {"available": False, "reason": f"LLM request failed: {type(exc).__name__}"}
