from __future__ import annotations

from datetime import datetime, timedelta, timezone

import networkx as nx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BankAccount, CustomerProfile, Transaction

LOOKBACK_DAYS = 120


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def build_graph(db: Session, exclude_transaction_id: int | None = None) -> nx.DiGraph:
    since = datetime.now(timezone.utc) - timedelta(days=LOOKBACK_DAYS)
    query = select(Transaction).where(
        Transaction.occurred_at >= since,
        Transaction.direction == "debit",
        Transaction.status != "rejected",
    )
    if exclude_transaction_id:
        query = query.where(Transaction.id != exclude_transaction_id)
    txns = list(db.scalars(query))

    account_customer = dict(
        db.execute(select(BankAccount.id, BankAccount.customer_profile_id)).all()
    )
    account_numbers = dict(
        db.execute(select(BankAccount.account_number, BankAccount.customer_profile_id)).all()
    )

    graph = nx.DiGraph()
    for txn in txns:
        customer_id = account_customer.get(txn.account_id)
        if not customer_id:
            continue
        cnode = f"C:{customer_id}"
        graph.add_node(cnode, kind="customer", customer_id=customer_id)
        amount = float(txn.amount)

        if txn.counterparty_account:
            bnode = f"B:{txn.counterparty_account}"
            graph.add_node(
                bnode,
                kind="beneficiary",
                account=txn.counterparty_account,
                label=txn.counterparty_name or txn.counterparty_account,
                internal_customer=account_numbers.get(txn.counterparty_account),
            )
            _add_edge(graph, cnode, bnode, amount)

        if txn.device_id:
            dnode = f"D:{txn.device_id}"
            graph.add_node(dnode, kind="device", label=txn.device_id)
            _add_edge(graph, cnode, dnode, 0)
        if txn.ip_address:
            inode = f"I:{txn.ip_address}"
            graph.add_node(inode, kind="ip", label=txn.ip_address)
            _add_edge(graph, cnode, inode, 0)
    return graph


def _add_edge(graph: nx.DiGraph, src: str, dst: str, amount: float) -> None:
    if graph.has_edge(src, dst):
        data = graph[src][dst]
        data["amount"] = data.get("amount", 0) + amount
        data["count"] = data.get("count", 0) + 1
    else:
        graph.add_edge(src, dst, amount=amount, count=1)


def analyze_transaction_network(db: Session, txn: Transaction, customer_id: int) -> dict:
    graph = build_graph(db)
    node = f"C:{customer_id}"
    evidence: list[dict] = []
    flags: dict[str, object] = {}

    # Shared devices: same device used by other customers
    shared_devices = []
    if graph.has_node(node):
        for _, device, data in graph.out_edges(node, data=True):
            if not device.startswith("D:"):
                continue
            other_customers = {
                u
                for u, _, _ in graph.in_edges(device, data=True)
                if u.startswith("C:") and u != node
            }
            if other_customers:
                shared_devices.append(
                    {
                        "device": device[2:],
                        "other_customers": sorted(c[2:] for c in other_customers),
                        "transactions": data.get("count", 0),
                    }
                )
    flags["shared_device"] = bool(shared_devices)
    if shared_devices:
        others = shared_devices[0]["other_customers"]
        evidence.append(
            {
                "code": "network.shared_device",
                "label": "Device shared across customers",
                "detail": (
                    f"Device {shared_devices[0]['device']} is also linked to "
                    f"{len(others)} other customer profile(s). This is an investigation signal, not proof of fraud."
                ),
                "severity": "high" if len(others) >= 2 else "medium",
                "value": len(others) + 1,
            }
        )

    # Mule-style beneficiary fan-in
    ben_node = f"B:{txn.counterparty_account}" if txn.counterparty_account else None
    mule = None
    if ben_node and graph.has_node(ben_node):
        senders = [
            u for u, _, _ in graph.in_edges(ben_node, data=True) if u.startswith("C:")
        ]
        unique_senders = sorted(set(senders))
        if len(unique_senders) >= 3:
            mule = {
                "beneficiary": txn.counterparty_account,
                "senders": [s[2:] for s in unique_senders],
                "incoming_count": len(senders),
            }
            evidence.append(
                {
                    "code": "network.mule_beneficiary",
                    "label": "Beneficiary receives funds from multiple customers",
                    "detail": (
                        f"Beneficiary account {txn.counterparty_account} has received transfers from "
                        f"{len(unique_senders)} distinct customers in the last {LOOKBACK_DAYS} days."
                    ),
                    "severity": "high",
                    "value": len(unique_senders),
                }
            )
    flags["mule_beneficiary"] = mule is not None

    # Circular flows among internal customers
    cycles: list[list[int]] = []
    c_graph = nx.DiGraph()
    for u, v, data in graph.edges(data=True):
        if u.startswith("C:") and v.startswith("B:"):
            target_customer = graph.nodes[v].get("internal_customer")
            if target_customer and f"C:{target_customer}" != u:
                c_graph.add_edge(int(u[2:]), int(target_customer))
    if customer_id in c_graph:
        try:
            for cycle in nx.simple_cycles(c_graph, length_bound=4):
                if customer_id in cycle:
                    cycles.append(cycle)
        except TypeError:  # older networkx fallback
            for cycle in nx.simple_cycles(c_graph):
                if customer_id in cycle and len(cycle) <= 4:
                    cycles.append(cycle)
    flags["circular_flow"] = bool(cycles)
    if cycles:
        evidence.append(
            {
                "code": "network.circular_flow",
                "label": "Circular fund flow detected",
                "detail": f"A fund cycle involving {len(cycles[0])} customer accounts was found.",
                "severity": "high",
                "value": len(cycles),
            }
        )

    # Fan-in to our customer's typical counterparties / component size
    component_size = 0
    if graph.has_node(node):
        component = nx.node_connected_component(graph.to_undirected(as_view=False), node)
        component_size = len(component)

    score = 0.0
    score += min(35, 25 + 5 * (len(shared_devices[0]["other_customers"]) - 1)) if shared_devices else 0
    score += 35 if mule else 0
    score += 15 if cycles else 0
    if component_size > 25:
        score += 10
    score = min(100.0, score)

    summary_bits = []
    if shared_devices:
        summary_bits.append("shared device across customers")
    if mule:
        summary_bits.append("beneficiary with mule-like fan-in")
    if cycles:
        summary_bits.append("circular fund flow")
    summary = (
        "Network signals: " + ", ".join(summary_bits) + "."
        if summary_bits
        else "No elevated relationship risk found in the transaction network."
    )

    return {
        "score": round(score, 1),
        "evidence": evidence,
        "flags": flags,
        "shared_devices": shared_devices,
        "mule_beneficiary": mule,
        "cycles": cycles,
        "component_size": component_size,
        "summary": summary,
        "graph": _subgraph_for_ui(graph, customer_id, txn),
    }


def _subgraph_for_ui(graph: nx.DiGraph, customer_id: int, txn: Transaction) -> dict:
    keep: set[str] = set()
    root = f"C:{customer_id}"
    if graph.has_node(root):
        keep.add(root)
        keep.update(v for _, v in graph.out_edges(root))
        for v in list(keep):
            if v.startswith("D:") or v.startswith("I:"):
                keep.update(u for u, _ in graph.in_edges(v))
        if txn.counterparty_account:
            ben = f"B:{txn.counterparty_account}"
            if graph.has_node(ben):
                keep.add(ben)
                keep.update(u for u, _ in graph.in_edges(ben))
    if not keep:
        keep = {root}

    # Cap nodes for UI readability
    ordered = sorted(keep, key=lambda n: (not n.startswith("C:"), n))
    keep = set(ordered[:28])

    nodes = []
    risk_by_customer = {}
    for n in keep:
        data = graph.nodes[n]
        kind = data.get("kind", "unknown")
        label = data.get("label") or (
            f"Customer #{data.get('customer_id')}" if kind == "customer" else n
        )
        nodes.append(
            {
                "id": n,
                "label": str(label),
                "kind": kind,
                "highlight": n == root,
                "meta": {k: v for k, v in data.items() if k not in ("label", "kind")},
            }
        )
        if kind == "customer" and data.get("customer_id"):
            risk_by_customer[n] = data["customer_id"]
    edges = []
    for u, v, data in graph.edges(data=True):
        if u in keep and v in keep:
            edges.append(
                {
                    "source": u,
                    "target": v,
                    "amount": round(float(data.get("amount", 0)), 2),
                    "count": data.get("count", 1),
                }
            )
    return {"nodes": nodes, "edges": edges}


def customer_network_summary(db: Session, customer_id: int) -> dict:
    graph = build_graph(db)
    node = f"C:{customer_id}"
    if not graph.has_node(node):
        return {"shared_devices": 0, "mule_beneficiaries": 0, "connected_entities": 0}
    shared = 0
    for _, v in graph.out_edges(node):
        if v.startswith("D:"):
            if any(u != node and u.startswith("C:") for u, _ in graph.in_edges(v)):
                shared += 1
    mule = 0
    for _, v in graph.out_edges(node):
        if v.startswith("B:"):
            senders = {u for u, _ in graph.in_edges(v) if u.startswith("C:")}
            if len(senders) >= 3:
                mule += 1
    return {
        "shared_devices": shared,
        "mule_beneficiaries": mule,
        "connected_entities": len(nx.node_connected_component(graph.to_undirected(), node)),
    }
