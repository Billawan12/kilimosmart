"""Add demonstration records so every page has something to show. Synthetic data only.

Run from backend/ after seed_data (and after any simulator runs):  python -m scripts.demo_fill
Safe to run again: it does nothing if the demo records are already there.
Everything here is made up: names, phone numbers, messages, prices and outcomes.
"""
import os
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv

load_dotenv()

from app.database import connect  # noqa: E402
from app.security.passwords import hash_password  # noqa: E402


def ts(days=0, hours=0):
    return (datetime.now(timezone.utc) + timedelta(days=days, hours=hours)).strftime("%Y-%m-%d %H:%M:%S")


def main() -> None:
    conn = connect()
    cur = conn.cursor()
    if cur.execute("SELECT 1 FROM users WHERE email = 'buyer3@kilimosmart.example'").fetchone():
        print("Demo records already present; nothing to do.")
        return
    seed_password = os.environ.get("SEED_PASSWORD")
    if not seed_password:
        raise SystemExit("Set SEED_PASSWORD in backend/.env first; the demo accounts use it.")
    pw = hash_password(seed_password)
    coop = {r["county_name"]: r["cooperative_id"] for r in cur.execute(
        "SELECT c.cooperative_id, g.county_name FROM cooperatives c JOIN geographic_regions g ON g.region_id = c.region_id")}
    region = {r["county_name"]: r["region_id"] for r in cur.execute("SELECT * FROM geographic_regions")}
    crop = {r["crop_code"]: r["crop_id"] for r in cur.execute("SELECT * FROM crops")}
    uid = {r["email"]: r["user_id"] for r in cur.execute("SELECT user_id, email FROM users")}
    op_j, op_b = uid["operator.juba@kilimosmart.example"], uid["operator.bor@kilimosmart.example"]
    b1, b2 = uid["buyer1@kilimosmart.example"], uid["buyer2@kilimosmart.example"]
    fid = {r["phone_number"]: r["farmer_id"] for r in cur.execute("SELECT farmer_id, phone_number FROM farmers")}
    F = lambda n: fid["+2119000%05d" % n]  # farmer number: 1..10 Juba, 101..110 Bor

    # More people: a second Juba operator, a second administrator and two more buyers.
    for email, name, role, county in [
        ("operator2.juba@kilimosmart.example", "Juba Field Officer", "OPERATOR", "Juba"),
        ("admin2@kilimosmart.example", "Programme Administrator", "ADMIN", None),
        ("buyer3@kilimosmart.example", "Equatoria Grain Traders", "BUYER", None),
        ("buyer4@kilimosmart.example", "Jonglei Food Aid Procurement", "BUYER", None)]:
        cur.execute("INSERT INTO users(email, password_hash, full_name, role, cooperative_id) VALUES (?,?,?,?,?)",
                    (email, pw, name, role, coop[county] if county else None))
    b3 = cur.execute("SELECT user_id FROM users WHERE email='buyer3@kilimosmart.example'").fetchone()[0]
    b4 = cur.execute("SELECT user_id FROM users WHERE email='buyer4@kilimosmart.example'").fetchone()[0]

    # Farmers: a few more details.
    for n in (101, 102):
        cur.execute("UPDATE farmers SET weekly_prices = 1 WHERE farmer_id = ?", (F(n),))
    cur.execute("UPDATE farmers SET preferred_language = 'ar' WHERE farmer_id IN (?, ?)", (F(5), F(105)))
    cur.execute("INSERT OR IGNORE INTO sms_optouts(farmer_id, opted_out_at) VALUES (?, ?)", (F(10), ts(-3)))
    for n, c, d in [(1, "SORGHUM", -40), (2, "GROUNDNUT", -35), (3, "SORGHUM", -38), (5, "SORGHUM", -30),
                    (101, "SORGHUM", -42), (102, "GROUNDNUT", -33), (103, "SORGHUM", -37)]:
        cur.execute("INSERT INTO plantings(farmer_id, crop_id, planted_on) VALUES (?,?,?)", (F(n), crop[c], ts(d)[:10]))

    # Listings, lots and reservations.
    def listing(co, crop_code, kg, price, farmer, op, status="AVAILABLE"):
        cur.execute("INSERT INTO market_listings(cooperative_id, farmer_id, crop_id, volume_kg, asking_price_ssp_per_kg, status, created_by_user_id, created_at) VALUES (?,?,?,?,?,?,?,?)",
                    (coop[co], farmer, crop[crop_code], kg, price, status, op, ts(-5)))
        return cur.lastrowid
    l_js = [r[0] for r in cur.execute("SELECT listing_id FROM market_listings WHERE cooperative_id=? AND crop_id=?", (coop["Juba"], crop["SORGHUM"]))]
    l_jg = [r[0] for r in cur.execute("SELECT listing_id FROM market_listings WHERE cooperative_id=? AND crop_id=?", (coop["Juba"], crop["GROUNDNUT"]))]
    l_bs = [r[0] for r in cur.execute("SELECT listing_id FROM market_listings WHERE cooperative_id=? AND crop_id=? AND status='AVAILABLE'", (coop["Bor"], crop["SORGHUM"]))]
    l_js.append(listing("Juba", "SORGHUM", 1800, 830, F(5), op_j)); l_js.append(listing("Juba", "SORGHUM", 3000, 860, F(7), op_j))
    l_jg.append(listing("Juba", "GROUNDNUT", 700, 2150, F(6), op_j))
    l_bs.append(listing("Bor", "SORGHUM", 2500, 790, F(103), op_b))
    l_bg = [listing("Bor", "GROUNDNUT", 1100, 2080, F(104), op_b), listing("Bor", "GROUNDNUT", 600, 2100, F(105), op_b)]

    def lot(co, crop_code, title, items, op):
        cur.execute("INSERT INTO lots(cooperative_id, crop_id, title, status, created_by_user_id, created_at) VALUES (?,?,?,?,?,?)",
                    (coop[co], crop[crop_code], title, "OPEN", op, ts(-4)))
        lid = cur.lastrowid
        for i in items: cur.execute("INSERT INTO lot_items(lot_id, listing_id) VALUES (?,?)", (lid, i))
        return lid
    lot_js = lot("Juba", "SORGHUM", "Juba sorghum, November harvest", l_js, op_j)
    lot_jg = lot("Juba", "GROUNDNUT", "Juba groundnut, second season", l_jg, op_j)
    lot_bs = lot("Bor", "SORGHUM", "Bor sorghum, bulk lot", l_bs, op_b)
    lot_bg = lot("Bor", "GROUNDNUT", "Bor groundnut, small lot", l_bg, op_b)
    def reserve(lot_id, buyer, kg, status, op=None):
        cur.execute("INSERT INTO reservations(lot_id, buyer_user_id, volume_kg, status, expires_at, decided_by_user_id, decided_at, created_at) VALUES (?,?,?,?,?,?,?,?)",
                    (lot_id, buyer, kg, status, ts(hours=40) if status == "PENDING" else ts(-1), op, ts(-1) if op else None, ts(-2)))
    reserve(lot_js, b1, 1500, "PENDING"); reserve(lot_bs, b2, 2000, "CONFIRMED", op_b)
    reserve(lot_jg, b3, 500, "PENDING"); reserve(lot_bg, b4, 400, "DECLINED", op_b)

    # Buyer inquiries, wanted board and watches.
    for lid, buyer, kg, msg, st in [
        (l_js[0], b1, 800, "Is the sorghum dry and cleaned? Can you deliver to Juba market?", "NEW"),
        (l_jg[0], b3, 300, "Please confirm shelling and moisture level for the groundnuts.", "NEW"),
        (l_bs[0], b2, 1200, "We would take part of this volume at your asking price.", "HANDLED"),
        (l_bg[0], b4, 500, "Interested for a school feeding programme. Can you invoice an NGO?", "NEW")]:
        cur.execute("INSERT INTO buyer_inquiries(listing_id, buyer_user_id, volume_kg, message, status, created_at) VALUES (?,?,?,?,?,?)", (lid, buyer, kg, msg, st, ts(-2)))
    for buyer, c, r, kg, price, days, note in [
        (b2, "SORGHUM", "Juba", 3000, 900, 14, "Needed for milling. Clean grain, bagged."),
        (b3, "GROUNDNUT", "Bor", 800, 2200, 21, "Shelled groundnuts, one delivery."),
        (b4, "SORGHUM", "Bor", 5000, 820, 30, "Food assistance order, can pay on delivery.")]:
        cur.execute("INSERT INTO buyer_requests(buyer_user_id, crop_id, region_id, volume_kg, max_price_ssp_per_kg, needed_by, note, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
                    (buyer, crop[c], region[r], kg, price, ts(days)[:10], note, "OPEN", ts(-3)))
    cur.execute("INSERT INTO buyer_watches(buyer_user_id, crop_id, region_id, min_volume_kg, created_at) VALUES (?,?,?,?,?)", (b1, crop["SORGHUM"], region["Juba"], 1000, ts(-6)))

    # Questions from farmers, answered and open.
    for co, f, q, a, st, rs, d in [
        ("Juba", F(4), "When should I plant groundnut after the rain starts?", "Plant when the soil is moist 10 cm down. Ask the field officer for your area.", "ANSWERED", "SENT", -3),
        ("Juba", F(6), "My sorghum leaves are turning yellow. What should I do?", None, "OPEN", None, -1),
        ("Juba", F(8), "Where can I sell 20 bags of sorghum?", None, "OPEN", None, -1),
        ("Bor", F(103), "How much water does groundnut need in the dry month?", "Water early morning or late afternoon, and mulch the soil. The cooperative will visit.", "ANSWERED", "SENT", -4),
        ("Bor", F(106), "Is there a price list for this week?", None, "OPEN", None, 0),
        ("Juba", F(5), "متى أحصد الذرة؟", None, "OPEN", None, 0)]:
        cur.execute("INSERT INTO farmer_questions(cooperative_id, farmer_id, question, answer, status, reply_status, created_at, answered_at) VALUES (?,?,?,?,?,?,?,?)",
                    (coop[co], f, q, a, st, rs, ts(d), ts(d + 1) if a else None))

    # Field reports, replies to alerts, season tasks, calls.
    for co, f, state, m, src, uid_, note, d in [
        ("Juba", F(1), "DRY", 17.0, "SMS", None, "", -1), ("Juba", F(3), "OK", 31.0, "OPERATOR", op_j, "Visited the plot, soil moist.", -2),
        ("Juba", F(2), "WET", 52.0, "SMS", None, "", -2), ("Bor", F(101), "DRY", 14.5, "SMS", None, "", 0),
        ("Bor", F(102), "OK", 33.0, "OPERATOR", op_b, "Field visit with handheld meter.", -1)]:
        cur.execute("INSERT INTO field_reports(cooperative_id, farmer_id, soil_state, moisture_percentage, source, reported_by_user_id, note, recorded_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
                    (coop[co], f, state, m, src, uid_, note, ts(d), ts(d)))
    ev = {r["event_id"]: r["farmer_id"] for r in cur.execute("SELECT event_id, farmer_id FROM alert_events")}
    for e, outcome in [(1, "ACTED"), (2, "COULD_NOT"), (4, "ACTED")]:
        if e in ev: cur.execute("INSERT OR IGNORE INTO alert_acknowledgements(event_id, farmer_id, acknowledged_at, outcome) VALUES (?,?,?,?)", (e, ev[e], ts(hours=-3), outcome))
    for co, c, title, msg, due, st in [
        ("Juba", "SORGHUM", "Weeding reminder", "KILIMOSMART: Time to weed your sorghum. Ask your cooperative for help if needed.", ts(5)[:10], "SCHEDULED"),
        ("Juba", "GROUNDNUT", "Harvest check", "KILIMOSMART: Check your groundnut pods. If most are mature, plan your harvest.", ts(-6)[:10], "SENT"),
        ("Bor", "SORGHUM", "Bird scaring", "KILIMOSMART: Birds attack ripening sorghum. Scare them early in the morning.", ts(9)[:10], "SCHEDULED")]:
        cur.execute("INSERT INTO season_tasks(cooperative_id, crop_id, title, message, due_date, status, sent_at, created_at) VALUES (?,?,?,?,?,?,?,?)",
                    (coop[co], crop[c], title, msg, due, st, ts(-6) if st == "SENT" else None, ts(-8)))
    cur.execute("INSERT INTO call_tasks(cooperative_id, farmer_id, event_id, script, status, created_at, done_at, done_by_user_id) VALUES (?,?,?,?,?,?,?,?)",
                (coop["Juba"], F(4), 1, "Soil moisture is low in your field. Water if you can and call us if you need help.", "DONE", ts(-2), ts(-1), op_j))
    conn.commit()
    print("Demo records added.")


if __name__ == "__main__":
    main()
