import { Footprints, ShieldCheck, Building2, type LucideIcon } from 'lucide-react';

export type DoorKey = 'citizen' | 'officer' | 'partner';

/** The three sign-in doorways (Phase 4). Shared by /signin and the end of the home story. */
export const DOORWAYS: { key: DoorKey; Icon: LucideIcon }[] = [
  { key: 'citizen', Icon: Footprints },
  { key: 'officer', Icon: ShieldCheck },
  { key: 'partner', Icon: Building2 },
];
