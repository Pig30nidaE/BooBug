export type Gait = 'walk' | 'run' | 'residentWalk';

// Distance per second measured from the planted foot in the imported clips at game scale.
export const GAITS = {
  walk: { speed: 1.28, clipSpeed: 0.86, contacts: [0.04, 0.54] },
  run: { speed: 4.15, clipSpeed: 4.65, contacts: [0.025, 0.525] },
  residentWalk: { speed: 1.24, clipSpeed: 0.55, contacts: [0.04, 0.54] },
} as const;

const ACCELERATION = 4.8;
const BRAKING = 7.2;
const TURN_RATE = 7.6;

export function approachSpeed(current: number, target: number, dt: number): number {
  if (current < target) return Math.min(current + ACCELERATION * dt, target);
  return Math.max(current - BRAKING * dt, target);
}

export function speedBeforeStop(distance: number): number {
  return Math.sqrt(2 * BRAKING * Math.max(0, distance));
}

export function steerFacing(current: number, target: number, dt: number) {
  const delta = target - current;
  const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
  const turn = Math.sign(angle) * Math.min(Math.abs(angle), TURN_RATE * dt);
  const remaining = Math.abs(angle - turn);
  // Turn toward the new lane before building forward speed.
  const alignment = Math.max(0, (Math.cos(remaining) - 0.5) * 2);
  return { heading: current + turn, alignment };
}

export function crossedContact(gait: Gait, before: number, after: number): boolean {
  if (before === after) return false;
  return GAITS[gait].contacts.some(contact =>
    after >= before ? before < contact && contact <= after : before < contact || contact <= after,
  );
}
