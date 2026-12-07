import { parseReceiptNumber } from "./text.js";

/**
 * Label-driven number extraction from receipt lines.
 *
 * @module utils/receipt/labels
 */

/**
 * Finds the number that follows a label on its own line or on the same line.
 * Labels are tried in order so "odo" wins over a street name containing "km".
 *
 * @param {string[]} lines
 * @param {string[]} labels
 * @param {{ minValue?: number }} [options]
 * @returns {number | null}
 */
export function findNumberAfterLabel(lines, labels, { minValue = 0 } = {}) {
  for (const label of labels) {
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index].toLowerCase();
      if (!line.includes(label)) continue;

      const sameLine = line.replace(/[a-z/]+/g, " ");
      const sameLineNumbers = sameLine.match(/\d[\d.,]*/g);
      if (sameLineNumbers && sameLineNumbers.length) {
        const value = parseReceiptNumber(sameLineNumbers[sameLineNumbers.length - 1]);
        if (value !== null && value > minValue) return value;
      }

      const nextLine = lines[index + 1] || "";
      const nextNumbers = nextLine.match(/\d[\d.,]*/g);
      if (nextNumbers && nextNumbers.length) {
        const value = parseReceiptNumber(nextNumbers[nextNumbers.length - 1]);
        if (value !== null && value > minValue) return value;
      }
    }
  }
  return null;
}

/**
 * @param {string[]} lines
 * @param {string[]} labels
 * @param {{ minValue?: number, maxValue?: number }} [options]
 * @returns {number | null}
 */
export function findDecimalAfterLabel(lines, labels, { minValue = 0, maxValue = Infinity } = {}) {
  for (const label of labels) {
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index].toLowerCase();
      if (!line.includes(label)) continue;

      const numbers = line.match(/\d+[.,]\d+/g);
      if (numbers && numbers.length) {
        const value = parseReceiptNumber(numbers[numbers.length - 1]);
        if (value !== null && value > minValue && value <= maxValue) return value;
      }

      const nextLine = lines[index + 1] || "";
      const nextNumbers = nextLine.match(/\d+[.,]\d+/g);
      if (nextNumbers && nextNumbers.length) {
        const value = parseReceiptNumber(nextNumbers[nextNumbers.length - 1]);
        if (value !== null && value > minValue && value <= maxValue) return value;
      }
    }
  }
  return null;
}
