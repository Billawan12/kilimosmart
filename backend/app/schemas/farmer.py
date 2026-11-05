import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator, model_validator

from app.schemas.user import Name

PHONE = re.compile(r"^\+211\d{9}$")


def _check_phone(v: str) -> str:
    v = v.strip()
    if not PHONE.match(v):
        raise ValueError("Use +211 followed by 9 digits, with no spaces.")
    return v


class FarmerIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: Name
    phone_number: str
    preferred_language: Literal["en", "ar"] = "en"
    cooperative_id: int | None = None
    contact_channel: Literal["SMS", "CALL"] = "SMS"
    consent: bool = False          # the operator confirms the farmer agreed to receive messages
    weekly_prices: bool = False

    _phone = field_validator("phone_number")(_check_phone)


class FarmerPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: Name | None = None
    phone_number: str | None = None
    preferred_language: Literal["en", "ar"] | None = None
    contact_channel: Literal["SMS", "CALL"] | None = None
    consent: bool | None = None
    weekly_prices: bool | None = None

    @field_validator("phone_number")
    @classmethod
    def _phone(cls, v):
        return None if v is None else _check_phone(v)

    @model_validator(mode="after")
    def _something_to_change(self):
        if not self.model_fields_set:
            raise ValueError("Send at least one field to change.")
        return self


class FarmerOut(BaseModel):
    farmer_id: int
    full_name: str
    phone_number: str
    preferred_language: str
    cooperative_id: int
    cooperative_name: str
    county_name: str
    node_count: int
    sms_opted_out: bool = False
    contact_channel: str = "SMS"
    consent_at: str | None = None
    consent_source: str = "UNRECORDED"
    weekly_prices: bool = False
