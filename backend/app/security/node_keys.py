"""Per-node ingest keys.

Node keys are long random strings, so a fast SHA-256 hash is appropriate (bcrypt is for
human-chosen passwords). The raw key is shown once when a node is registered and only the
hash is stored in sensor_nodes.node_key_hash.
"""
import hashlib
import hmac
import secrets


def generate_node_key() -> str:
    return "nk_" + secrets.token_urlsafe(32)


def hash_node_key(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def verify_node_key(key: str, stored_hash: str) -> bool:
    return hmac.compare_digest(hash_node_key(key), stored_hash)
