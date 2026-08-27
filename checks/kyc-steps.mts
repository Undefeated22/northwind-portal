import assert from "node:assert/strict";
import { STEPS, completedSteps, firstIncompleteStep, personalSchema } from "../lib/kyc/schema.js";
import type { StepStatus } from "../lib/kyc/schema.js";

const S = (o: Record<string, StepStatus>) => o;

// completion is read from KycStep.status, not re-derived from the payload
assert.equal(firstIncompleteStep({}), "personal");
assert.equal(completedSteps({}).size, 0);

assert.equal(completedSteps(S({ personal: "COMPLETE" })).size, 1);
assert.equal(firstIncompleteStep(S({ personal: "COMPLETE" })), "address",
  "resume did not advance past a completed step");

// the regression this replaced: a step the DB calls COMPLETE with no stored
// payload must still count, or the flow sends the applicant back over old ground
assert.equal(firstIncompleteStep(S({ personal: "COMPLETE", address: "CURRENT" })), "address");
assert.equal(completedSteps(S({ personal: "CURRENT" })).size, 0, "CURRENT counted as complete");
assert.equal(completedSteps(S({ personal: "ACTION_REQUIRED" })).size, 0, "ACTION_REQUIRED counted as complete");

// a gap in the middle resumes at the gap, not at the end
assert.equal(
  firstIncompleteStep(S({ personal: "COMPLETE", identity: "COMPLETE" })),
  "address",
  "resume skipped an incomplete earlier step",
);

// all done -> the last step, so the submit button is reachable
assert.equal(
  firstIncompleteStep(S(Object.fromEntries(STEPS.map((s) => [s.key, "COMPLETE"])) as Record<string, StepStatus>)),
  "suitability",
);

// server-side validation rules still hold
assert.equal(personalSchema.safeParse({
  givenName: "Alex", familyName: "Renner", dateOfBirth: "2015-01-01", nationality: "AU", phone: "+61400000000",
}).success, false, "a minor passed validation");
assert.equal(personalSchema.safeParse({
  givenName: "Alex", familyName: "Renner", dateOfBirth: "1990-06-15", nationality: "AU", phone: "+61400000000",
}).success, true);

assert.equal(STEPS.length, 5);
console.log("ok - completion reads KycStep.status; resume lands on the first real gap");
