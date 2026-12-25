/**
 * Public entry point for the monthly log calendar component.
 *
 * Implementations live in `./calendar/model.js` and `./calendar/render.js`.
 *
 * @module components/log-calendar
 */

export { buildMonthGrid, collectCalendarEntries, shiftMonthKey } from "./calendar/model.js";
export { renderLogCalendar, renderReminderRow } from "./calendar/render.js";
