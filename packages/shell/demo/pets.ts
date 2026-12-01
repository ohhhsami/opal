// Creatures, close up. With nothing asked for: one creature on the turntable, a chip for each creature and each
// move. ?grid is every species of the room at every stage (see pets.grid.ts for what it takes).
// ?sheet=gumdrop is one creature doing every move, moment by moment, for looking over (pets.sheet.ts).
const q = new URLSearchParams(location.search);
if (q.has("sheet")) await import("./pets.sheet.ts");
else if (q.has("grid") || q.has("species") || q.has("strip")) await import("./pets.grid.ts");
else await import("./pets.stage.ts");
export {};
