/**
 * Shared receipt typedefs.
 *
 * @module utils/receipt/types
 */

/**
 * @typedef {"fuel" | "workshop" | "unknown"} ReceiptKind
 */

/**
 * @typedef {Object} ParsedFuelReceipt
 * @property {"fuel"} kind
 * @property {number | null} totalCost
 * @property {number | null} pricePerLiter
 * @property {number | null} liters
 * @property {string} loggedAt
 * @property {number | null} odometerKm
 * @property {string} stationName
 * @property {string} fuelBrand
 * @property {number} confidence
 */

/**
 * @typedef {Object} ParsedWorkshopReceipt
 * @property {"workshop"} kind
 * @property {number | null} totalCost
 * @property {string} loggedAt
 * @property {number | null} odometerKm
 * @property {string} workshopName
 * @property {string} title
 * @property {string} category
 * @property {number} confidence
 */

export {};
