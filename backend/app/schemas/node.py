import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

DEVICE_UID = re.compile(r"^[A-Z0-9][A-Z0-9-]{2,49}$")
CROP_CODE = re.compile(r"^[A-Z_]{3,30}$")


class NodeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    device_uid: str
    farmer_id: int = Field(..., gt=0)
    crop_code: str
    site_name: str = Field("", max_length=80)

    @field_validator("device_uid")
    @classmethod
    def _uid(cls, v: str) -> str:
        v = v.strip()
        if not DEVICE_UID.match(v):
            raise ValueError("Use 3 to 50 capital letters, digits or hyphens, for example NODE-JUBA-SORG-002.")
        return v

    @field_validator("crop_code")
    @classmethod
    def _crop(cls, v: str) -> str:
        if not CROP_CODE.match(v):
            raise ValueError("Choose a crop from the list.")
        return v


class NodePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["ACTIVE", "INACTIVE"] | None = None
    site_name: str | None = Field(None, max_length=80)

    @model_validator(mode="after")
    def _something_to_change(self):
        if not self.model_fields_set:
            raise ValueError("Send at least one field to change.")
        return self


class NodeOut(BaseModel):
    node_id: int
    device_uid: str
    farmer_id: int
    farmer_name: str
    cooperative_id: int
    county_name: str
    crop_code: str
    crop_name: str
    status: str
    site_name: str = ""
    covered_farmers: int = 0
    last_reading_at: str | None = None
    last_soil_moisture_percentage: float | None = None
    last_ambient_temperature_c: float | None = None
    last_agronomic_index: float | None = None


class NodeCreatedOut(NodeOut):
    node_key: str  # shown once; only its hash is stored


class NodeKeyOut(BaseModel):
    node_id: int
    device_uid: str
    node_key: str


class ReadingOut(BaseModel):
    reading_id: int
    soil_moisture_percentage: float
    ambient_temperature_c: float
    agronomic_index: float
    recorded_at: str
