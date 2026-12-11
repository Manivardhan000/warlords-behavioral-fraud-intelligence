from __future__ import annotations

from app.agents.base import AgentContext, AgentResult, BaseAgent
from app.services.network import analyze_transaction_network


class NetworkIntelligenceAgent(BaseAgent):
    name = "network_intelligence"
    title = "Network Intelligence Agent"
    description = "Builds a NetworkX relationship graph of customers, beneficiaries, devices, IPs and flows."

    def run(self, ctx: AgentContext) -> AgentResult:
        network = ctx.network_result or analyze_transaction_network(
            ctx.db, ctx.txn, ctx.customer_id
        )
        quality = ctx.baseline.get("data_quality", "limited")
        confidence = 0.85 if network.get("component_size", 0) > 1 else 0.6
        flags = network.get("flags", {})
        summary = network.get("summary", "No elevated network risk identified.")
        if not any(flags.values()):
            summary = (
                "No shared-device, mule-beneficiary or circular-flow signal was found for this transaction. "
                "Absence of a network signal is not proof of legitimacy."
            )
        return AgentResult(
            agent=self.name,
            status="completed",
            score=float(network.get("score", 0)),
            confidence=confidence,
            summary=summary,
            evidence=network.get("evidence", []),
            data_quality=quality,
            details={
                "shared_devices": network.get("shared_devices", []),
                "mule_beneficiary": network.get("mule_beneficiary"),
                "cycles": network.get("cycles", []),
                "flags": flags,
                "component_size": network.get("component_size", 0),
                "graph": network.get("graph", {"nodes": [], "edges": []}),
            },
        )
