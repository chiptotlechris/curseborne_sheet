// SPDX-FileCopyrightText: © 2025 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: LicenseRef-CopyrightEthaks

import { CurseborneTooltipManager } from "@applications/tooltip.mjs";
import { CurseborneItem } from "@documents/item.mjs";
import { SessionSetting } from "@helpers/session-setting.mjs";
import { localize, staticID, systemTemplate } from "@helpers/utils.mjs";
import {
	addTag,
	buildTextCard,
	getArmorTagHTML,
	getRulesPage,
	getRulesPages,
	sendItemTag,
	tagFromDrop,
} from "@helpers/rules-text.mjs";
import { EQUIPMENT_SKILLS } from "@models/item/equipment.mjs";
import { costLabel } from "@models/item/spell.mjs";
import { CurseborneActorSheet } from "./base.mjs";

const Flip = (await import(foundry.utils.getRoute("/scripts/greensock/esm/Flip.js"))).Flip;
const { TextEditor } = foundry.applications.ux;

export class AccursedSheet extends CurseborneActorSheet {
	/** @inheritDoc */
	static DEFAULT_OPTIONS = {
		classes: ["accursed"],
		actions: {
			toggleActorImage: this._onToggleActorImage,
			roll: this._onRoll,
			rollInitiative: this._onRollInitiative,
			rollDefense: this._onRollDefense,
			rollIntegrity: this._onRollIntegrity,
			rollClash: this._onRollClash,
			toggleSidebar: this._onToggleSidebar,
			toggleSearch: this._onToggleSearch,
			nextSession: this._onNextSession,
			expandCover: this._onExpandCover,
			setCover: this._onSetCover,
			toggleEquipped: this._onToggleEquipped,
			toggleAdvance: this._onToggleAdvance,
			sendAdvance: this._onSendAdvance,
			spendCost: this._onSpendCost,
			toggleAdvances: this._onToggleAdvances,
			logXp: this._onLogXp,
			setArmorRating: this._onSetArmorRating,
			addArmorTag: this._onAddArmorTag,
			removeArmorTag: this._onRemoveArmorTag,
			sendArmorTag: this._onSendArmorTag,
			sendItemTag: this._onSendItemTag,
			sendItemText: this._onSendItemText,
			sendAmbition: this._onSendAmbition,
			toggleAbility: this._onToggleAbility,
			rollUnarmed: this._onRollUnarmed,
			addInstance: this._onAddInstance,
			removeInstance: this._onRemoveInstance,
			toggleShift: this._onToggleShift,
			sendShift: this._onSendShift,
			sendCurseText: this._onSendCurseText,
			deleteXpEntry: this._onDeleteXpEntry,
		},
	};

	/** @inheritDoc */
	static PARTS = {
		header: {
			template: systemTemplate("actor/header"),
		},
		tabs: {
			// Foundry-provided generic template
			template: "templates/generic/tab-navigation.hbs",
		},
		sidebar: {
			template: systemTemplate("actor/sidebar"),
		},
		main: {
			template: systemTemplate("actor/main"),
			scrollable: [""],
		},
		spells: {
			template: systemTemplate("actor/spells"),
			scrollable: [""],
			search: { callback: this._onSpellSearch },
		},
		curse: {
			template: systemTemplate("actor/curse"),
			scrollable: [""],
		},
		equipment: {
			template: systemTemplate("actor/equipment"),
			scrollable: [""],
			search: { callback: this._onEquipmentSearch },
		},
		social: {
			template: systemTemplate("actor/social"),
			scrollable: [""],
		},
		biography: {
			template: systemTemplate("actor/biography"),
		},
		effects: {
			template: systemTemplate("actor/effects"),
			scrollable: [""],
		},
	};

	/** @inheritDoc */
	static TABS = {
		primary: {
			tabs: [
				{ id: "main", icon: "fa-solid fa-list" },
				{ id: "spells", icon: "fa-solid fa-hand-sparkles" },
				{ id: "curse", icon: "fa-solid fa-dragon" },
				{ id: "equipment", icon: "fa-solid fa-backpack" },
				{ id: "social", icon: "fa-solid fa-users" },
				{ id: "effects", icon: "fa-solid fa-person-rays" },
				{ id: "biography", icon: "fa-solid fa-feather" },
			],
			initial: "main",
			labelPrefix: "CURSEBORNE.TABS",
		},
	};

	/**
	 * Search filters set up for this sheet.
	 *
	 * @type {Record<string, SearchFilter>}
	 */
	_searchFilters = {};
	/**
	 * Search modes for each search.
	 *
	 * @type {SessionSetting<Record<string, "full" | "name">>}
	 */
	#searchModesSetting = new SessionSetting(`${this.id}-searchModes`, {
		schema: new foundry.data.fields.TypedObjectField(
			new foundry.data.fields.StringField({
				choices: () => {
					return {
						[CONST.DIRECTORY_SEARCH_MODES.FULL]: "Sidebar.SearchModeFull",
						[CONST.DIRECTORY_SEARCH_MODES.NAME]: "Sidebar.SearchModeName",
					};
				},
				initial: CONST.DIRECTORY_SEARCH_MODES.NAME,
			}),
			{
				initial: {
					spells: CONST.DIRECTORY_SEARCH_MODES.NAME,
					equipment: CONST.DIRECTORY_SEARCH_MODES.NAME,
				},
			},
		),
	});

	/* -------------------------------------------- */

	/**
	 * @inheritDoc
	 */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);

		context.sidebar = await this._prepareSidebarContext(context);
		context.logoUrl = game.settings.get("curseborne", "logoUrl") || "";

		const { armor, injuries, cover } = await this._prepareInjuries(context);
		Object.assign(context, { armor, injuries, cover });

		context.paths = await this._preparePaths(context);
		context.motifs = await this._prepareMotifs(context);
		context.skills = await this._prepareSkills(context);
		context.edges = await this._prepareEdges(context);
		context.attributes = await this._prepareAttributes(context);
		context.spells = await this._prepareSpells(context);
		context.equipment = await this._prepareEquipment(context);
		context.curse = await this._prepareCurse(context);
		context.hasTorments = true;
		context.torments = await this._prepareTorments(context);
		context.aspirations = await this._prepareAspirations(context);
		context.xp = this._prepareXp();

		const { bonds, contacts } = await this._prepareSocials(context);
		Object.assign(context, { bonds, contacts });

		return context;
	}

	/** @override */
	async _preparePartContext(partId, context) {
		context = await super._preparePartContext(partId, context);
		switch (partId) {
			case "effects":
				context.tab = context.tabs[partId];
				// Prepare active effects
				context.effects = this._prepareActiveEffectCategories(this.actor.allApplicableEffects());
				for (const category of Object.values(context.effects)) {
					category.effects = category.effects.filter(
						(effectCtx) =>
							!context.statusEffects.some(
								(status) => staticID(`curse${status.id}`) === effectCtx.effect.id,
							),
					);
				}
				break;
		}
		return context;
	}

	/**
	 * Whether the cover area is expanded.
	 *
	 * @type {SessionSetting<boolean>}
	 * @private
	 */
	#coverSetting = new SessionSetting(`${this.id}-cover-expanded`, {
		schema: new foundry.data.fields.BooleanField({
			initial: () => {
				const { cover } = this.actor.system;
				return cover.current || cover.max > 0;
			},
		}),
	});

	/* --------------------------------------------------------------------------------------------- */

	async _prepareInjuries(_context) {
		const healthContext = {};

		// Cover
		const cover = this.actor.system.cover;
		const coverButtons = Object.entries(curseborne.config.coverTypes).map(
			([id, { label, icon }]) => {
				const isCurrent = cover.current === id;
				return {
					id,
					isCurrent,
					label: game.i18n.localize(label),
					cssClass: isCurrent ? "active" : "",
					icon,
				};
			},
		);
		healthContext.cover = {
			// show cover if a current type is set, or if the max value is greater than 0
			enabled: true,
			max: cover.max,
			expanded: this.#coverSetting.get(),
			label: game.i18n.localize("CURSEBORNE.Actor.base.FIELDS.cover.value.label"),
			field: this.actor.system.schema.fields.cover,
			buttons: coverButtons,
		};

		// Armor
		const armor = this.actor.system.armor;
		// Tags come from the equipped armor; each chip belongs to the item it is on
		const tags = this.actor.itemTypes.equipment
			.filter((item) => item.system.type === "armor" && item.system.equipped)
			.flatMap((item) =>
				item.system.tagContext.map((tag) => ({ ...tag, itemId: item.id })),
			);
		healthContext.armor = {
			tags,
			tagCount: tags.length,
			// Two tags are normal, up to four are allowed for rare and special armor
			tagState: tags.length > 4 ? "over" : tags.length > 2 ? "warn" : "",
			enabled: armor.max > 0 || tags.length > 0,
			label: game.i18n.localize("CURSEBORNE.Actor.base.FIELDS.armor.value.label"),
			// Reversed so that armor damage fills from left to right; indices are unchanged
			boxes: Array.from({ length: Math.min(armor.max, 10) }, (_, i) => ({
				index: i,
				filled: i >= armor.value,
			})).reverse(),
		};

		// Injuries
		const injuries = this.actor.system.injuries;
		let boxCounter = 0;
		const injuryLevels = Object.entries(curseborne.config.injuryLevels)
			.reverse()
			.map(([id, level]) => {
				const boxes = [];
				for (let i = 0; i < level.size; i++) {
					// Don't add boxes for injuries not covered by  max injuries
					if (boxCounter >= injuries.max) break;

					boxes.push({
						filled: boxCounter >= injuries.value,
						index: boxCounter,
					});
					boxCounter++;
				}
				return {
					id,
					label: game.i18n.localize(level.label),
					icon: level.icon,
					boxes,
					active: injuries.level === id,
				};
			})
			.filter((level) => level.boxes.length > 0);

		// If there are more max injuries than boxes defined in the config, add additional boxes to the last level;
		// example: Proliferate, Advance Invasive Growth
		if (injuries.max > boxCounter) {
			injuryLevels.at(-1).boxes.push(
				...Array.from({ length: Math.min(injuries.max - boxCounter, 20) }, (_, i) => ({
					filled: boxCounter + i >= injuries.value,
					index: boxCounter + i,
				})),
			);
		}
		// Display order is mirrored so that injuries fill from left to right:
		// the least severe level comes first, and boxes within a level run from highest to lowest index.
		// Box indices are untouched, so click handling and stored values behave as before.
		injuryLevels.reverse();
		for (const level of injuryLevels) level.boxes.reverse();
		healthContext.injuries = {
			label: game.i18n.localize("CURSEBORNE.Actor.base.FIELDS.injuries.value.label"),
			levels: injuryLevels,
		};
		return healthContext;
	}

	/* --------------------------------------------------------------------------------------------- */

	async _prepareSidebarContext(_context) {
		const sidebar = {};
		sidebar.expanded = this.#sidebarSetting.get();
		// Use either actor image or prototype token, dependent on ui flag
		if (this.actor.system.ui?.showToken) {
			sidebar.showToken = true;
			sidebar.image = this.actor.prototypeToken?.texture.src;
			sidebar.imageLabel = "CURSEBORNE.ShowActorImage";
		} else {
			sidebar.showToken = false;
			sidebar.image = this.actor.img;
			sidebar.imageLabel = "CURSEBORNE.ShowTokenImage";
		}

		// Initiative
		const { skill, attribute, dice, injuryDice } = this.actor.system.initiative;
		const labels = [
			`${this.actor.system.skills[skill]?.name ?? localize(curseborne.config.skills[skill]?.name)} +${this.actor.system.skills[skill]?.dots.value ?? 0}`,
			`${localize(curseborne.config.attributes[attribute]?.label)} +${this.actor.system.attributes[attribute].value}`,
		];
		if (injuryDice) {
			labels.push(`${localize("CURSEBORNE.InjuryDice")} +${injuryDice}`);
		}
		const formatter = game.i18n.getListFormatter({ type: "conjunction", style: "narrow" });
		sidebar.initiative = {
			dice,
			tooltip: formatter.format(labels),
		};

		return sidebar;
	}

	/* --------------------------------------------------------------------------------------------- */

	async _preparePaths(_context) {
		const paths = {};
		for (const type of ["lineage", "family", "role"]) {
			const item = this.actor.itemTypes[type][0];
			if (item) {
				paths[type] = {
					name: item.name,
					img: item.img,
					id: item.id,
					tooltip: CurseborneTooltipManager.implementation.createPlaceholder({
						uuid: item.uuid,
						tooltipDirection: foundry.helpers.interaction.TooltipManager.TOOLTIP_DIRECTIONS.DOWN,
					}),
				};
			} else {
				paths[type] = {
					name: "None",
					img: null,
					id: "",
				};
			}
		}
		return paths;
	}

	/* --------------------------------------------------------------------------------------------- */

	async _prepareMotifs(_context) {
		const family = this.actor.system.family;
		return this.actor.itemTypes.motif
			.map((motif) => ({
				item: motif,
				mismatchedFamily: motif.system.family !== family?.system.identifier,
				tooltip: CurseborneTooltipManager.implementation.createPlaceholder({
					uuid: motif.uuid,
					descriptionOnly: true,
					tooltipDirection: foundry.helpers.interaction.TooltipManager.TOOLTIP_DIRECTIONS.DOWN,
				}),
			}))
			.sort((a, b) => a.item.sort - b.item.sort);
	}

	/* --------------------------------------------------------------------------------------------- */

	async _prepareSkills(context) {
		const skills = [];

		const items = this.actor.itemTypes.skill.sort((a, b) => a.name.localeCompare(b.name));
		for (let i = 0; i < items.length; i++) {
			// Determine whether the index is 0/even (left) or 1/odd (right)
			const isLeft = i % 2 === 0;
			const tooltipDirection = isLeft
				? foundry.helpers.interaction.TooltipManager.TOOLTIP_DIRECTIONS.LEFT
				: foundry.helpers.interaction.TooltipManager.TOOLTIP_DIRECTIONS.RIGHT;

			const skill = items[i];
			skills.push({
				id: skill.id,
				uuid: skill.uuid,
				name: skill.name,
				system: skill.system,
				dotField: skill.system.schema.fields.dots,
				formGroupOptions: {
					...context.formGroupOptions,
					rootId: `${context.formGroupOptions.rootId}-skills-${skill.id}`,
				},
				dataset: { action: "updateEmbedded", property: "system.dots.value" },
				tooltip: CurseborneTooltipManager.implementation.createPlaceholder({
					uuid: skill.uuid,
					tooltipDirection,
				}),
			});
		}

		// Ignore sort order, use alphabetical order
		skills.sort((a, b) => a.name.localeCompare(b.name));
		return skills;
	}

	/* --------------------------------------------------------------------------------------------- */

	async _prepareEdges(context) {
		const edges = [];

		for (const edge of this.actor.itemTypes.edge) {
			edges.push({
				id: edge.id,
				name: edge.name,
				img: edge.img,
				sort: edge.sort,
				system: edge.system,
				dotField: edge.system.schema.fields.dots,
				formGroupOptions: {
					...context.formGroupOptions,
					disabled: context.editable === false || edge.system.dots.type === "fixed",
					rootId: `${context.formGroupOptions.rootId}-edges-${edge.id}`,
				},
				disabled: context.editable === false || edge.system.dots.type === "fixed",
				dataset: { action: "updateEmbedded", property: "system.dots.value" },
				tooltip: CurseborneTooltipManager.implementation.createPlaceholder({
					uuid: edge.uuid,
					tooltipDirection: foundry.helpers.interaction.TooltipManager.TOOLTIP_DIRECTIONS.DOWN,
				}),
			});
		}

		return edges.sort((a, b) => a.sort - b.sort);
	}

	/* --------------------------------------------------------------------------------------------- */

	async _prepareAttributes(context) {
		const groups = Object.entries(curseborne.config.attributeGroups).reduce(
			(acc, [id, { label }]) => {
				acc[id] = { label, attributes: [] };
				return acc;
			},
			{},
		);
		for (const [id, attribute] of Object.entries(this.actor.system.attributes)) {
			const attributeConfig = curseborne.config.attributes[id];
			if (!attributeConfig) continue;
			const group = attributeConfig.group;
			if (!groups[group]) continue;
			const tooltip = attributeConfig.reference
				? CurseborneTooltipManager.implementation.createPlaceholder({
						uuid: attributeConfig.reference,
						tooltipDirection: foundry.helpers.interaction.TooltipManager.TOOLTIP_DIRECTIONS.DOWN,
					})
				: null;
			groups[group].attributes.push({
				id,
				label: game.i18n.localize(attributeConfig.label),
				field: this.actor.system.schema.fields.attributes.fields[id],
				value: this.isEditMode ? context.source.system.attributes[id] : attribute,
				tooltip,
			});
		}
		return groups;
	}

	/* --------------------------------------------------------------------------------------------- */

	/**
	 * Prepare the context for the spells tab.
	 *
	 * The resulting context either contains the spell items as a `spells` array for `flat` sorting,
	 * or a `practices` property containing the spells grouped by practice and group for `grouped` sorting.
	 */
	async _prepareSpells(_context) {
		const result = {};
		// The result object for the context;
		const practices = foundry.utils.deepClone(curseborne.config.practices);

		const sorting = this.actor.system.ui?.spellSorting;
		result.sorting = sorting;
		result.sortChoices = this.actor.system.schema.fields.ui.fields.spellSorting.choices;
		if (sorting === "flat") result.spells = [];
		else result.practices = practices;

		/**
		 * Inner helper preparing a single spell.
		 *
		 * @param {SpellItem} spell - The spell to prepare
		 */
		/**
		 * Format a set of attunements as a localized list.
		 *
		 * @param {Iterable<string>} attunements - The attunement identifiers
		 * @returns {string} The formatted list
		 */
		const formatAttunements = (attunements) =>
			game.i18n.getListFormatter({ type: "conjunction", style: "narrow" }).format(
				[...attunements].map((a) => {
					// Freeform attunements are shown as written
					const config = curseborne.config.attunements[a];
					return config ? game.i18n.localize(config.label) : a;
				}),
			);

		const openSpells = this.#getOpenSpells();

		const prepareSpell = async (spell) => {
			// The group ID for the spell's practice
			const { practice, group } = spell.system;

			let targetArray;
			if (sorting === "grouped") {
				result.practices[practice].groups[group].spells ??= [];
				targetArray = result.practices[practice].groups[group].spells;
			} else if (sorting === "flat") {
				targetArray = result.spells;
			}

			const spellContext = {
				id: spell.id,
				open: openSpells.has(spell.id),
				item: spell,
				name: spell.name,
				img: spell.img,
				system: spell.system,
				tooltip: CurseborneTooltipManager.implementation.createPlaceholder({ uuid: spell.uuid }),
			};

			// Cost label, consisting of type and value, localized, and with the value in bold, with a die icon before it;
			const { type: costType, value: costValue } = spell.system.cost;
			if (costType && costValue) {
				spellContext.cost = spell.system.cost.value;
				spellContext.costIcon = curseborne.config.spellCostTypes[costType].icon;
				spellContext.costLong = spell.system.costLabel;
			}

			if (spell.system.attunements.size) {
				spellContext.attunements = formatAttunements(spell.system.attunements);
			}

			// Advancements embedded in the spell itself
			spellContext.advanceList = await Promise.all(
				spell.system.advanceList.map(async (advance, index) => ({
					...advance,
					index,
					costValue: advance.cost.value,
					costIcon: curseborne.config.spellCostTypes[advance.cost.type]?.icon,
					costLong: advance.cost.value ? costLabel(advance.cost) : "",
					attunementList: advance.attunements.size ? formatAttunements(advance.attunements) : "",
					tooltip: await spell.system.getAdvanceHTML(index),
				})),
			);

			targetArray.push(spellContext);
		};

		const spells = this.actor.itemTypes.spell;
		for (const spell of spells) await prepareSpell(spell);

		// Sort all spells by their sort
		if (sorting === "flat") {
			result.spells.sort((a, b) => a.item.sort - b.item.sort);
		} else if (sorting === "grouped") {
			// Sort spells by their sort value within each group
			for (const practiceId of Object.keys(curseborne.config.practices)) {
				const practice = result.practices[practiceId] ?? {};
				for (const groupId of Object.keys(curseborne.config.practices[practiceId].groups)) {
					const group = practice.groups[groupId] ?? {};
					// Delete empty groups to avoid cluttering the UI
					if (group.spells == null || group.spells.length === 0) {
						delete practice.groups[groupId];
						continue;
					}

					group.spells?.sort((a, b) => a.item.sort - b.item.sort);
				}

				if (Object.keys(practice.groups).length === 0) {
					delete result.practices[practiceId];
				}
			}
		}

		return result;
	}

	/* --------------------------------------------------------------------------------------------- */

	async _prepareSocials(context) {
		const bonds = [];
		const contacts = [];

		await Promise.all(
			this.actor.itemTypes.social.map(async (social) => {
				const fields = social.system.schema.fields;
				const { TOOLTIP_DIRECTIONS } = foundry.helpers.interaction.TooltipManager;
				const socialContext = {
					// Common data
					...social,
					id: social.id,
					formGroupOptions: {
						...context.formGroupOptions,
						rootId: `${context.formGroupOptions.rootId}-${social.system.type}-${social.id}`,
					},
					description: Handlebars.escapeExpression(
						await TextEditor.implementation.enrichHTML(social.system.description, {
							relativeTo: social,
							secrets: this.document.isOwner,
							rollData: social.getRollData(),
						}),
					),
					tooltip: CurseborneTooltipManager.implementation.createPlaceholder({
						uuid: social.uuid,
						tooltipDirection: TOOLTIP_DIRECTIONS.RIGHT,
					}),

					// Bond data
					bond: {
						dots: {
							field: fields.bond.fields.dots,
							dataset: {
								action: "updateEmbedded",
								property: "system.bond.dots.value",
								tooltip: fields.bond.fields.dots.label,
							},
						},
						uses: {
							field: social.system.schema.fields.bond.fields.uses,
							dataset: {
								action: "updateEmbedded",
								property: "system.bond.uses.value",
								tooltip: "CURSEBORNE.SOCIAL.FIELDS.bond.uses.labelLong",
							},
						},
					},
				};

				// Common handling if UUID reference to another document exists
				if (social.system.uuid) {
					const doc = foundry.utils.fromUuidSync(social.system.uuid);
					if (doc) {
						socialContext.name = doc.name;
						socialContext.img = doc.img;
					}
				}

				if (social.system.type === "contact") {
					socialContext.contact = {
						dots: {
							field: fields.contact.fields.dots,
							dataset: {
								action: "updateEmbedded",
								property: "system.contact.dots.value",
								tooltip: fields.contact.fields.dots.label,
							},
						},
					};
				}

				// Push to the appropriate array
				if (social.system.type === "bond") {
					bonds.push(socialContext);
				} else if (social.system.type === "contact") {
					contacts.push(socialContext);
				}
			}),
		);

		// Sort items in their categories by sort value
		bonds.sort((a, b) => a.sort - b.sort);
		contacts.sort((a, b) => a.sort - b.sort);

		return { bonds, contacts };
	}

	/* --------------------------------------------------------------------------------------------- */

	async _prepareEquipment(_context) {
		const equipmentContext = {};
		const items = this.actor.itemTypes.equipment;

		equipmentContext.sections = Object.fromEntries(
			Object.entries(curseborne.config.equipmentTypes)
				.filter(([id]) => id !== "roll")
				.map(([id, { label }]) => [
				id,
				{ id, label, items: [] },
			]),
		);

		// Custom rolls live on the main tab rather than in the equipment list
		const attributes = curseborne.config.attributes;
		equipmentContext.customRolls = items
			.filter((item) => item.system.type === "roll")
			.sort((a, b) => a.sort - b.sort)
			.map((item) => {
				const attribute = item.system.attribute;
				const skill = item.system.skill;
				const parts = [
					attribute && attributes[attribute] ? game.i18n.localize(attributes[attribute].label) : "",
					skill ? (this.actor.system.skills?.[skill]?.parent?.name ?? EQUIPMENT_SKILLS[skill] ?? skill) : "",
				].filter((s) => s);
				return {
					id: item.id,
					name: item.name,
					img: item.img,
					enhancement: item.system.enhancement,
					summary: parts.join(" + "),
					tags: item.system.tagContext,
					tooltip: CurseborneTooltipManager.implementation.createPlaceholder({ uuid: item.uuid }),
				};
			});

		for (const item of items) {
			const type = item.system.type;
			if (type === "roll") continue;
			equipmentContext.sections[type]?.items.push({
				item,
				system: item.system,
				id: item.id,
				name: item.name,
				img: item.img,
				tooltip: CurseborneTooltipManager.implementation.createPlaceholder({ uuid: item.uuid }),
			});
		}

		// Equipped weapons and tools are also shown in the sidebar
		equipmentContext.equipped = items
			.filter((item) => item.system.equipped && item.system.type !== "armor" && item.system.type !== "roll")
			.sort((a, b) => a.sort - b.sort)
			.map((item) => ({
				id: item.id,
				name: item.name,
				img: item.img,
				enhancement: item.system.enhancement,
				skill: item.system.skill,
				tags: item.system.tagContext,
			}));

		// While a lineage ability that grants weapon tags is on (Slip off the Mask), unarmed attacks carry them
		const lineage = this.actor.itemTypes.lineage[0];
		const ability = lineage?.system.ability;
		if (ability?.groupLabel && /weapon tag/i.test(ability.groupLabel) && this.actor.system.abilityActive) {
			const names = ["Worn"];
			for (const key of this.actor.system.abilityPicks) {
				const [source, id] = key.split(":");
				const path = source === "lineage" ? lineage : this.actor.itemTypes.family[0];
				const shift = path?.system.shifts.find((sh) => sh.id === id);
				if (shift) names.push(shift.name);
			}
			equipmentContext.unarmed = { name: ability.name, tags: names };
		}

		// Sort equipment items by their sort value within each section
		for (const section of Object.values(equipmentContext.sections)) {
			section.items.sort((a, b) => a.item.sort - b.item.sort);
		}

		return equipmentContext;
	}

	/* --------------------------------------------------------------------------------------------- */

	async _prepareTorments(_context) {
		const torments = [];
		const lineage = this.actor.lineage;
		for (const torment of this.actor.itemTypes.torment) {
			// Use actor/lineage image instead of default
			let itemImage;
			const { img: defaultImg } = CurseborneItem.implementation.getDefaultArtwork(torment);
			if (torment.system.type === "personal" && torment.img === defaultImg) {
				itemImage = this.actor.img;
			} else if (torment.system.type === "lineage" && lineage && torment.img === defaultImg) {
				itemImage = lineage.img;
			} else itemImage = torment.img;

			torments.push({
				item: torment,
				img: itemImage,
				mismatchedLineage:
					lineage &&
					torment.system.type === "lineage" &&
					torment.system.lineage !== lineage.system.identifier,
				tooltip: CurseborneTooltipManager.implementation.createPlaceholder({
					uuid: torment.uuid,
					tooltipDirection: foundry.helpers.interaction.TooltipManager.TOOLTIP_DIRECTIONS.DOWN,
				}),
			});
		}
		return torments.sort((a, b) => a.item.sort - b.item.sort);
	}

	/* --------------------------------------------------------------------------------------------- */

	async _prepareAspirations(_context) {
		// Ambitions used to be rich text, so strip any markup left in older characters
		const plain = (html) => {
			const div = document.createElement("div");
			div.innerHTML = html ?? "";
			return div.innerText || div.textContent || "";
		};
		return Object.entries(this.actor.system.aspirations).map(([key, value]) => ({
			key,
			text: plain(value),
			placeholder: localize(`CURSEBORNE.Ambitions.${key}`),
		}));
	}

	/** @inheritDoc */
	async _onRender(context, options) {
		await super._onRender(context, options);

		const isSidebarCollapsed = this.#sidebarSetting.get();
		this.element.classList.toggle("sidebar-collapsed", isSidebarCollapsed);

		// Apply search filters
		for (const [searchPart, { search }] of Object.entries(this.constructor.PARTS).filter(
			(p) => p[1].search,
		)) {
			if (!options.parts.includes(searchPart)) continue;
			this._applySearchMode(searchPart);
			// Create search filter and apply it
			const inputSelector = `search[data-search="${searchPart}"] input[type="search"]`;
			this._searchFilters[searchPart] = new foundry.applications.ux.SearchFilter({
				inputSelector,
				contentSelector: `section.tab.${searchPart}`,
				initial: this.element.querySelector(inputSelector).value,
				callback: search.callback.bind(this),
			});
			// HACK: Override the debounced filter function to allow for immediate filtering
			this._searchFilters[searchPart]._filter = search.callback.bind(this);
			this._searchFilters[searchPart].bind(this.element);
		}
	}

	_preSyncPartState(partId, newElement, priorElement, state) {
		super._preSyncPartState(partId, newElement, priorElement, state);
		if (partId === "spells") {
			state.spellSearch = priorElement.querySelector("input.spell-search")?.value;
		}
	}

	_syncPartState(partId, newElement, priorElement, state) {
		super._syncPartState(partId, newElement, priorElement, state);
		if (partId === "spells" && state.spellSearch) {
			newElement.querySelector("input.spell-search").value = state.spellSearch;
		}
	}

	/** @inheritDoc */
	_getContextMenuOptions() {
		const options = super._getContextMenuOptions();
		options.push({
			label: "CURSEBORNE.Item.Path.SetMajor",
			icon: '<i class="fa-solid fa-crown"></i>',
			group: localize("TYPES.Item.path"),
			visible: (li) => {
				const id = li.closest("[data-item-id]")?.dataset.itemId;
				if (!id) return false;
				const item = this.actor.items.get(id);
				const canBeMajor = item?.type === "lineage" || item?.type === "family";
				const isMajor = this.actor.system.major === item.id;
				return canBeMajor && !isMajor;
			},
			onClick: (_event, li) => {
				const id = li.closest("[data-item-id]").dataset.itemId;
				const item = this.actor.items.get(id);
				if (item) return item.system.setMajor();
			},
		});
		return options;
	}

	/* -------------------------------------------- */
	/*  Event Listeners and Handlers                */
	/* -------------------------------------------- */

	/**
	 * Toggle between showing the actor image or the prototype token image in the sidebar.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} _target - The target element
	 */
	static async _onToggleActorImage(event, _target) {
		event.preventDefault();
		if (!this.actor.isOwner) return;
		const showToken = !this.actor.system.ui?.showToken;
		return this.actor.update({ "system.ui.showToken": showToken });
	}

	/**
	 * Create a general roll for the actor.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} target - The target element
	 * @returns {Promise<void>}
	 */
	static async _onRoll(event, target) {
		event.preventDefault();
		if (!this.actor.isOwner) return;

		// Roll item
		const itemElement = target.closest("[data-item-id]");
		if (itemElement) {
			const itemId = itemElement.dataset.itemId;
			const item = this.actor.items.get(itemId);
			if (item) return item.system.roll({ event });
		}

		const attributeId = target.closest("[data-attribute-id]").dataset.attributeId;
		if (attributeId) {
			return this.actor.system.roll(attributeId, { event });
		}
	}

	/**
	 * Roll an unarmed attack with Close Combat.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @returns {Promise<void>}
	 */
	static async _onRollUnarmed(event) {
		event.preventDefault();
		if (!this.actor.isOwner) return;
		return this.actor.system.roll("closeCombat", {
			event,
			itemName: game.i18n.localize("CURSEBORNE.Equipped.Unarmed"),
		});
	}

	/**
	 * Roll a defense roll.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} _target - The target element
	 * @returns {Promise<void>}
	 */
	static async _onRollDefense(event, _target) {
		event.preventDefault();
		if (!this.actor.isOwner) return;

		return this.actor.system.rollDefense({ skipDialog: event.shiftKey });
	}

	/**
	 * Roll initiative. In a combat the actor is part of, the result is also set on the combatant.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} _target - The target element
	 * @returns {Promise<void>}
	 */
	static async _onRollInitiative(event, _target) {
		if (!this.actor.isOwner) return;
		const combatant = game.combat?.combatants.find((c) => c.actor?.id === this.actor.id);
		if (combatant && !game.combat.started) {
			return combatant.rollInitiative({ skipDialog: event.shiftKey });
		}
		return this.actor.system.rollInitiative({ skipDialog: event.shiftKey });
	}

	/**
	 * Roll integrity.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} _target - The target element
	 * @returns {Promise<void>}
	 */
	static async _onRollIntegrity(event, _target) {
		if (!this.actor.isOwner) return;
		return this.actor.system.rollIntegrity({ skipDialog: event.shiftKey });
	}

	/**
	 * Roll a clash.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} _target - The target element
	 * @returns {Promise<void>}
	 */
	static async _onRollClash(event, _target) {
		if (!this.actor.isOwner) return;
		return this.actor.system.rollClash({ skipDialog: event.shiftKey });
	}

	static async _onNextSession(event, _target) {
		event.preventDefault();
		if (!this.actor.isOwner) return;
		return curseborne.session.startSession([this.actor.id]);
	}

	/**
	 * Toggle the expanded state of the cover area.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} target - The target element
	 * @returns {Promise<void>}
	 */
	static async _onExpandCover(event, target) {
		event.preventDefault();
		const coverDetails = this.element.querySelector(".sidebar .cover-details");
		const expanded = coverDetails.classList.contains("expanded");
		const chevron = this.element.querySelector(
			".sidebar .combat .cover [data-action='expandCover'] i",
		);
		chevron.classList.toggle("fa-chevron-down", expanded);
		chevron.classList.toggle("fa-chevron-up", !expanded);
		gsap.fromTo(
			coverDetails,
			{
				height: expanded ? "54px" : 0,
				opacity: expanded ? 1 : 0,
			},
			{
				duration: 0.3,
				height: expanded ? 0 : "54px",
				opacity: expanded ? 0 : 1,
				ease: "power1.inOut",
				// clearProps: true,
				onStart: () => {
					coverDetails.style.display = "grid";
				},
				onComplete: () => {
					coverDetails.style.display = "";
					coverDetails.classList.toggle("expanded", !expanded);
				},
			},
		);

		this.#coverSetting.set(!expanded);
		target.blur();
	}

	/**
	 * Set the type of active cover for the actor.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} target - The target element
	 * @returns {Promise<void>}
	 */
	static async _onSetCover(event, target) {
		event.preventDefault();
		if (!this.actor.isOwner) return;
		const cover = target.dataset.cover;

		if (cover === "reset") {
			this.#coverSetting.set(false);
			return this.actor.update({
				"system.cover": { value: 0, max: 0, current: "" },
			});
		}

		this.#coverSetting.set(true);
		const coverConfig = curseborne.config.coverTypes[cover];
		return this.actor.update({
			"system.cover": {
				value: 10,
				max: coverConfig.damage,
				current: cover,
			},
		});
	}

	/**
	 * Toggle the equipped state of an embedded item.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The target element
	 */
	static async _onToggleEquipped(_event, target) {
		if (!this.actor.isOwner) return;
		const item = this.getDocument(target);
		if (!item) return;

		await item.update({ "system.equipped": !item.system.equipped });
		// Putting armor on gives fresh, undamaged armor
		if (item.system.type === "armor" && item.system.equipped) {
			await this.actor.update({ "system.armor.value": this.actor.system.armor.max });
		}
	}

	/**
	 * Tick or untick an advancement embedded in a spell.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The target element
	 */
	static async _onToggleAdvance(_event, target) {
		if (!this.actor.isOwner) return;
		const item = this.getDocument(target);
		const index = Number(target.closest("[data-advance-index]")?.dataset.advanceIndex);
		if (!item || Number.isNaN(index)) return;

		const advanceList = foundry.utils.deepClone(item.toObject().system.advanceList);
		if (!advanceList[index]) return;
		advanceList[index].owned = !advanceList[index].owned;
		return item.update({ "system.advanceList": advanceList });
	}

	/**
	 * Set the number of armor boxes. Changing armor gives the character fresh, undamaged armor.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The button with the new rating in its `data-rating`
	 */
	static async _onSetArmorRating(_event, target) {
		if (!this.actor.isOwner) return;
		const rating = Math.clamp(Math.trunc(Number(target.dataset.rating)) || 0, 0, 3);
		if (rating === this.actor.system.armorRating) return;
		await this.actor.update({ "system.armorRating": rating });
		// Separate update, as the armor value is clamped to the maximum from before the first one
		return this.actor.update({ "system.armor.value": this.actor.system.armor.max });
	}

	/**
	 * Add an armor tag, picked from the armor tags journal.
	 *
	 * @this {AccursedSheet}
	 * @returns {Promise<Actor|undefined>} The updated actor
	 */
	static async _onAddArmorTag() {
		if (!this.actor.isOwner) return;
		const pages = getRulesPages("armorTags");
		if (!pages.length) {
			return ui.notifications.warn(localize("CURSEBORNE.Armor.NoTags"));
		}

		const options = pages
			.map((page) => `<option value="${page.getFlag("curseborne", "ruleId")}">${foundry.utils.escapeHTML(page.name)}</option>`)
			.join("");
		const choice = await foundry.applications.api.DialogV2.prompt({
			window: { title: localize("CURSEBORNE.Armor.AddTag") },
			content: `<div class="form-group"><label>${localize("CURSEBORNE.Armor.Tag")}</label>
				<div class="form-fields"><select name="tag">${options}</select></div></div>
				<div class="form-group"><label>${localize("CURSEBORNE.Armor.Note")}</label>
				<div class="form-fields"><input type="text" name="note" placeholder="${localize("CURSEBORNE.Armor.NoteHint")}"></div></div>`,
			ok: {
				label: localize("CURSEBORNE.Armor.AddTag"),
				callback: (_event, button) => ({
					id: button.form.elements.tag.value,
					note: button.form.elements.note.value.trim(),
				}),
			},
			rejectClose: false,
		});
		if (!choice?.id) return;

		const armorTags = foundry.utils.deepClone(this.actor.toObject().system.armorTags);
		armorTags.push(choice);
		return this.actor.update({ "system.armorTags": armorTags });
	}

	/**
	 * Remove an armor tag.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The target element
	 */
	static async _onRemoveArmorTag(_event, target) {
		if (!this.actor.isOwner) return;
		const index = Number(target.closest("[data-tag-index]")?.dataset.tagIndex);
		const armorTags = foundry.utils.deepClone(this.actor.toObject().system.armorTags);
		if (Number.isNaN(index) || !armorTags[index]) return;
		armorTags.splice(index, 1);
		return this.actor.update({ "system.armorTags": armorTags });
	}

	/**
	 * Send an armor tag's rules text to chat.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The target element
	 */
	static async _onSendArmorTag(_event, target) {
		const index = Number(target.closest("[data-tag-index]")?.dataset.tagIndex);
		const tag = this.actor.system.armorTags[index];
		if (!tag) return;
		const { ChatMessage } = foundry.documents;
		return ChatMessage.implementation.create({
			speaker: ChatMessage.implementation.getSpeaker({ actor: this.actor }),
			content: await getArmorTagHTML(tag.id, tag.note),
		});
	}

	/**
	 * Prepare what the Curse tab shows: the lineage ability, the major path's inheritance and curse,
	 * and the damnation.
	 *
	 * @param {object} _context - The sheet's context
	 * @returns {Promise<object>} The curse context
	 */
	async _prepareCurse(_context) {
		await this.#refreshStaleLineage();
		const lineage = this.actor.itemTypes.lineage[0];
		const family = this.actor.itemTypes.family[0];
		const majorId = this.actor.system.major?.id ?? this.actor.system.major;
		const major = [lineage, family].find((p) => p?.id === majorId);
		const { enrichHTML } = foundry.applications.ux.TextEditor.implementation;
		const enrich = async (item, field) => {
			const html = item?.system[field];
			if (!html) return "";
			return enrichHTML(html, { relativeTo: item, secrets: item.isOwner });
		};

		const inDamnation = this.actor.system.curseDice.value <= 0;
		const ability = lineage?.system.ability;
		let panel = null;
		if (ability?.name) {
			const stack = ability.mode === "stack";
			const picks = this.actor.system.abilityPicks;

			// One list of options per path that has some; in Damnation the major path takes more
			const groups = [];
			if (!stack) {
				for (const [source, path] of [
					["lineage", lineage],
					["family", family],
				]) {
					if (!path?.system.shifts?.length) continue;
					const normal = ability.picks[source] ?? 0;
					let required = normal;
					if (inDamnation && major) {
						// In Damnation the major path's list gives the shifts, and the other path gives none
						required = major.id === path.id ? path.system.damnationPicks || normal : 0;
					}
					const taken = (id) => picks.filter((k) => k === `${source}:${id}`).length;
					const count = path.system.shifts.reduce((sum, s) => sum + taken(s.id), 0);
					groups.push({
						source,
						name: ability.groupLabel || path.name,
						compact: path.system.shifts.length > 8,
						count,
						required,
						state: count > required ? "over" : count === required && required > 0 ? "full" : "",
						mandatory: inDamnation && required !== normal,
						shifts: path.system.shifts.map((s) => ({
							key: `${source}:${s.id}`,
							name: s.name,
							taken: taken(s.id),
							chosen: taken(s.id) > 0,
							repeatable: s.max > 1,
							itemId: path.id,
							shiftId: s.id,
						})),
					});
				}
			}

			const instances = this.actor.system.abilityInstances.map((instance, index) => ({
				index,
				bane: instance.bane,
				option: lineage.system.shifts.find((s) => s.id === instance.option)?.name ?? instance.option,
			}));

			panel = {
				id: lineage.id,
				name: ability.name,
				mode: ability.mode,
				stack,
				toggleable: ability.mode === "toggle",
				cost: ability.cost,
				optionLabel: ability.optionLabel,
				active: this.actor.system.abilityActive,
				description: await enrichHTML(ability.description, { relativeTo: lineage }),
				groups,
				instances,
				summary: ability.summary ?? [],
				optionHeading: ability.optionLabel || localize("CURSEBORNE.Curse.Option"),
			};
		}

		return {
			lineage: lineage ? { id: lineage.id, name: lineage.name } : null,
			family: family ? { id: family.id, name: family.name } : null,
			major: major ? { id: major.id, name: major.name, type: major.type } : null,
			inDamnation,
			damnationImg: this.actor.system.damnationImg || this.actor.img,
			panel,
			inheritance: major ? await enrich(major, "inheritance") : "",
			damnation: await enrich(lineage, "damnation"),
			majorDamnation: major ? await enrich(major, "majorDamnation") : "",
		};
	}

	#refreshing = false;

	/**
	 * A character's lineage is a copy made when it was dropped, so it can lack data added to the Paths
	 * compendium later (summary, banes...). When that is the case, bring those fields across.
	 * Only fields missing on the character are filled; nothing else is touched.
	 */
	async #refreshStaleLineage() {
		const lineage = this.actor.itemTypes.lineage[0];
		if (this.#refreshing || !this.actor.isOwner || !lineage?.system.ability?.name) return;
		const ability = lineage.system.ability;
		const pack = game.packs.get("world.paths");
		if (!pack) return;
		this.#refreshing = true;
		try {
			const index = await pack.getIndex({ fields: ["system.identifier"] });
			const entry = index.find(
				(i) => i.type === "lineage" && i.system?.identifier === lineage.system.identifier,
			);
			if (!entry) return;
			const source = (await pack.getDocument(entry._id)).toObject().system;
			const update = {};
			if (!ability.summary?.length && source.ability?.summary?.length) {
				for (const field of ["summary", "groupLabel", "banes", "optionLabel"]) {
					update[`system.ability.${field}`] = source.ability[field];
				}
				update["system.shifts"] = source.shifts;
			}
			if (Object.keys(update).length) await lineage.update(update);
		} finally {
			this.#refreshing = false;
		}
	}

	/**
	 * Bleed curse dice for a lineage ability. This works at 0 curse dice too, it just takes nothing more.
	 *
	 * @param {number} cost - The number of dice
	 * @returns {Promise<void>}
	 */
	async #bleedForAbility(cost) {
		const current = this.actor.system.curseDice.value;
		if (!(cost > 0) || current <= 0) return;
		const taken = Math.min(cost, current);
		await this.actor.update(
			{ "system.curseDice.value": current - taken },
			{ curseborneBleed: { amount: taken } },
		);
	}

	/**
	 * Switch the lineage ability on or off. Switching it on bleeds its cost in curse dice.
	 *
	 * @this {AccursedSheet}
	 */
	static async _onToggleAbility() {
		if (!this.actor.isOwner) return;
		const ability = this.actor.itemTypes.lineage[0]?.system.ability;
		if (!ability?.name) return;
		const turningOn = !this.actor.system.abilityActive;
		if (turningOn) await this.#bleedForAbility(ability.cost);
		return this.actor.update({ "system.abilityActive": turningOn });
	}

	/**
	 * Choose or drop an option of the lineage ability.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The element carrying the option's key in `data-key`
	 */
	static async _onToggleShift(_event, target) {
		if (!this.actor.isOwner) return;
		const key = target.dataset.key;
		const [source, id] = key.split(":");
		const lineage = this.actor.itemTypes.lineage[0];
		const family = this.actor.itemTypes.family[0];
		const option = (source === "family" ? family : lineage)?.system.shifts.find((s) => s.id === id);
		const max = option?.max ?? 1;
		const picks = [...this.actor.system.abilityPicks];
		const taken = picks.filter((k) => k === key).length;
		// Take it once more, up to its maximum; after that it clears again
		const rest = picks.filter((k) => k !== key);
		const next = taken >= max ? 0 : taken + 1;
		for (let i = 0; i < next; i++) rest.push(key);
		return this.actor.update({ "system.abilityPicks": rest });
	}

	/**
	 * Use a stacking ability once more: pick a benefit and name a bane, which costs curse dice.
	 *
	 * @this {AccursedSheet}
	 */
	static async _onAddInstance() {
		if (!this.actor.isOwner) return;
		const lineage = this.actor.itemTypes.lineage[0];
		const ability = lineage?.system.ability;
		if (!ability?.name) return;
		const esc = foundry.utils.escapeHTML;
		const options = lineage.system.shifts
			.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`)
			.join("");
		// Suggested banes, listed under the text box; clicking one fills it in
		const groups = new Map();
		for (const bane of ability.banes ?? []) {
			if (!groups.has(bane.group)) groups.set(bane.group, []);
			groups.get(bane.group).push(bane);
		}
		const suggestions = [...groups]
			.map(([group, list]) => {
				const items = list
					.map((b) => {
						const text = b.status ? `${b.name} (${b.status})` : b.name;
						return `<li><a data-bane="${esc(text)}">${esc(text)}</a></li>`;
					})
					.join("");
				return `<div class="bane-group"><h4>${esc(group)}</h4><ul class="unlist">${items}</ul></div>`;
			})
			.join("");
		const choice = await foundry.applications.api.DialogV2.prompt({
			window: { title: ability.name },
			content: `<div class="form-group"><label>${esc(ability.optionLabel || localize("CURSEBORNE.Curse.Option"))}</label>
				<div class="form-fields"><select name="option" required>${options}</select></div></div>
				<div class="form-group"><label>${localize("CURSEBORNE.Curse.Bane")}</label>
				<div class="form-fields"><input type="text" name="bane" required placeholder="${localize("CURSEBORNE.Curse.BaneHint")}"></div></div>
				${suggestions ? `<div class="bane-suggestions">${suggestions}</div>` : ""}`,
			render: (_event, dialog) => {
				const input = dialog.element.querySelector("input[name=bane]");
				for (const a of dialog.element.querySelectorAll("a[data-bane]")) {
					a.addEventListener("click", () => {
						input.value = a.dataset.bane;
						input.focus();
					});
				}
			},
			ok: {
				label: localize("CURSEBORNE.Curse.UseAbility"),
				callback: (_event, button) => ({
					option: button.form.elements.option.value,
					bane: button.form.elements.bane.value.trim(),
				}),
			},
			rejectClose: false,
		});
		if (!choice) return;
		// A bane is part of the price, so the use isn't recorded without one
		if (!choice.bane) return ui.notifications.warn(localize("CURSEBORNE.Curse.BaneRequired"));
		await this.#bleedForAbility(ability.cost);
		const instances = foundry.utils.deepClone(this.actor.toObject().system.abilityInstances);
		instances.push(choice);
		return this.actor.update({ "system.abilityInstances": instances });
	}

	/**
	 * Remove one use of a stacking ability, for example when the scene ends.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - An element inside the use's row, with `data-index`
	 */
	static async _onRemoveInstance(_event, target) {
		if (!this.actor.isOwner) return;
		const index = Number(target.closest("[data-index]")?.dataset.index);
		const instances = foundry.utils.deepClone(this.actor.toObject().system.abilityInstances);
		if (Number.isNaN(index) || !instances[index]) return;
		instances.splice(index, 1);
		return this.actor.update({ "system.abilityInstances": instances });
	}

	/**
	 * Send an ambition's text to chat.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The send button
	 * @returns {Promise<ChatMessage|void>}
	 */
	static async _onSendAmbition(_event, target) {
		const key = target.dataset.key;
		const textarea = target.closest(".ambition")?.querySelector("textarea");
		const text = textarea?.value.trim();
		if (!text) return;
		const { ChatMessage } = foundry.documents;
		const escaped = foundry.utils.escapeHTML(text).replace(/\n/g, "<br>");
		return ChatMessage.implementation.create({
			speaker: ChatMessage.implementation.getSpeaker({ actor: this.actor }),
			content: await buildTextCard({
				title: localize(`CURSEBORNE.Ambitions.Chat.${key}`),
				subtitle: this.actor.name,
				img: this.actor.img,
				content: `<p>${escaped}</p>`,
			}),
		});
	}

	/**
	 * Send an item's description, such as an edge or a torment, to chat.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - An element inside a row carrying `data-item-id`
	 */
	static async _onSendItemText(_event, target) {
		const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
		if (!item) return;
		const { ChatMessage } = foundry.documents;
		return ChatMessage.implementation.create({
			speaker: ChatMessage.implementation.getSpeaker({ actor: this.actor }),
			content: await buildTextCard({
				title: item.name,
				subtitle: localize(`TYPES.Item.${item.type}`),
				img: item.img,
				content: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
					item.system.description ?? "",
					{ relativeTo: item },
				),
			}),
		});
	}

	/**
	 * Send a Wild Form shift's text to chat.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The element with `data-item-id` and `data-shift-id`
	 */
	static async _onSendShift(_event, target) {
		const path = this.actor.items.get(target.dataset.itemId);
		const shift = path?.system.shifts.find((s) => s.id === target.dataset.shiftId);
		if (!shift) return;
		const { ChatMessage } = foundry.documents;
		return ChatMessage.implementation.create({
			speaker: ChatMessage.implementation.getSpeaker({ actor: this.actor }),
			content: await buildTextCard({
				title: shift.name,
				subtitle: path.name,
				img: path.img,
				content: await foundry.applications.ux.TextEditor.implementation.enrichHTML(shift.text, {
					relativeTo: path,
				}),
			}),
		});
	}

	/**
	 * Send a path's inheritance or damnation text to chat.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The element with `data-item-id` and `data-field`
	 */
	static async _onSendCurseText(_event, target) {
		const path = this.actor.items.get(target.dataset.itemId);
		const field = target.dataset.field;
		if (!path || !["inheritance", "damnation", "majorDamnation", "ability"].includes(field)) return;
		const html = field === "ability" ? path.system.ability.description : path.system[field];
		const label =
			field === "ability"
				? path.system.ability.name
				: localize(`CURSEBORNE.Item.Path.FIELDS.${field}.label`);
		const { ChatMessage } = foundry.documents;
		return ChatMessage.implementation.create({
			speaker: ChatMessage.implementation.getSpeaker({ actor: this.actor }),
			content: await buildTextCard({
				title: path.name,
				subtitle: label,
				img: path.img,
				content: await foundry.applications.ux.TextEditor.implementation.enrichHTML(html, {
					relativeTo: path,
				}),
			}),
		});
	}

	/**
	 * Accept tags dragged from the tag journals onto an item or onto the armor.
	 *
	 * @inheritDoc
	 */
	async _onDrop(event) {
		const data = foundry.applications.ux.TextEditor.getDragEventData(event);
		const tag = await tagFromDrop(data);
		if (!tag) return super._onDrop(event);
		if (!this.actor.isOwner) return;

		const itemId = event.target.closest("[data-item-id]")?.dataset.itemId;
		const item = itemId ? this.actor.items.get(itemId) : null;
		if (item?.type !== "equipment" || item.system.tagKind !== tag.kind) {
			return ui.notifications.warn(localize("CURSEBORNE.Tags.NoItem"));
		}
		return addTag(item, { id: tag.id, note: "" });
	}

	/**
	 * Send one of an equipped item's tags to chat.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The target element
	 */
	static async _onSendItemTag(_event, target) {
		const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
		const index = Number(target.closest("[data-tag-index]")?.dataset.tagIndex);
		if (item) return sendItemTag(item, index);
	}

	/**
	 * Prepare the XP summary and log for display on the biography tab.
	 *
	 * @returns {{ current: number, earned: number, spent: number, gains: object[], spends: object[] }} The XP context
	 */
	_prepareXp() {
		const { current, log } = this.actor.system.xp;
		const sum = (type) =>
			log.filter((entry) => entry.type === type).reduce((total, entry) => total + entry.amount, 0);
		const entries = log
			.map((entry, index) => ({
				...entry,
				index,
				gain: entry.type === "gain",
				date: new Date(entry.timestamp).toLocaleDateString(game.i18n.lang),
			}))
			.reverse(); // Newest first
		return {
			current,
			earned: sum("gain"),
			spent: sum("spend"),
			gains: entries.filter((entry) => entry.gain),
			spends: entries.filter((entry) => !entry.gain),
		};
	}

	/**
	 * Add XP to, or spend XP from, the actor, recording it in the XP log.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The button, with the type of entry in its `data-xp-type`
	 */
	static async _onLogXp(_event, target) {
		if (!this.actor.isOwner) return;
		const type = target.dataset.xpType === "spend" ? "spend" : "gain";
		const box = target.closest(".xp-entry");
		const amount = Math.trunc(Number(box?.querySelector(".xp-amount")?.value));
		const note = box?.querySelector(".xp-note")?.value.trim() ?? "";
		if (!(amount > 0)) {
			return ui.notifications.warn(localize("CURSEBORNE.Experience.EnterAmount"));
		}

		const { current } = this.actor.system.xp;
		if (type === "spend" && amount > current) {
			return ui.notifications.warn(
				game.i18n.format("CURSEBORNE.Experience.NotEnough", { amount, current }),
			);
		}

		const log = foundry.utils.deepClone(this.actor.toObject().system.xp.log);
		log.push({ type, amount, note, timestamp: Date.now() });
		return this.actor.update({
			"system.xp.current": type === "gain" ? current + amount : current - amount,
			"system.xp.log": log,
		});
	}

	/**
	 * Remove an entry from the XP log, undoing its effect on the XP total.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The target element
	 */
	static async _onDeleteXpEntry(_event, target) {
		if (!this.actor.isOwner) return;
		const index = Number(target.closest("[data-xp-index]")?.dataset.xpIndex);
		const log = foundry.utils.deepClone(this.actor.toObject().system.xp.log);
		const [entry] = Number.isNaN(index) ? [] : log.splice(index, 1);
		if (!entry) return;

		const confirmed = await foundry.applications.api.DialogV2.confirm({
			window: { title: localize("CURSEBORNE.Experience.DeleteTitle") },
			content: `<p>${localize("CURSEBORNE.Experience.DeleteContent")}</p>`,
			rejectClose: false,
		});
		if (!confirmed) return;

		const { current } = this.actor.system.xp;
		const delta = entry.type === "gain" ? -entry.amount : entry.amount;
		return this.actor.update({
			"system.xp.current": Math.max(0, current + delta),
			"system.xp.log": log,
		});
	}

	/**
	 * The IDs of spells whose advances are currently shown; spells are collapsed by default.
	 *
	 * @type {SessionSetting<string[]>}
	 */
	#openSpellsSetting = new SessionSetting(`${this.id}-open-spells`, {
		schema: new foundry.data.fields.ArrayField(new foundry.data.fields.StringField()),
	});

	/**
	 * @returns {Set<string>} The IDs of spells that are expanded
	 */
	#getOpenSpells() {
		const stored = this.#openSpellsSetting.get();
		return new Set(Array.isArray(stored) ? stored : []);
	}

	/**
	 * Expand or collapse the list of advances of a spell.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The target element
	 */
	static _onToggleAdvances(_event, target) {
		const row = target.closest("li.spell");
		const id = row?.dataset.itemId;
		if (!id) return;
		const open = this.#getOpenSpells();
		const nowOpen = !open.has(id);
		if (nowOpen) open.add(id);
		else open.delete(id);
		this.#openSpellsSetting.set([...open]);
		row.classList.toggle("open", nowOpen);
	}

	/**
	 * Send an embedded spell advance to chat.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The target element
	 */
	static async _onSendAdvance(_event, target) {
		const item = this.getDocument(target);
		const index = Number(target.closest("[data-advance-index]")?.dataset.advanceIndex);
		if (!item || Number.isNaN(index)) return;
		const content = await item.system.getAdvanceHTML(index);
		if (!content) return;
		return foundry.documents.ChatMessage.implementation.create({
			speaker: foundry.documents.ChatMessage.implementation.getSpeaker({ actor: this.actor }),
			content,
		});
	}

	/**
	 * Pay the cost of a spell or of one of its advances: Bleed removes the curse dice from the actor,
	 * Hold only checks that enough are available. If there are not enough, a dialog says the spell can't be cast.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The target element
	 */
	static async _onSpendCost(_event, target) {
		if (!this.actor.isOwner) return;
		const item = this.getDocument(target);
		if (!item) return;
		const index = target.closest("[data-advance-index]")?.dataset.advanceIndex;
		const advance = index === undefined ? null : item.system.advanceList[Number(index)];
		const { type, value } = advance ? advance.cost : item.system.cost;
		const name = advance ? `${advance.name} (${item.name})` : item.name;
		if (!(value > 0)) return;

		const current = this.actor.system.curseDice.value;
		if (current < value) {
			return foundry.applications.api.DialogV2.prompt({
				window: { title: localize("CURSEBORNE.Item.Spell.CannotCastTitle") },
				content: `<p>${game.i18n.format("CURSEBORNE.Item.Spell.CannotCast", {
					name: foundry.utils.escapeHTML(name),
					cost: value,
					current,
				})}</p>`,
				ok: { label: localize("CURSEBORNE.Item.Spell.CannotCastOk") },
				rejectClose: false,
			});
		}

		// Holding does not remove dice, the system only checks that enough are available
		if (type === "bleed") {
			// The option travels to every client, so that all of them can show the bleed pulse
			await this.actor.update(
				{ "system.curseDice.value": current - value },
				{ curseborneBleed: { amount: value } },
			);
		}
		ui.notifications.info(
			game.i18n.format(`CURSEBORNE.Item.Spell.${type === "hold" ? "Held" : "Bled"}`, {
				name,
				cost: value,
			}),
		);
	}

	/**
	 * Handle changes to the cost of an embedded spell advance, which owners may adjust.
	 *
	 * @param {Event} event - The change event
	 */
	async _onChangeAdvanceCost(event) {
		const target = event.target;
		if (!target.matches?.(".advance-cost-input")) return;
		event.stopPropagation();
		if (!this.actor.isOwner) return;
		const item = this.getDocument(target);
		const index = Number(target.closest("[data-advance-index]")?.dataset.advanceIndex);
		if (!item || Number.isNaN(index)) return;
		const advanceList = foundry.utils.deepClone(item.toObject().system.advanceList);
		if (!advanceList[index]) return;
		advanceList[index].cost.value = Math.max(0, Math.trunc(Number(target.value)) || 0);
		return item.update({ "system.advanceList": advanceList });
	}

	/** @inheritDoc */
	_attachFrameListeners() {
		super._attachFrameListeners();
		this.element.addEventListener("change", this._onChangeAdvanceCost.bind(this));
	}

	/**
	 * Whether the sidebar is collapsed.
	 *
	 * @type {SessionSetting<boolean>}
	 * @private
	 */
	#sidebarSetting = new SessionSetting(`${this.id}-sidebarCollapsed`, {
		schema: new foundry.data.fields.BooleanField({ initial: false }),
	});

	/**
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} _target - The target element
	 */
	static async _onToggleSidebar(event, _target) {
		event.preventDefault();
		const isCollapsed = this.element.classList.contains("sidebar-collapsed");
		const state = Flip?.getState(
			this.element.querySelectorAll(
				".sidebar, .skills-edges, .skills-edges > fieldset, section.active > *",
			),
			{ props: "padding,padding-right,margin,min-width" },
		);
		this.element.classList.toggle("sidebar-collapsed", !isCollapsed);
		Flip?.from(state, {
			absolute: true,
			// stagger: 0.02,
			clearProps: true,
			toggleClass: "flipping",
			nested: true,
			duration: 0.5,
			ease: "power1.inOut",
		});
		this.#sidebarSetting.set(!isCollapsed);
		if (Flip == null) this.render();
	}

	/**
	 * Filter displayed equipment based on a search query, using equipment type and name.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {string} _query - The search query
	 * @param {RegExp} _rgx - The regular expression used to match the query
	 * @param {HTMLElement} html - The list of equipment
	 */
	static _onEquipmentSearch(event, _query, _rgx, html) {
		this._searchFilters.equipment._filter = foundry.utils.debounce(
			this._searchFilters.equipment.callback,
			200,
		);
		const searchMode = this.#searchModesSetting.get().equipment;

		// Store state for animation
		let state;
		if (!(event instanceof KeyboardEvent))
			state = Flip?.getState("search, section.equipment-type, li.item", {
				props: "padding",
			});

		const types = html.querySelectorAll("section.equipment-type");
		for (const type of types) {
		}
	}

	/**
	 * Filter displayed spells based on a search query, using practice/group/spell name/(optionally, spell description).
	 * When the practice/group is matched, all spells within it are displayed.
	 * Otherwise, only spells whose name (and description) match the query are displayed.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} event - The triggering event
	 * @param {string} _query - The search query
	 * @param {RegExp} rgx - The regular expression used to match the query
	 * @param {HTMLElement} html - The list of spells
	 */
	static _onSpellSearch(event, _query, rgx, html) {
		// HACK: Reset the filter function previously overridden in the initial render
		this._searchFilters.spells._filter = foundry.utils.debounce(
			this._searchFilters.spells.callback,
			200,
		);
		const searchMode = this.#searchModesSetting.get().spells;
		const sortMode = this.actor.system.ui.spellSorting;

		// Store state for animation
		let state;
		// NOTE: "Enter" KeyboardEvents are passed when the filter callback is initially triggered by a (re)render
		if (!(event instanceof KeyboardEvent))
			state = Flip?.getState(
				html.querySelectorAll("search, section.practice, ol.group, li.spell"),
				{
					props: "padding",
				},
			);

		if (sortMode === "grouped") {
			const practices = html.querySelectorAll("section.practice");
			for (const practice of practices) {
				let practiceMatches = false;
				let practiceVisible = false;
				const practiceName = practice.querySelector(".header").textContent;
				if (rgx.test(practiceName)) {
					practiceVisible = practiceMatches = true;
				}
				const groups = practice.querySelectorAll("ol.group");
				for (const group of groups) {
					let groupMatches = false;
					let groupVisible = practiceMatches || false;
					const groupName = group.querySelector(".group-header").textContent;
					if (rgx.test(groupName)) {
						groupVisible = groupMatches = true;
					}
					const spells = group.querySelectorAll("li.spell");
					for (const spell of spells) {
						const name = spell.querySelector(".item-name").textContent;

						const item = this.actor.items.get(spell.dataset.itemId);
						const description = item.system.description;
						const attunements = spell.querySelector(".spell-attunements")?.textContent ?? "";
						const fullSearchMatches =
							searchMode === CONST.DIRECTORY_SEARCH_MODES.FULL &&
							(rgx.test(attunements) || rgx.test(description));

						const matches = practiceMatches || groupMatches || rgx.test(name) || fullSearchMatches;
						spell.style.display = matches || groupMatches ? "" : "none";
						if (matches) {
							groupVisible = practiceVisible = true;
						}
					}
					group.style.display = groupVisible ? "" : "none";
				}
				practice.style.display = practiceVisible ? "" : "none";
			}
		} else if (sortMode === "flat") {
			const spells = html.querySelectorAll("li.spell");
			for (const spell of spells) {
				const name = spell.querySelector(".item-name").textContent;

				const item = this.actor.items.get(spell.dataset.itemId);
				const description = item.system.description;
				const attunements = spell.querySelector(".spell-attunements")?.textContent ?? "";
				const fullSearchMatches =
					searchMode === CONST.DIRECTORY_SEARCH_MODES.FULL &&
					(rgx.test(attunements) || rgx.test(description));

				const matches = rgx.test(name) || fullSearchMatches;
				spell.style.display = matches ? "" : "none";
			}
		}

		// Animate the changes unless the callback is triggered by a re-render
		if (state) {
			Flip?.from(state, {
				duration: 0.3,
				stagger: 0.01,
				absolute: true,
				fade: true,
				ease: "power1.inOut",
				transition: "none",
				clearProps: true,
				paused: globalThis.pausegsap,
				nested: true,
				onEnter: (elements) => gsap.fromTo(elements, { opacity: 0 }, { duration: 0.3, opacity: 1 }),
				onLeave: (elements) => gsap.fromTo(elements, { opacity: 1 }, { duration: 0.3, opacity: 0 }),
			});
		}
	}

	/**
	 * Toggle between filtering spells including their description, and filtering only by practice/group/spell name.
	 *
	 * @this {AccursedSheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The target
	 */
	static _onToggleSearch(_event, target) {
		// Modes: CONST.DIRECTORY_SEARCH_MODES.FULL, CONST.DIRECTORY_SEARCH_MODES.NAME;
		const search = target.closest("search").dataset.search;
		const searchModes = this.#searchModesSetting.get();
		const searchMode = searchModes[search];
		const newMode =
			searchMode === CONST.DIRECTORY_SEARCH_MODES.FULL
				? CONST.DIRECTORY_SEARCH_MODES.NAME
				: CONST.DIRECTORY_SEARCH_MODES.FULL;
		this.#searchModesSetting.set({ ...searchModes, [search]: newMode });
		this._applySearchMode(search, newMode);
		this._searchFilters[search].filter(new Event("input"), this._searchFilters[search].query);
	}

	/**
	 * Applies the current search mode to a search button.
	 *
	 * @param {string} search - The search for which to apply the search mode
	 * @param {string} searchMode - The search mode to apply
	 */
	_applySearchMode(search, searchMode) {
		// Retrieve search mode from session setting, update button accordingly
		const searchModes = this.#searchModesSetting.get();
		searchMode ??= searchModes[search];
		const searchIcon =
			searchMode === CONST.DIRECTORY_SEARCH_MODES.FULL ? "fa-file-magnifying-glass" : "fa-search";
		const searchTooltip =
			searchMode === CONST.DIRECTORY_SEARCH_MODES.NAME
				? "SIDEBAR.SearchModeName"
				: "SIDEBAR.SearchModeFull";
		const searchButton = this.element.querySelector(
			`search[data-search="${search}"] button.toggle-search-mode`,
		);
		searchButton.classList.remove("fa-file-magnifying-glass", "fa-search");
		searchButton.classList.add("fa-solid", searchIcon);
		searchButton.dataset.tooltip = searchTooltip;
		searchButton.ariaLabel = game.i18n.localize(searchTooltip);
	}

	/**
	 * Submit a document update based on the processed form data.
	 * @param {SubmitEvent} _event                   The originating form submission event
	 * @param {HTMLFormElement} _form                The form element that was submitted
	 * @param {object} submitData                   Processed and validated form data to be used for a document update
	 * @returns {Promise<void>}
	 * @protected
	 * @override
	 */
	async _processSubmitData(_event, _form, submitData) {
		const overrides = foundry.utils.flattenObject(this.actor.overrides);
		for (const k of Object.keys(overrides)) delete submitData[k];
		await this.document.update(submitData);
	}

	/**
	 * Disables inputs subject to active effects
	 */
	#disableOverrides() {
		const flatOverrides = foundry.utils.flattenObject(this.actor.overrides);
		for (const override of Object.keys(flatOverrides)) {
			const input = this.element.querySelector(`[name="${override}"]`);
			if (input) {
				input.disabled = true;
			}
		}
	}
}
