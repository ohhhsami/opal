# 00 Brief

What this file is: the product brief in the owner's terms. Every other plan file serves these expectations. If a plan file conflicts with this one, this one wins.

## What Opal is

Opal is a personal app that grows itself. You start with a workspace and talk to Opal, which coordinates the work that builds the app around what you need: data, dashboards, forms and navigation. It then brings in helpers that keep the app tidy, current and improving. You use the app the normal way, with mouse and keyboard. You talk to it when you want help.

Opal is UI first. It is not a chat app with widgets attached.

## Vocabulary

| Word | Meaning |
|---|---|
| Workspace | One app's definition, data and helpers |
| Opal | The product and the name of its main assistant. The assistant plans and delegates. Its orb is present from the moment setup finishes |
| Helper | An assistant with a specific job. It has a body and lives in the room |
| Bus | What brings a new helper into the workspace. The step behind it sets the newcomer up |
| Module | A part of the app built around one purpose: some collections, pages and views |
| Stage | The surface where you converse with an assistant: speech bubbles plus a canvas |
| Growth | The maturity of a module or assistant, and where it could go next |

The interface and new generated text use **Opal** for the main assistant and **helper** for each other assistant. Lists that include both can say **Opal & helpers**. New helper-created publishing settings use `opal.site.json`. Errors for the owner use product language. Saved workspace names, existing history, and storage and integration identifiers from before the rename are read as before.

## Expectations

Other files cite these by number.

- **E1 UI first.** The app is driven by real UI on a real database that connects everything. Less chat.
- **E2 Start with Opal.** After model and account setup there is only Opal. You talk to it. From the ask, it decides how to expand the app: which modules, what dashboard or command centre you come back to, and what setup it needs (forms, workflows, quick adjustments).
- **E3 Mixed surfaces, clear navigation.** Normal pages, sheet-like views and presentation-like views. A proper sitemap, clear navigation and quick navigation search. When that is not enough, a file-explorer style navigation with customisable folders.
- **E4 Flexible database.** The app can be anything, so the data structure must change easily.
- **E5 Simple, flexible views.** Flexible and very simple. Most things are editable in place as nodes. The same data switches easily between table, cards, calendar and other presentations.
- **E6 Quiet, governed UI.** Visually simpler than a traditional component library: no heavy signalling such as a box around every text field. The vocabulary stays wide so it can govern what gets generated and stop the over-explaining typical of AI-generated UI.
- **E7 The bus brings helpers.** They clean up structure, ground data against the internet, research periodically, and analyse what exists so the dashboard gets a more useful layout or information.
- **E8 Half in the cloud, half local.** An automated assistant has a virtual computer in the cloud for half of itself. That half sends analysis, tasks and findings to the half on the local machine, which makes the changes in the app.
- **E9 Traditional interaction, with help on request.** Mouse clicks and keyboard input. You can ask an assistant to do things in the app: fill in, summarise and so on.
- **E10 Graceful, bubble by bubble, speech first.** Conversation is driven mainly by speech through OpenAI's GPT-Live API, one short bubble at a time. Open models on this computer are the alternative.
- **E11 Talks in canvas.** No long paragraphs. The assistant presents visually: charts, tables, HTML, even niche formats like Mermaid diagrams, in different arrangements for different purposes (planning, triage, review, question and answer, research).
- **E12 Hands.** The camera detects a hand. An open hand moves a highlight from one card, button or field to the next, like a TV remote: nothing is aimed at. You just talk to fill in or select what is lit, or close the hand on it to move a card or press a button.
- **E13 Maturity.** Each assistant and module shows a small maturity indicator. Another agent reviews them, sees what is missing and what they could grow into. The first build may be thin because the user explained badly or because it was built in phases to save tokens. Clicking the indicator opens a more detailed, gamified view of where it stands and what it could grow into. The user steers the direction by talking to the assistant.

- **E14 A spatial studio.** The whole experience feels like VR, AR or XR, but entirely on a computer screen. Things appear to cast shadows on a floor. Icons are three dimensional. It uses WebGL to its fullest. The studio is pure white, with soft coloured shadows and no photographic background. Panels are shader-driven and react to light: they are not rigid. The shader work is design-grade, the kind a good shader library shows, never a cheap effect. Navigating into something feels like zooming in or physically moving into it. Subtle particles in the air let you feel the 3D movement even in a plain room.
- **E15 Latest technology.** Every technology choice should be the newest good option available, not an older default. When the owner names a technology, that is the choice.

- **E16 Least input, least text.** The UI asks the user for as little input as possible and is really clean. Very little text. Writing and explaining too much is an LLM habit, and it is banned. If the user is confused by something, they point at it and ask what it is about.
- **E17 Fields are easy to fix.** If the fields are not correct or not sufficient, the user can split, merge or change them easily.
- **E18 Very minimal scrolling.** When there is a lot of content, it is split into tabs or steps. Scrolling is allowed only for actual content that needs a long read.

Opal is a new application. This plan is self-contained: every mechanism is described here in Opal's own terms.
