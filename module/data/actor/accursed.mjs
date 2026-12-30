// SPDX-FileCopyrightText: © 2025 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: LicenseRef-CopyrightEthaks

import { ROLL_TYPE } from "@config/dice.mjs";
import { localize } from "@helpers/utils.mjs";
import { DotsField } from "@models/fields/dots.mjs";
import { CurseborneActorBase } from "./base.mjs";

/** @import { ActorRollResult, ActorRollOptions } from "@dice/roll" */

export class Accursed extends CurseborneActorBase {
	/** @inheritDoc */
	static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CURSEBORNE.Actor.Accursed"];

	/** @inheritDoc */
	static defineSchema() {
		const fields = foundry.data.fields;
		const requiredInteger = { required: true, nullable: false, integer: true };
		const schema = super.defineSchema();

		schema.attributes = new fields.SchemaField(
			Object.entries(curseborne.config.attributes).reduce((attributes, [id, attribute]) => {
				attributes[id] = new DotsField(
					{ max: 5, value: { initial: 1 } },
					{ label: attribute.label },
				);
				return attributes;
			}, {}),
			{ required: true },
		);

		// Treat injuries like a vector, derive injury level from value
		schema.injuries = new DotsField({ value: { initial: 7 }, max: 7 }, { required: true });

		schema.aspirations = new fields.SchemaField({
			short1: new fields.StringField({ required: true, blank: true }),
			short2: new fields.StringField({ required: true, blank: true }),
			long: new fields.StringField({ required: true, blank: true }),
		});

		schema.major = new fields.ForeignDocumentField(foundry.documents.Item, {
			idOnly: true,
		});

		schema.entanglement = new DotsField(
			{ max: 4 },
			{ required: true, label: "CURSEBORNE.Entanglement" },
		);

		schema.curseDice = new DotsField(
			{ max: 5 },
			{ required: true, label: "CURSEBORNE.CurseDice.other" },
		);

		// The number of armor boxes, chosen on the sheet, and the tags of the armor
		schema.armorRating = new fields.NumberField({
			...requiredInteger,
			initial: 0,
			min: 0,
			max: 3,
		});
		schema.armorTags = new fields.ArrayField(
			new fields.SchemaField({
				id: new fields.StringField({ required: true, blank: false }),
				note: new fields.StringField({ required: true, blank: true, initial: "" }),
			}),
		);

		// The image a token shows while its owner is in Damnation
		schema.damnationImg = new fields.StringField({ required: true, blank: true, initial: "" });

		// The lineage ability: whether it is on, the options chosen ("lineage:id" or "family:id"),
		// and, for abilities that stack, each use with its benefit and bane
		schema.abilityActive = new fields.BooleanField({ required: true, initial: false });
		// An option taken twice appears twice
		schema.abilityPicks = new fields.ArrayField(new fields.StringField({ required: true, blank: false }));
		schema.abilityInstances = new fields.ArrayField(
			new fields.SchemaField({
				option: new fields.StringField({ required: true, blank: true, initial: "" }),
				bane: new fields.StringField({ required: true, blank: true, initial: "" }),
			}),
		);

		// The initiative score: the hits of the latest initiative roll, which can also be set by hand
		schema.initiativeScore = new fields.NumberField({
			...requiredInteger,
			initial: 0,
			min: 0,
		});

		schema.xp = new fields.SchemaField({
			current: new fields.NumberField({
				...requiredInteger,
				initial: 0,
				min: 0,
			}),
			// A record of XP earned and spent, newest last
			log: new fields.ArrayField(
				new fields.SchemaField({
					type: new fields.StringField({
						required: true,
						blank: false,
						choices: ["gain", "spend"],
						initial: "gain",
					}),
					amount: new fields.NumberField({ ...requiredInteger, initial: 1, min: 1 }),
					note: new fields.StringField({ required: true, blank: true, initial: "" }),
					timestamp: new fields.NumberField({ ...requiredInteger, initial: () => Date.now() }),
				}),
			),
		});

		// Optional UI flags persisted on the character
		schema.ui = new fields.SchemaField({
			showToken: new fields.BooleanField({ initial: false }),
			spellSorting: new fields.StringField({
				required: true,
				blank: false,
				initial: "grouped",
				choices: {
					grouped: "CURSEBORNE.Item.Spell.SORTING.grouped",
					flat: "CURSEBORNE.Item.Spell.SORTING.flat",
				},
			}),
		});

		return schema;
	}

	/** @type {LineageItem | undefined} */
	get lineage() {
		return this.parent.itemTypes.lineage[0];
	}

	/** @type {FamilyItem | undefined} */
	get family() {
		return this.parent.itemTypes.family[0];
	}

	/** @type {RoleItem | undefined} */
	get role() {
		return this.parent.itemTypes.role[0];
	}

	/* --------------------------------------------------------------------------------------------- */
	/*                                       Lifecycle Events                                        */
	/* --------------------------------------------------------------------------------------------- */

	/** @inheritDoc */
	async _preCreate(data, options, user) {
		const allowed = await super._preCreate(data, options, user);
		if (allowed === false) return false;

		// Add default skills as per config unless a skill with a similar ID is already present
		const skillConfigs = curseborne.config.skills;
		const existingSkills = this.parent.items
			.filter((i) => i.type === "skill")
			.map((i) => i.system.identifier);
		const skills = (
			await Promise.all(
				Object.entries(skillConfigs).map(async ([key, skillConfig]) => {
					let { id, ...data } = skillConfig;
					if (!id) id = key;
					if (existingSkills.includes(id)) return null;
					if (data.uuid) data = await foundry.utils.fromUuid(data.uuid)?.toObject();
					else
						data = new foundry.documents.Item.implementation({
							type: "skill",
							...data,
						}).toObject();
					data.name = game.i18n.localize(data.name);
					return data;
				}),
			)
		).filter((s) => s);

		// Add token settings
		const prototypeToken = foundry.utils.mergeObject(
			{ actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			data?.prototypeToken || {},
		);

		this.parent.updateSource({
			prototypeToken,
			items: [...this.parent.items.map((i) => i.toObject()), ...skills],
		});
	}

	/* --------------------------------------------------------------------------------------------- */
	/*                                       Data Preparation                                        */
	/* --------------------------------------------------------------------------------------------- */

	/** @inheritDoc */
	prepareBaseData() {
		super.prepareBaseData();

		// 5 curse dice by default, 7 at entanglement 2 and 3, 9 at entanglement 4
		// TODO: Re-visit scaling when higher entanglement levels are possible
		this.curseDice.max = 5 + Math.floor(this.entanglement.value / 2) * 2;

		this._prepareInjuries();
	}

	_prepareInjuries() {
		const { value } = this.injuries;
		this.injuries.level = null;
		const injuryLevels = curseborne.config.injuryLevels;

		let currentRequired = Object.values(injuryLevels).reduce((acc, config) => acc + config.size, 0);
		// Start from the most severe level; if the current injuries are below the counter, it applies;
		// otherwise, move to the next level
		for (const [level, config] of Object.entries(injuryLevels)) {
			currentRequired -= config.size;
			if (value <= currentRequired) {
				this.injuries.level = level;
			}
		}

		// Set injury dice based on level
		this.injuries.dice = curseborne.config.injuryLevels[this.injuries.level]?.dice || 0;

		// If Near Death, add a stacking enhancement of +2 to all rolls; dice are handled in roll initialization
		if (this.injuries.level === "nearDeath") {
			this.modifiers.enhancements.set("nearDeath", {
				id: "nearDeath",
				value: 2,
				stacking: true,
				label: localize("CURSEBORNE.INJURIES.NearDeath"),
				active: true,
			});
		}
	}

	/**
	 * The effects of the lineage ability and the options chosen for it, while the ability is on.
	 *
	 * @returns {{key: string, label: string, effect: {target: string, enhancement: number, hits: number, armor: number}}[]}
	 */
	getAbilityEffects() {
		const lineage = this.actor.itemTypes.lineage[0];
		const family = this.actor.itemTypes.family[0];
		const ability = lineage?.system.ability;
		if (!ability?.name || ability.mode === "none") return [];
		const stack = ability.mode === "stack";
		if (stack ? !this.abilityInstances.length : !this.abilityActive) return [];

		const has = (e) => e && (e.enhancement || e.hits || e.armor);
		const out = [];
		if (has(ability.effect)) out.push({ key: "ability", label: ability.name, effect: ability.effect });
		if (stack) {
			this.abilityInstances.forEach((instance, i) => {
				const option = lineage.system.shifts.find((s) => s.id === instance.option);
				if (has(option?.effect)) out.push({ key: `${option.id}-${i}`, label: option.name, effect: option.effect });
			});
		} else {
			for (const [source, path] of [["lineage", lineage], ["family", family]]) {
				for (const option of path?.system.shifts ?? []) {
					if (!has(option.effect)) continue;
					const taken = this.abilityPicks.filter((k) => k === `${source}:${option.id}`).length;
					for (let n = 0; n < taken; n++) {
						out.push({ key: `${source}-${option.id}-${n}`, label: option.name, effect: option.effect });
					}
				}
			}
		}
		return out;
	}

	/**
	 * Enhancement choices and automatic hits that the lineage ability adds to a roll.
	 * Choices that suit the roll are preselected; the rest can still be added in the roll window.
	 *
	 * @param {string} type - The type of roll
	 * @param {object} data - The roll's data
	 * @returns {{enhancements: Record<string, object>, autoHits: number}} The modifiers
	 */
	_getAbilityRollModifiers(type, data) {
		const effects = this.getAbilityEffects();
		const result = { enhancements: {}, autoHits: 0 };
		if (!effects.length) return result;

		// Work out what kind of roll this is, as far as the sources chosen so far tell
		const categories = new Set();
		if (type === "defense") categories.add("defense");
		const socialSkills = ["persuasion", "empathy", "leadership", "culture"];
		for (const source of Object.values(data.sources ?? {})) {
			const value = String(source?.value ?? "");
			const attribute = /@attributes\.(\w+)\./.exec(value)?.[1];
			const skill = /@skills\.(\w+)\./.exec(value)?.[1];
			const group = attribute && curseborne.config.attributes[attribute]?.group;
			if (group) categories.add(group);
			if (group === "social" || socialSkills.includes(skill)) categories.add("influence");
		}
		const applies = (target) => !target || target === "all" || (target !== "intimidation" && categories.has(target));

		for (const { key, label, effect } of effects) {
			if (effect.enhancement) {
				const id = `ability-${key}`;
				result.enhancements[id] = {
					id,
					label,
					hint: effect.target ? `${label} (${effect.target})` : label,
					value: String(effect.enhancement),
					stacking: true,
					active: applies(effect.target),
				};
			}
			if (effect.hits && applies(effect.target)) result.autoHits += effect.hits;
		}
		return result;
	}

	/** @inheritDoc */
	prepareDerivedData() {
		super.prepareDerivedData();

		// Armor boxes come from the best equipped piece of armor; armor does not stack
		const armorBoxes = this.actor.itemTypes.equipment
			.filter((item) => item.system.type === "armor" && item.system.equipped)
			.map((item) => item.system.armor || 0);
		this.armor.max += Math.max(0, ...armorBoxes);
		// Natural armor from the lineage ability
		this.armor.max += this.getAbilityEffects().reduce((sum, { effect }) => sum + (effect.armor || 0), 0);

		// Prepare Initiative data
		this.initiative ??= {};
		// Determine pool: higher of either (Athletics + Cunning) or (Empathy + Dexterity);
		// if a skill is a path skill, add injury dice for comparison (and separately as boolean to data)
		const athleticsSkill = this.skills.athletics;
		const athletics = {
			dice: athleticsSkill?.dots.value || 0,
			injury: athleticsSkill?.isPathSkill ? this.injuries.dice : 0,
		};
		athletics.total = athletics.dice + athletics.injury;

		const empathySkill = this.skills.empathy;
		const empathy = {
			dice: empathySkill?.dots.value || 0,
			injury: empathySkill?.isPathSkill ? this.injuries.dice : 0,
		};
		empathy.total = empathy.dice + empathy.injury;

		const cunning = this.attributes.cunning?.value || 0;
		const dexterity = this.attributes.dexterity?.value || 0;

		const pool = athletics.total + cunning >= empathy.total + dexterity ? "athletics" : "empathy";
		this.initiative.skill = pool === "athletics" ? "athletics" : "empathy";
		this.initiative.attribute = pool === "athletics" ? "cunning" : "dexterity";
		this.initiative.injuryDice = pool === "athletics" ? athletics.injury : empathy.injury;
		this.initiative.dice =
			pool === "athletics" ? athletics.total + cunning : empathy.total + dexterity;
	}

	/* --------------------------------------------------------------------------------------------- */
	/*                                            Rolling                                            */
	/* --------------------------------------------------------------------------------------------- */

	/** @inheritDoc */
	_prepareCommonRollOptions(options) {
		super._prepareCommonRollOptions(options);
		options.data.curseDice ??= this.curseDice.value;
		return options;
	}

	/**
	 * Creates a new generic roll of a specific type for this actor, or updates the in-progress one for that type.
	 *
	 * @param {string | string[]} sources - The source(s) of the roll.
	 * @param {ActorRollOptions} options - The options for the roll.
	 * @returns {Promise<ActorRollResult>} An object containing a roll and a message, if any.
	 */
	async roll(sources = [], options = {}) {
		options = this._prepareCommonRollOptions(options);

		if (!Array.isArray(sources)) sources = [sources];

		// To make the API as leneient as possible for macros,
		// source elements can be attribute ids, or skill ids, or skill system identifiers
		const sourceObjects = sources
			.map((source) => {
				// Check for attribute
				if (source in curseborne.config.attributes)
					return { type: "attribute", value: `@attributes.${source}.value` };

				// Check for skill identifier
				if (source in this.skills) return { type: "skill", value: `@skills.${source}.dots.value` };

				// Check for skill ID
				const item = this.actor.items.get(source);
				if (item && item.type === "skill")
					return {
						type: "skill",
						value: `@skills.${item.system.identifier}.dots.value`,
					};

				return null;
			})
			.filter((source) => source);
		for (const source of sourceObjects) {
			options.data.sources ??= {};
			options.data.sources[source.type] = source;
		}

		return this._createRoll(ROLL_TYPE.GENERAL, options);
	}

	/**
	 * Create a defense roll for this actor.
	 *
	 * @param {ActorRollOptions} options - The options for the roll.
	 * @returns {Promise<ActorRollResult>} An object containing a roll and a message, if any.
	 */
	async rollDefense(options = {}) {
		options = this._prepareCommonRollOptions(options);
		options.data.difficulty ??= 0;
		// Each new defense roll starts from the base score of 1
		if (this.defense !== 1) await this.actor.update({ "system.defense": 1 });
		return this._createRoll(ROLL_TYPE.DEFENSE, options);
	}

	/**
	 * Create an integrity roll for this actor.
	 *
	 * @param {ActorRollOptions} options - The options for the roll.
	 * @returns {Promise<ActorRollResult>} An object containing a roll and a message, if any.
	 */
	async rollIntegrity(options = {}) {
		options = this._prepareCommonRollOptions(options);
		options.data.difficulty ??= 0;
		options.data.sources ??= {};
		options.data.sources.attribute ??= {
			id: "attribute",
			type: "attribute",
			value: `@attributes.${this.attributes.resolve.value >= this.attributes.composure.value ? "resolve" : "composure"}.value`,
		};
		// Each new integrity roll starts from the base score of 1
		if (this.integrity !== 1) await this.actor.update({ "system.integrity": 1 });
		return this._createRoll(ROLL_TYPE.INTEGRITY, options);
	}

	/**
	 * Create a roll for supernatural clashes for this actor.
	 *
	 * @param {ActorRollOptions} options - The options for the roll.
	 * @returns {Promise<ActorRollResult>} An object containing a roll and a message, if any.
	 */
	async rollClash(options = {}) {
		options = this._prepareCommonRollOptions(options);
		options.data.difficulty ??= null;
		options.data.sources ??= {};
		options.data.sources.entanglement ??= {
			id: "entanglement",
			type: "entanglement",
			value: "@entanglement.value",
		};
		return this._createRoll(ROLL_TYPE.CLASH, options);
	}

	/** @inheritDoc */
	async rollInitiative(options = {}) {
		options = this._prepareCommonRollOptions(options);
		// Each new initiative roll starts from 0; the roll's hits are set once it is made
		if (this.initiativeScore !== 0) await this.actor.update({ "system.initiativeScore": 0 });

		// Add initiative skill and attribute
		options.data.sources = options.data.sources || {};

		if (this.initiative.skill) {
			options.data.sources.skill ??= {
				id: "skill",
				type: "skill",
				value: `@skills.${this.initiative.skill}.dots.value`,
			};
		}
		if (this.initiative.attribute) {
			options.data.sources.attribute ??= {
				id: "attribute",
				type: "attribute",
				value: `@attributes.${this.initiative.attribute}.value`,
			};
		}

		const result = await super.rollInitiative(options);
		// The roll's hits become the initiative score; buying Tricks on the message adjusts it later
		if (result?.roll) {
			const score = Math.max(0, result.roll.surplus ?? result.roll.total ?? 0);
			await this.actor.update({ "system.initiativeScore": score });
		}
		return result;
	}

	/**
	 * @inheritDoc
	 * @type {CurseborneActorBase["_onRollInitialize"]}
	 */
	_onRollInitialize(roll) {
		super._onRollInitialize(roll);

		// Add injury dice source to the roll if applicable, or remove if present and not applicable
		if (roll.data.type === ROLL_TYPE.GENERAL || roll.data.type === ROLL_TYPE.INITIATIVE) {
			const skillSource =
				roll.data.sources.get("skill") ?? roll.data.sources.find((s) => s.type === "skill");
			const { dice, level } = this.injuries;
			const skillIdentifier = skillSource.value.match(/@skills\.(.+)\.dots\.value/)?.[1];
			const isPathSkill = this.skills[skillIdentifier]?.isPathSkill;

			if (level && dice > 0 && isPathSkill) {
				// TODO: When Maimed: add possible enhancement of +2 stacking and status effect enricher for aggravated wound
				roll.data.updateSource({
					"sources.injury": {
						id: "injury",
						type: "injury",
						value: "@injuries.dice",
					},
				});
			} else if (level === "nearDeath" && dice) {
				// Near Death: add 3 dice regardless of path skill; enhancement is handled in modifiers
				roll.data.updateSource({
					"sources.injury": {
						id: "injury",
						type: "injury",
						value: "@injuries.dice",
					},
				});
			} else if (roll.data.sources.has("injury") && !(isPathSkill && level)) {
				roll.data.updateSource({ "sources.injury": _del });
			}
		}
	}
}
