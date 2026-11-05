from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, model_validator

from app.schemas.node import CROP_CODE
from pydantic import field_validator

Metric = Literal["SOIL_MOISTURE", "TEMPERATURE", "AGRONOMIC_INDEX"]
Operator = Literal["LT", "LTE", "GT", "GTE"]
Severity = Literal["INFO", "WARNING", "CRITICAL"]
METRIC_RANGE = {"SOIL_MOISTURE": (0.0, 100.0), "TEMPERATURE": (-10.0, 60.0), "AGRONOMIC_INDEX": (0.0, 100.0)}
METRIC_LABEL = {"SOIL_MOISTURE": "soil moisture (0 to 100)", "TEMPERATURE": "temperature (-10 to 60)", "AGRONOMIC_INDEX": "the agronomic index (0 to 100)"}


def threshold_problem(metric: str, threshold: float) -> str | None:
    lo, hi = METRIC_RANGE[metric]
    if not lo <= threshold <= hi:
        return f"For {METRIC_LABEL[metric]}, use a value from {lo:g} to {hi:g}."
    return None


class RuleIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    crop_code: str
    metric: Metric
    operator: Operator
    threshold: float = Field(..., allow_inf_nan=False)
    severity: Severity
    template_key: str = Field(..., min_length=3, max_length=60)
    is_active: bool = True

    @field_validator("crop_code")
    @classmethod
    def _crop(cls, v: str) -> str:
        if not CROP_CODE.match(v):
            raise ValueError("Choose a crop from the list.")
        return v

    @field_validator("threshold")
    @classmethod
    def _range(cls, v: float, info: ValidationInfo) -> float:
        metric = info.data.get("metric")
        problem = threshold_problem(metric, v) if metric else None
        if problem:
            raise ValueError(problem)
        return v


class RulePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    operator: Operator | None = None
    threshold: float | None = Field(None, allow_inf_nan=False)
    template_key: str | None = Field(None, min_length=3, max_length=60)
    is_active: bool | None = None

    @model_validator(mode="after")
    def _something_to_change(self):
        if not self.model_fields_set:
            raise ValueError("Send at least one field to change.")
        return self


class RuleOut(BaseModel):
    rule_id: int
    crop_code: str
    crop_name: str
    metric: str
    operator: str
    threshold: float
    severity: str
    template_key: str
    template_body: str
    is_active: bool
    source_note: str = ""
    reviewed_by: str = ""
    reviewed_at: str | None = None
    template_review_status: str = "NEEDS_REVIEW"


class TemplateOut(BaseModel):
    template_id: int
    template_key: str
    locale: str
    body: str
    review_status: str = "NEEDS_REVIEW"
    reviewed_by: str = ""
    reviewed_at: str | None = None


class ReviewIn(BaseModel):
    """A person records that they checked a rule's threshold, and where it comes from."""
    model_config = ConfigDict(extra="forbid")
    reviewed_by: str = Field(..., min_length=2, max_length=100)
    source_note: str = Field("", max_length=300)

    @field_validator("reviewed_by", "source_note")
    @classmethod
    def _trim(cls, v: str) -> str:
        return v.strip()


class TemplateReviewIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    approved: bool
    reviewed_by: str = Field(..., min_length=2, max_length=100)

    @field_validator("reviewed_by")
    @classmethod
    def _trim(cls, v: str) -> str:
        return v.strip()
