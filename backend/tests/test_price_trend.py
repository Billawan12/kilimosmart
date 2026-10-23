"""Price trend: the average asking price per crop per day, market-wide and anonymous."""
import pytest

from tests.conftest import ADMIN, BUYER, JUBA, auth


def add(conn, crop, volume, price, days_ago, status="SOLD"):
    crop_id = conn.execute("SELECT crop_id FROM crops WHERE crop_code = ?", (crop,)).fetchone()[0]
    conn.execute("INSERT INTO market_listings(cooperative_id, crop_id, volume_kg, asking_price_ssp_per_kg, status, created_by_user_id, created_at) "
                 "VALUES (1, ?, ?, ?, ?, 1, datetime('now', ?))", (crop_id, volume, price, status, f"-{days_ago} days"))
    conn.commit()


def trend(client, who=BUYER, query=""):
    return client.get("/api/v1/listings/price-trend" + query, headers=auth(client, who))


def test_points_are_volume_weighted_per_day(client, conn):
    add(conn, "SORGHUM", 1000, 700, 20)
    add(conn, "SORGHUM", 3000, 900, 20)
    add(conn, "SORGHUM", 500, 800, 10)
    sorghum = next(c for c in trend(client).json() if c["crop_code"] == "SORGHUM")
    old = next(p for p in sorghum["points"] if p["listings"] == 2)
    assert old["average_price_ssp_per_kg"] == pytest.approx((1000 * 700 + 3000 * 900) / 4000) and old["volume_kg"] == 4000
    days = [p["day"] for p in sorghum["points"]]
    assert days == sorted(days) and len(days) >= 3  # the two back-dated days and today's seeded listings


def test_old_listings_fall_outside_the_window(client, conn):
    add(conn, "GROUNDNUT", 100, 5000, 200)
    groundnut = next(c for c in trend(client).json() if c["crop_code"] == "GROUNDNUT")
    assert all(p["average_price_ssp_per_kg"] != 5000 for p in groundnut["points"])
    wide = next(c for c in trend(client, query="?days=365").json() if c["crop_code"] == "GROUNDNUT")
    assert any(p["average_price_ssp_per_kg"] == 5000 for p in wide["points"])


def test_sold_and_withdrawn_listings_count_because_they_were_real_asking_prices(client, conn):
    add(conn, "SORGHUM", 100, 123, 5, status="WITHDRAWN")
    sorghum = next(c for c in trend(client).json() if c["crop_code"] == "SORGHUM")
    assert any(p["average_price_ssp_per_kg"] == 123 for p in sorghum["points"])


def test_the_trend_is_anonymous(client, conn):
    add(conn, "SORGHUM", 100, 800, 5)
    text = trend(client).text.lower()
    assert "cooperative" not in text and "farmer" not in text and "phone" not in text and "+211" not in text


def test_crop_filter_and_validation(client):
    assert {c["crop_code"] for c in trend(client, query="?crop_code=SORGHUM").json()} == {"SORGHUM"}
    assert trend(client, query="?days=3").status_code == 422
    assert trend(client, query="?days=999").status_code == 422
    assert trend(client, query="?crop_code=sorghum").status_code == 422


def test_every_signed_in_role_can_read_it_and_strangers_cannot(client):
    for who in (BUYER, JUBA, ADMIN):
        assert trend(client, who).status_code == 200
    assert client.get("/api/v1/listings/price-trend").status_code == 401
