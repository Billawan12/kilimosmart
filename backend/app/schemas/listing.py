from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.node import CROP_CODE
from pydantic import field_validator

Status = Literal["AVAILABLE", "RESERVED", "SOLD", "WITHDRAWN"]
MAX_KG = 1_000_000
MAX_PRICE = 10_000_000


class ListingIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    crop_code: str
    volume_kg: float = Field(..., gt=0, le=MAX_KG)
    asking_price_ssp_per_kg: float = Field(..., ge=0, le=MAX_PRICE)
    farmer_id: int | None = Field(None, gt=0)
    cooperative_id: int | None = Field(None, gt=0)

    @field_validator("crop_code")
    @classmethod
    def _crop(cls, v: str) -> str:
        if not CROP_CODE.match(v):
            raise ValueError("Choose a crop from the list.")
        return v


class ListingPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    volume_kg: float | None = Field(None, gt=0, le=MAX_KG)
    asking_price_ssp_per_kg: float | None = Field(None, ge=0, le=MAX_PRICE)
    status: Status | None = None

    @model_validator(mode="after")
    def _something_to_change(self):
        if not self.model_fields_set:
            raise ValueError("Send at least one field to change.")
        return self
