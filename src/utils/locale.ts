import { getI18nConfig } from "emdash";

/**
 * The default locale from the site's Astro `i18n` config, if it names a
 * language this runtime can format. Callers fall back to English when it's
 * undefined.
 */
export function getSiteLocale(): string | undefined {
	const locale = getI18nConfig()?.defaultLocale;
	if (!locale) return undefined;
	try {
		return Intl.DateTimeFormat.supportedLocalesOf(locale)[0];
	} catch {
		// Malformed tags such as "pt_BR" throw instead of matching nothing.
		return undefined;
	}
}

/** Formats a date in the site's locale, or in US English without one. */
export function formatDate(date: Date, month: "long" | "short"): string {
	return date.toLocaleDateString(getSiteLocale() ?? "en-US", {
		year: "numeric",
		month,
		day: "numeric",
	});
}

/**
 * The month (1–12) and day of a date as seen in Japan Standard Time.
 *
 * The advent calendar is keyed by calendar date (12/1–12/25 JST), so day and
 * month must be read in Tokyo's timezone — not the server's. `getDate()` and
 * friends use the runtime's local timezone, which is UTC on most hosts and
 * would roll a date set to "Dec 2 00:00 JST" back to Dec 1.
 */
export function getTokyoMonthDay(date: Date): { month: number; day: number } {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "Asia/Tokyo",
		month: "numeric",
		day: "numeric",
	}).formatToParts(date);
	const month = Number(parts.find((p) => p.type === "month")?.value);
	const day = Number(parts.find((p) => p.type === "day")?.value);
	return { month, day };
}
