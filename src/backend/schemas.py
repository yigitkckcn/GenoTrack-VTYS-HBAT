"""Pydantic v2 request/response contracts and DNA sequence boundary validation."""

import math
import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

DNA_CLEAN_RE = re.compile(r"^[ATCGN]+$")
FASTA_HEADER_RE = re.compile(r"(^|\n)>[^\n]*")
CHROMOSOME_RE = re.compile(r"^(?:chr)?(?:[1-9]|1[0-9]|2[0-2]|X|Y|MT)$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

SampleType = Literal["BLOOD", "SALIVA", "TISSUE", "SWAB", "DNA_EXTRACT"]
BiologicalSex = Literal["FEMALE", "MALE", "OTHER", "UNKNOWN"]
QcStatus = Literal["PENDING", "PASSED", "FAILED"]
FinalQcStatus = Literal["PASSED", "FAILED"]
ClinicalSignificance = Literal[
    "BENIGN",
    "LIKELY_BENIGN",
    "UNCERTAIN",
    "LIKELY_PATHOGENIC",
    "PATHOGENIC",
]
JobType = Literal["QC_AND_GC", "VARIANT_CALL", "MOTIF_SCAN"]


def normalize_and_validate_dna(raw: str, max_length: int = 200_000) -> str:
    """Strip optional FASTA header lines and whitespace; enforce valid A/T/C/G/N bases."""
    normalized = raw.replace("\r", "")
    normalized = FASTA_HEADER_RE.sub("", normalized)
    normalized = re.sub(r"\s+", "", normalized).upper()
    if not normalized or len(normalized) > max_length or not DNA_CLEAN_RE.match(normalized):
        raise ValueError("DNA sequence must contain only A, T, C, G, N bases.")
    return normalized


def validate_motif(raw: str) -> str:
    motif = re.sub(r"\s+", "", raw).upper()
    if not motif or len(motif) > 100 or not DNA_CLEAN_RE.match(motif):
        raise ValueError("DNA motif must contain 1 to 100 A, T, C, G, N bases.")
    return motif


def validate_allele(raw: str) -> str:
    allele = raw.strip().upper()
    if not allele or len(allele) > 100 or not DNA_CLEAN_RE.match(allele):
        raise ValueError("Allele must contain 1 to 100 A, T, C, G, N bases.")
    return allele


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


class PaginatedResponse[T](BaseModel):
    data: list[T]
    pagination: PaginationMeta


def build_pagination(page: int, page_size: int, total_items: int) -> PaginationMeta:
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    return PaginationMeta(
        page=page,
        page_size=page_size,
        total_items=total_items,
        total_pages=total_pages,
    )


# --- Labs ---


class LabCreate(StrictModel):
    code: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=200)
    institution: str = Field(min_length=2, max_length=200)
    city: str = Field(min_length=2, max_length=100)

    @field_validator("code", "name", "institution", "city")
    @classmethod
    def strip_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class LabUpdate(StrictModel):
    code: str | None = Field(default=None, min_length=2, max_length=64)
    name: str | None = Field(default=None, min_length=2, max_length=200)
    institution: str | None = Field(default=None, min_length=2, max_length=200)
    city: str | None = Field(default=None, min_length=2, max_length=100)
    is_active: bool | None = None

    @field_validator("code", "name", "institution", "city")
    @classmethod
    def strip_optional_non_blank(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class LabResponse(BaseModel):
    id: int
    code: str
    name: str
    institution: str
    city: str
    is_active: bool
    created_at: datetime


# --- Donors ---


class DonorCreate(StrictModel):
    external_code: str = Field(min_length=2, max_length=64)
    full_name: str = Field(min_length=1, max_length=200)
    email: str | None = Field(default=None, max_length=254)
    birth_year: int | None = Field(default=None, ge=1900, le=2100)
    biological_sex: BiologicalSex = "UNKNOWN"
    consent_status: bool = True

    @field_validator("external_code", "full_name")
    @classmethod
    def strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if not EMAIL_RE.match(cleaned):
            raise ValueError("Invalid email format.")
        return cleaned


class DonorUpdate(StrictModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    email: str | None = Field(default=None, max_length=254)
    birth_year: int | None = Field(default=None, ge=1900, le=2100)
    biological_sex: BiologicalSex | None = None
    consent_status: bool | None = None

    @field_validator("full_name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if not EMAIL_RE.match(cleaned):
            raise ValueError("Invalid email format.")
        return cleaned


class DonorResponse(BaseModel):
    id: int
    external_code: str
    full_name: str
    email: str | None
    birth_year: int | None
    biological_sex: str
    consent_status: bool
    created_at: datetime
    is_masked: bool


# --- Samples & Sequences ---


class SampleCreate(StrictModel):
    accession_code: str = Field(min_length=2, max_length=80)
    lab_id: int = Field(gt=0)
    donor_id: int = Field(gt=0)
    sample_type: SampleType = "BLOOD"
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("accession_code")
    @classmethod
    def strip_accession(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("accession_code cannot be blank.")
        return cleaned


class SampleResponse(BaseModel):
    id: int
    accession_code: str
    lab_id: int
    donor_id: int
    collected_by_user_id: int
    sample_type: str
    collected_at: datetime
    notes: str | None
    created_at: datetime


class SampleSummaryResponse(BaseModel):
    sample_id: int
    accession_code: str
    sample_type: str
    collected_at: datetime
    lab_id: int
    lab_code: str
    lab_name: str
    donor_id: int
    masked_donor_name: str
    sequence_id: int | None
    fasta_header: str | None
    sequence_length: int | None
    gc_content: float | None
    qc_status: str | None
    reviewed_at: datetime | None
    variant_count: int


class RegisterSampleWithSequenceRequest(StrictModel):
    accession_code: str = Field(min_length=2, max_length=80)
    lab_id: int = Field(gt=0)
    donor_id: int = Field(gt=0)
    raw_sequence: str = Field(min_length=1, max_length=220_000)
    sample_type: SampleType = "BLOOD"
    fasta_header: str | None = Field(default=None, max_length=300)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("accession_code")
    @classmethod
    def strip_accession(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("accession_code cannot be blank.")
        return cleaned

    @field_validator("raw_sequence")
    @classmethod
    def validate_raw_dna(cls, value: str) -> str:
        # Validate DNA characters while preserving FASTA header lines for the stored procedure.
        normalize_and_validate_dna(value)
        return value


class RegisterSampleWithSequenceResponse(BaseModel):
    sample_id: int
    sequence_id: int
    job_id: int
    gc_content: float
    accession_code: str
    qc_status: str = "PENDING"


class SequenceCreate(StrictModel):
    sample_id: int = Field(gt=0)
    raw_sequence: str = Field(min_length=1, max_length=220_000)
    fasta_header: str | None = Field(default=None, max_length=300)

    @field_validator("raw_sequence")
    @classmethod
    def clean_dna(cls, value: str) -> str:
        return normalize_and_validate_dna(value)


class SequenceResponse(BaseModel):
    id: int
    sample_id: int
    fasta_header: str | None
    raw_sequence: str
    sequence_length: int
    gc_content: float
    qc_status: str
    qc_notes: str | None
    created_at: datetime
    reviewed_at: datetime | None


class SampleDetailResponse(SampleResponse):
    masked_donor_name: str
    sequences: list[SequenceResponse]


class FinalizeQcRequest(StrictModel):
    qc_status: FinalQcStatus
    qc_notes: str | None = Field(default=None, max_length=1000)


class FinalizeQcResponse(BaseModel):
    sequence_id: int
    qc_status: str
    qc_notes: str | None
    updated_jobs: int


# --- Variants ---


class VariantCreate(StrictModel):
    sequence_id: int = Field(gt=0)
    gene_symbol: str = Field(min_length=1, max_length=64)
    chromosome: str = Field(min_length=1, max_length=16)
    position: int = Field(gt=0)
    ref_allele: str = Field(min_length=1, max_length=100)
    alt_allele: str = Field(min_length=1, max_length=100)
    clinical_significance: ClinicalSignificance = "UNCERTAIN"
    risk_score: float = Field(default=0.0, ge=0.0, le=100.0)

    @field_validator("gene_symbol")
    @classmethod
    def clean_gene(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if not cleaned:
            raise ValueError("gene_symbol cannot be blank.")
        return cleaned

    @field_validator("chromosome")
    @classmethod
    def clean_chromosome(cls, value: str) -> str:
        cleaned = value.strip()
        if not CHROMOSOME_RE.match(cleaned):
            raise ValueError("Invalid chromosome identifier.")
        return cleaned

    @field_validator("ref_allele", "alt_allele")
    @classmethod
    def clean_allele(cls, value: str) -> str:
        return validate_allele(value)

    @model_validator(mode="after")
    def check_alleles_differ(self) -> "VariantCreate":
        if self.ref_allele == self.alt_allele:
            raise ValueError("ref_allele and alt_allele must be different.")
        return self


class VariantUpdate(StrictModel):
    gene_symbol: str | None = Field(default=None, min_length=1, max_length=64)
    clinical_significance: ClinicalSignificance | None = None
    risk_score: float | None = Field(default=None, ge=0.0, le=100.0)

    @field_validator("gene_symbol")
    @classmethod
    def clean_gene(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().upper()
        if not cleaned:
            raise ValueError("gene_symbol cannot be blank.")
        return cleaned


class VariantResponse(BaseModel):
    id: int
    sequence_id: int
    gene_symbol: str
    chromosome: str
    position: int
    ref_allele: str
    alt_allele: str
    clinical_significance: str
    risk_score: float
    detected_at: datetime


# --- Analysis Jobs & Reports ---


class AnalysisJobCreate(StrictModel):
    sequence_id: int = Field(gt=0)
    job_type: JobType = "QC_AND_GC"
    motif: str | None = Field(default=None, max_length=100)

    @field_validator("motif")
    @classmethod
    def check_motif(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return validate_motif(value)

    @model_validator(mode="after")
    def require_motif_for_scan(self) -> "AnalysisJobCreate":
        if self.job_type == "MOTIF_SCAN" and not self.motif:
            raise ValueError("motif is required when job_type is MOTIF_SCAN.")
        return self


class AnalysisJobResponse(BaseModel):
    id: int
    sequence_id: int
    requested_by_user_id: int
    reviewed_by_user_id: int | None
    job_type: str
    status: str
    result_summary: str | None
    created_at: datetime
    completed_at: datetime | None


class LabActivityReportRow(BaseModel):
    lab_id: int
    lab_code: str
    lab_name: str
    city: str
    total_samples: int
    total_sequences: int
    passed_qc_count: int
    failed_qc_count: int
    pending_qc_count: int
    avg_gc_content: float | None
    open_analysis_jobs: int
    latest_sample_at: datetime | None


class VariantRiskReportRow(BaseModel):
    gene_symbol: str
    chromosome: str
    total_variants: int
    pathogenic_count: int
    likely_pathogenic_count: int
    avg_risk_score: float
    max_risk_score: float
    affected_sample_count: int
    latest_detected_at: datetime


class FailedQcSampleRow(BaseModel):
    sequence_id: int
    sample_id: int
    accession_code: str
    lab_code: str
    lab_name: str
    masked_donor_name: str
    sequence_length: int
    gc_content: float
    qc_status: str
    qc_notes: str | None
    reviewed_at: datetime | None
    collected_at: datetime
