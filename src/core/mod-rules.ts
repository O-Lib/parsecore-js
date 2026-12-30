// MIT License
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
//

import type {GameMode} from "./types";

/**
 * Union of all recognized osu! mod acronyms across osu!, taiko, catch, and mania.
 *
 * Includes classic difficulty/speed/automation mods (e.g., `"EZ"`, `"HR"`, `"DT"`,
 * `"NC"`, `"HT"`, `"HD"`, `"FL"`, `"NF"`, `"SD"`, `"PF"`, `"CL"`, `"DA"`, `"SV2"`),
 * osu!mania key-count overrides (`"1K"` through `"10K"`), and osu!lazer-specific
 * gameplay/fun mods (e.g., `"DC"`, `"WU"`, `"WD"`, `"AS"`, `"BL"`, `"TC"`, `"DF"`).
 */
export type ModAcronym =
    | "1K"
    | "2K"
    | "3K"
    | "4K"
    | "5K"
    | "6K"
    | "7K"
    | "8K"
    | "9K"
    | "10K"
    | "AC"
    | "AD"
    | "AL"
    | "AP"
    | "AS"
    | "AT"
    | "BL"
    | "BM"
    | "BR"
    | "BU"
    | "CL"
    | "CN"
    | "CO"
    | "CS"
    | "DA"
    | "DC"
    | "DF"
    | "DP"
    | "DS"
    | "DT"
    | "EZ"
    | "FF"
    | "FI"
    | "FL"
    | "FR"
    | "GR"
    | "HD"
    | "HO"
    | "HR"
    | "HT"
    | "IN"
    | "MF"
    | "MG"
    | "MR"
    | "MU"
    | "NC"
    | "NF"
    | "NR"
    | "NS"
    | "PF"
    | "RD"
    | "RF"
    | "RP"
    | "RX"
    | "SD"
    | "SG"
    | "SI"
    | "SO"
    | "ST"
    | "SR"
    | "SV2"
    | "SW"
    | "SY"
    | "TC"
    | "TD"
    | "TP"
    | "TR"
    | "WD"
    | "WG"
    | "WU";

// Per-ruleset allowlists of valid mod acronyms matching osu!lazer rulesets.
const MODE_MOD_LISTS: Readonly<Record<GameMode, readonly ModAcronym[]>> = {
    osu: [
        "AC", "AD", "AL", "AP", "AS", "AT", "BL", "BM", "BR", "BU",
        "CL", "CN", "DA", "DC", "DF", "DP", "DT", "EZ", "FL", "FR",
        "GR", "HD", "HR", "HT", "MG", "MR", "MU", "NC", "NF", "NS",
        "PF", "RD", "RP", "RX", "SD", "SG", "SI", "SO", "ST", "SV2",
        "SY", "TC", "TD", "TP", "TR", "WD", "WG", "WU"
    ],
    taiko: [
        "AC", "AS", "AT", "CL", "CN", "CS", "DA", "DC", "DT", "EZ",
        "FL", "HD", "HR", "HT", "MU", "NC", "NF", "PF", "RD", "RX",
        "SD", "SG", "SR", "SV2", "SW", "WD", "WU"
    ],
    catch: [
        "AC", "AT", "CL", "CN", "DA", "DC", "DT", "EZ", "FF", "FL",
        "HD", "HR", "HT", "MF", "MR", "MU", "NC", "NF", "NS", "PF",
        "RF", "RX", "SD", "SV2", "SY", "WD", "WU"
    ],
    mania: [
        "1K", "2K", "3K", "4K", "5K", "6K", "7K", "8K", "9K", "10K",
        "AC", "AS", "AT", "CL", "CN", "CO", "CS", "DA", "DC", "DS",
        "DT", "EZ", "FI", "FL", "HD", "HO", "HR", "HT", "IN", "MR",
        "MU", "NC", "NF", "NR", "PF", "RD", "SD", "SV2", "WD", "WU"
    ]
};

const VALID_MODS_BY_MODE: Readonly<Record<GameMode, ReadonlySet<string>>> = {
    osu: new Set<string>(MODE_MOD_LISTS.osu),
    taiko: new Set<string>(MODE_MOD_LISTS.taiko),
    catch: new Set<string>(MODE_MOD_LISTS.catch),
    mania: new Set<string>(MODE_MOD_LISTS.mania)
};

type IncompatRule = readonly ModAcronym[];

// Shared mutual-exclusivity cliques reused across multiple rulesets.
const RATE_WITH_AS: IncompatRule = ["AS", "DC", "DT", "HT", "NC", "WD", "WU"];
const RATE_NO_AS: IncompatRule = ["DC", "DT", "HT", "NC", "WD", "WU"];
const DIFF_ADJUST_GROUP: IncompatRule = ["DA", "EZ", "HR"];
const FAIL_GROUP: IncompatRule = ["CN", "NF", "PF", "SD"];
const MANIA_KEYS_GROUP: IncompatRule = [
    "1K", "2K", "3K", "4K", "5K", "6K", "7K", "8K", "9K", "10K"
];

/**
 * Expands mutually exclusive mod cliques and pairwise exclusions into a
 * symmetric adjacency map for O(1) compatibility lookups.
 */
function buildIncompatMap(
    cliques: readonly IncompatRule[],
    pairs: readonly (readonly [ModAcronym, ModAcronym])[]
): ReadonlyMap<string, ReadonlySet<string>> {
    const map = new Map<string, Set<string>>();

    const addPair = (a: string, b: string) => {
        if (a === b)
            return;

        let setA = map.get(a);
        if (setA === undefined) {
            setA = new Set<string>();
            map.set(a, setA);
        }
        setA.add(b);

        let setB = map.get(b);
        if (setB === undefined) {
            setB = new Set<string>();
            map.set(b, setB);
        }
        setB.add(a);
    };

    // Every pair within a clique is mutually exclusive.
    for (let c = 0; c < cliques.length; c++) {
        const group = cliques[c];
        for (let i = 0; i < group.length; i++) {
            for (let j = i + 1; j < group.length; j++)
                addPair(group[i], group[j]);
        }
    }

    for (let i = 0; i < pairs.length; i++)
        addPair(pairs[i][0], pairs[i][1]);

    return map;
}

// Per-ruleset incompatibility graphs mirroring osu!lazer Mod.IncompatibleMods.
const INCOMPATIBLE_BY_MODE: Readonly<Record<GameMode, ReadonlyMap<string, ReadonlySet<string>>>> = {
    osu: buildIncompatMap(
        [
            RATE_WITH_AS,
            DIFF_ADJUST_GROUP,
            FAIL_GROUP,
            ["AC", "CN", "NF", "PF"],
            ["AL", "AT", "CN", "RX", "SG"],
            ["AP", "AT", "CN", "MG", "RP"],
            ["AP", "AT", "CN", "MG", "RX"],
            ["AP", "AT", "CN", "SO"],
            ["AP", "AT", "CN", "TD"],
            ["DF", "DP", "GR", "SI", "TC"],
            ["AD", "FR", "HD"],
            ["DP", "FR", "HD"],
            ["AD", "GR", "SI"],
            ["DP", "MG", "RP", "TR", "WG"]
        ],
        [
            ["AC", "EZ"],
            ["AD", "DF"],
            ["AD", "HD"],
            ["AD", "TP"],
            ["AS", "AT"],
            ["AS", "CN"],
            ["AT", "DP"],
            ["AT", "WG"],
            ["BL", "FL"],
            ["BM", "FL"],
            ["BM", "NS"],
            ["BM", "TD"],
            ["BR", "BU"],
            ["BU", "MG"],
            ["BU", "RP"],
            ["CL", "ST"],
            ["DA", "TP"],
            ["DP", "HD"],
            ["DP", "TP"],
            ["FR", "TR"],
            ["HD", "SI"],
            ["HD", "TC"],
            ["HR", "MR"],
            ["RD", "TP"],
            ["SD", "TP"],
            ["SO", "TP"],
            ["ST", "TP"],
            ["TC", "TP"]
        ]
    ),
    taiko: buildIncompatMap(
        [
            RATE_WITH_AS,
            DIFF_ADJUST_GROUP,
            FAIL_GROUP,
            ["AC", "CN", "NF", "PF"],
            ["AT", "CN", "RX", "SG"]
        ],
        [
            ["AS", "AT"],
            ["AS", "CN"],
            ["RD", "SW"]
        ]
    ),
    catch: buildIncompatMap(
        [
            RATE_NO_AS,
            DIFF_ADJUST_GROUP,
            FAIL_GROUP,
            ["AC", "CN", "NF", "PF"],
            ["AT", "CN", "MF", "RX"]
        ],
        [
            ["AC", "EZ"],
            ["AT", "RF"],
            ["CN", "RF"]
        ]
    ),
    mania: buildIncompatMap(
        [
            MANIA_KEYS_GROUP,
            RATE_WITH_AS,
            DIFF_ADJUST_GROUP,
            FAIL_GROUP,
            ["AC", "CN", "NF", "PF"],
            ["CO", "FI", "FL", "HD"],
            ["HO", "IN", "NR"]
        ],
        [
            ["AC", "EZ"],
            ["AS", "AT"],
            ["AS", "CN"],
            ["AT", "CN"]
        ]
    )
};

/**
 * Validates that every acronym in `acronyms` is supported by `mode`, contains no
 * duplicates, and has no mutually incompatible mod pairs.
 *
 * @param mode - Target osu! game mode.
 * @param acronyms - Normalized uppercase mod acronyms to validate.
 * @throws {Error} If any mod is invalid for `mode`, duplicated, or incompatible with another mod.
 */
export function assertValidModSet(mode: GameMode, acronyms: readonly string[]): void {
    const valid = VALID_MODS_BY_MODE[mode];
    const incompat = INCOMPATIBLE_BY_MODE[mode];

    for (let i = 0; i < acronyms.length; i++) {
        const a = acronyms[i];
        if (!valid.has(a))
            throw new Error(`Mod "${a}" is not available in ${mode}.`);

        const blocked = incompat.get(a);
        for (let j = i + 1; j < acronyms.length; j++) {
            const b = acronyms[j];
            if (a === b)
                throw new Error(`Duplicate mod "${a}" in ${mode}.`);

            if (blocked?.has(b))
                throw new Error(`Incompatible mods in ${mode}: "${a}" cannot be combined with "${b}".`);
        }
    }
}
