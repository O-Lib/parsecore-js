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

/** Possible judgement outcomes for hit objects, ticks, bonuses, and slider events across all rulesets. */
export enum HitResult {
    /** No judgement has been recorded. */
    None,
    /** Complete miss that breaks combo and awards zero accuracy credit. */
    Miss,
    /** Lowest passing accuracy judgement (50 in osu!standard and osu!mania). */
    Meh,
    /** Mid-tier passing accuracy judgement (100 in osu!standard; Good in osu!taiko and osu!mania). */
    Ok,
    /** High passing accuracy judgement (200 in osu!mania). */
    Good,
    /** Top standard accuracy judgement (300 across osu!standard, osu!taiko, osu!catch, and osu!mania). */
    Great,
    /** Highest precision judgement (MAX / rainbow 300 in osu!mania). */
    Perfect,
    /** Missed small tick (such as a catch droplet) that affects accuracy without breaking combo. */
    SmallTickMiss,
    /** Hit small tick that contributes to accuracy without incrementing combo. */
    SmallTickHit,
    /** Missed large tick (such as a slider tick or repeat) that breaks combo and affects accuracy. */
    LargeTickMiss,
    /** Hit large tick that increments combo and contributes to accuracy. */
    LargeTickHit,
    /** Small bonus score award (such as spinner spins or swell ticks) with no combo or accuracy impact. */
    SmallBonus,
    /** Large bonus score award (such as spinner bonus or drumroll bonus) with no combo or accuracy impact. */
    LargeBonus,
    /** Non-scorable miss with no effect on score, combo, or accuracy. */
    IgnoreMiss,
    /** Non-scorable hit with no effect on score, combo, or accuracy. */
    IgnoreHit,
    /** Breaks combo without directly affecting accuracy. */
    ComboBreak,
    /** Successful slider tail judgement that awards score, combo, and accuracy. */
    SliderTailHit,
}

/** Returns whether `hitResult` increments the player's combo (both affects combo and counts as a hit). */
export function increaseCombo(hitResult: HitResult): boolean {
    return affectsCombo(hitResult) && isHit(hitResult);
}

/** Returns whether `hitResult` resets the player's combo (affects combo and is not a hit). */
export function breaksCombo(hitResult: HitResult): boolean {
    return affectsCombo(hitResult) && !isHit(hitResult);
}

/** Returns whether `hitResult` can change combo state, excluding small ticks, bonuses, ignored results, and {@link HitResult.None}. */
export function affectsCombo(hitResult: HitResult): boolean {
    switch (hitResult) {
        case HitResult.None:
        case HitResult.SmallTickHit:
        case HitResult.SmallTickMiss:
        case HitResult.SmallBonus:
        case HitResult.LargeBonus:
        case HitResult.IgnoreHit:
        case HitResult.IgnoreMiss:
            return false;

        default:
            return true;
    }
}

/** Returns whether `hitResult` represents a successful hit rather than a miss, combo break, or {@link HitResult.None}. */
export function isHit(hitResult: HitResult): boolean {
    switch (hitResult) {
        case HitResult.None:
        case HitResult.IgnoreMiss:
        case HitResult.Miss:
        case HitResult.SmallTickMiss:
        case HitResult.LargeTickMiss:
        case HitResult.ComboBreak:
            return false;

        default:
            return true;
    }
}

/** Returns whether `hitResult` contributes to accuracy calculation (scorable, non-bonus, and not {@link HitResult.ComboBreak}). */
export function affectsAccuracy(hitResult: HitResult): boolean {
    switch (hitResult) {
        case HitResult.ComboBreak:
            return false

        default:
            return isScorable(hitResult) && !isBonus(hitResult)
    }
}

/** Returns whether `hitResult` is tracked for scoring, covering standard judgements, ticks, bonuses, {@link HitResult.ComboBreak}, and {@link HitResult.SliderTailHit}. */
export function isScorable(hitResult: HitResult): boolean {
    switch (hitResult) {
        case HitResult.ComboBreak:
        case HitResult.SliderTailHit:
            return true

        default:
            return hitResult >= HitResult.Miss && hitResult < HitResult.IgnoreMiss
    }
}

/** Returns whether `hitResult` is a bonus award ({@link HitResult.SmallBonus} or {@link HitResult.LargeBonus}). */
export function isBonus(hitResult: HitResult): boolean {
    switch (hitResult) {
        case HitResult.SmallBonus:
        case HitResult.LargeBonus:
            return true

        default:
            return false
    }
}