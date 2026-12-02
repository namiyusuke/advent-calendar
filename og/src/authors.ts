/**
 * 担当者（posts の assignee フィールド）ごとの表示名とアイコン。
 *
 * アイコンや表示名を変えたら `og/shared/og-version.ts` の
 * OG_TEMPLATE_VERSION を上げること（`v` が変わらず、作り直されないため）。
 */
export interface OgAuthor {
	/** 画像に描く名前 */
	name: string;
	/** og/assets/ 以下のアイコン画像（正方形） */
	icon: string;
}

export const OG_AUTHORS: Record<string, OgAuthor> = {
	nami: { name: "nami", icon: "nami.png" },
	くうみん: { name: "kuu", icon: "kuu.png" },
};

/** 担当者が未設定・未登録のとき */
export const OG_DEFAULT_AUTHOR: OgAuthor = { name: "Attcraft", icon: "default-icon.png" };

export function resolveOgAuthor(assignee: string | null): OgAuthor {
	return (assignee && OG_AUTHORS[assignee]) || OG_DEFAULT_AUTHOR;
}
