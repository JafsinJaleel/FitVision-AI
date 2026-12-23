# Squat exercise validation (Phase I3)

Gates FSM `rep` events so unrelated motion is not counted or praised.

## Flow

1. `useSquatRepAnalyzer` records samples in `repCycleBuffer` from **descending** through FSM **rep**.
2. On `{ type: 'rep' }`, `classifySquatRepCycle` runs on the buffer + depth flags.
3. Only `allowRepCount: true` calls `handleFsmRep` / increments counters.
4. Rejections emit `emitRepRejected` with code `exercise_validation`.

## Manual test scenarios (dev workout)

| Scenario | Expected label |
|----------|----------------|
| Full squat, side view | `squat_valid` |
| Shallow squat | `squat_incomplete` |
| Hip hinge / touch toes | `squat_unlikely` |
| Lunge (one knee deep) | `squat_unlikely` |
| Arm wave / step away | Often no FSM rep; if FSM fires → `squat_unlikely` / `ambiguous` |
| Standing still | `idle` (no rep) |
| Poor framing / unknown view | `ambiguous` |
| Front view without knee bend | `squat_unlikely` or `ambiguous` |

## Automated tests

```bash
node --test src/modules/squat/exerciseValidation/lib/squatIntentClassifier.test.js
```