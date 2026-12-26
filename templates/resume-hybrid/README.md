# Hybrid resume template assets

The pipeline's HTML resume template (`materials.template: hybrid`)
has its markup and CSS in `src/lib/materials/html.ts`; this folder holds the
files it inlines into the page, so printing never needs the network.

| Path | What | Source |
|---|---|---|
| `fonts/InstrumentSerif-*.ttf` | Name | Google Fonts (`google/fonts`, `ofl/instrumentserif`), SIL OFL 1.1 |
| `fonts/SourceSerif4*.ttf` | Body text (variable: weight and optical size) | Google Fonts (`ofl/sourceserif4`), SIL OFL 1.1 |
| `fonts/JetBrainsMono[wght].ttf` | Contact block | Google Fonts (`ofl/jetbrainsmono`), SIL OFL 1.1 |
| `fonts/OFL-*.txt` | The three licences | |
| `labels/<accent>-NN.png` | Section numbers 01–06, one set per accent | Made for this project |

The section numbers are PNGs on purpose: Chrome keeps text inside SVG as real
PDF text, which an ATS would read as part of the heading.
