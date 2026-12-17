import { actions, actionOutputs, reconcileEffect } from '../../../packages/runner/index.ts';
import { digest } from '../../../packages/security/index.ts';

// Each registered write accepts exactly {action}. Derive the target from that
// contract, never from model prose, an event preview or the receipt itself.
const targets = new Map(
  actions.map((action) => [digest({ action }), { action, target: actionOutputs(action)[0] }])
);

export function writeTarget(argsHash: string) {
  return targets.get(argsHash);
}

export async function reconcileWrite(dir: string, invocation: { argsHash: string; effect: string }) {
  const expected = writeTarget(invocation.argsHash);
  if (!expected) return null;
  return reconcileEffect(dir, invocation.effect, expected.target);
}
