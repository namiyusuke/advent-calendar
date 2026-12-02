/** Resolved media reference from getSiteSettings() */
export interface MediaReference {
	mediaId: string;
	alt?: string;
	url?: string;
}

export interface BlogSiteIdentitySettings {
	title?: string;
	tagline?: string;
	logo?: MediaReference;
	favicon?: MediaReference;
}

const DEFAULT_SITE_TITLE = "Attcraft Advent Calender 2026";
const DEFAULT_SITE_TAGLINE = "エンジニアのnamiとデザイナーのくうによるものづくりユニット、Attcraftのアドベントカレンダー。12月1日から毎日0時にひとつずつ開き、1日交代で記事を届けます。25日はふたりの声で締めくくります。";

export function resolveBlogSiteIdentity(settings?: BlogSiteIdentitySettings) {
	return {
		siteTitle: settings?.title ?? DEFAULT_SITE_TITLE,
		siteTagline: settings?.tagline ?? DEFAULT_SITE_TAGLINE,
		siteLogo: settings?.logo?.url ? settings.logo : null,
	};
}
