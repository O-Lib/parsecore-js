//MIT License
//
// Copyright (c) 2026-Present O!Lib
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

import {inspect} from "node:util";
import {ModType} from "../../Enums/ModType";
import type {IMod} from "../../Interfaces/IMod";

/** Constructor signature matching any concrete or abstract {@link Mod} class, used for mod compatibility checks. */
export type ModConstructor = abstract new (...args: unknown[]) => Mod

/** Base class for all gameplay mods across osu! rulesets. */
export abstract class Mod implements IMod {
    /** Human-readable display name of the mod (for example, `"Double Time"`). */
    public abstract readonly name: string;
    /** Short uppercase code identifying the mod (for example, `"DT"`). */
    public abstract readonly acronym: string;
    /** Short flavor text or summary describing the mod's effect. */
    public abstract readonly description: string;

    /** Category grouping this mod by gameplay effect. */
    public get type(): ModType {
        return ModType.Fun;
    }

    /** Score multiplier applied while this mod is active. */
    public get scoreMultiplier(): number {
        return 1;
    }

    /** Whether plays using this mod with its current settings are eligible for ranking. */
    public get ranked(): boolean {
        return false;
    }

    /** Mod base or concrete classes that cannot be combined with this mod. */
    public get incompatibleMods(): ModConstructor[] {
        return [];
    }

    /** Instantiates a fresh default copy of this mod using its concrete constructor. */
    public createMod(): Mod {
        const ctor = this.constructor as new () => Mod;
        return new ctor();
    }

    /** Creates a copy of this mod instance, preserving all configurable settings via {@link copyFrom}. */
    public clone(): this {
        const result = this.createMod() as this;
        result.copyFrom(this);

        return result;
    }

    /**
     * Copies configurable settings from another mod of the exact same concrete class into this instance.
     *
     * @param source - Mod instance to copy settings from.
     * @throws If `source` does not share the same constructor as this mod.
     */
    public copyFrom(source: Mod): void {
        if (source.constructor !== this.constructor)
            throw new Error(`Expected mod of type ${this.constructor.name}, got ${source.constructor.name}.`);
    }

    /** Checks whether `other` is an instance of the same concrete mod class with equivalent settings. */
    public equals(other: Mod): boolean {
        return this.constructor === other.constructor;
    }

    [inspect.custom](): string {
        return `${this.acronym}`;
    }
}