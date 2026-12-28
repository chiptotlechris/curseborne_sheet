// SPDX-FileCopyrightText: © 2025 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: LicenseRef-CopyrightEthaks

import { ROLL_TYPE } from "@config/dice.mjs";
import { CurseborneChatMessage } from "@documents/chat-message.mjs";
import { localize } from "@helpers/utils.mjs";
import { DotsField } from "../fields/dots.mjs";
import { CurseborneActorBase } from "./base.mjs";

/** @import {ActorRollOptions} from "@dice/roll" */

export class Adversary extends CurseborneActorBase {
	/** @inheritDoc */
	static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CURSEBORNE.Actor.Adversary"];

	/** @inheritDoc */
	static defineSchema() {
		const fields = foundry.data.fields;
		const requiredInteger = { required: true, nullable: false, integer: true };
		const requiredString = { required: true, nullable: false, initial: "" };
		const schema = super.defineSchema();

		schema.drive = new fields.HTMLField();

		schema.pools = new fields.SchemaField({
			primary: new fields.SchemaField({
				value: new fields.NumberField({ ...requiredInteger, initial: 0 }),
				categories: new fields.StringField({ initial: "" }),
			}),
			secondary: new fields.SchemaField({
				value: new fields.NumberField({ ...requiredInteger, initial: 0 }),
				categories: new fields.StringField({ initial: "" }),
			}),
			desperation: new fields.SchemaField({
				value: new fields.NumberField({ ...requiredInteger, initial: 0 }),
				categories: new fields.StringField({ initial: "" }),
			}),
		});

		// Actions the adversary gains an enhancement on, such as "Close Combat attacks" and +2
		schema.enhancements = new fields.ArrayField(
			new fields.SchemaField({
				action: new fields.StringField({ ...requiredString }),
				value: new fields.NumberField({ ...requiredInteger, initial: 1, min: 0, max: 5 }),
			}),
		);

		schema.integrity = new fields.NumberField({
			...requiredInteger,
			initial: 0,
		});
		schema.defense = new fields.NumberField({
			...requiredInteger,
			initial: 0,
			min: 0,
		});
		schema.injuries = new DotsField({
			value: { initial: 0 },
			// Allow negative min value to enable injuries lower than what the template provides
			max: { initial: 0, min: -10 },
		});
		schema.armor = new DotsField({
			value: { initial: 0 },
			// Allow negative min value to enable armor lower than what the template provides
			max: { initial: 0, min: -10 },
		});
		schema.initiative = new fields.NumberField({
			...requiredInteger,
			initial: 0,
		});
		schema.special = new fields.StringField();

		return schema;
	}

	/** @inheritDoc */
	prepareDerivedData() {
		super.prepareDerivedData();

		// Armor boxes come only from the best equipped piece of armor; armor does not stack
		const armorBoxes = this.actor.itemTypes.equipment
			.filter((item) => item.system.type === "armor" && item.system.equipped)
			.map((item) => item.system.armor || 0);
		this.armor.max = Math.max(0, ...armorBoxes);

		// Initiative is the desperation pool
		this.initiative = this.pools.desperation.value;

		// Boxes can't go below none
		this.injuries.max = Math.max(0, this.injuries.max);
		this.armor.max = Math.max(0, this.armor.max);
		this.injuries.value = Math.min(this.injuries.value, this.injuries.max);
		this.armor.value = Math.min(this.armor.value, this.armor.max);
	}

	/**
	 * The adversary's listed enhancements are offered in the roll window, ready to be picked.
	 *
	 * @returns {{enhancements: Record<string, object>}}
	 */
	_getAbilityRollModifiers() {
		const enhancements = {};
		this.enhancements.forEach((entry, index) => {
			if (!entry.value) return;
			const id = `adversary-enhancement-${index}`;
			enhancements[id] = {
				id,
				label: entry.action || localize("CURSEBORNE.Actor.Adversary.Enhancement"),
				value: String(entry.value),
				stacking: false,
				hint: entry.action,
			};
		});
		return { enhancements };
	}

	/**
	 * Create a generic pool roll for this adversary.
	 *
	 * @param {Pool} pool - The pool to roll.
	 * @param {ActorRollOptions} options - Additional options for the roll.
	 * @returns {Promise<ActorRollResult>}
	 */
	async roll(pool, options = {}) {
		this._prepareCommonRollOptions(options);

		options.data ??= {};
		options.data.sources = {
			pool: { type: "pool", value: `@pools.${pool}.value` },
		};

		options.dialogOptions ??= {};
		options.dialogOptions.show ??= {};
		options.dialogOptions.show.curseDice = false;

		options.messageData ??= {};
		foundry.utils.mergeObject(options.messageData, {
			speaker: CurseborneChatMessage.getSpeaker({
				token: options.token ?? this.actor.token,
				actor: this.actor,
			}),
		});

		return this._createRoll(ROLL_TYPE.POOL, {
			...options,
		});
	}

	/**
	 * @inheritDoc
	 * @type {CurseborneActorBase["rollInitiative()"]}
	 */
	async rollInitiative(options = {}) {
		options = this._prepareCommonRollOptions(options);

		options.data.sources ??= {};
		options.data.sources = {
			pool: { id: "pool", type: "pool", value: "@pools.desperation.value" },
		};
		options.dialogOptions ??= {};
		options.dialogOptions.show ??= {};
		options.dialogOptions.show.curseDice = false;

		return super.rollInitiative(options);
	}
}
