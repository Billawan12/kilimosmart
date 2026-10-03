"""Create kilimosmart.db and all 13 tables.   Run from backend/:  python -m scripts.init_db"""
from dotenv import load_dotenv

load_dotenv()

from app.database import connect, init_schema  # noqa: E402


def main() -> None:
    conn = connect()
    init_schema(conn)
    tables = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    ).fetchall()
    print(f"Database ready with {len(tables)} tables:")
    for t in tables:
        print(f"  - {t['name']}")
    conn.close()


if __name__ == "__main__":
    main()
