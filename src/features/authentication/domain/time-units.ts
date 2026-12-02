/**
 * Time unit conversions shared by the session, PIN and code rules.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export const MS_PER_SECOND = 1000;

export const SECONDS_PER_MINUTE = 60;

const MINUTES_PER_HOUR = 60;

const HOURS_PER_DAY = 24;

const SECONDS_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR * SECONDS_PER_MINUTE;

export const MS_PER_DAY = SECONDS_PER_DAY * MS_PER_SECOND;
