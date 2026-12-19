export function formatValue(value) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map(formatValue).join(", ");
  if (typeof value === "object") {
    return Object.entries(value)
      .map(([k, v]) => (v && typeof v === "object" ? `${k.replace(/_/g, " ")} (${formatValue(v)})` : `${k.replace(/_/g, " ")} ${formatValue(v)}`))
      .join("; ");
  }
  return String(value);
}