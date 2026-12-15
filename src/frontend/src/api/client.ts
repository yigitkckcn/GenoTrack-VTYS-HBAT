import type {
  AnalysisJob,
  ApiErrorBody,
  BiologicalSex,
  ClinicalSignificance,
  Donor,
  FailedQcSampleRow,
  FinalQcStatus,
  FinalizeQcResponse,
  HealthResponse,
  JobStatus,
  JobType,
  Lab,
  LabActivityReportRow,
  PaginatedResponse,
  QcStatus,
  RegisterSampleWithSequencePayload,
  RegisterSampleWithSequenceResponse,
  SampleDetail,
  SampleSummary,
  SequenceItem,
  TokenResponse,
  User,
  Variant,
  VariantRiskReportRow,
} from "../types/api";

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      qs.set(key, String(value));
    }
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : "";
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(path, { ...options, headers });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Sunucuya erişilemedi");
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const errBody = body as ApiErrorBody | null;
    const code = errBody?.error?.code ?? `HTTP_${response.status}`;
    const message = errBody?.error?.message ?? `İstek başarısız (${response.status})`;
    throw new ApiError(response.status, code, message, errBody?.error?.details ?? null);
  }

  return body as T;
}

export const api = {
  health: () => requestJson<HealthResponse>("/health"),

  login: (email: string, password: string) =>
    requestJson<TokenResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  me: (token: string) => requestJson<User>("/api/auth/me", {}, token),

  listLabs: (token: string, params: { q?: string; page?: number; page_size?: number } = {}) =>
    requestJson<PaginatedResponse<Lab>>(`/api/labs${buildQuery(params)}`, {}, token),

  createLab: (
    token: string,
    payload: { code: string; name: string; institution: string; city: string },
  ) =>
    requestJson<Lab>(
      "/api/labs",
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),

  updateLab: (
    token: string,
    labId: number,
    payload: Partial<{ code: string; name: string; institution: string; city: string; is_active: boolean }>,
  ) =>
    requestJson<Lab>(
      `/api/labs/${labId}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token,
    ),

  listDonors: (
    token: string,
    params: { q?: string; masked?: boolean; page?: number; page_size?: number } = {},
  ) => requestJson<PaginatedResponse<Donor>>(`/api/donors${buildQuery(params)}`, {}, token),

  createDonor: (
    token: string,
    payload: {
      external_code: string;
      full_name: string;
      email?: string | null;
      birth_year?: number | null;
      biological_sex: BiologicalSex;
      consent_status: boolean;
    },
  ) =>
    requestJson<Donor>(
      "/api/donors",
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),

  updateDonor: (
    token: string,
    donorId: number,
    payload: Partial<{
      full_name: string;
      email: string | null;
      birth_year: number | null;
      biological_sex: BiologicalSex;
      consent_status: boolean;
    }>,
  ) =>
    requestJson<Donor>(
      `/api/donors/${donorId}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token,
    ),

  deleteDonor: (token: string, donorId: number) =>
    requestJson<void>(`/api/donors/${donorId}`, { method: "DELETE" }, token),

  listSamples: (
    token: string,
    params: {
      lab_id?: number;
      donor_id?: number;
      qc_status?: QcStatus;
      q?: string;
      page?: number;
      page_size?: number;
    } = {},
  ) =>
    requestJson<PaginatedResponse<SampleSummary>>(
      `/api/samples${buildQuery(params)}`,
      {},
      token,
    ),

  getSample: (token: string, sampleId: number) =>
    requestJson<SampleDetail>(`/api/samples/${sampleId}`, {}, token),

  registerSampleWithSequence: (token: string, payload: RegisterSampleWithSequencePayload) =>
    requestJson<RegisterSampleWithSequenceResponse>(
      "/api/samples/register-with-sequence",
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),

  deleteSample: (token: string, sampleId: number) =>
    requestJson<void>(`/api/samples/${sampleId}`, { method: "DELETE" }, token),

  listSequences: (
    token: string,
    params: { sample_id?: number; qc_status?: QcStatus; motif?: string; page?: number; page_size?: number } = {},
  ) =>
    requestJson<PaginatedResponse<SequenceItem>>(
      `/api/sequences${buildQuery(params)}`,
      {},
      token,
    ),

  finalizeQc: (
    token: string,
    sequenceId: number,
    payload: { qc_status: FinalQcStatus; qc_notes?: string | null },
  ) =>
    requestJson<FinalizeQcResponse>(
      `/api/sequences/${sequenceId}/qc`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token,
    ),

  listVariants: (
    token: string,
    params: {
      gene_symbol?: string;
      chromosome?: string;
      position_min?: number;
      position_max?: number;
      clinical_significance?: ClinicalSignificance;
      motif?: string;
      page?: number;
      page_size?: number;
    } = {},
  ) => requestJson<PaginatedResponse<Variant>>(`/api/variants${buildQuery(params)}`, {}, token),

  createVariant: (
    token: string,
    payload: {
      sequence_id: number;
      gene_symbol: string;
      chromosome: string;
      position: number;
      ref_allele: string;
      alt_allele: string;
      clinical_significance: ClinicalSignificance;
      risk_score: number;
    },
  ) =>
    requestJson<Variant>(
      "/api/variants",
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),

  deleteVariant: (token: string, variantId: number) =>
    requestJson<void>(`/api/variants/${variantId}`, { method: "DELETE" }, token),

  listAnalysisJobs: (
    token: string,
    params: { sequence_id?: number; status?: JobStatus; job_type?: JobType; page?: number; page_size?: number } = {},
  ) =>
    requestJson<PaginatedResponse<AnalysisJob>>(
      `/api/analysis-jobs${buildQuery(params)}`,
      {},
      token,
    ),

  createAnalysisJob: (
    token: string,
    payload: { sequence_id: number; job_type: JobType; motif?: string | null },
  ) =>
    requestJson<AnalysisJob>(
      "/api/analysis-jobs",
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),

  reportLabActivity: (token: string) =>
    requestJson<LabActivityReportRow[]>("/api/reports/lab-activity", {}, token),

  reportVariantRisk: (token: string) =>
    requestJson<VariantRiskReportRow[]>("/api/reports/variant-risk", {}, token),

  reportFailedQc: (token: string) =>
    requestJson<FailedQcSampleRow[]>("/api/reports/failed-qc", {}, token),
};
