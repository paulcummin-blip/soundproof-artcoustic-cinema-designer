// ModelsRequiredNotice.jsx
// The one stated reason there is no product-specific bass result yet: the
// layout is chosen but not every installed subwoofer is a selected product.
// Display only; it calculates and changes nothing.
import React from "react";

export default function ModelsRequiredNotice() {
  return (
    <div
      className="rounded-md border border-[#E0DCD5] bg-[#F4F1EC] px-3 py-3 text-[13px] text-[#3E4349]"
      data-bda-models-required="true"
    >
      Select subwoofer models to complete the bass design.
    </div>
  );
}