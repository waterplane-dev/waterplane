import { watchdog } from "./lib-watchdog.mjs";
import "./lib-tmuxiso.mjs"; // tmux in a socket dir of its own, killed on exit
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { argvStub, flagOf } from "./lib-argvstub.mjs";
import { E, SLUG, rootEnv } from "./lib-brand.mjs";
import { freePort, waitForHost } from "./lib-e2e.mjs";
const PORT = await freePort(); // never a fixed port: anything else listening on it fails the suite
const ROOT = mkdtempSync(join(tmpdir(), `${SLUG}-f-`));
// Stub `claude` that records its args then blocks — asserts session.fork spawns
// a second session forking EXACTLY the source conversation (--resume <its
// claude session id> --fork-session) while the first stays alive.
const stub = argvStub(ROOT);
const env = { ...process.env, [E.PREFLIGHT]: "0", [E.PORT]: String(PORT), [E.HOST]: "127.0.0.1", ...rootEnv(ROOT), [E.CLAUDE_BIN]: stub.bin };
const host = spawn("node", ["packages/host/dist/main.js"], { env, stdio: ["ignore","pipe","pipe"] });
host.stderr.on("data", d=>process.stderr.write("[host] "+d));
const base=`http://127.0.0.1:${PORT}`;
let failed=false; const check=(c,l)=>{console.log(`${c?"PASS":"FAIL"}: ${l}`); if(!c)failed=true;};
const finish=()=>{host.kill();setTimeout(()=>process.exit(failed?1:0),100);};
waitForHost(PORT).then(async () => {
  const repo=await fetch(`${base}/api/repo`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:"f"})}).then(r=>r.json());
  const ws=new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  let sid=null,fid=null,focused=false,gotToast=false;
  ws.on("open",()=>ws.send(JSON.stringify({t:"hello",protocol:1})));
  let srcClaudeId=null;
  ws.on("message",async raw=>{const m=JSON.parse(raw.toString());
    if(m.t==="welcome") ws.send(JSON.stringify({t:"session.create",cwd:repo.path,cols:80,rows:24,launch:{model:"opus"}}));
    else if(m.t==="session.created"&&!sid){ sid=m.session.id; srcClaudeId=m.session.claudeSessionId;
      check(/^[0-9a-f-]{36}$/.test(srcClaudeId||""),"fresh session carries a minted claudeSessionId: "+srcClaudeId);
      ws.send(JSON.stringify({t:"session.fork",id:sid,cols:80,rows:24})); }
    else if(m.t==="session.created"&&!fid){ fid=m.session.id;
      check(m.session.title.endsWith("(fork)"),"forked session title marked: "+m.session.title);
      check(m.session.cwd===repo.path,"fork shares the source cwd");
      check(m.session.model==="opus","fork inherits launch flags (model)");
      const line=await stub.started("--fork-session");
      check(line.includes(`--resume ${srcClaudeId} --fork-session`),`fork targets exactly the source conversation (--resume <id> --fork-session): ${flagOf(line,"--resume")}`);
      ws.send(JSON.stringify({t:"session.list"})); }
    else if(m.t==="session.focus"){ focused=m.id===fid;
      check(focused,"requester focused on the fork"); }
    else if(m.t==="session.list"&&fid){ const orig=m.sessions.find(s=>s.id===sid);
      check(!!orig&&orig.running,"original session still running after fork");
      ws.send(JSON.stringify({t:"session.fork",id:"nope"})); }
    else if(m.t==="toast"&&fid&&!gotToast){ gotToast=true;
      check(/not available/.test(m.text),"forking an unknown session toasts: "+m.text);
      ws.close(); finish(); }
  });
});
watchdog(()=>{console.log("FAIL: timeout");host.kill();process.exit(1);});
