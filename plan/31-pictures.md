# 31 Pictures

What this file decides: when an assistant shows a picture instead of words and icons, how it finds a real one or makes a new one, and where pictures appear. Serves E11, E14, E16.

## When

Icons, colour and a few words carry most meaning (E16). A picture is for what they cannot carry:

- a **logo** or a **visual identity**: a brand's own, or a new one;
- a **character** or a **scene of a story**, told in order;
- a **real thing**: a place, a dish, a product, an artwork, a person's work.

The rule is in every assistant's brief (rule 12a) and in the drawer's instructions. A picture is shown, never described.

## Find or make

One tool, `picture`, for assistants, and one for the drawer. A real thing is found; what does not exist yet is made.

| Ask | What happens |
|---|---|
| `{"search","want"?}` | Two open libraries, best first, taken in turn: Wikimedia Commons (places, works, people, most brands' logos as SVG) and Openverse (openly licensed photographs and illustrations). Up to 8 matches, each with its size, page and credit. `want: "logo"` searches Commons for drawings only. `keep: true` keeps the best that downloads |
| `{"url","want"?}` | A picture's address is kept. A page's address takes the picture that page offers for itself (its share picture), or with `want: "logo"` its logo: an SVG icon, an image named logo, its touch icon |
| `{"prompt","style","shape"?,"like"?}` | Made with the saved OpenAI key or, without one, through Codex on the ChatGPT sign-in. `like` names up to four earlier pictures (PNG, JPEG, WebP, GIF), sent as references so a story's characters or a brand's mark stay the same |

Styles: `photo`, `illustration`, `vector`, `logo`, `identity` (a sheet with the mark, a palette, a type specimen and two applications), `story` (one picture-book scene). Shapes: `wide`, `square`, `tall`; a logo is square, the rest wide unless named. Only a name the prompt quotes is set as text, in a logo or an identity; other styles have none.

On the Image API a `logo` or `vector` is asked for as SVG. When the key's project cannot have SVG, the same model draws a PNG with a clear ground. SVG is shown only as an image, so it runs nothing.

Without a key, the daemon asks Codex for one picture in a temporary read-only thread. It supplies the style, shape and any references, asking for transparency on logos and vectors. It accepts a generated PNG, JPEG or WebP from that thread. If neither route is available, the assistant can search or use a visual and an icon. A usage limit ends the request (E11, E16).

## Kept in the workspace

Every picture is saved in the workspace's files and named by its id, so a card or a page never reaches another site when shown. The file's source is kept: the library page and credit for a found one, the address for a taken one, the model or ChatGPT via Codex and the prompt for a made one. A found picture's page goes under the card's sources.

Every assistant may find and make pictures, whatever its internet scope: the libraries and the image model are fixed services reached by the daemon, and the request may include the selected reference pictures. Never this computer or its network, https only, at most 8 MB, picture types only.

## Where pictures appear

- **Canvas.** An `image` card: one picture with a caption of a few words, or `frames`, up to six pictures in order with a few words each, for a story in scenes or an identity in its pieces. Two or three to a row. Kept on a page as an `Image`, or a `Grid` of them.
- **Pages and delivered records.** An `Image` block's `src`, a Slide's `image` ([29-delivered-records.md](29-delivered-records.md)).
- **While talking.** The drawer's `picture(find | make, style, title, caption, topic)` returns at once: a shimmering placeholder holds the place while the daemon finds or makes it (`POST /api/picture`), then the card takes it. A failure removes the placeholder and shows a toast.

## Code

- `apps/daemon/src/data/picture-search.ts`: the two libraries, a page's own picture or logo.
- `apps/daemon/src/runs/codex-picture.ts`: making a picture on the ChatGPT sign-in.
- `apps/daemon/src/data/pictures.ts`: keeping a picture from the web, making one, references.
- `apps/daemon/src/data/picture-ask.ts`: the one ask both tools share, and the answer as an assistant reads it.
- The drawer's tool is in `packages/voice/src/tools.ts`; its page side in `apps/web/src/stage/tools.ts`. Cards draw in `apps/web/src/stage/CardView.tsx`.
