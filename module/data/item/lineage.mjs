// SPDX-FileCopyrightText: © 2025 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: LicenseRef-CopyrightEthaks

import { CurseborneTooltipManager } from "@applications/tooltip.mjs";
import { Path } from "./path.mjs";

export class Lineage extends Path {
	/** @inheritDoc */
	static get metadata() {
		return {
			...super.metadata,
			type: "lineage",
		};
	}

	/** @inheritDoc */
	static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CURSEBORNE.Item.Lineage"];

	/** @inheritDoc */
	static defineSchema() {
		const schema = super.defineSchema();
		const fields = foundry.data.fields;
		schema.damnation = new fields.HTMLField({
			required: true,
			nullable: false,
			initial: "",
		});
		schema.inheritance = new fields.HTMLField({
			required: true,
			nullable: false,
			initial: "",
		});

		// The lineage's special ability, which is switched on for a curse die
		schema.ability = new fields.SchemaField({
			name: new fields.StringField({ required: true, blank: true, initial: "" }),
			// "toggle": on or off; "stack": each use adds a benefit and a bane; "none": reference only
			mode: new fields.StringField({
				required: true,
				initial: "toggle",
				choices: ["toggle", "stack", "none"],
			}),
			cost: new fields.NumberField({ required: true, integer: true, initial: 1, min: 0 }),
			optionLabel: new fields.StringField({ required: true, blank: true, initial: "" }),
			picks: new fields.SchemaField({
				lineage: new fields.NumberField({ required: true, integer: true, initial: 0, min: 0 }),
				family: new fields.NumberField({ required: true, integer: true, initial: 0, min: 0 }),
			}),
			effect: new fields.SchemaField({
				target: new fields.StringField({ required: true, blank: true, initial: "" }),
				enhancement: new fields.NumberField({ required: true, integer: true, initial: 0 }),
				hits: new fields.NumberField({ required: true, integer: true, initial: 0 }),
				armor: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			}),
			description: new fields.HTMLField({ required: true, blank: true, initial: "" }),
			// A few short lines shown before the full rules are expanded
			summary: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
			// A heading for the option lists, when the path's name doesn't fit (e.g. "Weapon tags")
			groupLabel: new fields.StringField({ required: true, blank: true, initial: "" }),
			// Suggested banes for abilities that ask for one
			banes: new fields.ArrayField(
				new fields.SchemaField({
					group: new fields.StringField({ required: true, blank: true, initial: "" }),
					name: new fields.StringField({ required: true, blank: false }),
					status: new fields.StringField({ required: true, blank: true, initial: "" }),
				}),
			),
		});
		return schema;
	}

	/** @inheritDoc */
	async prepareSheetContext(context) {
		await super.prepareSheetContext(context);

		// Torment
		if (this.item.isEmbedded) {
			const torment = this.actor.itemTypes.torment.find(
				(t) => t.system.type === "lineage" && t.system.lineage === this.identifier,
			);
			if (torment) context.torment = torment;
		}
	}

	/** @inheritDoc */
	async _prepareEmbedContext(config, options) {
		const context = await super._prepareEmbedContext(config, options);

		// Torment
		if (this.item.isEmbedded) {
			const torment = this.actor.itemTypes.torment.find(
				(t) => t.system.type === "lineage" && t.system.lineage === this.identifier,
			);
			if (torment) {
				const tooltip = CurseborneTooltipManager.implementation.createPlaceholder({
					uuid: torment.uuid,
					descriptionOnly: torment.system.description?.trim().length > 0,
				});
				context.details.push({
					label: game.i18n.localize("CURSEBORNE.Item.Torment.label.one"),
					valueElement: `<span class="value" data-tooltip-html='${tooltip}'>${torment.name}</span>`,
				});
			}
		}

		return context;
	}
}
