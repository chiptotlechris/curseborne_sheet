// SPDX-FileCopyrightText: © 2025 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: LicenseRef-CopyrightEthaks

import { getRulesPage } from "@helpers/rules-text.mjs";
import { requiredInteger, toLabelObject } from "@helpers/utils.mjs";
import { CollectionField } from "@models/fields/object.mjs";
import { Complication, Enhancement } from "@models/modifiers.mjs";
import { CurseborneItemBase } from "./base.mjs";

/** The kind of tag each type of equipment can have. */
export const EQUIPMENT_TAG_KINDS = { weapon: "weaponTags", tool: "toolTags", armor: "armorTags", roll: "weaponTags" };

/** Skills an item can be associated with; close and ranged combat come first. */
export const EQUIPMENT_SKILLS = {
	closeCombat: "Close Combat",
	rangedCombat: "Ranged Combat",
	artistry: "Artistry",
	athletics: "Athletics",
	culture: "Culture",
	empathy: "Empathy",
	enigmas: "Enigmas",
	esoterica: "Esoterica",
	larceny: "Larceny",
	leadership: "Leadership",
	medicine: "Medicine",
	persuasion: "Persuasion",
	pilot: "Pilot",
	science: "Science",
	survival: "Survival",
	technology: "Technology",
};

export class Equipment extends CurseborneItemBase {
	/** @inheritDoc */
	static get metadata() {
		return {
			...super.metadata,
			type: "equipment",
			identifierCollectionName: "equipment",
		};
	}

	/** @inheritDoc */
	static LOCALIZATION_PREFIXES = ["CURSEBORNE.Item.Equipment"];

	/** @inheritDoc */
	static defineSchema() {
		const fields = foundry.data.fields;
		const schema = super.defineSchema();

		schema.type = new fields.StringField({
			required: true,
			choices: () => toLabelObject(curseborne.config.equipmentTypes),
			initial: () => Object.keys(curseborne.config.equipmentTypes)[0],
		});
		schema.equipped = new fields.BooleanField({ initial: true });

		schema.enhancements = new CollectionField(new fields.EmbeddedDataField(Enhancement));
		schema.complications = new CollectionField(new fields.EmbeddedDataField(Complication));

		schema.armor = new fields.NumberField({
			required: true,
			integer: true,
			min: 0,
		});

		// The skill that is rolled by default when this item is used
		schema.skill = new fields.StringField({ required: true, blank: true, initial: "" });

		// Adversaries roll one of their pools instead of a skill
		schema.pool = new fields.StringField({
			required: true,
			blank: false,
			choices: ["primary", "secondary", "desperation"],
			initial: "primary",
		});

		// Custom rolls can also name an attribute that is rolled along with the skill
		schema.attribute = new fields.StringField({ required: true, blank: true, initial: "" });

		// Whether this item's enhancement adds to the best non-stacking enhancement (custom rolls)
		schema.stacking = new fields.BooleanField({ required: true, initial: false });

		// Custom rolls can also carry the double-hit threshold and advantage the roll window starts with
		schema.double = new fields.NumberField({ required: true, integer: true, choices: [8, 9, 10], initial: 10 });
		schema.advantage = new fields.NumberField({ required: true, integer: true, min: 0, max: 3, initial: 0 });

		// Tags, picked from the imported tag journals
		schema.tags = new fields.ArrayField(
			new fields.SchemaField({
				id: new fields.StringField({ required: true, blank: false }),
				note: new fields.StringField({ required: true, blank: true, initial: "" }),
			}),
		);

		schema.enhancement = new fields.NumberField({
			...requiredInteger,
			min: 0,
			initial: 1,
		});

		return schema;
	}

	/** @inheritDoc */
	prepareBaseData() {
		super.prepareBaseData();

		if (this.type !== "armor") {
			this.armor = 0;
		}
	}

	/** @inheritDoc */
	prepareDerivedData() {
		super.prepareDerivedData();

		if (this.type !== "armor" && this.enhancement) {
			const hint = game.i18n.localize(
				`CURSEBORNE.Item.Equipment.FIELDS.enhancement.${this.type.capitalize()}Hint`,
			);
			this.enhancements.set(
				"enhancement",
				new Enhancement(
					{
						id: "enhancement",
						value: this.enhancement,
						stacking: this.type === "roll" && this.stacking,
						label: this.parent.name,
						hint,
					},
					{ parent: this },
				),
			);
		}
	}

	/**
	 * The kind of tags this item can have.
	 *
	 * @type {string}
	 */
	get tagKind() {
		return EQUIPMENT_TAG_KINDS[this.type] ?? "weaponTags";
	}

	/**
	 * The item's tags prepared for display.
	 *
	 * @type {{index: number, id: string, label: string}[]}
	 */
	get tagContext() {
		return this.tags.map((tag, index) => {
			const name = getRulesPage(this.tagKind, tag.id)?.name ?? tag.id;
			return { index, id: tag.id, label: tag.note ? `${name} (${tag.note})` : name };
		});
	}

	/**
	 * Whether the number of tags is within what is normal, over it, or beyond the maximum.
	 * Tools have no limit.
	 *
	 * @type {"" | "warn" | "over"}
	 */
	get tagState() {
		if (this.type === "tool" || this.type === "roll") return "";
		return this.tags.length > 4 ? "over" : this.tags.length > 2 ? "warn" : "";
	}

	/**
	 * Roll the skill associated with this item, with the item's enhancement preselected.
	 * The roll window still allows changing the skill and everything else.
	 *
	 * @param {object} [options] - Additional roll options
	 * @returns {Promise<unknown>} The roll
	 */
	async roll(options = {}) {
		const actor = this.actor;
		if (!actor) return;
		const choices = actor.system._getModifierChoices("enhancements");
		const own = this.enhancements.get("enhancement");
		const choice =
			(own?.slug && choices[own.slug]) ||
			Object.values(choices).find((c) => c.label === this.parent.name);

		const data = {};
		if (choice) data.enhancements = { [choice.id]: choice };
		if (this.type === "roll") {
			if (this.double !== 10) data.double = this.double;
			if (this.advantage) data.advantage = this.advantage;
		}
		// Adversaries roll their primary pool, with the item's enhancement
		if (actor.type === "adversary") {
			return actor.system.roll(this.pool || "primary", {
				...options,
				itemName: this.parent.name,
				data: { ...options.data, ...data },
			});
		}
		const sources = [this.type === "roll" ? this.attribute : "", this.skill].filter((s) => s);
		return actor.system.roll(sources, {
			...options,
			itemName: this.parent.name,
			data: { ...options.data, ...data },
		});
	}

	/** @inheritDoc */
	async prepareSheetContext(context) {
		await super.prepareSheetContext?.(context);
		const actorSkills = this.actor?.system.skills ?? {};
		context.skillChoices = Object.fromEntries(
			Object.entries(EQUIPMENT_SKILLS).map(([id, label]) => [id, actorSkills[id]?.parent?.name ?? label]),
		);
		context.armorChoices = [0, 1, 2, 3].map((value) => ({ value, active: value === (this.armor || 0) }));
		context.itemTags = this.tagContext;
		context.tagState = this.tagState;
		context.tagLimited = this.type !== "tool" && this.type !== "roll";
		context.isCustomRoll = this.type === "roll";
		context.isAdversaryItem = this.actor?.type === "adversary";
		context.poolChoices = Object.fromEntries(
			["primary", "secondary", "desperation"].map((pool) => [
				pool,
				game.i18n.localize(`CURSEBORNE.Actor.Adversary.FIELDS.pools.${pool}.label`),
			]),
		);
		context.doubleOptions = [8, 9, 10].map((value) => ({
			value,
			label: `${value}s`,
			selected: this.double === value,
			tooltip: game.i18n.format("CURSEBORNE.DICE.DoubleTooltip", { value }),
		}));
		context.noAdvantage = !this.advantage;
		context.advantageOptions = [1, 2, 3].map((value) => ({
			value,
			label: `x${value}`,
			selected: this.advantage === value,
			tooltip: game.i18n.format("CURSEBORNE.DICE.AdvantageTooltip", { value }),
		}));
		context.attributeChoices = Object.fromEntries(
			Object.entries(curseborne.config.attributes).map(([id, { label }]) => [id, game.i18n.localize(label)]),
		);
	}

	/** @inheritDoc */
	get isActive() {
		if (!this.actor) return super.isActive;
		return this.equipped;
	}

	/** @inheritDoc */
	async _prepareEmbedContext(config, options) {
		const context = await super._prepareEmbedContext(config, options);

		if (this.type !== "armor" && this.armor) {
			context.details.push({
				label: game.i18n.localize("CURSEBORNE.Item.Equipment.FIELDS.armor.label"),
				value: this.armor,
			});
		}

		if (this.type !== "armor" && this.enhancement) {
			context.details.push({
				label: game.i18n.localize("CURSEBORNE.Item.Equipment.FIELDS.enhancement.label"),
				value: this.enhancement,
			});
		}

		return context;
	}
}
