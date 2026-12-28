// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

import { ROLL_TYPE } from "../config/dice.mjs";
import { localize } from "./utils.mjs";

const TYPE_LABELS = {
	[ROLL_TYPE.INITIATIVE]: "CURSEBORNE.Actor.base.FIELDS.initiative.label",
	[ROLL_TYPE.DEFENSE]: "CURSEBORNE.Actor.base.FIELDS.defense.label",
	[ROLL_TYPE.INTEGRITY]: "CURSEBORNE.Actor.base.FIELDS.integrity.label",
};

/**
 * Build the short title shown on a roll's chat card.
 * Initiative, defense and integrity rolls use their own name, equipment rolls use the item's name,
 * everything else uses the skill's name. This is followed by the dice rolled and any bonus hits, e.g. "Mega Gun: 10 (+2)".
 *
 * @param {foundry.abstract.DataModel} data - The roll's data (a CurseborneRollContext)
 * @param {object} options
 * @param {string} options.type - The roll type
 * @param {string} [options.itemName] - The name of the equipment used, if any
 * @param {string} [options.skillLabel] - The label of the rolled skill, if any
 * @returns {string}
 */
export function rollFlavor(data, { type, itemName, skillLabel } = {}) {
	const dice = data.dice;
	// Only the enabled enhancements count (the best non-stacking one plus every stacking one), capped at 5
	const enhancement = Math.min(
		5,
		data.enhancements.contents.reduce((sum, e) => sum + (e.enabled ? Number(e.value) || 0 : 0), 0),
	);
	const bonus = enhancement + (Number(data.advantage) || 0) * 2 + (data.autoHits || 0);
	const suffix = `${dice}${bonus ? `\u00A0(+${bonus})` : ""}`;

	const title =
		itemName || (TYPE_LABELS[type] ? localize(TYPE_LABELS[type]) : skillLabel);
	if (!title) return "";
	return `${title}: ${suffix}`;
}

/**
 * Find the label of the skill a roll uses, without the "+N" the dialog appends to it.
 *
 * @param {foundry.abstract.DataModel} data - The roll's data
 * @param {Actor} actor - The rolling actor
 * @param {typeof foundry.data.fields.DataField} DieSourceField - The die source field class
 * @returns {string}
 */
export function skillLabelOf(data, actor, DieSourceField) {
	const source = data.sources.find((s) => s.type === "skill");
	if (!source) return "";
	const label = DieSourceField.getChoices(source.type, actor).choices.find(
		(c) => c.value === source.value,
	)?.label;
	return (label ?? "").replace(/\s*\+\d+$/, "");
}
