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

type EnumObject = Record<string, string | number>

const INTEGER_RE = /^[+-]?\d+$/;

/**
 * Parses a string enum name or integer literal into a value of `obj`, matching .NET `Enum.Parse` behavior
 * by accepting arbitrary integer strings even if they do not correspond to a named member.
 *
 * @param obj - TypeScript enum object to resolve against.
 * @param input - Member name or base-10 integer string.
 * @param ignoreCase - Whether member-name matching is case-insensitive (defaults to `false`).
 * @throws If `input` is blank or cannot be matched to a member or integer.
 */
export function parseEnum<T extends EnumObject>(
    obj: T,
    input: string,
    ignoreCase = false
): T[keyof T] {
    if (input.trim() === "")
        throw new Error("Must specify valid value for parsing.");

    const result = resolveEnum(obj, input, ignoreCase, true);

    if (result === undefined)
        throw new Error(`Requested value '${input}' was not found.`);

    return result;
}

/**
 * Attempts to resolve a case-insensitive member name, numeric string, or number to a defined value in `enumObj`.
 * Unlike {@link parseEnum}, numeric inputs that are not present in `enumObj` return `undefined`.
 *
 * @param enumObj - TypeScript enum object to resolve against.
 * @param value - Member name, base-10 numeric string, or raw numeric enum value.
 * @returns The matched enum value, or `undefined` if no defined member matches.
 */
export function tryParseEnum<T extends EnumObject>(
    enumObj: T, value: string | number
): T[keyof T] | undefined {
    return resolveEnum(enumObj, value, true, false);
}

/** Checks whether all bits set in `flag` are also set in the bitfield `value`. */
export function hasFlag(value: number, flag: number): boolean {
    return (value & flag) === flag;
}

/**
 * Shared enum lookup supporting numeric values, integer strings, and non-numeric enum keys
 * (skipping TypeScript's reverse-mapped numeric keys).
 */
function resolveEnum<T extends EnumObject>(
    enumObj: T,
    input: string | number,
    ignoreCase: boolean,
    allowUnknownNumber: boolean
): T[keyof T] | undefined {
    if (typeof input === "number") {
        const exists = Object.values(enumObj).includes(input);
        return exists || allowUnknownNumber ? (input as T[keyof T]) : undefined;
    }

    const text = input.trim();

    if (text === "")
        return undefined;

    if (INTEGER_RE.test(text))
        return resolveEnum(enumObj, Number(text), ignoreCase, allowUnknownNumber);

    const wanted = ignoreCase ? text.toLowerCase() : text;
    const name = Object.keys(enumObj).find(
        k => Number.isNaN(Number(k)) && (ignoreCase ? k.toLowerCase() : k) === wanted
    );

    return name !== undefined ? enumObj[name] as T[keyof T] : undefined;
}