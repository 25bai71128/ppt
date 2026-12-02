export interface DecisionExportRow {
  team_name: string;
  leader_email: string;
  decision: string;
}

export function csvCell(value: string): string {
  let s = value.normalize("NFKC").replace(/\u0000/g, "");
  // Neutralise spreadsheet formulas, including after leading whitespace, tab or CR
  if (/^[\t\r\n ]*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) {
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
