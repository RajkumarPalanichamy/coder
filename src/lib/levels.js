// Shared helpers for problem difficulty levels.
// Levels are stored as "level<N>" (e.g. level1, level4) when numeric,
// or as the admin's custom text (e.g. "Beginner") otherwise.

export const PRESET_LEVELS = ['level1', 'level2', 'level3', 'level4', 'level5'];

// Normalize admin input: "4", "Level 4", "level-4", "LEVEL4" -> "level4"; anything else trimmed as-is.
export function normalizeLevel(input) {
  if (input === null || input === undefined) return '';
  const value = String(input).trim().replace(/\s+/g, ' ');
  const match = value.match(/^(?:level)?[\s_-]*(\d+)$/i);
  if (match) return `level${parseInt(match[1], 10)}`;
  return value;
}

export function isValidLevel(level) {
  return typeof level === 'string' && level.trim().length > 0 && level.trim().length <= 50;
}

// "level4" -> "Level 4"; custom text returned unchanged.
export function formatLevel(level) {
  if (!level) return '';
  const match = String(level).match(/^level(\d+)$/i);
  return match ? `Level ${match[1]}` : String(level);
}

// Sort numeric levels by number first, then custom levels alphabetically.
export function compareLevels(a, b) {
  const na = String(a).match(/^level(\d+)$/i);
  const nb = String(b).match(/^level(\d+)$/i);
  if (na && nb) return parseInt(na[1], 10) - parseInt(nb[1], 10);
  if (na) return -1;
  if (nb) return 1;
  return String(a).localeCompare(String(b));
}

// Route params may arrive URL-encoded for custom levels with spaces/special chars.
export function decodeLevelParam(level) {
  try {
    return decodeURIComponent(level);
  } catch {
    return level;
  }
}
