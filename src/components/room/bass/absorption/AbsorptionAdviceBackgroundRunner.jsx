// AbsorptionAdviceBackgroundRunner — the single owner of the automatic absorption
// assessment. Mounted in the persistent Room Designer lifecycle so the assessment
// runs whichever workspace view or accordion is open. Renders nothing; the
// calculation scope is unchanged.
import { useAbsorptionAdviceOwner } from "./useAbsorptionAdvice";
import useAbfuserTreatment from "./useAbfuserTreatment";

export default function AbsorptionAdviceBackgroundRunner() {
  useAbsorptionAdviceOwner(useAbfuserTreatment());
  return null;
}