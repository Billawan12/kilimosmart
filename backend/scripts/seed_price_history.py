"""Add DEMONSTRATION price history so the price-trend charts have something to show.   Run from backend/:  python -m scripts.seed_price_history

These are invented, back-dated listings (marked SOLD or WITHDRAWN) used only to demonstrate the chart.
They are not real market data. It does nothing if listings older than a week already exist, so running it
twice is safe. Delete them with:  DELETE FROM market_listings WHERE created_at < datetime('now', '-7 days');
"""
from dotenv import load_dotenv

load_dotenv()

from app.database import connect, init_schema  # noqa: E402

# (days ago, crop, county, volume kg, asking price SSP per kg, status): a gentle, plausible drift, not real prices
HISTORY = [
    (58, "SORGHUM", "Juba", 3000, 760, "SOLD"), (51, "SORGHUM", "Bor", 4000, 735, "SOLD"), (44, "SORGHUM", "Juba", 2500, 790, "SOLD"),
    (37, "SORGHUM", "Bor", 5000, 770, "SOLD"), (30, "SORGHUM", "Juba", 3500, 800, "SOLD"), (23, "SORGHUM", "Bor", 4500, 790, "WITHDRAWN"),
    (16, "SORGHUM", "Juba", 3000, 830, "SOLD"), (9, "SORGHUM", "Bor", 5200, 800, "SOLD"),
    (55, "GROUNDNUT", "Juba", 900, 1900, "SOLD"), (46, "GROUNDNUT", "Bor", 1200, 1950, "SOLD"), (38, "GROUNDNUT", "Juba", 800, 2000, "SOLD"),
    (29, "GROUNDNUT", "Bor", 1000, 2080, "SOLD"), (20, "GROUNDNUT", "Juba", 1100, 2050, "WITHDRAWN"), (12, "GROUNDNUT", "Bor", 900, 2120, "SOLD"),
]


def main() -> None:
    conn = connect()
    init_schema(conn)
    if conn.execute("SELECT 1 FROM market_listings WHERE created_at < datetime('now', '-7 days') LIMIT 1").fetchone():
        print("Older listings already exist, so nothing was added.")
        return
    admin = conn.execute("SELECT user_id FROM users WHERE role = 'ADMIN' ORDER BY user_id LIMIT 1").fetchone()
    if admin is None:
        raise SystemExit("No administrator found. Run scripts.seed_data first.")
    for days, crop, county, kg, price, status in HISTORY:
        conn.execute(
            "INSERT INTO market_listings(cooperative_id, crop_id, volume_kg, asking_price_ssp_per_kg, status, created_by_user_id, created_at) "
            "SELECT c.cooperative_id, cr.crop_id, ?, ?, ?, ?, datetime('now', ?) FROM cooperatives c "
            "JOIN geographic_regions g ON g.region_id = c.region_id, crops cr WHERE g.county_name = ? AND cr.crop_code = ? LIMIT 1",
            (kg, price, status, admin["user_id"], f"-{days} days", county, crop),
        )
    conn.commit()
    print(f"Added {len(HISTORY)} demonstration listings spread over the last 60 days.")


if __name__ == "__main__":
    main()
