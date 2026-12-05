/**
 * Each instructor's colour in the admin screens (calendar badges, instructor grid).
 * Chosen by the studio: Gresa green, Neda blue, Almira purple. Anyone else gets a
 * steady colour of her own from the spare ones.
 */
export interface InstructorTone {
  bg: string;
  fg: string;
}

const BY_NAME: Record<string, InstructorTone> = {
  gresa: { bg: '#DCEFDF', fg: '#2F6B3B' },
  neda: { bg: '#DCE8F7', fg: '#2C5A92' },
  almira: { bg: '#EADFF5', fg: '#5E3A87' },
};

const SPARE: InstructorTone[] = [
  { bg: '#F6EBD6', fg: '#8A5A12' },
  { bg: '#F7E1EA', fg: '#8E3557' },
  { bg: '#DDF0EE', fg: '#2B6B65' },
  { bg: '#ECE3D8', fg: '#6B5B55' },
];

export const NO_INSTRUCTOR: InstructorTone = { bg: '#EFEAE6', fg: '#A0908A' };

export function instructorTone(name: string | null | undefined): InstructorTone {
  if (!name) return NO_INSTRUCTOR;
  const first = name.trim().split(/\s+/)[0].toLowerCase();
  if (BY_NAME[first]) return BY_NAME[first];
  let h = 0;
  for (const c of first) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SPARE[h % SPARE.length];
}
