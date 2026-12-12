from functools import lru_cache
import os
from pathlib import Path
from typing import Any

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_AMBIENT_AWS_AUTH_ENV_VARS = (
    "AWS_WEB_IDENTITY_TOKEN_FILE",
    "AWS_ROLE_ARN",
    "AWS_CONTAINER_CREDENTIALS_RELATIVE_URI",
    "AWS_CONTAINER_CREDENTIALS_FULL_URI",
    "AWS_PROFILE",
)
_DEV_ENVIRONMENTS = frozenset({"dev", "development", "local", "test"})


def _resolve_env_file() -> Path | None:
    """Load local .env only in dev/local/test environments; prod relies solely on machine/IAM injection."""
    env = os.getenv("ENVIRONMENT", "development").strip().lower()
    if env in _DEV_ENVIRONMENTS:
        return Path(__file__).resolve().parent.parent.parent / ".env"
    return None


class StorageSettings(BaseSettings):
    """Configuration for Object Storage (AWS S3 & S3-Compatible providers like MinIO/LocalStack)."""

    model_config = SettingsConfigDict(
        env_file=_resolve_env_file(),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Active storage provider: "s3"
    storage_provider: str = "s3"

    # AWS Credentials & Region
    aws_access_key_id: str = ""
    aws_secret_access_key: str = ""
    aws_region: str = "eu-central-1"

    # Default Target S3 Bucket
    aws_s3_bucket: str = "laptop-recommender-raw-catalog"

    # Custom Endpoint URL (for LocalStack, MinIO, or Cloudflare R2)
    aws_s3_endpoint_url: str | None = None

    # Connection security
    aws_s3_use_ssl: bool = True

    # Path-style addressing (required for MinIO/LocalStack where bucket is in path rather than subdomain)
    aws_s3_force_path_style: bool = False

    @model_validator(mode="before")
    @classmethod
    def empty_str_to_default(cls, data: Any) -> Any:
        """Strip empty or whitespace-only environment strings so defaults apply."""
        if isinstance(data, dict):
            return {k: v for k, v in data.items() if not (isinstance(v, str) and v.strip() == "")}
        return data

    @property
    def is_configured(self) -> bool:
        """Return True if bucket and credentials, local endpoint, or ambient AWS IAM auth are present."""
        has_bucket = bool(self.aws_s3_bucket.strip())
        has_credentials = bool(self.aws_access_key_id.strip() and self.aws_secret_access_key.strip())
        is_local_endpoint = bool(self.aws_s3_endpoint_url and self.aws_s3_endpoint_url.strip())
        has_ambient_aws_auth = any(os.environ.get(var, "").strip() for var in _AMBIENT_AWS_AUTH_ENV_VARS)
        return has_bucket and (has_credentials or is_local_endpoint or has_ambient_aws_auth)


@lru_cache(maxsize=1)
def get_storage_settings() -> StorageSettings:
    """Singleton provider for StorageSettings."""
    return StorageSettings(_env_file=_resolve_env_file())
