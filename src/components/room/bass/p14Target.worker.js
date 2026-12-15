// Same single background worker. Finish the pure calculation here so that
// the main thread only validates, inserts and reads back the target.
import { evaluateBassRequest } from "../../utils/bassOptimiserWorkerRequest";
import { prepareTargetContract } from "./prepareTargetContract";

self.onmessage = event => evaluateBassRequest(event, prepareTargetContract);
