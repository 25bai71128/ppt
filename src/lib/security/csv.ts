export interface DecisionExportRow {
  team_name: string;
  leader_email: string;
  decision: string;
}

export function csvCell(value: string): string {
  let s = value.replace(/\u0000/g, "");
  const normalized = s.normalize("NFKC");
  // Neutralise spreadsheet formulas, including after leading whitespace, tab or CR
  if (/^[\t\r\n ]*[=+\-@]/.test(normalized) || /^[\t\r]/.test(normalized)) {
    s = "'" + s;
  }
  return '"' + s.replace(/"/g, '""') + '"';
}

export function buildDecisionsCsv(rows: DecisionExportRow[]): string {
  const header = '"team_name","leader_email","decision"';
  const lines = rows.map(
    (r) =>
      `${csvCell(r.team_name)},${csvCell(r.leader_email)},${csvCell(r.decision)}`
  );
  return "\uFEFF" + [header, ...lines].join("\r\n") + "\r\n";
}
