export type UserRole = "admin" | "lab_tech" | "researcher";

export type SampleType = "BLOOD" | "SALIVA" | "TISSUE" | "SWAB" | "DNA_EXTRACT";
export type BiologicalSex = "FEMALE" | "MALE" | "OTHER" | "UNKNOWN";
export type QcStatus = "PENDING" | "PASSED" | "FAILED";
export type FinalQcStatus = "PASSED" | "FAILED";
export type ClinicalSignificance =
  | "BENIGN"
  | "LIKELY_BENIGN"
  | "UNCERTAIN"
  | "LIKELY_PATHOGENIC"
  | "PATHOGENIC";
export type JobType = "QC_AND_GC" | "VARIANT_CALL" | "MOTIF_SCAN";
export type JobStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";

export interface User {
  id: number;
  lab_id: number;
  email: string;
  full_name: string;
  role: UserRole;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface HealthResponse {
  status: "ok" | "error";
  database: "connected" | "disconnected";
}

export interface PaginationMeta {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: PaginationMeta;
}

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

export interface Lab {
  id: number;
  code: string;
  name: string;
  institution: string;
  city: string;
  is_active: boolean;
  created_at: string;
}

export interface Donor {
  id: number;
  external_code: string;
  full_name: string;
  email: string | null;
  birth_year: number | null;
  biological_sex: BiologicalSex;
  consent_status: boolean;
  created_at: string;
  is_masked: boolean;
}

export interface SampleSummary {
  sample_id: number;
  accession_code: string;
  sample_type: SampleType;
  collected_at: string;
  lab_id: number;
  lab_code: string;
  lab_name: string;
  donor_id: number;
  masked_donor_name: string;
  sequence_id: number | null;
  fasta_header: string | null;
  sequence_length: number | null;
  gc_content: number | null;
  qc_status: QcStatus | null;
  reviewed_at: string | null;
  variant_count: number;
}

export interface SequenceItem {
  id: number;
  sample_id: number;
  fasta_header: string | null;
  raw_sequence: string;
  sequence_length: number;
  gc_content: number;
  qc_status: QcStatus;
  qc_notes: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface SampleDetail {
  id: number;
  accession_code: string;
  lab_id: number;
  donor_id: number;
  collected_by_user_id: number;
  sample_type: SampleType;
  collected_at: string;
  notes: string | null;
  created_at: string;
  masked_donor_name: string;
  sequences: SequenceItem[];
}

export interface RegisterSampleWithSequencePayload {
  accession_code: string;
  lab_id: number;
  donor_id: number;
  raw_sequence: string;
  sample_type: SampleType;
  fasta_header?: string | null;
  notes?: string | null;
}

export interface RegisterSampleWithSequenceResponse {
  sample_id: number;
  sequence_id: number;
  job_id: number;
  gc_content: number;
  accession_code: string;
  qc_status: QcStatus;
}

export interface FinalizeQcResponse {
  sequence_id: number;
  qc_status: QcStatus;
  qc_notes: string | null;
  updated_jobs: number;
}

export interface Variant {
  id: number;
  sequence_id: number;
  gene_symbol: string;
  chromosome: string;
  position: number;
  ref_allele: string;
  alt_allele: string;
  clinical_significance: ClinicalSignificance;
  risk_score: number;
  detected_at: string;
}

export interface AnalysisJob {
  id: number;
  sequence_id: number;
  requested_by_user_id: number;
  reviewed_by_user_id: number | null;
  job_type: JobType;
  status: JobStatus;
  result_summary: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface LabActivityReportRow {
  lab_id: number;
  lab_code: string;
  lab_name: string;
  city: string;
  total_samples: number;
  total_sequences: number;
  passed_qc_count: number;
  failed_qc_count: number;
  pending_qc_count: number;
  avg_gc_content: number | null;
  open_analysis_jobs: number;
  latest_sample_at: string | null;
}

export interface VariantRiskReportRow {
  gene_symbol: string;
  chromosome: string;
  total_variants: number;
  pathogenic_count: number;
  likely_pathogenic_count: number;
  avg_risk_score: number;
  max_risk_score: number;
  affected_sample_count: number;
  latest_detected_at: string;
}

export interface FailedQcSampleRow {
  sequence_id: number;
  sample_id: number;
  accession_code: string;
  lab_code: string;
  lab_name: string;
  masked_donor_name: string;
  sequence_length: number;
  gc_content: number;
  qc_status: QcStatus;
  qc_notes: string | null;
  reviewed_at: string | null;
  collected_at: string;
}
