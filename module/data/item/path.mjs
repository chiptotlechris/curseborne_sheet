// SPDX-FileCopyrightText: © 2025 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: LicenseRef-CopyrightEthaks

import { toLabelObject } from "@helpers/utils.mjs";
import { CollectionField } from "@models/fields/object.mjs";
import { Complication, Enhancement } from "@models/modifiers.mjs";
import { CurseborneItemBase, LimitedActorTypesItem } from "./base.mjs";

export class Path extends LimitedActorTypesItem(CurseborneItemBase) {
	/** @inheritDoc */
	static get metadata() {
		return {
			...super.metadata,
			type: "path",
		};
	}

	/** @inheritDoc */
	static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CURSEBORNE.Item.Path"];

	/** @inheritDoc */
	static defineSchema() {
		const schema = super.defineSchema();
		const fields = foundry.data.fields;

		// Every path has associated skills on which dots can be spent
		schema.skills = new fields.SetField(
			new fields.StringField({
				required: true,
				blank: false,
			}),
			{ required: true },
		);

		// Every path has a spread of dots that can be spent on attribute groups, one set for when it is a major path, one for minor
		schema.attributes = new fields.SchemaField(
			["major", "minor"].reduce((groups, group) => {
				groups[group] = new fields.SchemaField(
					Object.keys(curseborne.config.attributeGroups).reduce((attributes, attribute) => {
						attributes[attribute] = new fields.NumberField({
							required: true,
							nullable: false,
							integer: true,
							initial: 0,
							min: 0,
						});
						return attributes;
					}, {}),
				);
				return groups;
			}, {}),
			{ required: true },
		);

		// Lineage and family paths provide an inheritance if they are major
		// TODO: Should this be a simple field or a full document (to be referenced?)
		schema.inheritance = new fields.HTMLField({ required: true, blank: true });

		// What a major path adds to the curse's damnation, such as a family's own urge or hunger
		schema.majorDamnation = new fields.HTMLField({ required: true, nullable: false, initial: "" });

		// Selectable Wild Form shifts (Primal lineages and families)
		schema.shifts = new fields.ArrayField(
			new fields.SchemaField({
				id: new fields.StringField({ required: true, blank: false }),
				name: new fields.StringField({ required: true, blank: false }),
				text: new fields.HTMLField({ required: true, blank: true }),
				// How many times the option can be taken
				max: new fields.NumberField({ required: true, integer: true, initial: 1, min: 1 }),
				// What choosing the option does to rolls and armor; `target` is an attribute arena,
				// "influence", "defense", "intimidation" or empty for everything
				effect: new fields.SchemaField({
					target: new fields.StringField({ required: true, blank: true, initial: "" }),
					enhancement: new fields.NumberField({ required: true, integer: true, initial: 0 }),
					hits: new fields.NumberField({ required: true, integer: true, initial: 0 }),
					armor: new fields.NumberField({ required: true, integer: true, initial: 0 }),
				}),
			}),
		);

		// How many options are taken from this path's list while in Damnation, when it is the major path
		schema.damnationPicks = new fields.NumberField({ required: true, integer: true, initial: 0, min: 0 });

		schema.enhancements = new CollectionField(new fields.EmbeddedDataField(Enhancement));
		schema.complications = new CollectionField(new fields.EmbeddedDataField(Complication));

		return schema;
	}

	async setMajor() {
		if (!this.actor) return;
		return this.actor.update({ "system.major": this.parent.id });
	}

	/**
	 * Generate an array containing Path Items or their index entries.
	 *
	 * @returns {Promise<(Item | object)[]>}
	 */
	static async getAllPaths(actor) {}

	static getAllPathsSync(actor) {}

	/** @inheritDoc */
	async _preCreate(data, options, user) {
		if ((await super._preCreate(data, options, user)) === false) return false;

		// Prevent creation of a second path of a given type within an actor
		if (this.item.isEmbedded) {
			const existing = this.actor.itemTypes[this.constructor.metadata.type].find(
				(p) => p.type === this.parent.type,
			);
			if (existing) {
				ui.notifications?.error(
					game.i18n.format("CURSEBORNE.ERROR.DuplicateItemType", {
						type: game.i18n.localize(`TYPES.Item.${this.parent.type}`),
					}),
				);
				return false;
			}
		}
	}

	/** @inheritDoc */
	async _onDelete(options, userId) {
		await super._onDelete?.(options, userId);

		// An actor holds one path of each type; if duplicates slipped in, removing one removes them all,
		// rather than having the next one appear in its place
		if (userId !== game.user.id || !this.actor) return;
		const others = this.actor.itemTypes[this.parent.type].filter((p) => p.id !== this.parent.id);
		if (others.length) await this.actor.deleteEmbeddedDocuments("Item", others.map((p) => p.id));
	}

	/** @override */
	async prepareSheetContext(context) {
		await super.prepareSheetContext(context);

		const choices = this.actor
			? toLabelObject(
					this.actor.itemTypes.skill.map((skill) => [skill.system.identifier, skill.name]),
				)
			: toLabelObject(Object.values(curseborne.config.skills).map(({ id, name }) => [id, name]));

		context.skills = {
			options: Object.entries(choices).map(([id, value]) => ({
				value: id,
				...value,
			})),
		};

		for (const field of ["damnation", "majorDamnation", "inheritance"]) {
			if (this.item.system.schema.getField(field)) {
				context[field] = {
					enriched: await foundry.applications.ux.TextEditor.enrichHTML(this.item.system[field], {
						relativeTo: this.item,
						secrets: this.item.isOwner,
						rollData: context.rollData ?? this.item.getRollData(),
					}),
				};
			}
		}
	}

	/** @inheritDoc */
	async _prepareEmbedContext(config, options) {
		const context = await super._prepareEmbedContext(config, options);

		const canBeMajor = this.parent.type === "lineage" || this.parent.type === "family";
		const isMajor = this.actor?.system.major === this.parent.id;
		if (canBeMajor) {
			if (isMajor) context.subtitle += ` — ${game.i18n.localize("CURSEBORNE.Item.Path.Major")}`;
			else context.subtitle += ` — ${game.i18n.localize("CURSEBORNE.Item.Path.Minor")}`;
		}

		if (this.skills.size) {
			const skills = this.actor
				? this.skills.map((skill) => this.actor.system.skills[skill]?.parent.name)
				: this.skills.map((s) => game.i18n.localize(curseborne.config.skills[s].name));
			context.details.push({
				label: game.i18n.localize("CURSEBORNE.Item.Path.FIELDS.skills.label"),
				value: game.i18n
					.getListFormatter({ type: "conjunction", style: "narrow" })
					.format(skills.filter((s) => s)),
			});
		}

		// Prepare damnation and inheritance fields if this is the major Path
		if (this.actor && this.actor.system.major === this.parent.id)
			await Promise.all(
				["damnation", "inheritance"].map(async (fieldName) => {
					const field = this.item.system.schema.getField(fieldName);
					if (field && this.item.system[fieldName]?.length) {
						context.enriched.push({
							label: field.label,
							classes: fieldName,
							enriched: await foundry.applications.ux.TextEditor.enrichHTML(
								this.item.system[fieldName],
								{
									relativeTo: this.item,
									secrets: this.item.isOwner,
									rollData: context.rollData,
								},
							),
						});
					}
				}),
			);

		return context;
	}
}
