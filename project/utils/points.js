/**
 * utils/points.js
 * Reusable scoring + code generation helpers.
 */

/**
 * Calculate reward points for a given battery count.
 *  1-2  -> 10
 *  3-5  -> 25
 *  6-10 -> 60
 *  >10  -> 60 + 10 per extra battery (graceful extension)
 *  <=0  -> 0
 */
function calculatePoints(batteryCount) {
  const n = Number(batteryCount);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n <= 2) return 10;
  if (n <= 5) return 25;
  if (n <= 10) return 60;
  return 60 + (n - 10) * 10;
}

/**
 * Generates a deposit code like "BAT4832" (BAT + 4 digit number).
 */
function generateDepositCode() {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `BAT${num}`;
}

module.exports = { calculatePoints, generateDepositCode };
