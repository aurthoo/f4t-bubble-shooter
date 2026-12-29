import { MAX_ANGLE, SHOOTER_Y } from "./bubbleShooter";

export function aimAngleFromPoint(shooterX: number, x: number, y: number): number {
  const dx = x - shooterX;
  const dy = Math.max(1, SHOOTER_Y - y);
  return Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, Math.atan2(dx, dy)));
}
