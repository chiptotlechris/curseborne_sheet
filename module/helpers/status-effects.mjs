// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

import { localize, SYSTEM_ID, systemTemplate } from "./utils.mjs";

/**
 * Status effect rules texts are kept in a world Journal Entry flagged with this flag,
 * with one page per status effect. Each page carries the status effect's ID in the
 * {@linkcode STATUS_ID_FLAG} flag. The "Import Status Effects" macro creates this journal.
 */
export const STATUS_JOURNAL_FLAG = "statusEffects";
export const STATUS_ID_FLAG = "statusId";

/**
 * Find the journal page holding the rules text for a status effect.
 *
 * @param {string} id - The ID of the status effect, e.g. `fastActingToxin`
 * @returns {JournalEntryPage|undefined} The page, if one exists
 */
export function getStatusPage(id) {
	for (const journal of game.journal) {
		if (!journal.getFlag(SYSTEM_ID, STATUS_JOURNAL_FLAG)) continue;
		const page = journal.pages.find((p) => p.getFlag(SYSTEM_ID, STATUS_ID_FLAG) === id);
		if (page) return page;
	}
	return undefined;
}

/**
 * Build the card HTML for a status effect, used for its hover tooltip and when sending it to chat.
 * The card uses the same layout as the system's spell and item tooltips.
 *
 * @param {string} id - The ID of the status effect
 * @param {object} [options]
 * @param {string} [options.img] - The image to show in the card's header
 * @returns {Promise<string>} The card HTML
 */
export async function getStatusEffectHTML(id, { img } = {}) {
	const config = curseborne.config.STATUS_EFFECTS[id];
	if (!config) return "";
	const page = getStatusPage(id);
	const { TextEditor } = foundry.applications.ux;

	const labels = page?.getFlag(SYSTEM_ID, "labels") ?? config.system?.label;
	const labelList = (Array.isArray(labels) ? labels : labels ? [labels] : []).map(
		(l) => l.charAt(0).toUpperCase() + l.slice(1),
	);
	const subtitle = [localize("CURSEBORNE.StatusEffect.Singular"), ...labelList].join(" — ");

	const content = page?.text?.content
		? await TextEditor.implementation.enrichHTML(page.text.content, { relativeTo: page })
		: `<p><em>${localize("CURSEBORNE.StatusEffect.NoText")}</em></p>`;

	const html = await foundry.applications.handlebars.renderTemplate(
		systemTemplate("item/tooltips/common"),
		{
			img: img || "icons/svg/mystery-man.svg",
			title: localize(config.name),
			subtitle,
			enriched: [
				{
					label: localize("CURSEBORNE.Item.Tabs.description"),
					classes: "description",
					enriched: content,
				},
			],
		},
	);
	return `<div class="curseborne tooltip item-tooltip curseborne-tooltip">${html}</div>`;
}
