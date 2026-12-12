from __future__ import annotations

import random
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.config import settings
from app.models import (
    BankAccount,
    Beneficiary,
    CaseAssignment,
    CustomerProfile,
    FraudCase,
    InvestigationNote,
    RiskPolicyVersion,
    Role,
    Transaction,
    User,
    utcnow,
)
from app.security import hash_password
from app.services import ml as ml_service


def _ref(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10].upper()}"


ROLES = [
    ("admin", "Platform administrator", ["users.manage", "policies.manage", "audit.read", "system.monitor"]),
    ("employee", "Fraud operations analyst", ["transactions.review", "cases.manage", "ai.investigate"]),
    (
        "manager",
        "Fraud escalation manager",
        ["cases.review", "escalations.decide", "ai.investigate"],
    ),
    ("customer", "Retail banking customer", ["self.read", "transfers.create"]),
]

MANAGER_USERNAME = "manager01"
MANAGER_PASSWORD = "Manage@123"

CUSTOMERS = [
    {
        "username": "customer01",
        "password": "User@123",
        "name": "Aarav Sharma",
        "email": "aarav.sharma@example.com",
        "phone": "+91 98200 11001",
        "city": "Mumbai",
        "occupation": "Product Manager",
        "segment": "retail",
        "median": 800,
        "scale": 1.0,
        "balance": 284500,
        "hours": [8, 9, 10, 12, 13, 18, 19, 20, 21],
        "beneficiaries": [
            ("Ritu Sharma", "HDFC-2210-8891", "Family"),
            ("Suresh Kumar", "ICICI-7712-3320", "Landlord"),
            ("Gold Gym Andheri", "AXIS-5510-1188", "Fitness"),
        ],
    },
    {
        "username": "customer02",
        "password": "User@456",
        "name": "Priya Nair",
        "email": "priya.nair@example.com",
        "phone": "+91 98450 22002",
        "city": "Bengaluru",
        "occupation": "Software Engineer",
        "segment": "retail",
        "median": 1200,
        "scale": 1.3,
        "balance": 196800,
        "hours": [7, 8, 9, 11, 13, 17, 20, 21],
        "beneficiaries": [
            ("Anil Nair", "SBI-1002-4410", "Family"),
            ("Meera Nair", "SBI-1002-4411", "Family"),
            ("Bengaluru Rent Co", "HDFC-8890-1200", "Rent"),
        ],
    },
    {
        "username": "customer03",
        "password": "User@789",
        "name": "Rohan Mehta",
        "email": "rohan.mehta@example.com",
        "phone": "+91 98110 33003",
        "city": "New Delhi",
        "occupation": "Sales Director",
        "segment": "retail",
        "median": 2200,
        "scale": 1.8,
        "balance": 412300,
        "hours": [9, 10, 11, 14, 15, 19, 20, 22],
        "beneficiaries": [
            ("Kavita Mehta", "ICICI-4410-9981", "Family"),
            ("Elite Motors", "HDFC-1002-7711", "Auto"),
            ("Connaught Club", "AXIS-9901-5511", "Lifestyle"),
        ],
    },
    {
        "username": "customer04",
        "password": "User@123",
        "name": "Neha Verma",
        "email": "neha.verma@example.com",
        "phone": "+91 98220 44004",
        "city": "Pune",
        "occupation": "Boutique Owner",
        "segment": "business",
        "median": 18000,
        "scale": 1.5,
        "balance": 653000,
        "hours": [10, 11, 12, 13, 15, 16, 17, 18],
        "beneficiaries": [
            ("Fabric House Pvt Ltd", "HDFC-7711-2204", "Supplier"),
            ("Studio Staff Payroll", "ICICI-6620-1104", "Payroll"),
            ("Pune Commercial Rent", "SBI-3301-8820", "Rent"),
        ],
    },
    {
        "username": "customer05",
        "password": "User@123",
        "name": "Vikram Singh",
        "email": "vikram.singh@example.com",
        "phone": "+91 98290 55005",
        "city": "Jaipur",
        "occupation": "Consultant",
        "segment": "retail",
        "median": 2500,
        "scale": 1.2,
        "balance": 158400,
        "hours": [8, 9, 10, 12, 16, 18, 19, 21],
        "beneficiaries": [
            ("Sunita Singh", "SBI-8820-1105", "Family"),
            ("Rajasthan Utilities", "HDFC-4412-8890", "Utilities"),
        ],
    },
    {
        "username": "customer06",
        "password": "User@123",
        "name": "Ananya Iyer",
        "email": "ananya.iyer@example.com",
        "phone": "+91 98400 66006",
        "city": "Chennai",
        "occupation": "Architect",
        "segment": "retail",
        "median": 1500,
        "scale": 1.1,
        "balance": 221700,
        "hours": [9, 10, 11, 13, 17, 18, 19, 20],
        "beneficiaries": [
            ("Raghav Iyer", "HDFC-5501-9906", "Family"),
            ("Chennai Metro Rent", "ICICI-9901-4410", "Rent"),
        ],
    },
    {
        "username": "customer07",
        "password": "User@123",
        "name": "Karan Malhotra",
        "email": "karan.malhotra@example.com",
        "phone": "+91 98180 77007",
        "city": "Gurugram",
        "occupation": "Trading Business",
        "segment": "business",
        "median": 22000,
        "scale": 1.6,
        "balance": 890000,
        "hours": [9, 10, 11, 12, 14, 16, 17, 18],
        "beneficiaries": [
            ("Malhotra Traders", "HDFC-8810-7707", "Supplier"),
            ("Gurugram Warehousing", "AXIS-6610-3388", "Supplier"),
        ],
    },
    {
        "username": "customer08",
        "password": "User@123",
        "name": "Meera Kapoor",
        "email": "meera.kapoor@example.com",
        "phone": "+91 98200 88008",
        "city": "Mumbai",
        "occupation": "Textile Exporter",
        "segment": "hni_business",
        "median": 150000,
        "scale": 2.0,
        "balance": 2450000,
        "hours": [9, 10, 11, 12, 14, 15, 16, 17],
        "beneficiaries": [
            ("Kapoor Exports Logistics", "HDFC-7711-8808", "Logistics"),
            ("Gujarat Cotton Mills", "SBI-2210-9908", "Supplier"),
            ("Overseas Buyers Escrow", "AXIS-9901-7708", "Escrow"),
        ],
    },
    {
        "username": "customer09",
        "password": "User@123",
        "name": "Sameer Rao",
        "email": "sameer.rao@example.com",
        "phone": "+91 99490 99009",
        "city": "Hyderabad",
        "occupation": "Data Analyst",
        "segment": "retail",
        "median": 1000,
        "scale": 0.9,
        "balance": 134600,
        "hours": [8, 9, 10, 12, 13, 19, 20, 21],
        "beneficiaries": [
            ("Lakshmi Rao", "SBI-7712-8890", "Family"),
            ("Hyderabad Rental Homes", "ICICI-5501-2209", "Rent"),
        ],
    },
    {
        "username": "customer10",
        "password": "User@123",
        "name": "Divya Menon",
        "email": "divya.menon@example.com",
        "phone": "+91 98470 10100",
        "city": "Kochi",
        "occupation": "Teacher",
        "segment": "retail",
        "median": 900,
        "scale": 0.8,
        "balance": 98700,
        "hours": [7, 8, 9, 11, 13, 16, 19, 20],
        "beneficiaries": [
            ("Rahul Menon", "SBI-3301-4410", "Family"),
            ("Kochi Utilities", "HDFC-9901-3310", "Utilities"),
        ],
    },
    {
        "username": "customer11",
        "password": "User@123",
        "name": "Arjun Desai",
        "email": "arjun.desai@example.com",
        "phone": "+91 98790 11100",
        "city": "Ahmedabad",
        "occupation": "Pharmacist",
        "segment": "retail",
        "median": 5000,
        "scale": 1.4,
        "balance": 267800,
        "hours": [8, 9, 10, 11, 16, 18, 19, 20],
        "beneficiaries": [
            ("Desai Medical Store", "HDFC-5501-1111", "Business"),
            ("Ahmedabad Rent", "SBI-8820-4411", "Rent"),
        ],
    },
    {
        "username": "customer12",
        "password": "User@123",
        "name": "Ishita Bose",
        "email": "ishita.bose@example.com",
        "phone": "+91 98300 12100",
        "city": "Kolkata",
        "occupation": "Journalist",
        "segment": "retail",
        "median": 3000,
        "scale": 1.2,
        "balance": 176300,
        "hours": [9, 10, 11, 13, 14, 18, 20, 21],
        "beneficiaries": [
            ("Sourav Bose", "SBI-4410-2212", "Family"),
            ("Kolkata Rentals", "ICICI-3301-8812", "Rent"),
        ],
    },
]

MERCHANTS = [
    ("Zomato", "MERCHANT-ZOMATO"),
    ("Swiggy", "MERCHANT-SWIGGY"),
    ("BigBasket", "MERCHANT-BIGBASKET"),
    ("Amazon India", "MERCHANT-AMAZON"),
    ("Uber", "MERCHANT-UBER"),
    ("Reliance Smart", "MERCHANT-RELIANCE"),
    ("Airtel", "MERCHANT-AIRTEL"),
    ("Apollo Pharmacy", "MERCHANT-APOLLO"),
    ("Myntra", "MERCHANT-MYNTA"),
    ("Electricity Board", "MERCHANT-ELECTRICITY"),
]


def _hash_pw(pw: str) -> str:
    return hash_password(pw)


def reset_and_seed(db: Session) -> dict:
    from app.db import Base

    Base.metadata.drop_all(bind=db.get_bind())
    Base.metadata.create_all(bind=db.get_bind())
    db.expire_all()
    return _populate(db)


def seed_fresh(db: Session) -> dict:
    # Startup path: never drop tables. Create what is missing, then populate.
    from app.db import Base

    Base.metadata.create_all(bind=db.get_bind())
    return _populate(db)


def _populate(db: Session) -> dict:
    rng = random.Random(settings.seed)
    now = datetime.now(timezone.utc).replace(microsecond=0)

    roles = {}
    for name, desc, perms in ROLES:
        role = Role(name=name, description=desc, permissions=perms)
        db.add(role)
        roles[name] = role
    db.flush()

    admin = User(
        username="admin",
        password_hash=_hash_pw("Admin@123"),
        full_name="Aditi Kulkarni",
        email="admin@warlords.bank",
        role_id=roles["admin"].id,
    )
    employee = User(
        username="employee01",
        password_hash=_hash_pw("Bank@123"),
        full_name="Rahul Deshmukh",
        email="rahul.deshmukh@warlords.bank",
        role_id=roles["employee"].id,
    )
    employee2 = User(
        username="employee02",
        password_hash=_hash_pw("Bank@456"),
        full_name="Sneha Pillai",
        email="sneha.pillai@warlords.bank",
        role_id=roles["employee"].id,
    )
    manager = User(
        username=MANAGER_USERNAME,
        password_hash=_hash_pw(MANAGER_PASSWORD),
        full_name="Kavita Rao",
        email="kavita.rao@warlords.bank",
        role_id=roles["manager"].id,
    )
    db.add_all([admin, employee, employee2, manager])
    db.flush()

    policy = RiskPolicyVersion(
        version=1,
        weights=dict(settings.default_weights),
        thresholds=dict(settings.default_thresholds),
        rules=dict(settings.default_rules),
        reason="Initial V4.0 experimental risk policy",
        created_by=admin.id,
        is_active=True,
    )
    db.add(policy)
    db.flush()

    customers: dict[str, dict] = {}
    counter = 10000
    for idx, cfg in enumerate(CUSTOMERS):
        user = User(
            username=cfg["username"],
            password_hash=_hash_pw(cfg["password"]),
            full_name=cfg["name"],
            email=cfg["email"],
            role_id=roles["customer"].id,
        )
        db.add(user)
        db.flush()
        profile = CustomerProfile(
            user_id=user.id,
            customer_ref=f"CUST-{1000 + idx}",
            phone=cfg["phone"],
            city=cfg["city"],
            occupation=cfg["occupation"],
            segment=cfg["segment"],
            risk_tier="standard",
        )
        db.add(profile)
        db.flush()
        counter += 1
        account = BankAccount(
            customer_profile_id=profile.id,
            account_number=f"WL00{100000 + idx}",
            account_type="current" if cfg["segment"] != "retail" else "savings",
            balance=cfg["balance"],
        )
        db.add(account)
        db.flush()
        beneficiaries = []
        for name, acc, nick in cfg["beneficiaries"]:
            ben = Beneficiary(
                customer_profile_id=profile.id,
                name=name,
                account_number=acc,
                bank_name="Warlords Bank",
                nickname=nick,
                first_seen_at=now - timedelta(days=rng.randint(40, 300)),
                trust_level="trusted",
            )
            db.add(ben)
            beneficiaries.append(ben)
        db.flush()
        primary_device = f"DEV-{idx + 1:02d}-A{cfg['username'][-2:].upper()}"
        secondary_device = f"DEV-{idx + 1:02d}-B{cfg['username'][-2:].upper()}"
        base_ip = f"10.{10 + idx}.{rng.randint(1, 50)}.{rng.randint(2, 240)}"
        customers[cfg["username"]] = {
            "cfg": cfg,
            "user": user,
            "profile": profile,
            "account": account,
            "beneficiaries": beneficiaries,
            "device": primary_device,
            "secondary_device": secondary_device,
            "ip": base_ip,
        }

    # Commit after identity data so logins work while history is still seeding.
    db.commit()

    total_history = 0
    for key, bundle in customers.items():
        total_history += _seed_history(db, bundle, rng, now)
        # Commit per customer: keeps transactions short so API queries never
        # queue behind one long write on a slow instance.
        db.commit()

    triggers = _seed_scenarios(db, customers, rng, now)
    db.flush()
    db.commit()

    _seed_historical_cases(db, customers, rng, now, employee)
    db.flush()
    db.commit()

    model_info = ml_service.train_model(db)
    db.commit()

    assessed = []
    for txn in triggers:
        result = orchestrator.run(db, txn, force=True)
        assessed.append(
            {
                "transaction_id": txn.id,
                "reference": txn.reference,
                "scenario": txn.scenario_tag,
                "risk_score": result["risk"]["risk_score"] if result["risk"] else None,
                "classification": result["risk"]["classification"] if result["risk"] else None,
                "status": txn.status,
                "case_id": result["case"]["id"] if result["case"] else None,
            }
        )
        db.commit()

    return {
        "customers": len(customers),
        "history_transactions": total_history,
        "scenario_transactions": len(triggers),
        "assessed": assessed,
        "model": model_info,
        "seeded_at": now.isoformat(),
    }


def _seed_history(db: Session, bundle: dict, rng: random.Random, now: datetime) -> int:
    cfg = bundle["cfg"]
    account = bundle["account"]
    beneficiaries = bundle["beneficiaries"]
    device = bundle["device"]
    secondary = bundle["secondary_device"]
    ip = bundle["ip"]
    median = cfg["median"]
    hours = cfg["hours"]
    count = 0
    start = now - timedelta(days=92)
    end = now - timedelta(days=3)

    # Salary / business receipts
    for month in range(3):
        when = end - timedelta(days=month * 30 + rng.randint(0, 3), hours=0)
        when = when.replace(hour=rng.choice([9, 10, 11]), minute=rng.randint(0, 59))
        if cfg["segment"] == "hni_business":
            amount = rng.uniform(900000, 1600000)
            label = "Quarterly export settlement"
        elif cfg["segment"] == "business":
            amount = rng.uniform(120000, 380000)
            label = "Business settlement credit"
        else:
            amount = rng.uniform(65000, 120000)
            label = "Monthly salary credit"
        credit = Transaction(
            reference=_ref("TXN"),
            account_id=account.id,
            direction="credit",
            amount=round(amount, 2),
            channel="bank_transfer",
            status="completed",
            description=label,
            counterparty_name="Employer Settlement",
            counterparty_account="",
            device_id=device,
            ip_address=ip,
            occurred_at=when,
            scenario_tag="normal",
        )
        db.add(credit)
        count += 1
        account.balance = float(account.balance) + amount

    days = 88
    for _ in range(rng.randint(58, 78)):
        day_offset = rng.randint(1, days)
        when = end - timedelta(days=day_offset)
        hour = rng.choice(hours)
        when = when.replace(hour=hour, minute=rng.randint(0, 59), second=rng.randint(0, 59))
        base = median * rng.uniform(0.35, 2.0)
        if rng.random() < 0.06:
            base *= rng.uniform(2.5, 5.0)
        use_beneficiary = rng.random() < 0.55 and beneficiaries
        if use_beneficiary:
            ben = rng.choice(beneficiaries)
            counterparty_name = ben.name
            counterparty_account = ben.account_number
            description = f"Transfer to {ben.nickname or ben.name}"
            channel = rng.choice(["mobile", "web", "upi"])
        else:
            merchant_name, merchant_account = rng.choice(MERCHANTS)
            counterparty_name = merchant_name
            counterparty_account = merchant_account
            description = f"Purchase - {merchant_name}"
            channel = rng.choice(["upi", "card", "mobile"])
        txn_device = device if rng.random() < 0.9 else secondary
        txn = Transaction(
            reference=_ref("TXN"),
            account_id=account.id,
            beneficiary_id=None,
            direction="debit",
            amount=round(base, 2),
            channel=channel,
            status="completed",
            description=description,
            counterparty_name=counterparty_name,
            counterparty_account=counterparty_account,
            device_id=txn_device,
            ip_address=ip if rng.random() < 0.9 else f"10.{rng.randint(11, 22)}.{rng.randint(0, 255)}.{rng.randint(1, 255)}",
            occurred_at=when,
            scenario_tag="normal",
        )
        db.add(txn)
        account.balance = float(account.balance) - base
        count += 1

    account.balance = max(float(account.balance), rng.uniform(40000, 120000))
    return count


def _seed_scenarios(db: Session, customers: dict[str, dict], rng: random.Random, now: datetime) -> list[Transaction]:
    triggers: list[Transaction] = []

    def known_ben(customer_key: str, benef_index: int = 0) -> Beneficiary:
        return customers[customer_key]["beneficiaries"][benef_index]

    def new_beneficiary(customer_key: str, name: str, account: str) -> Beneficiary:
        bundle = customers[customer_key]
        existing = next(
            (b for b in bundle["beneficiaries"] if b.account_number == account), None
        )
        if existing:
            return existing
        ben = Beneficiary(
            customer_profile_id=bundle["profile"].id,
            name=name,
            account_number=account,
            bank_name="Warlords Bank",
            nickname="",
            first_seen_at=now,
            trust_level="new",
        )
        db.add(ben)
        db.flush()
        bundle["beneficiaries"].append(ben)
        return ben

    def add_txn(
        customer_key: str,
        *,
        amount: float,
        when: datetime,
        beneficiary: Beneficiary | None,
        counterparty_name: str,
        counterparty_account: str,
        device: str,
        ip: str,
        status: str = "pending",
        scenario: str,
        channel: str = "mobile",
        description: str = "",
        direction: str = "debit",
    ) -> Transaction:
        bundle = customers[customer_key]
        txn = Transaction(
            reference=_ref("TXN"),
            account_id=bundle["account"].id,
            beneficiary_id=beneficiary.id if beneficiary else None,
            direction=direction,
            amount=round(amount, 2),
            channel=channel,
            status=status,
            description=description or counterparty_name,
            counterparty_name=counterparty_name,
            counterparty_account=counterparty_account,
            device_id=device,
            ip_address=ip,
            occurred_at=when,
            scenario_tag=scenario,
        )
        db.add(txn)
        db.flush()
        if direction == "debit":
            bundle["account"].balance = float(bundle["account"].balance) - amount
        return txn

    # 1. Normal purchase
    c02 = customers["customer02"]
    t = add_txn(
        "customer02",
        amount=680,
        when=now - timedelta(minutes=25),
        beneficiary=None,
        counterparty_name="Local Bookstore",
        counterparty_account="MERCHANT-BOOKS-22",
        device=c02["device"],
        ip=c02["ip"],
        scenario="normal_purchase",
        channel="upi",
        description="Book purchase",
    )
    triggers.append(t)

    # 2. Unusually large transfer for a low-value customer
    big_ben = new_beneficiary("customer01", "Tradex Imports", "HDFC-9090-5511")
    t = add_txn(
        "customer01",
        amount=85000,
        when=now - timedelta(minutes=35),
        beneficiary=big_ben,
        counterparty_name="Tradex Imports",
        counterparty_account="HDFC-9090-5511",
        device="DEV-UNKNOWN-771",
        ip="203.0.113.41",
        scenario="large_unusual",
        description="Vendor payment",
    )
    triggers.append(t)

    # 3. High-frequency burst (varying amounts)
    c03 = customers["customer03"]
    burst_ben = new_beneficiary("customer03", "Quick Cash Services", "AXIS-5522-9901")
    burst_amounts = [rng.randint(950, 1800) for _ in range(23)]
    for i, amt in enumerate(burst_amounts):
        when = now - timedelta(minutes=52 - i * 2)
        status = "pending" if i == len(burst_amounts) - 1 else "completed"
        t = add_txn(
            "customer03",
            amount=amt,
            when=when,
            beneficiary=burst_ben,
            counterparty_name="Quick Cash Services",
            counterparty_account="AXIS-5522-9901",
            device=c03["device"],
            ip=c03["ip"],
            status=status,
            scenario="high_frequency" if i == len(burst_amounts) - 1 else "velocity_context",
            description="Rapid transfer sequence",
        )
        if status == "pending":
            triggers.append(t)

    # 4. Same-amount burst
    c10 = customers["customer10"]
    same_ben = new_beneficiary("customer10", "Gift Circle 88", "HDFC-7777-2210")
    for i in range(16):
        when = now - timedelta(minutes=34 - i * 2)
        status = "pending" if i == 15 else "completed"
        t = add_txn(
            "customer10",
            amount=2000,
            when=when,
            beneficiary=same_ben,
            counterparty_name="Gift Circle 88",
            counterparty_account="HDFC-7777-2210",
            device=c10["device"],
            ip=c10["ip"],
            status=status,
            scenario="same_amount_burst" if i == 15 else "same_amount_context",
            description="Repeated transfer",
        )
        if status == "pending":
            triggers.append(t)

    # 5. Different-amount burst with gradually increasing values
    c12 = customers["customer12"]
    diff_ben = new_beneficiary("customer12", "Prime Collect 7", "ICICI-4412-7788")
    for i in range(12):
        when = now - timedelta(minutes=46 - i * 3)
        status = "pending" if i == 11 else "completed"
        t = add_txn(
            "customer12",
            amount=1000 + i * 180,
            when=when,
            beneficiary=diff_ben,
            counterparty_name="Prime Collect 7",
            counterparty_account="ICICI-4412-7788",
            device=c12["device"],
            ip=c12["ip"],
            status=status,
            scenario="different_amount_burst" if i == 11 else "different_amount_context",
            description="Escalating transfer",
        )
        if status == "pending":
            triggers.append(t)

    # 6. First-time beneficiary with an unusual amount and hour
    nb_ben = new_beneficiary("customer09", "Overseas Education Hub", "AXIS-1010-4455")
    t = add_txn(
        "customer09",
        amount=18500,
        when=now - timedelta(hours=9, minutes=30),
        beneficiary=nb_ben,
        counterparty_name="Overseas Education Hub",
        counterparty_account="AXIS-1010-4455",
        device="DEV-UNKNOWN-092",
        ip="198.51.100.17",
        scenario="new_beneficiary",
        description="Tuition fee",
    )
    # Force a late-evening timestamp within the customer's alert window
    t.occurred_at = (now - timedelta(days=1)).replace(hour=22, minute=48, second=0, microsecond=0)
    triggers.append(t)

    # 7. Atypical hour with elevated amount
    odd_ben = new_beneficiary("customer11", "Nightline Traders", "SBI-9988-1100")
    t = add_txn(
        "customer11",
        amount=14500,
        when=now - timedelta(days=2, hours=20),
        beneficiary=odd_ben,
        counterparty_name="Nightline Traders",
        counterparty_account="SBI-9988-1100",
        device="DEV-NIGHT-441",
        ip="203.0.113.88",
        scenario="odd_hour",
        description="Late-night transfer",
    )
    t.occurred_at = (now - timedelta(days=2)).replace(hour=3, minute=12, second=0, microsecond=0)
    triggers.append(t)

    # 8. Cumulative spending anomaly
    cum_ben = known_ben("customer03", 0)
    for i in range(6):
        when = now - timedelta(minutes=48 - i * 7)
        status = "pending" if i == 5 else "completed"
        t = add_txn(
            "customer03",
            amount=5200 + i * 120,
            when=when,
            beneficiary=cum_ben,
            counterparty_name=cum_ben.name,
            counterparty_account=cum_ben.account_number,
            device=c03["device"],
            ip=c03["ip"],
            status=status,
            scenario="cumulative_spend" if i == 5 else "cumulative_context",
            description="Family transfer",
        )
        if status == "pending":
            triggers.append(t)

    # 9. Account takeover pattern
    ato_ben = new_beneficiary("customer05", "Secure Wallet 99", "HDFC-3333-8899")
    t = add_txn(
        "customer05",
        amount=45000,
        when=now - timedelta(hours=3),
        beneficiary=ato_ben,
        counterparty_name="Secure Wallet 99",
        counterparty_account="HDFC-3333-8899",
        device="DEV-FOREIGN-903",
        ip="45.83.64.201",
        scenario="account_takeover",
        description="Wallet top-up",
    )
    t.occurred_at = (now - timedelta(days=1)).replace(hour=2, minute=41, second=0, microsecond=0)
    triggers.append(t)

    # 10. Shared-device network anomaly
    shared_customer = customers["customer06"]
    shared_recipient = new_beneficiary("customer06", "Relief Fund 22", "ICICI-6610-9090")
    # Context transaction by another customer from the same device
    add_txn(
        "customer03",
        amount=1800,
        when=now - timedelta(hours=6),
        beneficiary=known_ben("customer03", 1),
        counterparty_name=known_ben("customer03", 1).name,
        counterparty_account=known_ben("customer03", 1).account_number,
        device="DEV-SHARED-9F2C",
        ip="10.44.18.66",
        status="completed",
        scenario="shared_device_context",
        description="Payment",
    )
    t = add_txn(
        "customer06",
        amount=6500,
        when=now - timedelta(hours=5, minutes=40),
        beneficiary=shared_recipient,
        counterparty_name="Relief Fund 22",
        counterparty_account="ICICI-6610-9090",
        device="DEV-SHARED-9F2C",
        ip="10.44.18.66",
        scenario="shared_device",
        description="Charity transfer",
    )
    triggers.append(t)

    # 11. Mule beneficiary network
    mule_account = "AXIS-MULE-7721"
    mule_name = "Swift Remit Solutions"
    for sender in ["customer07", "customer11", "customer09"]:
        add_txn(
            sender,
            amount=rng.randint(18000, 42000),
            when=now - timedelta(days=3, hours=rng.randint(1, 8)),
            beneficiary=new_beneficiary(sender, mule_name, mule_account),
            counterparty_name=mule_name,
            counterparty_account=mule_account,
            device=customers[sender]["device"],
            ip=customers[sender]["ip"],
            status="completed",
            scenario="mule_context",
            description="Collection payment",
        )
    mule_ben = new_beneficiary("customer04", mule_name, mule_account)
    t = add_txn(
        "customer04",
        amount=38000,
        when=now - timedelta(hours=8),
        beneficiary=mule_ben,
        counterparty_name=mule_name,
        counterparty_account=mule_account,
        device="DEV-NEW-118",
        ip="103.21.44.19",
        scenario="mule_network",
        description="Supplier settlement",
    )
    triggers.append(t)

    # 12. Legitimately large business transfer
    supplier = known_ben("customer08", 0)
    t = add_txn(
        "customer08",
        amount=220000,
        when=now - timedelta(hours=4, minutes=10),
        beneficiary=supplier,
        counterparty_name=supplier.name,
        counterparty_account=supplier.account_number,
        device=customers["customer08"]["device"],
        ip=customers["customer08"]["ip"],
        scenario="normal_high_value",
        channel="bank_transfer",
        description="Monthly logistics settlement",
    )
    t.occurred_at = (now - timedelta(days=1)).replace(hour=14, minute=5, second=0, microsecond=0)
    triggers.append(t)

    return triggers


def _seed_historical_cases(
    db: Session, customers: dict[str, dict], rng: random.Random, now: datetime, employee: User
) -> None:
    # One resolved adverse case (creates a prior-fraud signal)
    bundle = customers["customer05"]
    txn = Transaction(
        reference=_ref("TXN"),
        account_id=bundle["account"].id,
        direction="debit",
        amount=34800,
        channel="web",
        status="rejected",
        description="External wallet transfer",
        counterparty_name="Recovery Services",
        counterparty_account="HDFC-6666-1010",
        device_id="DEV-PRIOR-55",
        ip_address="203.0.113.19",
        occurred_at=now - timedelta(days=38),
        scenario_tag="historical_adverse",
    )
    db.add(txn)
    db.flush()
    case = FraudCase(
        case_ref=f"CASE-{txn.id:05d}",
        transaction_id=txn.id,
        customer_profile_id=bundle["profile"].id,
        status="resolved",
        priority="high",
        risk_score=88,
        assigned_to=employee.id,
        resolution="rejected",
        resolution_reason="Customer confirmed the transaction was unauthorized; funds returned.",
        customer_facing_reason="Transaction was blocked after confirmation it was not initiated by you.",
        source="customer_report",
        created_at=txn.occurred_at,
        updated_at=txn.occurred_at + timedelta(days=1),
        resolved_at=txn.occurred_at + timedelta(days=1),
    )
    db.add(case)
    db.flush()
    db.add(
        CaseAssignment(
            case_id=case.id,
            employee_id=employee.id,
            assigned_by=employee.id,
            assigned_at=txn.occurred_at,
            active=True,
        )
    )
    db.add(
        InvestigationNote(
            case_id=case.id,
            author_id=employee.id,
            note="Customer contacted the bank. Device was not recognised. Transfer blocked.",
            created_at=txn.occurred_at + timedelta(hours=4),
        )
    )

    # One resolved benign case (customer clarified a legitimate transfer)
    bundle = customers["customer11"]
    txn2 = Transaction(
        reference=_ref("TXN"),
        account_id=bundle["account"].id,
        direction="debit",
        amount=12000,
        channel="mobile",
        status="completed",
        description="Stock purchase settlement",
        counterparty_name="Desai Medical Distributors",
        counterparty_account="HDFC-1212-8800",
        device_id=bundle["device"],
        ip_address=bundle["ip"],
        occurred_at=now - timedelta(days=21),
        scenario_tag="historical_benign",
    )
    db.add(txn2)
    db.flush()
    case2 = FraudCase(
        case_ref=f"CASE-{txn2.id:05d}",
        transaction_id=txn2.id,
        customer_profile_id=bundle["profile"].id,
        status="resolved",
        priority="low",
        risk_score=52,
        assigned_to=employee.id,
        resolution="allowed",
        resolution_reason="Customer verified the transfer and the beneficiary directly.",
        customer_facing_reason="",
        source="ai_pipeline",
        created_at=txn2.occurred_at,
        updated_at=txn2.occurred_at + timedelta(hours=6),
        resolved_at=txn2.occurred_at + timedelta(hours=6),
    )
    db.add(case2)
    db.flush()
    db.add(
        InvestigationNote(
            case_id=case2.id,
            author_id=employee.id,
            note="Outbound call completed. Customer confirmed supplier change; allowed.",
            created_at=txn2.occurred_at + timedelta(hours=5),
        )
    )


def ensure_manager_account(db: Session) -> None:
    """Backfill the manager role/account on databases seeded before this portal existed."""
    role = db.scalar(select(Role).where(Role.name == "manager"))
    user = db.scalar(select(User).where(User.username == MANAGER_USERNAME))
    if role is not None and user is not None:
        return
    if role is None:
        role = Role(
            name="manager",
            description="Fraud escalation manager",
            permissions=["cases.review", "escalations.decide", "ai.investigate"],
        )
        db.add(role)
        db.flush()
    if user is None:
        db.add(
            User(
                username=MANAGER_USERNAME,
                password_hash=_hash_pw(MANAGER_PASSWORD),
                full_name="Kavita Rao",
                email="kavita.rao@warlords.bank",
                role_id=role.id,
            )
        )
    db.commit()


def seed_if_empty(db: Session) -> dict | None:
    existing = db.scalar(select(User).limit(1))
    summary = None
    if existing is None:
        summary = seed_fresh(db)
    ensure_manager_account(db)
    return summary
