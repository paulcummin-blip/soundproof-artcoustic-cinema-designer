"use client";

import React from "react";
import StepperInput from "@/components/ui/StepperInput";
import useMeasurementUnit from "@/components/hooks/useMeasurementUnit";

/**
 * LengthStepper — StepperInput for ONE linear dimension. `value`, `min`, `max`
 * and `step` are metres (canonical); the field shows and accepts the project's
 * measurement unit at true 1 mm resolution and returns metres via onChange.
 */
export default function LengthStepper(props) {
  const { unit } = useMeasurementUnit();
  return <StepperInput {...props} lengthUnit={unit} />;
}