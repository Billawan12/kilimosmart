"""Keep the security audit trail in the database so an administrator can read it in the app.

Existing code already writes events such as "login_failed ip=... email=..." to the
"kilimosmart.security" logger. This handler stores each of those lines in the audit_log table, so no
call site had to change and nothing sensitive is added: the logged text never holds passwords, tokens
or node keys. A failure to write the audit row must never break the request that caused it.
"""
import logging
import sqlite3

from app.config import get_settings

LOGGER = "kilimosmart.security"
_KEEP = 5000  # newest rows kept; older ones are pruned so the table cannot grow without limit


class DbAuditHandler(logging.Handler):
    def emit(self, record: logging.LogRecord) -> None:
        try:
            text = record.getMessage().strip()
            action, _, detail = text.partition(" ")
            conn = sqlite3.connect(get_settings().database_path, timeout=1)
            try:
                conn.execute("INSERT INTO audit_log(level, action, detail) VALUES (?, ?, ?)",
                             ("WARNING" if record.levelno >= logging.WARNING else "INFO", action[:60], detail[:400]))
                conn.execute("DELETE FROM audit_log WHERE audit_id <= (SELECT MAX(audit_id) FROM audit_log) - ?", (_KEEP,))
                conn.commit()
            finally:
                conn.close()
        except Exception:  # noqa: BLE001  auditing must never take the API down
            pass


def install() -> None:
    log = logging.getLogger(LOGGER)
    if not any(isinstance(h, DbAuditHandler) for h in log.handlers):
        log.addHandler(DbAuditHandler())
    if log.level == logging.NOTSET or log.level > logging.INFO:
        log.setLevel(logging.INFO)
