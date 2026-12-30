// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

import { SYSTEM_ID } from "./utils.mjs";

/**
 * Whether an accursed is in Damnation: out of Curse Dice, or with a toggled lineage ability switched on.
 *
 * @param {Actor} actor - The actor to check
 * @returns {boolean}
 */
export function isDamned(actor) {
	const system = actor.system;
	if (system.curseDice.value <= 0) return true;
	const ability = actor.itemTypes.lineage?.[0]?.system.ability;
	return ability?.mode === "toggle" && !!system.abilityActive;
}

/**
 * Swap the image of an accursed's tokens for their Damnation Token while they are damned,
 * and back again afterwards. Without a Damnation Token image, nothing changes.
 *
 * @param {Actor} actor - The updated actor
 * @param {object} changed - The changes made to it
 */
export async function onUpdateActor(actor, changed) {
	if (actor.type !== "accursed") return;
	if (game.users.activeGM?.id !== game.user.id) return;
	const system = changed.system ?? {};
	if (!("curseDice" in system || "abilityActive" in system || "damnationImg" in system)) return;

	const image = actor.system.damnationImg;
	const wanted = image && isDamned(actor) ? image : null;
	for (const token of actor.getActiveTokens(false, true)) {
		const current = token.texture.src;
		const normal = token.getFlag(SYSTEM_ID, "normalImg");
		if (wanted) {
			if (current === wanted) continue;
			const update = { "texture.src": wanted };
			if (!normal) update[`flags.${SYSTEM_ID}.normalImg`] = current;
			await token.update(update);
		} else if (normal) {
			await token.update({ "texture.src": normal, [`flags.${SYSTEM_ID}.-=normalImg`]: null });
		}
	}
}
