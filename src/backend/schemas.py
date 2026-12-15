"""Pydantic v2 request/response contracts and DNA sequence boundary validation."""

import re

from pydantic import BaseModel, ConfigDict, Field

DNA_CLEAN_RE = re.compile(r"^[ATCGN]+$")
FASTA_HEADER_RE = re.compile(r"(^|\n)>[^\n]*")


def normalize_and_validate_dna(raw: str, max_length: int = 200_000) -> str:
    """Strip optional FASTA header lines and whitespace; enforce valid A/T/C/G/N bases."""
    normalized = raw.replace("\r", "")
    normalized = FASTA_HEADER_RE.sub("", normalized)
    normalized = re.sub(r"\s+", "", normalized).upper()
    if not normalized or len(normalized) > max_length or not DNA_CLEAN_RE.match(normalized):
        raise ValueError("DNA sequence must contain only A, T, C, G, N bases.")
    return normalized


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class HealthResponse(BaseModel):
    status: str
    database: str


class LoginRequest(StrictModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class UserResponse(BaseModel):
    id: int
    lab_id: int
    email: str
    full_name: str
    role: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class PaginationMeta(BaseModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int
