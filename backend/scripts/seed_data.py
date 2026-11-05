"""Load starting data. Safe to run more than once.   Run from backend/:  python -m scripts.seed_data

All people, phone numbers and cooperatives below are SYNTHETIC. Telemetry is SIMULATED.
Passwords come from SEED_PASSWORD (development only). The node keys listed here are
development-only values; real keys come from generate_node_key().
"""
import os
import sqlite3

from dotenv import load_dotenv

load_dotenv()

from app.database import connect, init_schema  # noqa: E402
from app.security.node_keys import hash_node_key  # noqa: E402
from app.security.passwords import hash_password  # noqa: E402

REGIONS = [("Central Equatoria", "Juba"), ("Jonglei", "Bor")]
COOPERATIVES = [("Juba Farmers Cooperative", "Juba"), ("Bor Farmers Cooperative", "Bor")]
CROPS = [("SORGHUM", "Sorghum"), ("GROUNDNUT", "Groundnut")]

# Starting wording only: review with an agronomist before any real use.
TEMPLATES = [
    ("moisture_low_en", "en",
     "KILIMOSMART: Soil moisture low ({value}%). Irrigate or mulch if water is available. Reply not required."),
    ("heat_stress_en", "en",
     "KILIMOSMART: High temperature ({value}C). Water early or late in the day and shade seedlings if you can. Reply not required."),
    ("nutrient_low_en", "en",
     "KILIMOSMART: Nutrient index low ({value}). Ask your cooperative about compost or manure. Reply not required."),
    ("moisture_low_ar", "ar",
     "كيلموسمارت: رطوبة التربة منخفضة ({value}%). اروِ الحقل أو غطِّ التربة إن توفر الماء. لا حاجة للرد."),
    ("heat_stress_ar", "ar",
     "كيلموسمارت: الحرارة مرتفعة ({value} مئوية). اسقِ في الصباح الباكر أو المساء وظلّل الشتلات إن أمكن. لا حاجة للرد."),
    ("nutrient_low_ar", "ar",
     "كيلموسمارت: مؤشر المغذيات منخفض ({value}). اسأل تعاونيتك عن السماد العضوي. لا حاجة للرد."),
]

# (crop_code, metric, operator, threshold, severity, template_key)
RULES = [
    ("SORGHUM", "SOIL_MOISTURE", "LT", 20, "CRITICAL", "moisture_low_en"),
    ("SORGHUM", "TEMPERATURE", "GT", 38, "WARNING", "heat_stress_en"),
    ("SORGHUM", "AGRONOMIC_INDEX", "LT", 30, "WARNING", "nutrient_low_en"),
    ("GROUNDNUT", "SOIL_MOISTURE", "LT", 25, "CRITICAL", "moisture_low_en"),
    ("GROUNDNUT", "TEMPERATURE", "GT", 36, "WARNING", "heat_stress_en"),
    ("GROUNDNUT", "AGRONOMIC_INDEX", "LT", 35, "WARNING", "nutrient_low_en"),
]

# (email, full_name, role, cooperative county or None)
USERS = [
    ("admin@kilimosmart.example", "System Administrator", "ADMIN", None),
    ("operator.juba@kilimosmart.example", "Juba Operator", "OPERATOR", "Juba"),
    ("operator.bor@kilimosmart.example", "Bor Operator", "OPERATOR", "Bor"),
    ("buyer1@kilimosmart.example", "Wholesale Buyer One", "BUYER", None),
    ("buyer2@kilimosmart.example", "Wholesale Buyer Two", "BUYER", None),
]

FIRST = ["Achol", "Deng", "Nyibol", "Garang", "Ayen", "Majok", "Nyandeng", "Kuol", "Adut", "Mading"]
LAST = ["Akol", "Bol", "Chol", "Dau", "Lual", "Mabior", "Riak", "Thon", "Wol", "Yak"]

# (device_uid, farmer number within county, county, crop_code, development key)
NODES = [
    ("NODE-JUBA-SORG-001", 1, "Juba", "SORGHUM", "dev-key-juba-sorg-001"),
    ("NODE-JUBA-GNUT-001", 2, "Juba", "GROUNDNUT", "dev-key-juba-gnut-001"),
    ("NODE-BOR-SORG-001", 1, "Bor", "SORGHUM", "dev-key-bor-sorg-001"),
    ("NODE-BOR-GNUT-001", 2, "Bor", "GROUNDNUT", "dev-key-bor-gnut-001"),
]


# (county, crop_code, volume_kg, asking price SSP per kg, status): demonstration listings
LISTINGS = [
    ("Juba", "SORGHUM", 4200, 850, "AVAILABLE"),
    ("Juba", "GROUNDNUT", 1300, 2100, "AVAILABLE"),
    ("Bor", "SORGHUM", 5600, 780, "AVAILABLE"),
    ("Bor", "GROUNDNUT", 900, 2050, "RESERVED"),
    ("Bor", "SORGHUM", 2000, 800, "SOLD"),
]


def farmer_rows(county: str) -> list[tuple[str, str]]:
    """Ten synthetic farmers per county with unique, clearly fake phone numbers."""
    base = 1 if county == "Juba" else 101
    rows = []
    for i in range(10):
        name = f"{FIRST[i]} {LAST[(i + (0 if county == 'Juba' else 5)) % 10]}"
        phone = f"+2119000{base + i:05d}"
        rows.append((name, phone))
    return rows


def seed(conn: sqlite3.Connection) -> dict[str, int]:
    password = os.environ.get("SEED_PASSWORD", "ChangeMe-Dev-2026!")
    cur = conn.cursor()

    # An earlier load added "(demo)" to some names and a placeholder second-language text. Tidy both, safe to repeat.
    cur.execute("UPDATE cooperatives SET name = TRIM(REPLACE(name, '(demo)', ''))")
    cur.execute("UPDATE users SET full_name = TRIM(REPLACE(full_name, '(demo)', ''))")
    cur.execute("DELETE FROM alert_templates WHERE locale = 'jba' AND template_id NOT IN (SELECT template_id FROM alert_rules)")

    for state, county in REGIONS:
        cur.execute("INSERT OR IGNORE INTO geographic_regions(state_name, county_name) VALUES (?, ?)", (state, county))
    region_id = {r["county_name"]: r["region_id"] for r in cur.execute("SELECT * FROM geographic_regions")}

    for name, county in COOPERATIVES:
        cur.execute("INSERT OR IGNORE INTO cooperatives(name, region_id) VALUES (?, ?)", (name, region_id[county]))
    coop_id = {
        r["county_name"]: r["cooperative_id"]
        for r in cur.execute(
            "SELECT c.cooperative_id, g.county_name FROM cooperatives c "
            "JOIN geographic_regions g ON g.region_id = c.region_id"
        )
    }

    for code, name in CROPS:
        cur.execute("INSERT OR IGNORE INTO crops(crop_code, crop_name) VALUES (?, ?)", (code, name))
    crop_id = {r["crop_code"]: r["crop_id"] for r in cur.execute("SELECT * FROM crops")}

    for email, full_name, role, county in USERS:
        if cur.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
            continue  # keep existing hash; hashing again would also be slow
        cur.execute(
            "INSERT INTO users(email, password_hash, full_name, role, cooperative_id) VALUES (?, ?, ?, ?, ?)",
            (email, hash_password(password), full_name, role, coop_id.get(county) if county else None),
        )
    operator_id = {
        r["county_name"]: r["user_id"]
        for r in cur.execute(
            "SELECT u.user_id, g.county_name FROM users u "
            "JOIN cooperatives c ON c.cooperative_id = u.cooperative_id "
            "JOIN geographic_regions g ON g.region_id = c.region_id WHERE u.role = 'OPERATOR'"
        )
    }

    for county in ("Juba", "Bor"):
        for name, phone in farmer_rows(county):
            cur.execute(
                "INSERT OR IGNORE INTO farmers(cooperative_id, full_name, phone_number, created_by_user_id) "
                "VALUES (?, ?, ?, ?)",
                (coop_id[county], name, phone, operator_id[county]),
            )

    for key, locale, body in TEMPLATES:
        cur.execute(
            "INSERT OR IGNORE INTO alert_templates(template_key, locale, body) VALUES (?, ?, ?)", (key, locale, body)
        )
    template_id = {r["template_key"]: r["template_id"] for r in cur.execute("SELECT * FROM alert_templates")}

    for crop, metric, op, threshold, severity, tkey in RULES:
        cur.execute(
            "INSERT OR IGNORE INTO alert_rules(crop_id, metric, operator, threshold, severity, template_id) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (crop_id[crop], metric, op, threshold, severity, template_id[tkey]),
        )

    for uid, n, county, crop, key in NODES:
        phone = farmer_rows(county)[n - 1][1]
        farmer = cur.execute("SELECT farmer_id FROM farmers WHERE phone_number = ?", (phone,)).fetchone()
        cur.execute(
            "INSERT OR IGNORE INTO sensor_nodes(device_uid, node_key_hash, farmer_id, crop_id) VALUES (?, ?, ?, ?)",
            (uid, hash_node_key(key), farmer["farmer_id"], crop_id[crop]),
        )

    if cur.execute("SELECT COUNT(*) FROM market_listings").fetchone()[0] == 0:
        for county, crop, kg, price, status in LISTINGS:
            cur.execute(
                "INSERT INTO market_listings(cooperative_id, crop_id, volume_kg, asking_price_ssp_per_kg, status, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?)",
                (coop_id[county], crop_id[crop], kg, price, status, operator_id[county]),
            )

    # The synthetic farmers are treated as having agreed, so the consent column is not full of warnings in a demonstration.
    cur.execute("UPDATE farmers SET consent_at = datetime('now'), consent_source = 'OPERATOR' WHERE consent_source = 'UNRECORDED'")
    conn.commit()
    tables = [
        "geographic_regions", "cooperatives", "crops", "users", "farmers",
        "sensor_nodes", "alert_templates", "alert_rules", "market_listings",
    ]
    return {t: cur.execute(f"SELECT COUNT(*) AS n FROM {t}").fetchone()["n"] for t in tables}


def seed_demo_extras(conn: sqlite3.Connection) -> None:
    """Optional extras for walking someone through the system. Not part of seed(), so the tests do not depend on them.

    The first Juba sorghum node also covers two more farmers, one Juba farmer is set to be phoned instead of texted,
    and three farmers get the weekly price text. All synthetic. Safe to run again.
    """
    cur = conn.cursor()
    juba = [p for _, p in farmer_rows("Juba")]
    ids = {p: cur.execute("SELECT farmer_id FROM farmers WHERE phone_number = ?", (p,)).fetchone() for p in juba}
    node = cur.execute("SELECT node_id FROM sensor_nodes WHERE device_uid = ?", (NODES[0][0],)).fetchone()
    if node and ids.get(juba[2]) and ids.get(juba[3]):
        for p in (juba[2], juba[3]):
            cur.execute("INSERT OR IGNORE INTO node_farmers(node_id, farmer_id) VALUES (?, ?)", (node["node_id"], ids[p]["farmer_id"]))
        cur.execute("UPDATE farmers SET contact_channel = 'CALL' WHERE farmer_id = ?", (ids[juba[3]]["farmer_id"],))
    for p in juba[:3]:
        if ids.get(p):
            cur.execute("UPDATE farmers SET weekly_prices = 1 WHERE farmer_id = ?", (ids[p]["farmer_id"],))
    conn.commit()


def main() -> None:
    conn = connect()
    init_schema(conn)
    counts = seed(conn)
    seed_demo_extras(conn)
    print("Seed complete (safe to run again):")
    for table, n in counts.items():
        print(f"  {table}: {n}")
    conn.close()


if __name__ == "__main__":
    main()
