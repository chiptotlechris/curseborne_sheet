// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

import { ROLL_TYPE } from "@config/dice.mjs";

/** The trick groups that suit each skill, most relevant first. */
const SKILL_TRICKS = {
	closeCombat: ["combat", "melee", "weapon"],
	rangedCombat: ["combat", "ranged", "weapon"],
	athletics: ["combat", "melee"],
	persuasion: ["influence"],
	empathy: ["influence"],
	leadership: ["influence"],
	culture: ["influence", "investigation"],
	larceny: ["influence", "investigation"],
	enigmas: ["investigation"],
	esoterica: ["investigation"],
	science: ["investigation"],
	medicine: ["investigation"],
	survival: ["investigation"],
	technology: ["investigation"],
};

/** The trick groups that suit social attributes when no skill points elsewhere. */
const SOCIAL_ATTRIBUTES = new Set(["presence", "manipulation", "composure"]);

/**
 * Work out which groups of tricks suit a roll best, most relevant first.
 * Every trick can still be bought; this only decides what is listed at the top.
 *
 * @param {object} roll - The roll data context
 * @returns {string[]} Trick types, most relevant first
 */
export function relevantTrickTypes(roll) {
	const relevant = [];
	const add = (...types) => {
		for (const t of types) if (!relevant.includes(t)) relevant.push(t);
	};

	if (roll.type === ROLL_TYPE.DEFENSE) add("defense");
	if (roll.type === ROLL_TYPE.INTEGRITY) add("integrity");

	let skill = null;
	let attribute = null;
	for (const source of roll.sources ?? []) {
		const value = String(source.value ?? "");
		if (source.type === "skill") skill = /@skills\.(\w+)\./.exec(value)?.[1] ?? skill;
		if (source.type === "attribute") attribute = /@attributes\.(\w+)\./.exec(value)?.[1] ?? attribute;
	}
	if (skill && SKILL_TRICKS[skill]) add(...SKILL_TRICKS[skill]);
	else if (attribute && SOCIAL_ATTRIBUTES.has(attribute)) add("influence");

	// Everything can use the general tricks
	add("general");
	return relevant;
}
