Hi I am Phu Gia Hoang. See more here for the template: https://github.com/luost26/academic-homepage 

To build: bundle exec jekyll serve 
To fetch citations: python scripts/update_google_scholar_citations.py


Interactive template:
- example: https://tmlr-beyond-pdf.org/under_review/submission/
- about: https://tmlr-beyond-pdf.org/about
- Local reuse: [Research Note Demo](http://127.0.0.1:4000/writing/research-note-demo/)


Inspirations:
- when blogs become a big thing:
    - https://harrisbio.substack.com/ : substack

Todos:
- copiable bibtex

Designs:
- add stable anchors to every table and figure, then turn each in-text Table N and Figure N reference into a fragment link so normal browser back navigation returns readers to their prior position.
- Axis labels must be evenly spaced and aligned with the ticks. `x-axis` and `y-axis` labels should be centered with respect to the axis.
- Make the inline citation jump to corresponding citation in references 
- Make the citation when I hover it show a box of corresponding citation
- when → is used in the text as a new line, it should be displayed in a new line but also not too far from the previous line. It should be aligned with the previous line. Pulled standalone arrow notes closer to the preceding paragraph by overriding the default paragraph gap
- Replaced all norm notation with explicit KaTeX double-bar delimiters
- Section references should be clickable and jump to the corresponding section. When clicked, the page should scroll to the section and highlight it for a few seconds.

## ASCII scene design

- Build every visible feature with printable ASCII characters (U+0020 through U+007E), including silhouettes, distant objects, grass, mortar joints, stone veins and highlights. A reference image can supply color and relief through an offscreen sampler.
- Shape the silhouette first, then choose a character pitch fine enough to resolve the smallest recognizable feature at the visitor's screen size. Follow the direction of the surface with the strokes. A few slashes can describe grass blades, while short horizontal marks can trace a mortar joint.
- Shade with character density, ink color and empty space. The Writing scene uses an 8 × 8 Bayer pattern for intermediate tones. Around a light source, change the nearby glyphs and let the effect fade with distance.
- Leave a quiet stretch of the scene between the artwork and the first letter. Fade the ink beneath the reading column, with a soft transition inside its margins. Keep article text and links in selectable HTML. On narrow screens, reframe the artwork and preserve the reading column.
- Check the result at desktop and phone sizes. Small details should survive the crop, headings should read first, and visitors using reduced motion should see a complete, still scene.

On Writing, the articles and bridges scroll with the document. Each arch places the same [hand-drawn ASCII knight](assets/js/writing-knight.js) at a different spot on the parapet. The arches share a screen-aligned sky. Its [ASCII clouds](assets/js/writing-clouds.js) drift east on their own clock and soften the blue beneath them as they pass. Reduced motion holds the sky still. A separate layer below the skyline varies the meadow subtly during scrolling when motion is enabled. See the [gallery layout](assets/js/writing-wall.js), [glyph renderer](assets/js/writing-gatehouse.js) and [reading styles](assets/css/writing-landscape.css).

Maths:
- Use \lbrace/\rbrace for { and } in inline math.
- Use \lVert … \rVert rather than escaped pipes for norms in inline math.





no edits, lets discuss how to fix your visualizations of `residual_lowD`. Please look at reference in `.JMLR/figures/cards/residual_lowD_k.png`:
  - in 2d class view, in the reference it fits some planes for data and different planes seems own different colors. these colors also match with the colors of the points in the 3d ball view.

although this is nice (the ref fig). im really skeptical about the truthfulness of the data projection.

I want to do this but still truthfully represent the data projection. 