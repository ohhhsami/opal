import { useViewSwipes } from "../personal/view-swipes.ts";
import { PersonalSource } from "../personal/PersonalSource.tsx";
import { PersonalStops } from "../personal/PersonalStops.tsx";
import { listenPersonal, backOriginal, destination, openWorkspaceWeb } from "../personal/store.ts";
// The room. Everything lives in it: panels are real page content placed as objects, and navigation is movement.
import { Crumbs, Icon } from "@egg/blocks";
import { places, CHANNEL_INFO, type Page, pageTree, type TreeNode } from "@egg/schema";
import { Panel, Room, type RoomCall, type RoomObject } from "@egg/shell";
import { useEffect, useState } from "react";
import { post } from "../api.ts";
import type { Status } from "../App.tsx";
import { toggleHands } from "../hands.ts";
import { go, setState, talkTo, toast, useStore } from "../state.ts";
import { CanvasPanel, TalkDock } from "../stage/Stage.tsx";
import { CanvasButton } from "../stage/CanvasButton.tsx";
import { ShowingCard } from "../stage/ShowingCard.tsx";
import { useShowing } from "../stage/showing.ts";
import { listenForMicSpace } from "../stage/space-shortcut.ts";
import { forgetRefusal } from "../stage/voice-fallback.ts";
import { keepSpeechWarm } from "../stage/warm-voice.ts";
import { screenChanged, useVoiceSpeaking } from "../stage/voice.ts";
import { Backdrop } from "./Backdrop.tsx";
import { studioAccent } from "./studio-colours.ts";
import { Growth } from "./Growth.tsx";
import { Hatchling } from "./Hatchling.tsx";
import { Mini } from "../mini/Mini.tsx";
import { useNews } from "../stage/quiet.ts";
import { ModuleLook, PageLook } from "./Look.tsx";
import { PublishedLayer } from "./published/Published.tsx";
import { Visit } from "./published/Visit.tsx";
import { ShareSheet } from "./published/Share.tsx";
import { shareSource, SiteOrLive, useCanShare } from "./published/LiveSite.tsx";
import { closeWeb, openWeb, share, usePublishing } from "./published/store.ts";
import "./published/published.css";
import { useBus } from "./first-bus.ts";
import "./first-arrival.css";
import { HomeOverview, useBelowTheRoom } from "./HomeOverview.tsx";
import { OpalBrand } from "./OpalBrand.tsx";
import { Greeting } from "./Greeting.tsx";
import { Hands } from "./Hands.tsx";
import { FileSheet, Palette, Timeline } from "./overlays.tsx";
import { Rail } from "./Rail.tsx";
import { Settings } from "./Settings.tsx";
import { seedOf, speciesOf } from "../species.ts";
import { hatchlingOf, useRoom } from "./room.ts";
import { ComputerWindow } from "./Computer.tsx";
import { tvScreens } from "./tv-screens.ts";
import { Tips } from "./Tips.tsx";
import { Usage } from "./Usage.tsx";
import { Waiting, WaitingBell } from "./Waiting.tsx";
import { WorkRow, WorkToggle } from "../stage/Work.tsx";
import { AppsPage } from "./AppsPage.tsx";
import { Board } from "./Board.tsx";
import { Chats } from "./Chats.tsx";
import { Wisps } from "../wisp/Wisps.tsx";
import { Front, useFrontHelper } from "../orb/Front.tsx";
import { Loading } from "../orb/Loading.tsx";
import { hatchlingName } from "../stage/Face.tsx";
import { CreatureDrafts } from "../stage/CreatureDraft.tsx";
import { PagePanel, RecordPanel } from "./panels.tsx";
import { treeOrder, usePageRow } from "./page-row.ts";
import { siteEmbed } from "./Site.tsx";
import { getSizes, setSizes, useSizes } from "../sizes.ts";

/** The egg's one accent colour, resolved to a form the 3D scene can read. It appears on objects, never on the room. */
function useAccent(key: string): string {
  const [accent, setAccent] = useState("#4466dd");
  useEffect(() => {
    setAccent(studioAccent());
  }, [key]);
  return accent;
}

function useViewport() {
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => { const on = () => setSize({ w: innerWidth, h: innerHeight }); addEventListener("resize", on); return () => removeEventListener("resize", on); }, []);
  return size;
}

/** The pages beside a page: its siblings in the tree, in order. */
function neighbours(roots: TreeNode[], id: string, keep: (p: Page) => boolean = () => true): { prev?: Page; next?: Page } {
  const walk = (nodes: TreeNode[]): { prev?: Page; next?: Page } | null => {
    const i = nodes.findIndex((n) => n.page.id === id);
    if (i >= 0) return { prev: nodes.slice(0, i).reverse().find((n) => keep(n.page))?.page, next: nodes.slice(i + 1).find((n) => keep(n.page))?.page };
    for (const n of nodes) { const hit = walk(n.children); if (hit) return hit; }
    return null;
  };
  return walk(roots) ?? {};
}

export function Main({ status, dark, solarTint, onStatus }: { status: Status; dark: boolean; solarTint: number; onStatus: (s: Status) => void }) {
  const hear = status.models.hear ?? "", speak = status.models.speak ?? "", voice = status.speakVoice ?? status.speaks?.voice ?? "af_heart";
  useEffect(() => keepSpeechWarm(hear, speak, voice), [hear, speak, voice]);
  useEffect(() => {
    forgetRefusal();
    setState({ voice: status.ears === "local" || status.keys.voice });
  }, [status.ears, status.keys.voice, status.keys.chatgpt, status.keys.openai]);
  const definition = useStore((s) => s.definition);
  const nav = useStore((s) => s.nav);
  const growth = useStore((s) => s.growth);
  const running = useStore((s) => s.running);
  const moment = useStore((s) => s.moment);
  const toasts = useStore((s) => s.toasts);
  const hands = useStore((s) => s.hands);
  const camera = useStore((s) => s.hands || ["starting", "on", "lost"].includes(s.handsLive.status));
  const [more, setMore] = useState(false);
  const view = useViewport();
  const sizes = useSizes();
  const toShow = useShowing().length;
  const accent = useAccent(`${definition.egg.theme.accent}:${dark}`);

  // Home is the room. A page is somewhere you go from it, and going up from a page ends there.
  const page = (!nav.room && nav.page && definition.pages[nav.page]) || null;
  useEffect(listenPersonal, []);
  const canvas = nav.stage === "open";
  const standalone = page && siteEmbed(page);
  const canDock = !!page && !canvas && !standalone;
  const recordSize = sizes.record === "side" && !canDock ? "centre" : sizes.record;
  const openRecordSize = nav.record ? recordSize : null;
  const up = () => backOriginal() || go(page?.parent && definition.pages[page.parent] ? { page: page.parent, record: null } : { room: true, record: null });
  const tree = pageTree(definition);
  // A record page is how one record looks, not somewhere to go: it never sits beside a page.
  const { prev, next } = page ? neighbours(tree, page.id, (p) => p.kind !== "record") : {};

  useEffect(() => { if (!canvas) return listenForMicSpace(); }, [canvas]);
  useEffect(() => { screenChanged(); }, [nav.page, nav.record]);
  // A pinch never zooms the browser page: Egg is one fixed surface. The canvas takes pinches for itself.
  useEffect(() => {
    const pinch = (e: WheelEvent) => { if (e.ctrlKey) e.preventDefault(); };
    addEventListener("wheel", pinch, { passive: false });
    return () => removeEventListener("wheel", pinch);
  }, []);
  // A record opened over its page closes when you click anywhere that is not the record, or a part of it drawn
  // above the app (a deck being presented). At the side, the page beside it is live, so a click there is for the page.
  useEffect(() => {
    if (!openRecordSize || openRecordSize === "side") return;
    const down = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.('.egg-panel[data-slot="peek"], [data-egg-above], .chrome, .sheet-back, .toasts, .side-column')) return;
      go({ record: null });
    };
    addEventListener("pointerdown", down, true);
    return () => removeEventListener("pointerdown", down, true);
  }, [openRecordSize]);
  // A click on the page beside this one goes to it. Side panels take no clicks themselves, so that the edge of
  // the page in front is never theirs: the click arrives at the room, and is matched by where it landed.
  useEffect(() => {
    if (!prev && !next) return;
    const click = (e: MouseEvent) => {
      if (!(e.target as Element | null)?.matches?.(".egg-room, .egg-canvas, .egg-layer")) return;
      for (const [slot, to] of [["left", prev], ["right", next]] as const) {
        const r = to && document.querySelector(`.egg-panel[data-slot="${slot}"]`)?.getBoundingClientRect();
        if (r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return go({ page: to.id });
      }
    };
    addEventListener("click", click);
    return () => removeEventListener("click", click);
  }, [prev?.id, next?.id]);
  // The pointer is a light. Panels read where it is, relative to themselves.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const panel = (e.target as Element | null)?.closest?.<HTMLElement>("[data-egg-panel]");
      if (!panel) return;
      const r = panel.getBoundingClientRect();
      panel.style.setProperty("--egg-px", `${e.clientX - r.left}px`);
      panel.style.setProperty("--egg-py", `${e.clientY - r.top}px`);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => removeEventListener("pointermove", move);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const typing = (e.target as Element | null)?.closest?.("input, textarea, [contenteditable]");
      if (mod && e.key === "k") { e.preventDefault(); go({ overlay: nav.overlay === "palette" ? null : "palette" }); }
      else if (mod && e.key === "j") { e.preventDefault(); go({ stage: nav.stage === "closed" ? "open" : "closed" }); }
      else if (mod && e.key.toLowerCase() === "z" && !typing && e.shiftKey) { e.preventDefault(); void post<{ redone: boolean }>("/api/definition/redo").then((r) => { if (r.redone) toast("Redone"); }); }
      else if (mod && e.key === "z" && !typing && !e.shiftKey) { e.preventDefault(); void post<{ undone: boolean }>("/api/definition/undo").then((r) => { if (r.undone) toast("Undone"); }); }
      else if (mod && e.shiftKey && e.key.toLowerCase() === "f") { e.preventDefault(); if (nav.record) setSizes({ record: getSizes().record === "full" ? "centre" : "full" }); else if (page) setSizes({ page: !getSizes().page }); }
      else if (e.key === "Escape" && !typing && !document.querySelector(":popover-open")) { if (nav.overlay) go({ overlay: null }); else if (nav.personalSource) go({personalSource:undefined}); else if (nav.chat) go({ chat: false }); else if (nav.record && getSizes().record === "full") setSizes({ record: "centre" }); else if (nav.record) go({ record: null }); else if (page && getSizes().page) setSizes({ page: false }); else if (nav.stage === "open") go({ stage: "closed" }); else if (page) up(); }
      else if (e.key === "/" && !typing && !mod) { e.preventDefault(); document.querySelector<HTMLInputElement>("[data-talk]")?.focus(); }
    };
    const action = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const place = places.find(place => id === "action:" + place);
      if (place) destination(place);
      if (id === "action:timeline") go({ overlay: "timeline" });
      if (id === "action:settings") go({ overlay: "settings" });
      if (id === "action:usage") go({ overlay: "usage" });
      if (id === "action:home" || id === "action:sitemap") go({ room: true, record: null, overlay: null, stage: "closed" });
      if (id === "action:hands") toggleHands();
    };
    // A website or an embed has the keyboard while it is being used: it passes Egg's own keys on (the bridge).
    const framed = (e: Event) => {
      const k = (e as CustomEvent<string>).detail;
      if (k === "k") go({ overlay: nav.overlay === "palette" ? null : "palette" });
      if (k === "j") go({ stage: nav.stage === "closed" ? "open" : "closed" });
    };
    addEventListener("keydown", key);
    addEventListener("egg:action", action);
    addEventListener("egg:key", framed);
    return () => { removeEventListener("keydown", key); removeEventListener("egg:action", action); removeEventListener("egg:key", framed); };
  }, [nav, page?.id]);

  // The hatchlings' day, for the room: the whiteboard's lines, who is at a table talking, who sleeps.
  const life = useRoom(!page && nav.stage !== "open");
  const busy = (id: string) => ["running", "checking", "waiting"].includes(running[id] ?? "");
  // Writing through a chat channel, or being written to: a phone booth, its sign and its latest line.
  const calls = useStore((s) => s.calls);
  const call = (id: string): RoomCall | undefined => {
    const c = calls.filter((x) => x.hatchling === id).at(-1);
    return c ? { icon: CHANNEL_INFO[c.channel]?.icon ?? "message-circle", tint: CHANNEL_INFO[c.channel]?.tint, name: c.name, picture: c.picture, dir: c.dir, text: c.text, at: c.at } : undefined;
  };
  // A helper that has come to the front to talk to you is not on the floor meanwhile.
  const front = useFrontHelper();
  // Opal has no body. It is the orb you talk to (orb/Front.tsx) and the cursor by the line; in the room it is
  // only an orb over its place at a table, while it talks with helpers, or in a booth while it answers the phone.
  const chiefCall = call("h_first");
  const chiefIn = Object.values(definition.hatchlings).some((h) => h.kind !== "first") && (!!chiefCall || life.meetings.some((m) => m.who.includes("egg")));
  const objects: RoomObject[] = [
    ...(chiefIn ? [{ id: "egg", kind: "hatchling", orb: true, label: hatchlingName(definition, "h_first"), stage: "hatched", call: chiefCall } satisfies RoomObject] : []),
    // Modules are not in the room: the rail is the way to them. The room is where the helpers live.
    ...Object.values(definition.hatchlings).filter((h) => h.kind !== "first").map((h): RoomObject => ({ id: `hatchling:${h.id}`, kind: "hatchling", seed: seedOf(definition, h.id), species: speciesOf(definition, h.id), label: h.name ?? "", stage: growth[h.id]?.stage, busy: busy(h.id), resting: life.resting.has(h.id), computer: life.computers.has(h.id), call: call(h.id), dot: growth[h.id]?.fresh, front: front === h.id })),
  ];
  // A TV pressed opens that computer full window.
  const [screenOf, setScreenOf] = useState<string | null>(null);
  const pick = (id: string, fromBoard = false) => {
    if (id === "egg") return talkTo("h_first");
    if (id.startsWith("hatchling:")) {
      const subject = hatchlingOf(id);
      go({ overlay: !fromBoard && growth[subject]?.fresh ? "growth" : "hatchling", subject });
    }
  };

  const turned = usePublishing((s) => s.side);
  const inWorld = usePublishing((s) => s.side && s.place === "everyone");
  // A panel made full takes the screen inside the rail and the top bar.
  // A page that is one Embed is a site: drawn flat over the room, outside the scene, filling the space.
  const site = !!standalone && !nav.record && !canvas;
  const shareOf = site && page ? shareSource(page) : null;
  const canShare = useCanShare(shareOf);
  const full = openRecordSize === "full" || (!!page && sizes.page && !nav.record) || site;
  // The pages in the room. Each keeps its panel while it is in the row, so a move to the page at a side
  // carries the row along by one. No pages at the sides while something else has the width.
  const sides = !!page && nav.stage !== "open" && !full && openRecordSize !== "side";
  const row = usePageRow(page, sides ? prev : undefined, sides ? next : undefined, treeOrder(tree));
  // A published thing opened inside Egg takes the width too.
  const visiting = usePublishing((s) => !!s.visit);
  const edgeControls = inWorld || visiting;
  const news = useNews();
  const side = 104;
  const fullWidth = Math.max(560, view.w - side * 2);
  const fullHeight = Math.max(420, view.h - 132);
  // At the side, the record and the page share the width between the rails: the page gives up what the record takes.
  const sideWidth = Math.min(sizes.side, Math.max(360, view.w - side * 2 - 24 - 480));
  const width = openRecordSize === "side" ? Math.max(400, Math.min(960, view.w - side * 2 - 24 - sideWidth)) : sizes.page && page ? fullWidth : Math.max(560, Math.min(960, view.w - side * 2));
  // Panels rest a little above centre, clear of the names at the top and the line you talk into at the bottom.
  const height = sizes.page && page ? fullHeight : Math.max(420, Math.min(820, view.h - 172));
  const offsetY = -14;
  const room = !page;
  // The canvas takes the place of the page: it is a main surface, not something beside one.
  const home = room && !canvas && !nav.record && !nav.personal;
  const homeScroll = useBelowTheRoom(home);
  const showHome = (down: boolean) => {
    closeWeb();
    go({ room: true, record: null, stage: "closed", overlay: null });
    homeScroll.show(down);
  };
  const bellOpen = useStore(s => s.bell);
  // The chats page: the conversation as a page of its own, the line kept below it (Chats.tsx).
  const chats = nav.overlay === "chats" && nav.chat;
  const speaking = useVoiceSpeaking();
  const { presenting: firstArrival, playing: firstBus, ...bus } = useBus(status.workspaceId ?? status.egg ?? definition.egg.name, objects, speaking);
  const swipable = !firstArrival && !visiting && !screenOf && !bellOpen && !page && !canvas && !nav.record && !nav.personalSource && !nav.chat && !nav.overlay;
  const stop = nav.personal ?? (home ? (homeScroll.below ? "mission" : "home") : undefined);
  const navigateStop = useViewSwipes(swipable ? stop : undefined, showHome);
  const showWeb = () => {
    go({ room: true, record: null, stage: "closed", overlay: null });
    void openWorkspaceWeb();
  };
  const level = firstArrival ? "room" : nav.record && recordSize !== "side" ? "record" : canvas ? "page" : room ? "room" : "page";
  const focusKey = level === "room" ? "room" : level === "record" ? nav.record! : canvas ? "stage" : page!.id;
  const recordPanel = recordSize === "side" ? { slot: "beside" as const, width: sideWidth, height }
    : recordSize === "full" ? { slot: "peek" as const, width: fullWidth, height: fullHeight }
    : { slot: "peek" as const, width: Math.min(680, width - 40), height: Math.min(720, height - 20) };

  // The top bar shows only what is live: the canvas while it is open or a helper wants to show something on it, the
  // camera while it is on, the work in flight while there is any, and the bell while anything waits. The rest is behind the arrow.
  const canvasPinned = canvas || toShow > 0;
  const canvasButton = <CanvasButton />;
  const handsButton = <button type="button" className="egg-icon-button" aria-label={camera ? "Camera on" : "Hands"} aria-pressed={hands} data-dot={camera || undefined} onClick={toggleHands}><Icon name="hand" size={16} filled={hands} /></button>;

  return (
    <div className="app" style={{ ["--rail-space" as string]: `${side}px` }} data-first-arrival={firstArrival || undefined} data-first-bus={firstBus || undefined} data-personal={!firstArrival && nav.personal && !page && !nav.record && !canvas || undefined} data-record-size={firstArrival ? undefined : openRecordSize ?? undefined} data-side={!firstArrival && turned || undefined} data-world={!firstArrival && inWorld || undefined} data-edge-controls={!firstArrival && edgeControls || undefined} data-chats={!firstArrival && chats || undefined}>
      <Backdrop accent={accent} dark={dark} />
      <Room solarTint={solarTint} covered={!firstArrival && !!nav.personal && !page && !nav.record && !canvas && !turned} dark={dark} accent={accent} offsetY={offsetY} {...bus} level={level} focusKey={focusKey} onPick={pick} board={life.board} meetings={life.meetings} onBoardPick={(row) => pick(row.who, true)} screens={tvScreens()} onScreenPick={(id) => setScreenOf(hatchlingOf(id))} moment={moment}>
        {row.map((s) => {
          const front = s.slot === "focus";
          return <Panel key={s.page.id} id={`page:${s.page.id}`} slot={firstArrival || (front && (canvas || site)) ? "hidden" : s.slot} from={s.from} width={width} height={height}>{!(front && site) && <PagePanel page={s.page} live={front && !canvas} full={front && sizes.page} />}</Panel>;
        })}
        {nav.record && <Panel id={`record:${nav.record}`} slot={firstArrival ? "hidden" : recordPanel.slot} width={recordPanel.width} height={recordPanel.height}><RecordPanel id={nav.record} size={recordSize} canDock={canDock} /></Panel>}
        {canvas && <Panel id="stage" slot={firstArrival ? "hidden" : "focus"} width={Math.max(560, Math.min(1560, view.w - side * 2))} height={height}><CanvasPanel /></Panel>}
      </Room>
      {(home || nav.personal) && <PersonalStops active={nav.personal} hidden={!!page || !!nav.record || canvas || turned}/>}
      <PersonalSource/>
      {site && <SiteOrLive page={page!} />}
      {screenOf && definition.hatchlings[screenOf] && <ComputerWindow hatchling={screenOf} name={hatchlingName(definition, screenOf)} close={() => setScreenOf(null)} />}

      {edgeControls && <div className="pub-top-edge" aria-hidden />}
      <header className="chrome chrome-top egg-surface" inert={firstArrival}>
        <OpalBrand accent={accent} onHome={() => navigateStop("home")} />
        {nav.personal && (nav.record || nav.personalSource || nav.overlay==="file") && <button className="egg-icon-button" aria-label="Back" onClick={backOriginal}><Icon name="chevron-left" size={16}/></button>}
        {canvas && <button type="button" className="egg-icon-button" aria-label="Back" onClick={() => go({ stage: "closed" })}><Icon name="chevron-left" size={16} /></button>}
        {!canvas && page && <><button type="button" className="egg-icon-button" aria-label="Back" onClick={up}><Icon name="chevron-left" size={16} /></button><Crumbs pageId={page.id} /></>}
        <span className="chrome-end" data-open={more || undefined} onMouseLeave={() => setMore(false)}>
          <button type="button" className="egg-icon-button chrome-more-toggle" aria-label="More" onClick={() => setMore(!more)}><Icon name="chevron-left" size={16} /></button>
          <span className="chrome-more" onClick={() => setMore(false)}>
            <button type="button" className="egg-icon-button" aria-label="Search" data-keys="⌘K" onClick={() => go({ overlay: "palette" })}><Icon name="search" size={16} /></button>
            <button type="button" className="egg-icon-button" aria-label="Timeline" onClick={() => go({ overlay: "timeline" })}><Icon name="history" size={16} /></button>
            <button type="button" className="egg-icon-button" aria-label="Tasks" onClick={() => go({ overlay: "board" })}><Icon name="columns-3" size={16} /></button>
            <button type="button" className="egg-icon-button" aria-label="Usage" onClick={() => go({ overlay: "usage" })}><Icon name="chart-column" size={16} /></button>
            {!camera && handsButton}
            <button type="button" className="egg-icon-button" aria-label="Settings" onClick={() => go({ overlay: "settings" })}><Icon name="settings" size={16} /></button>
            {!canvasPinned && canvasButton}
          </span>
          {/* Share stays in sight: at home it opens what is online, on a page that can go online it opens the sheet. */}
          {((room && !canvas && !nav.personal) || (site && page && canShare)) && <button type="button" className="egg-button chrome-share" onClick={() => (room ? void openWeb("mine") : share({ source: shareOf!, title: page!.title }))}><Icon name="upload" size={14} />Share</button>}
          {camera && handsButton}
          {canvasPinned && canvasButton}
          <WorkToggle />
          {nav.personal && <button className="egg-icon-button" aria-label="Search workspace" onClick={()=>go({overlay:"palette"})}><Icon name="search" size={16}/></button>}
          <WaitingBell />
        </span>
      </header>

      <div className="chrome chrome-talk egg-surface" inert={firstArrival} data-quiet={site || undefined} data-news={news || undefined}><TalkDock /></div>
      {nav.overlay === "palette" && <Palette />}
      {nav.overlay === "timeline" && <Timeline />}
      {nav.overlay === "settings" && <Settings status={status} onStatus={onStatus} />}
      {nav.overlay === "hands" && <Hands />}
      {nav.overlay === "usage" && <Usage />}
      {nav.overlay === "board" && <Board />}
      {nav.overlay === "apps" && <AppsPage searchFor={nav.setupTarget?.kind === "app" ? nav.setupTarget.name : undefined} />}
      {chats && <Chats />}
      {nav.overlay === "file" && nav.subject && <FileSheet key={nav.subject} id={nav.subject} />}
      {/* A hatchling's growth is a tab of its own window, never a place apart. */}
      {nav.overlay === "growth" && nav.subject && (definition.hatchlings[nav.subject] ? <Hatchling key={nav.subject} id={nav.subject} open="growth" /> : <Growth subject={nav.subject} />)}
      {nav.overlay === "hatchling" && nav.subject && <Hatchling key={nav.subject} id={nav.subject} />}
      {nav.overlay === "module" && nav.subject && <ModuleLook id={nav.subject} />}
      {nav.overlay === "page" && nav.subject && <PageLook id={nav.subject} />}
      <Mini dark={dark} small={site || visiting} />
      <CreatureDrafts accent={accent} />
      <Wisps accent={accent} dark={dark} />
      {!chats && <Front firstBus={firstBus} accent={accent} dark={dark} />}
      <Loading accent={accent} dark={dark} />
      <Rail home={home} below={homeScroll.below} navigateStop={navigateStop} showWeb={showWeb} />
      {home && <Greeting />}
      {home && <HomeOverview scroller={homeScroll.scroller} below={homeScroll.below} hidden={turned} />}
      <PublishedLayer enabled={home || (!!nav.personal && !page && !canvas && !nav.record)} />
      <Visit />
      <ShareSheet />
      <Tips />
      {/* What waits for the owner, then the work in flight, in one column at the top right. */}
      <div className="side-column"><ShowingCard /><Waiting /><WorkRow /></div>
      <div className="waiting-halo" aria-hidden><i /><i /><i /><i /></div>
      <div className="rail-halo" aria-hidden><i /><i /><i /><i /></div>
      <div className="toasts">{toasts.map((t) => <div key={t.id} className="toast egg-surface">{t.text}</div>)}</div>
      {firstArrival && <div className="first-arrival-shield" aria-hidden />}
    </div>
  );
}
