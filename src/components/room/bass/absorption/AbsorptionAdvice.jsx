// AbsorptionAdvice — one concise ADI sentence directly beneath the Absorption
// Coefficients panel, outside its collapsible content so it shows whether the
// panel is open or closed. Renders nothing when there is no worthwhile advice.
// Advisory only: it never changes the room's coefficients or any rating.
import React from "react";
import useAbsorptionAdvice from "./useAbsorptionAdvice";

export default function AbsorptionAdvice() {
  const message = useAbsorptionAdvice();
  if (!message) return null;
  return (
    <p className="text-xs text-[#3E4349] px-1" data-absorption-advice="true" role="status">
      {message}
    </p>
  );
}