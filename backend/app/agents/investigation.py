from __future__ import annotations

from app.agents.base import AgentContext, AgentResult, BaseAgent
from app.services import llm


class FraudInvestigationAgent(BaseAgent):
    name = "fraud_investigation"
    title = "Fraud Investigation Agent"
    description = "Combines agent findings into an evidence-backed investigation report."

    def run(self, ctx: AgentContext) -> AgentResult:
        behavioral = ctx.results.get("behavioral_analysis", {})
        monitoring = ctx.results.get("transaction_monitoring", {})
        network = ctx.results.get("network_intelligence", {})
        risk = ctx.risk_bundle or {}
        assessment = risk.get("assessment")
        features = risk.get("features", {})
        signals = risk.get("signals", {})
        risk_score = float(risk.get("risk_score", 0))
        classification = risk.get("classification", "low")

        b_details = behavioral.get("details", {})
        m_details = monitoring.get("details", {})
        n_details = network.get("details", {})

        patterns: list[dict] = []
        if m_details.get("count_1h", 0) >= 6 or m_details.get("count_30m", 0) >= 8:
            patterns.append(
                self._pattern(
                    "transaction_velocity",
                    "Rapid sequential transfers well above the customer's normal cadence",
                    ["monitoring.frequency", "monitoring.burst", "behavioral.frequency_deviation"],
                    0.9,
                )
            )
        if m_details.get("same_amount_1h", 0) >= 5:
            patterns.append(
                self._pattern(
                    "repeated_same_amount",
                    "Repeated identical transfers, a common scripted-fraud pattern",
                    ["monitoring.repeated_amount"],
                    0.85,
                )
            )
        if m_details.get("different_amount_burst"):
            patterns.append(
                self._pattern(
                    "variable_amount_burst",
                    "Burst of transfers with differing amounts, detectable only through frequency and cumulative analysis",
                    ["monitoring.different_amounts"],
                    0.85,
                )
            )
        if float(features.get("amount", {}).get("normalized", 0)) >= 0.65:
            patterns.append(
                self._pattern(
                    "amount_anomaly",
                    "Transaction amount is unusual relative to this customer's own history",
                    ["behavioral.amount_deviation", "feature.amount", "rule.large_amount"],
                    0.8,
                )
            )
        if signals.get("new_beneficiary"):
            patterns.append(
                self._pattern(
                    "beneficiary_novelty",
                    "First-time beneficiary for this customer",
                    ["feature.beneficiary", "rule.new_beneficiary_combo"],
                    0.65,
                )
            )
        if float(network.get("score", 0)) >= 25:
            refs = [e.get("code") for e in network.get("evidence", [])]
            patterns.append(
                self._pattern(
                    "network_relationship",
                    "Suspicious relationships in the transaction network",
                    refs or ["rule.network_signal"],
                    0.75,
                )
            )
        if signals.get("new_device") and signals.get("new_beneficiary"):
            patterns.append(
                self._pattern(
                    "account_takeover",
                    "New device and new beneficiary combined with atypical behaviour",
                    ["rule.account_takeover", "behavioral.time_deviation", "feature.beneficiary"],
                    0.8,
                )
            )
        ml = risk.get("ml", {})
        if ml.get("available") and ml.get("is_anomaly"):
            patterns.append(
                self._pattern(
                    "ml_outlier",
                    "Isolation Forest flags the transaction feature vector as an outlier",
                    ["ml.isolation_forest", "rule.ml_anomaly"],
                    0.6,
                )
            )
        if not patterns:
            patterns.append(
                self._pattern(
                    "within_baseline",
                    "No material fraud pattern emerged; activity is consistent with the customer's baseline",
                    ["feature.amount", "feature.frequency"],
                    0.7,
                )
            )

        evidence_refs = self._collect_refs(ctx, risk)
        known_codes = {ref["code"] for ref in evidence_refs}
        for p in patterns:
            p["evidence_refs"] = [c for c in p["evidence_refs"] if c in known_codes]

        if assessment is not None:
            base_score = risk_score
        else:
            base_score = (
                float(behavioral.get("score", 0)) * 0.4
                + float(monitoring.get("score", 0)) * 0.4
                + float(network.get("score", 0)) * 0.2
            )
        confidence = (
            float(behavioral.get("confidence", 0.5)) * 0.4
            + float(monitoring.get("confidence", 0.5)) * 0.3
            + float(network.get("confidence", 0.5)) * 0.3
        )

        top_refs = [r for r in evidence_refs if r["severity"] in ("critical", "high")][:6]
        deterministic = self._deterministic_narrative(
            ctx, risk_score, classification, patterns, top_refs
        )
        llm_result = llm.generate_investigation_narrative(
            {
                "transaction": {
                    "reference": ctx.txn.reference,
                    "amount": float(ctx.txn.amount),
                    "beneficiary": ctx.txn.counterparty_account,
                    "channel": ctx.txn.channel,
                },
                "risk": {
                    "score": risk_score,
                    "classification": classification,
                    "is_probability_of_fraud": False,
                },
                "baseline": risk.get("baseline", {}),
                "agent_scores": {
                    "behavioural": behavioral.get("score"),
                    "transaction_monitoring": monitoring.get("score"),
                    "network": network.get("score"),
                },
                "patterns": patterns,
                "evidence": evidence_refs[:14],
                "network_summary": network.get("summary"),
            }
        )

        recommended_next_action = self._next_action(risk_score, patterns)
        summary = (
            f"Investigation report: risk {risk_score:.0f}/100 ({classification}). "
            f"{len([p for p in patterns if p['pattern'] != 'within_baseline'])} fraud pattern(s) identified. "
            f"Recommended next action: {recommended_next_action}."
        )

        return AgentResult(
            agent=self.name,
            status="completed",
            score=base_score,
            confidence=confidence,
            summary=summary,
            evidence=[
                {
                    "code": "investigation.report",
                    "label": "Investigation report generated",
                    "detail": summary,
                    "severity": "info",
                    "value": len(patterns),
                }
            ],
            data_quality=behavioral.get("data_quality", "limited"),
            details={
                "patterns": patterns,
                "evidence_references": evidence_refs,
                "narrative": llm_result.get("text") if llm_result.get("available") else deterministic,
                "narrative_source": "llm" if llm_result.get("available") else "deterministic",
                "llm_status": "used" if llm_result.get("available") else llm_result.get("reason", "not configured"),
                "recommended_next_action": recommended_next_action,
                "risk_score": risk_score,
                "classification": classification,
            },
        )

    @staticmethod
    def _pattern(name: str, description: str, refs: list[str], confidence: float) -> dict:
        return {
            "pattern": name,
            "description": description,
            "evidence_refs": refs,
            "confidence": confidence,
        }

    @staticmethod
    def _collect_refs(ctx: AgentContext, risk: dict) -> list[dict]:
        refs: list[dict] = []
        for agent_name, result in ctx.results.items():
            for ev in result.get("evidence", []):
                refs.append(
                    {
                        "agent": agent_name,
                        "code": ev.get("code"),
                        "label": ev.get("label"),
                        "detail": ev.get("detail"),
                        "severity": ev.get("severity", "info"),
                    }
                )
        assessment = risk.get("assessment")
        if assessment is not None:
            for ev in assessment.evidence:
                refs.append(
                    {
                        "agent": "risk_engine",
                        "code": ev.code,
                        "label": ev.label,
                        "detail": ev.detail,
                        "severity": ev.severity,
                    }
                )
        return refs

    @staticmethod
    def _deterministic_narrative(
        ctx: AgentContext, score: float, classification: str, patterns: list[dict], refs: list[dict]
    ) -> str:
        lines = [
            f"Transaction {ctx.txn.reference} (₹{float(ctx.txn.amount):,.0f}) received a risk score of "
            f"{score:.0f}/100 ({classification}). This score is an investigation-priority indicator, not a probability of fraud."
        ]
        real_patterns = [p["description"] for p in patterns if p["pattern"] != "within_baseline"]
        if real_patterns:
            lines.append("Evidence-backed observations: " + "; ".join(real_patterns) + ".")
        if refs:
            lines.append(
                "Key evidence: " + "; ".join(f"{r['label']} — {r['detail']}" for r in refs[:4]) + "."
            )
        lines.append("A human fraud analyst must review the evidence before any final decision.")
        return " ".join(lines)

    @staticmethod
    def _next_action(score: float, patterns: list[dict]) -> str:
        names = {p["pattern"] for p in patterns}
        if score >= 85:
            return "Escalate immediately and request customer verification"
        if score >= 70:
            return "Hold the transaction and verify with the customer"
        if score >= 45:
            return "Monitor the account and review recent activity"
        if "network_relationship" in names:
            return "Monitor related accounts; network signal alone is not sufficient for action"
        return "No immediate action required; continue routine monitoring"
