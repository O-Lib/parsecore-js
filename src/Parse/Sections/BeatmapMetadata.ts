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

import { inspect } from "node:util";

/** Descriptive song, creator, and media asset metadata for a beatmap. */
export class BeatmapMetadata {
	/**
	 * Creates a metadata record for a beatmap.
	 *
	 * @param title - Romanized song title.
	 * @param titleUnicode - Original-language (Unicode) song title.
	 * @param artist - Romanized song artist.
	 * @param artistUnicode - Original-language (Unicode) song artist.
	 * @param author - Beatmap creator's username.
	 * @param source - Origin or media source of the song (such as an anime, game, or album).
	 * @param tags - Space-separated search tags.
	 * @param previewTime - Audio preview start timestamp in milliseconds, or `-1` if unset.
	 * @param audioFile - Relative path to the beatmap's audio file.
	 * @param backgroundFile - Relative path to the beatmap's background image file.
	 */
	constructor(
		public title = "",
		public titleUnicode = "",
		public artist = "",
		public artistUnicode = "",
		public author = "",
		public source = "",
		public tags = "",
		public previewTime = -1,
		public audioFile = "",
		public backgroundFile = "",
	) {}

	/** Creates a copy of this metadata instance with identical field values. */
	public clone(): BeatmapMetadata {
		return new BeatmapMetadata(
			this.title,
			this.titleUnicode,
			this.artist,
			this.artistUnicode,
			this.author,
			this.source,
			this.tags,
			this.previewTime,
			this.audioFile,
			this.backgroundFile,
		);
	}

	[inspect.custom](): string {
		const artist = this.artist.trim();
		const title = this.title.trim();

		return `${artist} - ${title}`.trim();
	}
}
