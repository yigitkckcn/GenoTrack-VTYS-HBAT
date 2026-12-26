"""Application configuration loaded from environment variables."""

from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = Field(default="")
    jwt_secret_key: str = Field(default="")
    jwt_expire_minutes: int = Field(default=480, ge=5, le=10080)
    db_role_enforcement: Literal["strict", "app_only"] = Field(default="strict")
    static_dir: str = Field(default="src/frontend/dist")
    cors_origins: str = Field(default="http://localhost:5173")
    auto_init_db: bool = Field(default=False)
    seed_demo_password: str | None = Field(default=None)

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
