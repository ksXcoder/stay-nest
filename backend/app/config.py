"""Application settings, read from environment variables (and an optional .env file)."""
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _resolve_secret_key() -> str:
    key = os.getenv("SECRET_KEY", "").strip()
    if key:
        return key
    key_file = BASE_DIR / ".secret_key"
    if key_file.exists():
        stored = key_file.read_text().strip()
        if stored:
            return stored
    key = secrets.token_urlsafe(48)
    key_file.write_text(key)
    try:
        key_file.chmod(0o600)
    except OSError:
        pass
    return key


def _path_from_env(name: str, default: Path) -> Path:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    path = Path(raw)
    return path if path.is_absolute() else (BASE_DIR / path).resolve()


class Settings:
    def __init__(self) -> None:
        db_url = os.getenv("DATABASE_URL", "").strip()
        self.DATABASE_URL: str = db_url or f"sqlite:///{BASE_DIR / 'staynest.db'}"
        self.SECRET_KEY: str = _resolve_secret_key()
        self.JWT_ALGORITHM: str = "HS256"
        self.ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "480"))
        self.UPLOAD_DIR: Path = _path_from_env("UPLOAD_DIR", BASE_DIR / "uploads")
        origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
        self.CORS_ORIGINS: list[str] = [o.strip() for o in origins.split(",") if o.strip()]
        self.MAX_IMAGE_BYTES: int = 5 * 1024 * 1024
        self.MAX_IMAGES_PER_PROPERTY: int = 10
        self.SEED_PASSWORD: str = os.getenv("SEED_PASSWORD", "Password123")


settings = Settings()
