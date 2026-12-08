# Credits

Some checks are adapted from [Odysseus](https://github.com/shihaanhussain/odysseus)
(code under the MIT License), rewritten in TypeScript for this pipeline:

- `src/voice/audio.ts` (two-pass loudness to the platform target): from `mix.mjs`
- `src/qc/flash.ts` (photosensitive flash check): from `qc.mjs`
- `src/qc/captions.ts`, `src/subs/translate.ts` (subtitle and translation checks): from `captions.mjs` and `translate.mjs`
- `src/voice/pronounce.ts` (pronunciation sheet): from `say.mjs`
- `src/publish/package.ts`, `src/video/v2/Thumbnail.tsx` (title options, package checks, thumbnail rules): from `publish.mjs`, `thumb.mjs` and the publishing guide

```
MIT License

Copyright (c) 2026 Shihaan Hussain Irshad and Odysseus contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
