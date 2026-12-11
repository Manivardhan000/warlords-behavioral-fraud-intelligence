import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.db import Base, SessionLocal, engine
from app.routers import admin, ai, auth, customer, employee, monitoring, risk
from app.services.seed import seed_if_empty

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("warlords")

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def _seed_demo_data() -> None:
    db = SessionLocal()
    try:
        summary = seed_if_empty(db)
        if summary:
            logger.info("Seeded synthetic demo data: %s", summary["assessed"])
    except Exception:  # noqa: BLE001
        db.rollback()
        logger.exception("Demo seeding failed")
    finally:
        db.close()


def _bootstrap_demo_data() -> None:
    # Render free tier kills deploys that do not bind within its port-scan window.
    # Schema creation + seeding run here so uvicorn can listen immediately.
    try:
        Base.metadata.create_all(bind=engine)
    except Exception:  # noqa: BLE001
        logger.exception("Schema creation failed")
        return
    _seed_demo_data()


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.seed_on_startup and settings.seed_background:
        threading.Thread(target=_bootstrap_demo_data, name="demo-seed", daemon=True).start()
    else:
        Base.metadata.create_all(bind=engine)
        if settings.seed_on_startup:
            _seed_demo_data()
    yield


app = FastAPI(
    title="Warlords Behavioral Fraud Intelligence",
    version="4.0.0",
    description=(
        "Synthetic-data banking fraud intelligence POC: explainable risk scoring, five cooperating agents, "
        "ML anomaly detection and network intelligence."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def origin_guard(request: Request, call_next):
    if request.method in UNSAFE_METHODS:
        origin = request.headers.get("origin")
        if origin and origin not in settings.origins:
            return JSONResponse(status_code=403, content={"detail": "Origin not allowed"})
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(employee.router)
app.include_router(customer.router)
app.include_router(risk.router)
app.include_router(ai.router)
app.include_router(monitoring.router)


@app.api_route("/", methods=["GET", "HEAD"])
def root():
    return {
        "name": "WARLORDS — Behavioral Fraud Intelligence",
        "version": "4.0.0",
        "program": "Virtusa Jatayu Season 6",
        "data": "synthetic",
        "docs": "/docs",
        "health": "/api/health",
    }
