import { DatabaseSync } from "node:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { registeredFiles } from "../src/store/artifacts.ts";
import { migrate, type Sql } from "../src/store/sql.ts";
import { appendItem } from "../src/store/inbox.ts";

it("keeps both original versions and their local import IDs after reopening cloud storage",async()=>{
  const path = join(mkdtempSync(join(tmpdir(),"opal-library-")),"helper.db");
  const open = () => {
    const db = new DatabaseSync(path);
    const sql:Sql = {exec:(q,...p)=>db.prepare(q).all(...p as never[]) as never[]};
    migrate(sql); return {db,sql};
  };
  const first = open();
  for (const key of ["proposal1","proposal2"]) appendItem(first.sql,"h_reader",{run:key,key,kind:"file",payload:{key:"daily.md",snapshot:"snapshots/"+key,name:"daily.md",size:8},risk:"auto",why:"Daily reading",sources:[],baseCommit:null},new Date());
  first.db.close();
  const second = open();
  try {
    const files = await registeredFiles(second.sql,"h_reader");
    expect(files.map(f=>f.key)).toEqual(["snapshots/proposal2","snapshots/proposal1"]);
    for(const [i,key] of ["proposal2","proposal1"].entries()) expect(files[i]?.id).toBe("file_"+createHash("sha256").update(JSON.stringify(["h_reader",key])).digest("hex"));
  } finally { second.db.close(); }
});
