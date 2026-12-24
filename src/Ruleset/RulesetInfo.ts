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
import type {Ruleset} from "./Ruleset";

type RulesetConstructor = new () => Ruleset;

/** Lightweight descriptor for a ruleset, also acting as the registry used to look up and instantiate registered rulesets. */
export class RulesetInfo {
    private static readonly rulesets: Ruleset[] = [];

    /**
     * Creates a ruleset descriptor.
     *
     * @param shortName - Stable lowercase ruleset identifier (defaults to `""`).
     * @param name - Human-readable display name (defaults to `""`).
     * @param ID - Numeric legacy ruleset ID (`0`–`3` for standard modes, or `-1` when unassigned).
     */
    constructor(
        public shortName = "",
        public name = "",
        public ID = -1,
    ) {
    }

    /**
     * Registers one or more {@link Ruleset} classes so they can be resolved via {@link getRulesetInfo} and {@link createRuleset}.
     *
     * @param rulesets - Ruleset constructors to instantiate and add to the registry.
     */
    public static register(...rulesets: RulesetConstructor[]): void {
        for (const ruleset of rulesets)
            RulesetInfo.rulesets.push(new ruleset());
    }

    /**
     * Instantiates a fresh {@link Ruleset} matching this descriptor's {@link shortName}.
     *
     * @throws If no registered ruleset matches {@link shortName}.
     */
    public createRuleset(): Ruleset {
        const ruleset = RulesetInfo.rulesets.find(r => r.shortName === this.shortName);

        if (!ruleset)
            throw new Error(`Unknown ruleset: ${this.name}`);

        return new (ruleset.constructor as RulesetConstructor)();
    }

    /**
     * Looks up the registered {@link RulesetInfo} for a numeric ruleset ID.
     *
     * @param id - Numeric ruleset ID to search for.
     * @returns Matching descriptor, or `undefined` if no registered ruleset has that ID.
     */
    public static getRulesetInfo(id: number): RulesetInfo | undefined {
        return RulesetInfo.rulesets.find(r => r.rulesetInfo.ID === id)?.rulesetInfo;
    }

    /** Creates a copy of this descriptor with the same {@link shortName}, {@link name}, and {@link ID}. */
    public clone(): RulesetInfo {
        return new RulesetInfo(this.shortName, this.name, this.ID);
    }

    [inspect.custom](): string {
        return this.name;
    }

    /** Checks whether another descriptor refers to the same ruleset by comparing {@link shortName}. */
    public equals(other: RulesetInfo): boolean {
        return this.shortName === other.shortName;
    }
}
