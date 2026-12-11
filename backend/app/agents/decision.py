from __future__ import annotations

from app.agents.base import AgentContext, AgentResult, BaseAgent, evidence


class DecisionSupportAgent(BaseAgent):
    name = "decision_support"
    title = "Decision Support Agent"
    description = "Aggregates findings and recommends an action. Humans retain final authority."

    def run(self, ctx: AgentContext) -> AgentResult:
        behavioral = ctx.results.get("behavioral_analysis", {})
        monitoring = ctx.results.get("transaction_monitoring", {})
        network = ctx.results.get("network_intelligence", {})
        investigation = ctx.results.get("fraud_investigation", {})
        risk = ctx.risk_bundle or {}
        assessment = risk.get("assessment")
        screen_score = float(risk.get("risk_score", 0))
        if assessment is None:
            screen_score = (
                float(behavioral.get("score", 0)) * 0.4
                + float(monitoring.get("score", 0)) * 0.35
                + float(network.get("score", 0)) * 0.25
            )
        classification = risk.get("classification", "low")
        features = risk.get("features", {})
        signals = risk.get("signals", {})
        network_details = network.get("details", {})

        if screen_score >= 85:
            action = "escalate"
            priority = "critical"
        elif screen_score >= 70:
            action = "hold"
            priority = "high"
        elif screen_score >= 45:
            action = "monitor"
            priority = "medium"
        else:
            action = "allow"
            priority = "low"

        network_flags = network_details.get("flags", {})
        verification_recommended = (
            screen_score >= 70
            or (signals.get("new_beneficiary") and bool(network_flags.get("mule_beneficiary")))
            or (signals.get("new_device") and signals.get("new_beneficiary"))
        )

        conflicts: list[str] = []
        ml = risk.get("ml", {})
        if screen_score >= 70 and ml.get("available") and not ml.get("is_anomaly"):
            conflicts.append(
                "Deterministic behavioural evidence is strong while the ML model does not flag an anomaly."
            )
        if ml.get("available") and ml.get("is_anomaly") and screen_score < 45:
            conflicts.append(
                "The ML model flags an anomaly but deterministic behavioural features remain within baseline."
            )
        if network.get("score", 0) >= 25 and behavioral.get("score", 0) < 25:
            conflicts.append(
                "Relationship-network signals are present although spending behaviour looks normal; "
                "shared infrastructure alone is not proof of fraud."
            )
        if monitoring.get("score", 0) < 20 and behavioral.get("score", 0) >= 60:
            conflicts.append(
                "Amount behaviour is unusual but transaction velocity/burst patterns are not elevated."
            )

        reasons = []
        if assessment is not None:
            scored = sorted(
                assessment.evidence,
                key=lambda e: (e.severity in ("critical", "high"), e.contribution),
                reverse=True,
            )
            seen = set()
            for ev in scored:
                if ev.code in seen:
                    continue
                seen.add(ev.code)
                if ev.severity in ("critical", "high", "medium"):
                    reasons.append(f"{ev.label}: {ev.detail}")
                if len(reasons) >= 5:
                    break
        if not reasons:
            for r in investigation.get("details", {}).get("patterns", []):
                if r["pattern"] != "within_baseline":
                    reasons.append(r["description"])
                if len(reasons) >= 4:
                    break
        if not reasons:
            reasons.append("All checked behavioural, velocity and network signals are within the customer baseline.")

        recommendation_labels = {
            "allow": "Allow (continue normal monitoring)",
            "monitor": "Monitor the account",
            "hold": "Hold the transaction for human review",
            "escalate": "Escalate for senior review and customer verification",
        }
        summary = (
            f"Recommendation: {recommendation_labels[action]}. Risk {screen_score:.0f}/100 ({classification}). "
            f"Verification {'is' if verification_recommended else 'is not'} recommended. "
            "A bank employee must make the final decision."
        )

        confidence = (
            float(behavioral.get("confidence", 0.5)) * 0.35
            + float(monitoring.get("confidence", 0.5)) * 0.35
            + float(network.get("confidence", 0.5)) * 0.30
        )

        ev = [
            evidence(
                "decision.recommendation",
                recommendation_labels[action],
                summary,
                priority,
                screen_score,
            )
        ]
        if verification_recommended:
            ev.append(
                evidence(
                    "decision.verification",
                    "Customer verification recommended",
                    "Unusual beneficiary/device or elevated risk warrants contacting the customer through the "
                    "simulated verification workflow.",
                    "high" if screen_score >= 70 else "medium",
                    None,
                )
            )
        for conflict in conflicts:
            ev.append(
                evidence("decision.conflict", "Conflicting evidence", conflict, "medium", None)
            )

        return AgentResult(
            agent=self.name,
            status="completed",
            score=screen_score,
            confidence=confidence,
            summary=summary,
            evidence=ev,
            data_quality=behavioral.get("data_quality", "limited"),
            details={
                "recommended_action": action,
                "recommended_action_label": recommendation_labels[action],
                "recommended_priority": priority,
                "verification_recommended": verification_recommended,
                "reasons": reasons,
                "conflicts": conflicts,
                "human_decision_required": True,
                "feature_snapshot": {
                    k: {
                        "normalized": v.get("normalized"),
                        "contribution": v.get("contribution"),
                    }
                    for k, v in features.items()
                },
                "agent_scores": {
                    "behavioural": behavioral.get("score"),
                    "transaction_monitoring": monitoring.get("score"),
                    "network": network.get("score"),
                },
            },
        )
