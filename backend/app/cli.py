import json

from app.db import Base, SessionLocal, engine
from app.services.seed import reset_and_seed


def main() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        summary = reset_and_seed(db)
        print(json.dumps(summary, indent=2, default=str))
    finally:
        db.close()


if __name__ == "__main__":
    main()
