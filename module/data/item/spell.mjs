// SPDX-FileCopyrightText: © 2025 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: LicenseRef-CopyrightEthaks

import { localize, requiredInteger, toLabelObject } from "../../helpers/utils.mjs";
import { CurseborneItemBase } from "./base.mjs";

/**
 * Get the localized label for a spell or advance cost, e.g. "Bleed 1 additional Curse Die".
 *
 * @param {{ type: string, value: number, additional?: boolean }} cost - The cost to describe
 * @returns {string} The cost label
 */
export function costLabel({ type, value, additional = false }) {
	const stringPath =
		type === "hold"
			? additional
				? "HoldXAdditional"
				: "HoldX"
			: additional
				? "BleedXAdditional"
				: "BleedX";
	return localize(`CURSEBORNE.Item.Spell.FIELDS.cost.${stringPath}`, { value, _count: value });
}

export class Spell extends CurseborneItemBase {
	static get metadata() {
		return {
			...super.metadata,
			type: "spell",
		};
	}

	/** @inheritDoc */
	static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CURSEBORNE.Item.Spell"];

	/** @inheritDoc */
	static defineSchema() {
		const fields = foundry.data.fields;
		const schema = super.defineSchema();

		schema.type = new fields.StringField({ required: true, initial: "base" });

		// Advances embedded directly in this spell, each of which can be ticked off as owned
		// on an actor's copy of the spell. Like a spell, an advance can have a cost and attunements.
		schema.advanceList = new fields.ArrayField(
			new fields.SchemaField({
				name: new fields.StringField({ required: true, blank: true, initial: "" }),
				entanglement: new fields.NumberField({
					required: true,
					nullable: true,
					integer: true,
					min: 0,
					initial: null,
				}),
				cost: new fields.SchemaField({
					type: new fields.StringField({
						required: true,
						blank: false,
						choices: toLabelObject(curseborne.config.spellCostTypes),
						initial: "bleed",
					}),
					value: new fields.NumberField({ ...requiredInteger, initial: 0 }),
					additional: new fields.BooleanField({ required: true, initial: false }),
				}),
				attunements: new fields.SetField(new fields.StringField({ required: true, blank: false })),
				description: new fields.HTMLField({ trim: true, textSearch: true }),
				owned: new fields.BooleanField({ required: true, initial: false }),
			}),
		);

		schema.cost = new fields.SchemaField({
			type: new fields.StringField({
				required: true,
				blank: false,
				choices: toLabelObject(curseborne.config.spellCostTypes),
				initial: "bleed",
			}),
			value: new fields.NumberField({
				...requiredInteger,
				initial: 0,
			}),
		});

		schema.group = new fields.StringField({
			required: true,
			blank: false,
			initial: "emotionalManipulation",
			choices: () => {
				// Generate a Record<Group, Label>, where group is the key of a practice's group, and label is the localized label for that group.
				const practices = {};
				for (const [practiceId, { label: practiceLabel, groups = {} }] of Object.entries(
					curseborne.config.practices,
				)) {
					for (const [groupId, { label }] of Object.entries(groups)) {
						practices[groupId] = {
							label: game.i18n?.localize(label) ?? label,
							group: game.i18n?.localize(practiceLabel) ?? practiceId,
						};
					}
				}
				return practices;
			},
		});

		schema.attunements = new fields.SetField(
			new fields.StringField({
				required: true,
				blank: false,
				// choices: () => {
				// 	const { base, targeted } = Object.entries(curseborne.config.attunements).reduce(
				// 		(acc, [key, value]) => {
				// 			if (value.targets?.length) acc.targeted[key] = value;
				// 			else acc.base[key] = value;
				// 			return acc;
				// 		},
				// 		{ base: {}, targeted: {} },
				// 	);
				// },
			}),
		);

		return schema;
	}

	/** @inheritDoc */
	static migrateData(source) {
		// Migrate old `practice` field to `group` field
		/** TODO: @deprecated since vNEXT */
		if (source.practice && !source.group) {
			source.group = source.practice;
			delete source.practice;
		}
		return super.migrateData(source);
	}

	/**
	 * Clicking a spell sends its card, including its text, to chat.
	 *
	 * @param {object} [_options] - Roll options, unused for spells
	 * @returns {Promise<CurseborneChatMessage>} The created chat message
	 */
	async roll(_options = {}) {
		return this.displayCard();
	}

	/**
	 * Build the HTML for one embedded advance, used for its hover tooltip and when sending it to chat.
	 *
	 * @param {number} index - The index of the advance in {@linkcode advanceList}
	 * @returns {Promise<string>} The advance card HTML
	 */
	async getAdvanceHTML(index) {
		const advance = this.advanceList[index];
		if (!advance) return "";
		const { TextEditor } = foundry.applications.ux;

		// Same layout as the spell's own tooltip: header, details, and description
		const details = [{ label: "TYPES.Item.spell", value: this.parent.name }];
		if (advance.entanglement) {
			details.push({ label: "CURSEBORNE.Entanglement", value: advance.entanglement });
		}
		if (advance.cost.value) {
			const pill = await TextEditor.implementation.enrichHTML(
				`[[/${advance.cost.type} ${advance.cost.value}]]`,
			);
			const extra = advance.cost.additional
				? ` <span class="value">${localize("CURSEBORNE.Item.Spell.Additional")}</span>`
				: "";
			details.push({
				label: "CURSEBORNE.Item.Spell.FIELDS.cost.type.label",
				valueElement: `<span class="value flexrow">${pill}${extra}</span>`,
			});
		}
		if (advance.attunements.size) {
			details.push({
				label: "CURSEBORNE.Item.Spell.FIELDS.attunements.label",
				value: game.i18n.getListFormatter({ type: "conjunction", style: "narrow" }).format(
					[...advance.attunements].map((a) => {
						const label = curseborne.config.attunements[a]?.label;
						return label ? game.i18n.localize(label) : a;
					}),
				),
			});
		}

		const context = {
			img: this.parent.img,
			title: advance.name,
			subtitle: localize("CURSEBORNE.Item.Spell.Advance"),
			details,
			enriched: [
				{
					label: localize("CURSEBORNE.Item.Tabs.description"),
					classes: "description",
					enriched: await TextEditor.implementation.enrichHTML(advance.description, {
						relativeTo: this.parent,
					}),
				},
			],
		};
		const html = await foundry.applications.handlebars.renderTemplate(
			this.constructor.metadata.embedTemplate,
			context,
		);
		return `<div class="curseborne tooltip item-tooltip curseborne-tooltip">${html}</div>`;
	}

	/**
	 * Get the complete cost label for this spell.
	 *
	 * @type {string}
	 */
	get costLabel() {
		return costLabel(this.cost);
	}

	/**
	 * The overall practice of the spell, i.e. which practice its group belongs to.
	 *
	 * @type {keyof typeof curseborne.config.practices}
	 */
	get practice() {
		return Object.entries(curseborne.config.practices).find(
			([_, practice]) => this.group in practice.groups,
		)?.[0];
	}

	static get practices() {
		// Generate a Record<Group, Label>, where Group is the key of a practice's group, and label is the localized label for that group.
		const practices = {};
		for (const [practiceId, { label: practiceLabel, groups = {} }] of Object.entries(
			curseborne.config.practices,
		)) {
			for (const [groupId, { label }] of Object.entries(groups)) {
				practices[groupId] = {
					label: game.i18n?.localize(label) ?? label,
					group: game.i18n?.localize(practiceLabel) ?? practiceId,
				};
			}
		}
		return practices;
	}

	/** @inheritDoc */
	async prepareSheetContext(context) {
		await super.prepareSheetContext(context);

		context.costTypes = Object.entries(curseborne.config.spellCostTypes).map(([id, { label }]) => ({
			id,
			label: game.i18n.localize(label),
		}));
		context.advanceList = this.advanceList.map((advance, index) => ({
			...advance,
			index,
			attunementsText: [...advance.attunements].join(", "),
			costTypes: context.costTypes.map((t) => ({ ...t, selected: t.id === advance.cost.type })),
		}));

		context.practice = {
			field: new foundry.data.fields.StringField({
				label: "CURSEBORNE.Item.Spell.FIELDS.practice.label",
				choices: toLabelObject(curseborne.config.practices),
			}),
			value: game.i18n.localize(curseborne.config.practices[this.practice]?.label ?? this.practice),
		};
	}

	/** @inheritDoc */
	async _prepareEmbedContext(config, options) {
		const context = await super._prepareEmbedContext(config, options);

		// Add the spell's practice and group as details
		if (this.group) {
			const { label, group } = this.constructor.practices[this.group];
			const value = [group, label].join(" — ");
			context.details.push({
				label: game.i18n.localize("CURSEBORNE.Item.Spell.FIELDS.practice.label"),
				value,
			});
		}

		// Add cost
		if (this.cost.value) {
			const enrichedCost = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
				`[[/${this.cost.type} ${this.cost.value}]]`,
			);
			const valueElement = `<span class="value flexrow">${enrichedCost}</span>`;
			context.details.push({
				label: game.i18n.localize("CURSEBORNE.Item.Spell.FIELDS.cost.type.label"),
				valueElement,
			});
		}

		if (this.attunements.size) {
			context.details.push({
				label: this.schema.fields.attunements.label,
				value: game.i18n.getListFormatter({ type: "conjunction", style: "narrow" }).format(
					this.attunements.map((attunement) => {
						const label = curseborne.config.attunements[attunement]?.label;
						return game.i18n.localize(label) ?? attunement;
					}),
				),
			});
		}

		// Embedded advances
		if (this.advanceList.length) {
			context.details.push({
				label: game.i18n.localize("CURSEBORNE.Item.Spell.Advances"),
				value: this.advanceList
					.map((a) => (a.entanglement ? `${a.name} (${a.entanglement})` : a.name))
					.join(", "),
			});
		}

		return context;
	}
}
