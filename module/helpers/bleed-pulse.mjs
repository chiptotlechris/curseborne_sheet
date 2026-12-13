// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

import { SYSTEM_ID } from "./utils.mjs";

/**
 * Show a brief red pulse around the edges of the screen, stronger the fewer Curse Dice remain.
 *
 * @param {number} remaining - The number of Curse Dice left after bleeding
 */
export function showBleedPulse(remaining) {
	if (!game.settings.get(SYSTEM_ID, "bleedPulse")) return;

	// Only ever show one pulse at a time
	document.querySelector(".curseborne-bleed-pulse")?.remove();

	const intensity = remaining <= 0 ? "empty" : remaining === 1 ? "high" : "low";
	const pulse = document.createElement("div");
	pulse.classList.add("curseborne-bleed-pulse");
	pulse.dataset.intensity = intensity;
	pulse.addEventListener("animationend", () => pulse.remove(), { once: true });
	// Safety net in case the animation never runs, e.g. when the tab is in the background
	setTimeout(() => pulse.remove(), 4000);
	document.body.append(pulse);
}

/**
 * Show the pulse on every client whenever an actor bleeds Curse Dice.
 * The `curseborneBleed` update option is sent along with the update to all clients.
 *
 * @param {Actor} actor - The updated actor
 * @param {object} _changes - The changes made
 * @param {object} options - The update options
 */
export function onUpdateActor(actor, _changes, options) {
	if (!options?.curseborneBleed) return;
	showBleedPulse(actor.system?.curseDice?.value ?? 0);
}
