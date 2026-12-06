import { describe, it, expect } from "vitest";
import { mkdtemp, mkdir, writeFile, symlink, link } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { directory, validName, files } from "../../packages/runner/files.ts";
import { actionOutputs } from "../../packages/runner/index.ts";

describe("workspace authority",()=>{
  it.each(["../a", "C:\\tmp.txt", "/var/log/a", "aux.csv",".env","a:b","x.","x\u0001.csv","a/b"])("rejects unsafe id %s",name=>{expect(validName(name)).toBe(false);});
  it.each(["01-orders.csv","会议纪要.docx","data-dictionary.md"])("accepts valid name %s",name=>expect(validName(name)).toBe(true));
  it("rejects a junction targeting a sibling run",async()=>{
    const root=await mkdtemp(path.join(tmpdir(),"hl-junction-"));
    const sibling=path.join(root,"other");await mkdir(sibling);
    const alias=path.join(root,"in");await symlink(sibling,alias,process.platform==="win32"?"junction":"dir");
    await expect(directory(alias)).rejects.toThrow("UNSAFE_DIRECTORY");
  });
  it("rejects hardlinked input",async()=>{
    const root=await mkdtemp(path.join(tmpdir(),"hl-links-"));const input=path.join(root,"inputs");await mkdir(input);
    await writeFile(path.join(root,"canary"),"synthetic");
    await link(path.join(root,"canary"),path.join(input,"copied.txt"));
    await expect(files(input)).rejects.toThrow("UNSAFE_FILE");
  });
  it("rejects prototype property and undeclared action",()=>{
    expect(()=>actionOutputs("__proto__")).toThrow();expect(()=>actionOutputs("run_command")).toThrow();
  });
});

