export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const jsonBlob = (object) => new Blob([JSON.stringify(object, null, 2)], { type: "application/json" });

export const dateStamp = (iso) => String(iso || new Date().toISOString()).slice(0, 10).replace(/-/g, "");