export interface DnaAnalysis {
  fastaHeader: string | null;
  totalLength: number;
  counts: {
    A: number;
    T: number;
    C: number;
    G: number;
    N: number;
  };
  invalidChars: string[];
  gcPercent: number;
}

export function analyzeDnaInput(raw: string): DnaAnalysis {
  const lines = raw.replace(/\r/g, "").split("\n");
  let fastaHeader: string | null = null;
  const seqLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith(">")) {
      if (fastaHeader === null) {
        const hdr = line.slice(1).trim();
        fastaHeader = hdr || null;
      }
      continue;
    }
    seqLines.push(line);
  }

  const compact = seqLines.join("").replace(/\s+/g, "").toUpperCase();
  const counts = { A: 0, T: 0, C: 0, G: 0, N: 0 };
  const invalidSet = new Set<string>();

  for (const ch of compact) {
    if (ch === "A" || ch === "T" || ch === "C" || ch === "G" || ch === "N") {
      counts[ch] += 1;
    } else {
      invalidSet.add(ch);
    }
  }

  const acgt = counts.A + counts.T + counts.C + counts.G;
  const gcPercent = acgt === 0 ? 0 : Math.round(((counts.G + counts.C) / acgt) * 10000) / 100;

  return {
    fastaHeader,
    totalLength: compact.length,
    counts,
    invalidChars: Array.from(invalidSet),
    gcPercent,
  };
}

export function formatRoleLabel(role: string): string {
  switch (role) {
    case "admin":
      return "Yönetici";
    case "lab_tech":
      return "Lab teknisyeni";
    case "researcher":
      return "Araştırmacı";
    default:
      return role;
  }
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("tr-TR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
