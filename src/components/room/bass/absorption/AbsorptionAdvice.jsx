// AbsorptionAdvice — ADI's concise acoustic advice directly beneath the Absorption
// Coefficients panel, outside its collapsible content so it shows whether the
// panel is open or closed. Renders nothing when there is no worthwhile advice.
// Advisory only: it never changes the room's coefficients, adds a product, alters
// pricing or any rating, and never assumes recommended treatment is installed.
import React from "react";
import useAbsorptionAdvice from "./useAbsorptionAdvice";
import useAbfuserTreatment from "./useAbfuserTreatment";

export default function AbsorptionAdvice() {
  const message = useAbsorptionAdvice(useAbfuserTreatment());
  if (!message) return null;
  return (
    <p className="text-xs text-[#3E4349] px-1" data-absorption-advice="true" role="status">
      {message}
    </p>
  );
}