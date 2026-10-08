"""Field-level errors and the single JSON shape every validation failure uses."""


class ValidationFailed(Exception):
    """Several field errors at once (used by the ingest endpoint, which parses the body itself)."""

    def __init__(self, fields: dict[str, str]):
        super().__init__("Check the details you entered.")
        self.fields = fields


class FieldError(Exception):
    """Raised by routers when a value is well-formed but not acceptable (e.g. an unknown crop)."""

    def __init__(self, field: str, message: str):
        super().__init__(message)
        self.field = field
        self.message = message


def friendly(err: dict) -> str:
    """Turn a Pydantic error into a plain sentence a cooperative operator can act on."""
    t, ctx = err.get("type", ""), err.get("ctx") or {}
    if t == "missing":
        return "This field is required."
    if t == "extra_forbidden":
        return "This field is not allowed."
    if t == "string_too_short":
        return f"Use at least {ctx.get('min_length')} characters."
    if t == "string_too_long":
        return f"Use at most {ctx.get('max_length')} characters."
    if t == "greater_than":
        return f"Must be more than {ctx.get('gt')}."
    if t == "greater_than_equal":
        return f"Must be {ctx.get('ge')} or more."
    if t == "less_than_equal":
        return f"Must be {ctx.get('le')} or less."
    if t in ("int_parsing", "float_parsing", "int_type", "float_type", "int_from_float"):
        return "Enter a number."
    if t == "literal_error":
        return "Choose one of the listed options."
    if t == "string_pattern_mismatch":
        return "Check the format."
    if t == "json_invalid":
        return "The body is not valid JSON."
    if t == "model_type":
        return "Send a JSON object."
    if t in ("datetime_parsing", "datetime_type", "datetime_from_date_parsing"):
        return "Use an ISO 8601 time with a zone, for example 2026-10-01T09:00:00Z."
    if t == "string_type":
        return "This must be text."
    if t == "value_error":
        return str(err.get("msg", "")).removeprefix("Value error, ")
    return str(err.get("msg", "Check this value."))
