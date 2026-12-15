import React from "react";

export default function SharedListUnavailableNotice({ stale, onRetry, retrying, style }) {
  return (
    <div role="status" aria-live="polite" style={{
      color: "#625143", fontSize: 14, display: "flex", alignItems: "center",
      gap: 12, flexWrap: "wrap", ...style,
    }}>
      {retrying ? "Loading" : (
        <>
          <span>{stale ? "Shared projects may be out of date." : "We couldn’t load shared projects."}</span>
          <button type="button" onClick={onRetry}
            className="py-2 font-semibold text-[#213428] underline underline-offset-4">
            Try again
          </button>
        </>
      )}
    </div>
  );
}
