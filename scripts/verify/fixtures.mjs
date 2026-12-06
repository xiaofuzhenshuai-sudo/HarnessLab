import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import path from "node:path";
const cases = JSON.parse(await readFile("benchmarks/cases/index.json","utf8"));
let count=0;
for (const entry of cases) {
  const dir=path.join("benchmarks","fixtures",entry.id);
  assert.deepEqual((await readdir(dir)).sort(),entry.inputs.map(x=>x.name).sort(),entry.id);
  for(const input of entry.inputs) {
    const sum=createHash("sha256").update(await readFile(path.join(dir,input.name))).digest("hex");
    assert.equal(sum,input.sha256,entry.id+" / "+input.name);
    count++;
  }
}
for(const group of ["A","B","C"]) assert.equal(cases.filter(c=>c.scenario===group).length,4);
console.log(cases.length+" distinct cases, "+count+" input SHA-256 matches");

