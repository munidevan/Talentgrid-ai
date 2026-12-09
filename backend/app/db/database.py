"""MongoDB database connection with persistent local Mongo-compatible fallback."""

from __future__ import annotations

import copy
import json
import re
import threading
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from app.core.config import get_settings

REQUIRED_COLLECTIONS = [
    "users",
    "companies",
    "jobs",
    "resumes",
    "candidates",
    "analyses",
    "rankings",
    "hr_decisions",
    "audit_logs",
    "batches",
    "revoked_tokens",
    "email_otps",
    "interview_invites",
    "oauth_tokens",
    "interview_sessions",
    "interview_reports",
]


def _get_nested(doc: Dict[str, Any], dotted_key: str) -> Any:
    curr: Any = doc
    for part in dotted_key.split("."):
        if isinstance(curr, dict) and part in curr:
            curr = curr[part]
        else:
            return None
    return curr


def _set_nested(doc: Dict[str, Any], dotted_key: str, value: Any) -> None:
    parts = dotted_key.split(".")
    curr = doc
    for part in parts[:-1]:
        if part not in curr or not isinstance(curr[part], dict):
            curr[part] = {}
        curr = curr[part]
    curr[parts[-1]] = value


def _matches_filter(doc: Dict[str, Any], query: Optional[Dict[str, Any]]) -> bool:
    if not query:
        return True
    for key, condition in query.items():
        if key == "$or":
            if not any(_matches_filter(doc, sub_q) for sub_q in condition):
                return False
            continue
        if key == "$and":
            if not all(_matches_filter(doc, sub_q) for sub_q in condition):
                return False
            continue

        val = _get_nested(doc, key)
        if isinstance(condition, dict):
            for op, target in condition.items():
                if op == "$in":
                    if isinstance(val, list):
                        if not any(item in target for item in val):
                            return False
                    elif val not in target:
                        return False
                elif op == "$nin":
                    if val in target:
                        return False
                elif op == "$ne":
                    if val == target:
                        return False
                elif op == "$gte":
                    if val is None or val < target:
                        return False
                elif op == "$gt":
                    if val is None or val <= target:
                        return False
                elif op == "$lte":
                    if val is None or val > target:
                        return False
                elif op == "$lt":
                    if val is None or val >= target:
                        return False
                elif op == "$regex":
                    flags = re.IGNORECASE if condition.get("$options", "") == "i" else 0
                    if val is None or not re.search(target, str(val), flags):
                        return False
                elif op == "$options":
                    continue
        else:
            if isinstance(val, list) and not isinstance(condition, list):
                if condition not in val:
                    return False
            elif val != condition:
                return False
    return True


class LocalCursor:
    def __init__(self, docs: List[Dict[str, Any]]) -> None:
        self._docs = docs

    def sort(self, key_or_list: Any, direction: int = 1) -> "LocalCursor":
        if isinstance(key_or_list, str):
            pairs = [(key_or_list, direction)]
        else:
            pairs = list(key_or_list)

        for key, dir_val in reversed(pairs):
            reverse = dir_val < 0
            self._docs.sort(
                key=lambda d: (
                    _get_nested(d, key) is None,
                    _get_nested(d, key) if _get_nested(d, key) is not None else "",
                ),
                reverse=reverse,
            )
        return self

    def skip(self, n: int) -> "LocalCursor":
        self._docs = self._docs[n:]
        return self

    def limit(self, n: int) -> "LocalCursor":
        if n > 0:
            self._docs = self._docs[:n]
        return self

    def __iter__(self) -> Iterable[Dict[str, Any]]:
        return iter(self._docs)

    def to_list(self) -> List[Dict[str, Any]]:
        return list(self._docs)


class LocalCollection:
    def __init__(self, name: str, db: "LocalJSONDatabase") -> None:
        self.name = name
        self._db = db

    def find_one(self, query: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
        with self._db._lock:
            for doc in self._db._data.get(self.name, []):
                if _matches_filter(doc, query):
                    return copy.deepcopy(doc)
        return None

    def find(self, query: Optional[Dict[str, Any]] = None) -> LocalCursor:
        with self._db._lock:
            matched = [
                copy.deepcopy(doc)
                for doc in self._db._data.get(self.name, [])
                if _matches_filter(doc, query)
            ]
        return LocalCursor(matched)

    def insert_one(self, doc: Dict[str, Any]) -> Dict[str, Any]:
        with self._db._lock:
            col = self._db._data.setdefault(self.name, [])
            stored = copy.deepcopy(doc)
            col.append(stored)
            self._db._save()
        return {"inserted_id": doc.get("id")}

    def update_one(
        self,
        query: Dict[str, Any],
        update: Dict[str, Any],
        upsert: bool = False,
    ) -> int:
        with self._db._lock:
            col = self._db._data.setdefault(self.name, [])
            for idx, doc in enumerate(col):
                if _matches_filter(doc, query):
                    if "$set" in update:
                        for k, v in update["$set"].items():
                            _set_nested(doc, k, copy.deepcopy(v))
                    if "$push" in update:
                        for k, v in update["$push"].items():
                            arr = _get_nested(doc, k)
                            if not isinstance(arr, list):
                                arr = []
                            arr.append(copy.deepcopy(v))
                            _set_nested(doc, k, arr)
                    col[idx] = doc
                    self._db._save()
                    return 1
            if upsert:
                new_doc = copy.deepcopy(query)
                if "$set" in update:
                    for k, v in update["$set"].items():
                        _set_nested(new_doc, k, copy.deepcopy(v))
                col.append(new_doc)
                self._db._save()
                return 1
        return 0

    def delete_one(self, query: Dict[str, Any]) -> int:
        with self._db._lock:
            col = self._db._data.setdefault(self.name, [])
            for idx, doc in enumerate(col):
                if _matches_filter(doc, query):
                    col.pop(idx)
                    self._db._save()
                    return 1
        return 0

    def delete_many(self, query: Dict[str, Any]) -> int:
        with self._db._lock:
            col = self._db._data.setdefault(self.name, [])
            before = len(col)
            self._db._data[self.name] = [d for d in col if not _matches_filter(d, query)]
            deleted = before - len(self._db._data[self.name])
            if deleted:
                self._db._save()
            return deleted

    def count_documents(self, query: Optional[Dict[str, Any]] = None) -> int:
        with self._db._lock:
            if not query:
                return len(self._db._data.get(self.name, []))
            return sum(1 for d in self._db._data.get(self.name, []) if _matches_filter(d, query))


class LocalJSONDatabase:
    def __init__(self, path: str) -> None:
        self._path = Path(path)
        self._path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._data: Dict[str, List[Dict[str, Any]]] = {c: [] for c in REQUIRED_COLLECTIONS}
        self._load()
        self.backend_mode = "local_json"

    def _load(self) -> None:
        if self._path.exists():
            try:
                raw = json.loads(self._path.read_text(encoding="utf-8"))
                for c in REQUIRED_COLLECTIONS:
                    self._data[c] = raw.get(c, [])
            except Exception:
                self._data = {c: [] for c in REQUIRED_COLLECTIONS}
        else:
            self._save()

    def _save(self) -> None:
        tmp = self._path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self._data, indent=2, default=str), encoding="utf-8")
        tmp.replace(self._path)

    def __getitem__(self, name: str) -> LocalCollection:
        return LocalCollection(name, self)

    def list_collection_names(self) -> List[str]:
        return list(self._data.keys())


class MongoCollectionWrapper:
    """Thin wrapper normalizing PyMongo collection calls to match LocalCollection."""

    def __init__(self, col: Any) -> None:
        self._col = col

    def find_one(self, query: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
        doc = self._col.find_one(query or {}, {"_id": 0})
        return doc

    def find(self, query: Optional[Dict[str, Any]] = None) -> Any:
        return self._col.find(query or {}, {"_id": 0})

    def insert_one(self, doc: Dict[str, Any]) -> Any:
        return self._col.insert_one(copy.deepcopy(doc))

    def update_one(self, query: Dict[str, Any], update: Dict[str, Any], upsert: bool = False) -> int:
        res = self._col.update_one(query, update, upsert=upsert)
        return int(res.modified_count or (1 if res.upserted_id else 0))

    def delete_one(self, query: Dict[str, Any]) -> int:
        return int(self._col.delete_one(query).deleted_count)

    def delete_many(self, query: Dict[str, Any]) -> int:
        return int(self._col.delete_many(query).deleted_count)

    def count_documents(self, query: Optional[Dict[str, Any]] = None) -> int:
        return int(self._col.count_documents(query or {}))


class MongoDatabaseWrapper:
    def __init__(self, db: Any) -> None:
        self._db = db
        self.backend_mode = "mongodb"
        self._ensure_indexes()

    def _ensure_indexes(self) -> None:
        try:
            self._db["users"].create_index("email", unique=True)
            self._db["users"].create_index("id", unique=True)
            self._db["jobs"].create_index("id", unique=True)
            self._db["resumes"].create_index("id", unique=True)
            self._db["resumes"].create_index("file_hash")
            self._db["candidates"].create_index("id", unique=True)
            self._db["rankings"].create_index([("job_id", 1), ("match_score", -1)])
        except Exception:
            pass

    def __getitem__(self, name: str) -> MongoCollectionWrapper:
        return MongoCollectionWrapper(self._db[name])

    def list_collection_names(self) -> List[str]:
        return list(self._db.list_collection_names())


_db_instance: Optional[Any] = None
_db_lock = threading.Lock()


def get_database() -> Any:
    global _db_instance
    if _db_instance is not None:
        return _db_instance

    with _db_lock:
        if _db_instance is not None:
            return _db_instance

        settings = get_settings()
        try:
            from pymongo import MongoClient

            client = MongoClient(settings.MONGO_URI, serverSelectionTimeoutMS=1500)
            client.admin.command("ping")
            _db_instance = MongoDatabaseWrapper(client[settings.MONGO_DB_NAME])
            return _db_instance
        except Exception:
            if not settings.ALLOW_LOCAL_DB_FALLBACK:
                raise
            _db_instance = LocalJSONDatabase(settings.LOCAL_DB_PATH)
            return _db_instance


def reset_database_cache() -> None:
    global _db_instance
    with _db_lock:
        _db_instance = None
