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

/** Top-level `[Section]` headers found in a `.osu` beatmap file. */
export enum Section {
    /** Outside of any recognized section header. */
    None,
    /** `[General]` section with audio, countdown, and mode settings. */
    General,
    /** `[Editor]` section with bookmarks, grid spacing, and timeline settings. */
    Editor,
    /** `[Metadata]` section with title, artist, creator, tags, and IDs. */
    Metadata,
    /** `[Difficulty]` section with HP, CS, OD, AR, and slider parameters. */
    Difficulty,
    /** `[Events]` section with background, video, break, and storyboard entries. */
    Events,
    /** `[TimingPoints]` section with inherited and uninherited control points. */
    TimingPoints,
    /** `[Colours]` section with combo and custom skin color definitions. */
    Colours,
    /** `[HitObjects]` section containing all playable hit objects. */
    HitObjects
}