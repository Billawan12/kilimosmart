"""Field-level errors and the single JSON shape every validation failure uses."""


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
    if t == "value_error":
        return str(err.get("msg", "")).removeprefix("Value error, ")
    return str(err.get("msg", "Check this value."))
