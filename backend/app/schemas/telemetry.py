import re
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

DEVICE_UID = re.compile(r"^[A-Z0-9][A-Z0-9-]{2,49}$")


class ReadingIn(BaseModel):
    """What a field node sends. The same ranges are repeated as CHECK constraints in the database."""

    model_config = ConfigDict(extra="forbid")
    device_uid: str
    soil_moisture_percentage: float = Field(..., ge=0, le=100, allow_inf_nan=False)
    ambient_temperature_c: float = Field(..., ge=-10, le=60, allow_inf_nan=False)
    agronomic_index: float = Field(..., ge=0, le=100, allow_inf_nan=False)  # simulated 0-100 score
    recorded_at: datetime

    @field_validator("device_uid")
    @classmethod
    def _uid(cls, v: str) -> str:
        if not DEVICE_UID.match(v):
            raise ValueError("Use 3 to 50 capital letters, digits or hyphens.")
        return v

    @field_validator("recorded_at")
    @classmethod
    def _zone(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("Include a time zone, for example 2026-10-01T09:00:00Z.")
        return v


class AlertOut(BaseModel):
    rule_id: int
    severity: str
    metric: str
    sms_id: int
    sms_status: str


class IngestOut(BaseModel):
    reading_id: int
    recorded_at: str
    alerts: list[AlertOut]
