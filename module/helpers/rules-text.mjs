// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

import { localize, SYSTEM_ID, systemTemplate } from "./utils.mjs";

/**
 * Rules texts, such as armor tags, are kept in world Journal Entries flagged with
 * `flags.curseborne.rulesJournal` set to the kind of rules text (e.g. `armorTags`).
 * Each page carries the ID of the rule in its `flags.curseborne.ruleId` flag.
 * The matching "Import" macros create these journals.
 */

/**
 * Get all pages holding rules text of a kind.
 *
 * @param {string} kind - The kind of rules text, e.g. `armorTags`
 * @returns {JournalEntryPage[]} The pages, sorted by name
 */
export function getRulesPages(kind) {
	const pages = [];
	for (const journal of game.journal) {
		if (journal.getFlag(SYSTEM_ID, "rulesJournal") !== kind) continue;
		for (const page of journal.pages) {
			if (page.getFlag(SYSTEM_ID, "ruleId")) pages.push(page);
		}
	}
	return pages.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Find the page holding a rule's text.
 *
 * @param {string} kind - The kind of rules text
 * @param {string} id - The ID of the rule
 * @returns {JournalEntryPage|undefined} The page, if there is one
 */
export function getRulesPage(kind, id) {
	return getRulesPages(kind).find((page) => page.getFlag(SYSTEM_ID, "ruleId") === id);
}

/**
 * Build a card, in the style of the system's tooltips, for a piece of rules text.
 *
 * @param {object} options
 * @param {string} options.title - The card's title
 * @param {string} options.subtitle - The card's subtitle
 * @param {string} [options.img] - An image for the card's header
 * @param {JournalEntryPage} [options.page] - The page holding the rules text
 * @returns {Promise<string>} The card HTML
 */
export async function buildRulesCard({ title, subtitle, img, page }) {
	const content = page?.text?.content
		? await foundry.applications.ux.TextEditor.implementation.enrichHTML(page.text.content, {
				relativeTo: page,
			})
		: `<p><em>${localize("CURSEBORNE.RulesText.NoText")}</em></p>`;
	const html = await foundry.applications.handlebars.renderTemplate(
		systemTemplate("item/tooltips/common"),
		{
			img,
			title,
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

/**
 * Build the chat card for an armor tag.
 *
 * @param {string} id - The armor tag's ID
 * @param {string} [note] - A note for the tag, such as the element of an Elemental Resistance
 * @returns {Promise<string>} The card HTML
 */
export async function getArmorTagHTML(id, note = "") {
	const page = getRulesPage("armorTags", id);
	const name = page?.name ?? id;
	return buildRulesCard({
		title: note ? `${name} (${note})` : name,
		subtitle: localize("CURSEBORNE.Armor.Tag"),
		img: "icons/svg/shield.svg",
		page,
	});
}
