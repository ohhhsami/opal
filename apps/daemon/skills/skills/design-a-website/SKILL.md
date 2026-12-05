---
name: design-a-website
description: How to make a website, landing page, form, shared board or game that people other than the owner will visit or act on, at the level of a top design studio, with what changes on it kept in Opal. Not for something the owner alone uses: that is an Opal page of blocks.
---

# Design a website

A website is not an Opal page. None of the page rules apply: no row budget, no word limits, no block catalogue, no size limit. It may scroll, animate, load anything from the web and run any code. Spend what it takes.

## Is it a website

Only when people other than the owner will visit it or act on it: a public site, a landing page, a booking or sign-up form, a board or a game shared with others. What the owner alone looks at or works in (a tracker, a dashboard, a plan, a report, a tool for themselves) is an Opal page of blocks, whatever word they used. Stop here and build that instead.

## What changes lives in Opal

A website is not edited by hand after you leave. Before writing HTML, list what will change on it and keep it in Opal:

- **The key things.** Prices, opening hours, dates, what is on offer, a contact, a switch that shows or hides a part. Each is records in a collection (one small settings collection is fine), named in the page's `data`, drawn by the site from `window.egg`. Never typed into the HTML.
- **Not all of it.** Copy that stays put (the headline, the story, the layout) stays in the HTML.
- **Unless the content is what changes.** A menu, a class schedule, listings, a portfolio, posts: then the content is the records, and the site is the frame that draws them.
- **The Opal page beside it.** In the site's module, a page of blocks with a CollectionView and a QuickAdd for each collection the site reads, where the owner changes them. The checker rejects a website page that reads a collection no Opal page shows.
- Fill the collections with real records, and check that changing one changes the site.

## Where it lives

- Files in `sites/<page id>/`: `index.html`, then whatever it needs (`style.css`, `app.js`, `assets/…`). Relative paths work.
- A page `pages/<page id>.json` with one block shows it: `{"id":"root","component":"Page","children":["site"]}` and `{"id":"site","component":"Embed","site":"<page id>"}`. Give the page a title, icon, module and why like any page.
- Opal data: name queries in the page's `data`. The site reads them with `window.egg.onData(data => render(data.<name>))`, which calls back now and on every change, or `await window.egg.ready`. A result is `{kind: "rows", rows: [{id, collection, data}]}`; render an empty state until rows arrive. It writes with `await window.egg.ops([...])` (`record.create`, `record.update`, `record.delete`, `link.set`) on collections the page queries and records in its results. That is the only way to Opal data; the rest of the web is open.
- You have the CLI: install packages, run a build (Vite, Tailwind, anything), write the built files into the site folder. Open the page in a browser and look at it before you finish.

## Going online

A site can be published at an address (the `publish` tool, only when the owner asks). The same files run there, with the same `window.egg`. A site has one address: publish it from its page, never from an HTML file copy of it, and never to preview or test (preview it inside Opal). Publishing again updates the same address. Decide these when you build it, in `sites/<page id>/opal.site.json`:

```json
{ "title": "Team board", "about": "One line for the public list", "kind": "site", "together": true, "login": "none", "topics": ["planning", "teams"] }
```

- `topics`: one to four plain words or pairs of words, lower case, that say what it is about (`"chess"`, `"recipes"`, `"board games"`). A public thing stands in the world beside others with the same topics, and is found by them. Use common words another builder would pick too, not the thing's own name.

- `together: true` when people should be in it at once: a whiteboard, a shared list, a game, a poll. Everyone's cursor is drawn for you. Build on `egg.room`:
  - `egg.room.state.set(key, value)`, `.get(key)`, `.delete(key)`, `.all()`, and `.on((all, changedKeys) => render(all))`. One shared map of JSON values, kept between visits, last write wins per key. Give each thing its own key (`"stroke:" + id`), never one big array.
  - `egg.room.send(name, data)` and `egg.room.on(name, (data, from) => …)` for moments that are not kept (a ping, a reaction).
  - `egg.room.peers()` and `egg.room.onPeers(fn)`: who else is here, `{id, name, color, cursor}`.
  - `egg.room.role` is `"owner"`, `"edit"` or `"view"`. A viewer's `set` does nothing: show the site read-only for them.
- A game is a site with `together: true` and the topic `games`. Its owner shares it in the world, and each share is a table of its own: a room with its own `egg.room.state`, empty at first, where everyone signed in may play and a guest watches. So build it to be played at a table:
  - For 2 or more people, each on their own screen. Start from an empty state and offer Play again.
  - Keep the whole game in the state (the board, whose turn it is, the score), so someone who sits down late sees it as it is. Never keep it only in a page's own variables.
  - A seat is a key (`"seat:1"`) holding the player's id and name: `(await egg.user())?.id ?? egg.room.me`. Take a free seat on a press, let a player leave theirs, and let whoever has no seat watch.
  - Submit a move with `await egg.room.move([{key:"square:3",before:undefined,after:"red"}])`. The room compares every observed value and commits all changes together. A false result means the board has moved on. Subscribe with `egg.room.state.on` to render the accepted state.
  - Declare legal board writes in the manifest, for example `"gameRules":{"cells":[{"prefix":"square:","emptyOnly":true,"values":["red","blue"]}]}`. Include every writable prefix. An optional `turnKey` names the cell holding the player ID whose turn it is.
- For a visitor form backed by `egg.mine`, use `"login":"egg"` and include a submission check in the manifest, for example `"verify":{"fill":{"#name":"Ada"},"click":"button[type=submit]","stored":{"key":"signup","value":{"name":"Ada"}}}`. Publishing exercises it with isolated visitor data.
- `login: "egg"` when the site is about the visitor (their score, their order, their saved things). It opens only for a signed-in visitor. `await egg.user()` is `{id, name}`, and `egg.mine.get(key)` / `egg.mine.set(key, value)` keep small JSON values for that visitor alone. `egg.signIn()` sends a visitor to sign in. A site that needs another kind of account brings its own code and talks to its own service.
- `kind: "document"` for writing people read or write together: put the text as HTML in `sites/<page id>/document.html` inside one `<article>`. With `together: true` it becomes a shared editor with a caret per person.
- Online, `egg.data` is the page's query results as they were when published, and `egg.ops` is refused. Publishing again refreshes them.
- A site never keeps anything in cookies or `localStorage` online: it runs with no address of its own. Use `egg.room.state` and `egg.mine`.
- Inside Opal the same site runs alone: `egg.room.state` is its own, `egg.user()` is null. Build it so that works.

## The bar

Design it the way the best studio would, not a wireframe.

1. **Decide the idea first.** Who is it for, what should they feel, what is the one thing it must make obvious. Pick a direction (editorial, playful, technical, luxurious…) and commit to it.
2. **Type.** A real typeface pairing from Google Fonts, Fontshare or similar. A clear scale with a large display size. Tight leading on headings, generous on body. Never the browser default.
3. **Colour.** A deliberate palette with one or two vibrant accents. Unless the owner asks for another look: white and luminous, never grey or muddy.
4. **Layout.** A strong grid, generous space, a hero that lands, sections with rhythm and contrast. Responsive from phone to wide screen.
5. **Content.** Real, specific copy and real data, never lorem ipsum or "Feature one". Images: real photos (Unsplash and similar), generated art, SVG or CSS illustration. Icons from a proper set (Lucide, Phosphor). No emoji.
6. **Motion and depth.** Considered transitions, scroll reveals, hover states, shaders or 3D where they serve the idea (GSAP, Motion, three.js, Paper Shaders, Lottie).
7. **Interaction.** Everything that looks clickable works. Forms validate. Empty, loading and error states exist.
8. **Finish.** Check it in a browser at phone and desktop widths, in light and dark if it supports both. Fix what looks off before saying it is done.

Use the newest version of every library and check its docs online before you rely on its API.
