// SPDX-FileCopyrightText: © 2025 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: LicenseRef-CopyrightEthaks

import { requiredInteger, SYSTEM_ID, toLabelObject } from "./helpers/utils.mjs";

export function registerSettings() {
	// Momentum
	game.settings.register("curseborne", "momentum", {
		scope: "world",
		config: false,
		onChange: () => foundry.applications.instances.get("curseborne-momentum")?.render(),
		type: new foundry.data.fields.NumberField({
			...requiredInteger,
			initial: 0,
			step: 1,
		}),
	});
	game.settings.register(SYSTEM_ID, "momentumConfirmation", {
		name: "CURSEBORNE.Settings.MomentumConfirmation.Name",
		hint: "CURSEBORNE.Settings.MomentumConfirmation.Hint",
		scope: "world",
		config: true,
		type: new foundry.data.fields.StringField({
			blank: false,
			required: true,
			initial: "all",
			choices: () =>
				toLabelObject({
					all: "CURSEBORNE.Settings.MomentumConfirmation.Choices.all",
					gain: "CURSEBORNE.Settings.MomentumConfirmation.Choices.gain",
					none: "CURSEBORNE.Settings.MomentumConfirmation.Choices.none",
				}),
		}),
	});

	// Bleed pulse
	game.settings.register(SYSTEM_ID, "bleedPulse", {
		name: "CURSEBORNE.Settings.BleedPulse.Name",
		hint: "CURSEBORNE.Settings.BleedPulse.Hint",
		scope: "client",
		config: true,
		type: new foundry.data.fields.BooleanField({ initial: true }),
	});

	// Curseborne logo shown in the sheet header (a URL or a path in your assets)
	game.settings.register(SYSTEM_ID, "logoUrl", {
		name: "CURSEBORNE.Settings.LogoUrl.Name",
		hint: "CURSEBORNE.Settings.LogoUrl.Hint",
		scope: "world",
		config: true,
		type: new foundry.data.fields.StringField({ required: false, blank: true, initial: "https://assets.forge-vtt.com/68dfe75c28e91c3cf5fb646f/assets/curseborne/Icons/cblogo.png" }),
		onChange: () => {
			for (const app of foundry.applications.instances.values()) {
				if (app.document?.documentName === "Actor") app.render();
			}
		},
	});

	// Icons for status effects, set by the "Apply Status Icons" macro: { statusId: path }
	game.settings.register(SYSTEM_ID, "statusIcons", {
		scope: "world",
		config: false,
		type: new foundry.data.fields.ObjectField({ initial: {} }),
		onChange: () => applyStatusIcons(),
	});
}

/**
 * Give the status effects the icons stored in the `statusIcons` setting.
 * Runs once the world is ready, and again whenever the setting changes.
 */
export function applyStatusIcons() {
	const icons = game.settings.get(SYSTEM_ID, "statusIcons") ?? {};
	for (const status of CONFIG.statusEffects) {
		if (icons[status.id]) status.img = icons[status.id];
	}
}
