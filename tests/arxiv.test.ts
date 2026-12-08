import { describe, expect, it } from "vitest";
import { classifyLicence, creditLine, paperFigures, parseArxivRaw, parseFigures } from "../src/visuals/arxiv.js";
import { fixtureHttp } from "./fixtureHttp.js";

const raw = (license?: string) => `<?xml version="1.0" encoding="UTF-8"?>
<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/"><GetRecord><record><metadata>
<arXivRaw xmlns="http://arxiv.org/OAI/arXivRaw/"><id>2401.04088</id>
<version version="v1"><date>Mon, 8 Jan 2024</date></version><version version="v2"><date>Tue, 9 Jan 2024</date></version>
<title>Mixtral of
  Experts</title><authors>Albert Q. Jiang, Alexandre Sablayrolles and Antoine Roux</authors>
${license ? `<license>${license}</license>` : ""}</arXivRaw></metadata></record></GetRecord></OAI-PMH>`;

const html = `<html><body>
<figure class="ltx_figure" id="S2.F1"><img src="x1.png" class="ltx_graphics" alt=""/>
<figcaption class="ltx_caption"><span class="ltx_tag ltx_tag_figure">Figure 1: </span>Mixture of Experts <b>layer</b> &amp; router.</figcaption></figure>
<figure class="ltx_figure" id="S3.F2"><figure class="ltx_figure"><img src="x2a.png"/></figure><figure class="ltx_figure"><img src="x2b.png"/></figure>
<figcaption class="ltx_caption"><span class="ltx_tag ltx_tag_figure">Figure 2: </span>Grid.</figcaption></figure>
<figure class="ltx_table" id="S4.T1"><img src="t1.png"/><figcaption><span class="ltx_tag ltx_tag_table">Table 1: </span>Results.</figcaption></figure>
<figure class="ltx_figure" id="S4.F3"><img src="https://cdn.test/x3.png"/><figcaption class="ltx_caption"><span class="ltx_tag ltx_tag_figure">Figure 3: </span>Routing.</figcaption></figure>
</body></html>`;

describe("arXiv licences", () => {
  it("allows CC BY / BY-SA / CC0, BY-ND only unmodified, refuses NC and the default", () => {
    expect(classifyLicence("http://creativecommons.org/licenses/by/4.0/")).toMatchObject({ label: "CC BY 4.0", use: "ok" });
    expect(classifyLicence("http://creativecommons.org/licenses/by-sa/4.0/").use).toBe("ok");
    expect(classifyLicence("http://creativecommons.org/publicdomain/zero/1.0/").use).toBe("ok");
    expect(classifyLicence("http://creativecommons.org/licenses/by-nd/4.0/").use).toBe("ok-unmodified");
    expect(classifyLicence("http://creativecommons.org/licenses/by-nc-sa/4.0/").use).toBe("no");
    expect(classifyLicence("http://arxiv.org/licenses/nonexclusive-distrib/1.0/").use).toBe("no");
    expect(classifyLicence(undefined).use).toBe("no");
  });

  it("reads title, authors, latest version and licence", () => {
    const m = parseArxivRaw(raw("http://creativecommons.org/licenses/by/4.0/"), "2401.04088");
    expect(m).toMatchObject({ version: "v2", title: "Mixtral of Experts", licence: { use: "ok" } });
  });
});

describe("arXiv figures", () => {
  it("keeps single-image figures with absolute URLs and clean captions", () => {
    const figs = parseFigures(html, "https://arxiv.org/html/2401.04088v2/");
    expect(figs.map((f) => f.label)).toEqual(["Figure 1", "Figure 3"]);
    expect(figs[0]).toMatchObject({ src: "https://arxiv.org/html/2401.04088v2/x1.png", caption: "Mixture of Experts layer & router.", anchor: "S2.F1" });
    expect(figs[1]!.src).toBe("https://cdn.test/x3.png");
  });

  it("returns figures only when the licence allows it", async () => {
    const ok = fixtureHttp({ "https://export.arxiv.org/": raw("http://creativecommons.org/licenses/by/4.0/"), "https://arxiv.org/html/2401.04088v2/": html });
    const res = await paperFigures(ok, "2401.04088");
    expect(res.figures).toHaveLength(2);
    expect(creditLine(res.meta, res.figures[0]!)).toBe("Figure 1 · Jiang et al. · arXiv:2401.04088 · CC BY 4.0");

    const no = fixtureHttp({ "https://export.arxiv.org/": raw(), "https://arxiv.org/html/": html });
    const refused = await paperFigures(no, "2401.04088");
    expect(refused.figures).toEqual([]);
    expect(refused.skipped).toMatch(/licence/);
    expect(no.calls.some((u) => u.includes("/html/"))).toBe(false);
  });
});

describe("figures in the script", async () => {
  const { attachFigures, cleanBeats, MAX_FIGURES } = await import("../src/script/script.js");
  const { figureSets, imageAspect } = await import("../src/visuals/arxiv.js");
  const png = (w: number, h: number) => {
    const b = new Uint8Array(32);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const v = new DataView(b.buffer);
    v.setUint32(16, w);
    v.setUint32(20, h);
    return b;
  };

  it("reads PNG size", () => {
    expect(imageAspect(png(1600, 800))).toBe(2);
    expect(imageAspect(new Uint8Array([1, 2, 3]))).toBeUndefined();
  });

  it("builds figure sets with credit and aspect, skipping refused papers", async () => {
    const http = fixtureHttp({
      "https://export.arxiv.org/oai2?verb=GetRecord&identifier=oai:arXiv.org:2401.04088": raw("http://creativecommons.org/licenses/by/4.0/"),
      "https://export.arxiv.org/oai2?verb=GetRecord&identifier=oai:arXiv.org:2412.00001": raw(),
      "https://arxiv.org/html/2401.04088v2/": html,
    });
    const logs: string[] = [];
    const sets = await figureSets(http, ["2401.04088", "2412.00001"], { fetchBytes: async () => png(1200, 600), log: (m) => logs.push(m) });
    expect(Object.keys(sets)).toEqual(["2401.04088"]);
    expect(sets["2401.04088"]!.figures[0]).toMatchObject({ label: "Figure 1", aspect: 2, unmodified: false, credit: "Figure 1 · Jiang et al. · arXiv:2401.04088 · CC BY 4.0" });
    expect(logs.join("\n")).toMatch(/2412\.00001: none/);
  });

  const sets = {
    "2401.04088": { id: "2401.04088", title: "Mixtral", figures: [{ label: "Figure 1", caption: "c", src: "https://arxiv.org/html/2401.04088v2/x1.png", credit: "Figure 1 · Jiang et al. · arXiv:2401.04088 · CC BY 4.0", unmodified: false, aspect: 2 }] },
  };

  it("fills figure beats from the set and drops unknown ones", () => {
    const beats = [
      { cue: "a", kind: "figure" as const, title: "Look here", figure: { paper: "arXiv:2401.04088", label: "Fig. 1", src: "https://evil.test/x.png" } },
      { cue: "b", kind: "figure" as const, figure: { paper: "2401.04088", label: "Figure 9" } },
      { cue: "c", kind: "headline" as const },
    ];
    const res = attachFigures(beats, sets);
    expect(res.beats).toHaveLength(2);
    expect(res.beats[0]!.figure).toMatchObject({ paper: "2401.04088", label: "Figure 1", src: "https://arxiv.org/html/2401.04088v2/x1.png", aspect: 2 });
    expect(res.dropped).toEqual(['figure "b": not a figure we may show']);
  });

  it("caps figures per episode", () => {
    const used = { n: MAX_FIGURES };
    const res = attachFigures([{ cue: "a", kind: "figure", figure: { paper: "2401.04088", label: "Figure 1" } }], sets, used);
    expect(res.beats).toHaveLength(0);
  });

  it("drops embedding beats without enough clusters or a query", () => {
    const narration = "vector search finds the nearest documents fast";
    const res = cleanBeats([
      { cue: "vector search finds", kind: "embedding", embedding: { labels: ["a", "b"], query: "q" } },
      { cue: "the nearest documents", kind: "embedding", embedding: { labels: ["a", "b", "c"], query: "find docs" } },
    ], [], narration);
    expect(res.beats.map((b) => b.cue)).toEqual(["the nearest documents"]);
  });
});
