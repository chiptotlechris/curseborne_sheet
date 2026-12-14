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
	return buildTextCard({ title, subtitle, img, content });
}

/**
 * Build a card, in the style of the system's tooltips, around ready HTML.
 *
 * @param {object} options
 * @param {string} options.title - The card's title
 * @param {string} options.subtitle - The card's subtitle
 * @param {string} [options.img] - An image for the card's header
 * @param {string} options.content - The enriched HTML of the card's body
 * @returns {Promise<string>} The card HTML
 */
export async function buildTextCard({ title, subtitle, img, content }) {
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
 * Build the chat card for a tag of some kind (armor, weapon or tool tags).
 *
 * @param {string} kind - The kind of tag, e.g. `weaponTags`
 * @param {string} id - The tag's ID
 * @param {string} [note] - A note for the tag, such as the element of an Elemental Resistance
 * @returns {Promise<string>} The card HTML
 */
export async function getTagHTML(kind, id, note = "") {
	const page = getRulesPage(kind, id);
	const name = page?.name ?? id;
	return buildRulesCard({
		title: note ? `${name} (${note})` : name,
		subtitle: localize(`CURSEBORNE.Tags.${kind}`),
		img: "icons/svg/shield.svg",
		page,
	});
}

/**
 * Build the chat card for an armor tag.
 *
 * @param {string} id - The armor tag's ID
 * @param {string} [note] - A note for the tag
 * @returns {Promise<string>} The card HTML
 */
export function getArmorTagHTML(id, note = "") {
	return getTagHTML("armorTags", id, note);
}

/**
 * Ask the user to pick a tag of a kind, with an optional note.
 *
 * @param {string} kind - The kind of tag, e.g. `weaponTags`
 * @returns {Promise<{id: string, note: string}|null>} The chosen tag, if any
 */
export async function pickTag(kind) {
	const pages = getRulesPages(kind);
	if (!pages.length) {
		ui.notifications.warn(localize("CURSEBORNE.Tags.NoneImported"));
		return null;
	}
	const options = pages
		.map(
			(page) =>
				`<option value="${page.getFlag(SYSTEM_ID, "ruleId")}">${foundry.utils.escapeHTML(page.name)}</option>`,
		)
		.join("");
	const choice = await foundry.applications.api.DialogV2.prompt({
		window: { title: localize("CURSEBORNE.Armor.AddTag") },
		content: `<div class="form-group"><label>${localize(`CURSEBORNE.Tags.${kind}`)}</label>
			<div class="form-fields"><select name="tag">${options}</select></div></div>
			<div class="form-group"><label>${localize("CURSEBORNE.Armor.Note")}</label>
			<div class="form-fields"><input type="text" name="note" placeholder="${localize("CURSEBORNE.Armor.NoteHint")}"></div></div>`,
		ok: {
			label: localize("CURSEBORNE.Armor.AddTag"),
			callback: (_event, button) => ({
				id: button.form.elements.tag.value,
				note: button.form.elements.note.value.trim(),
			}),
		},
		rejectClose: false,
	});
	return choice?.id ? choice : null;
}

/**
 * Work out the tag a dropped journal page stands for.
 *
 * @param {object} data - The drop data
 * @returns {Promise<{kind: string, id: string}|null>} The tag kind and ID, if the page is a tag
 */
export async function tagFromDrop(data) {
	if (data?.type !== "JournalEntryPage") return null;
	const page = await foundry.utils.fromUuid(data.uuid);
	const kind = page?.parent?.getFlag(SYSTEM_ID, "rulesJournal");
	const id = page?.getFlag(SYSTEM_ID, "ruleId");
	return kind && id ? { kind, id } : null;
}

/**
 * Add a tag to an item.
 *
 * @param {Item} item - An equipment item
 * @param {{id: string, note: string}} tag - The tag to add
 * @returns {Promise<Item>} The updated item
 */
export function addTag(item, tag) {
	const tags = foundry.utils.deepClone(item.toObject().system.tags);
	tags.push(tag);
	return item.update({ "system.tags": tags });
}

/**
 * Send one of an equipment item's tags to chat.
 *
 * @param {Item} item - An equipment item
 * @param {number} index - The index of the tag on the item
 * @returns {Promise<ChatMessage|undefined>} The created message
 */
export async function sendItemTag(item, index) {
	const tag = item.system.tags[index];
	if (!tag) return;
	const { ChatMessage } = foundry.documents;
	return ChatMessage.implementation.create({
		speaker: ChatMessage.implementation.getSpeaker({ actor: item.actor }),
		content: await getTagHTML(item.system.tagKind, tag.id, tag.note),
	});
}
