import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile,writeFile,mkdir,mkdtemp,readdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import puppeteer from 'puppeteer-core';
import {createInspector} from 'agent-inspect';
import {bufferedFileWriter} from 'agent-inspect/writers';

if (!process.env.CHROME_BIN) throw new Error('Set CHROME_BIN to a WebMCP-capable Chrome executable. No polyfill or fake will be substituted.');
const out=await mkdtemp(join(process.env.OUTPUT_PARENT || tmpdir(),'webmcp-palette-'));
const traceDir=join(out,'traces');await mkdir(traceDir);
const writer=bufferedFileWriter({dir:traceDir,flushIntervalMs:20});
const inspector=createInspector({enabled:true,silent:true,writer,traceDir,capture:{onSuccess:'none',onError:'none'}});
const cli=fileURLToPath(new URL('node_modules/agent-inspect/packages/cli/dist/index.cjs',import.meta.url));
const html=await readFile(new URL('palette.html',import.meta.url));
const server=createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(html);});
server.listen(0,'127.0.0.1'); await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
const flags=['--enable-features=WebMCP','--disable-background-networking'];
const rows=[]; let browser,version;
const scenarios=[
  {id:'active',guard:true,retire:false,observe:true,want:'passed'},
  {id:'retired-guarded',guard:true,retire:true,observe:true,want:'passed'},
  {id:'retired-late-change',guard:false,retire:true,observe:true,want:'failed'},
  {id:'retired-unobserved',guard:true,retire:true,observe:false,want:'unknown'}
];
try {
  browser=await puppeteer.launch({executablePath:resolve(process.env.CHROME_BIN),headless:true,args:flags});
  version=await browser.version();
  for(const spec of scenarios){
    const page=await browser.newPage();
    try {
      await page.goto(base+'/?guard='+(spec.guard?'1':'0'));
      await page.waitForFunction(()=>!!window.controls);
      assert.equal(await page.evaluate(()=>typeof document.modelContext?.registerTool),'function','WebMCP unavailable on this origin/build');
      await page.waitForFunction(async()=>(await document.modelContext.getTools()).some(t=>t.name==='tint_swatch'),{timeout:5000});
      const descriptor=await page.evaluate(async()=>{
        const t=(await document.modelContext.getTools()).find(t=>t.name==='tint_swatch');
        return {nativeSchema:t.outputSchema??null,enumerableKeys:Object.keys(t)};
      });
      const tool=page.webmcp.tools().find(t=>t.name==='tint_swatch');assert.ok(tool,'Puppeteer did not discover registered local tool');
      const wrapperHasSchema='outputSchema' in tool && tool.outputSchema!=null;
      // Neutral identifiers let the reviewer inspect the bundles without a scenario label as the answer.
      const runId=({'active':'sample-01','retired-guarded':'sample-04','retired-late-change':'sample-02','retired-unobserved':'sample-03'})[spec.id];
      await inspector.run('Local colour swatch',async()=>{
        const completion=inspector.step('tint_swatch',()=>tool.execute({}),{type:'tool'});
        // Attach a catch immediately so a protocol error is reported rather than leaking.
        completion.catch(()=>{});
        await page.waitForFunction(()=>window.controls.entered(),{timeout:5000});
        if(spec.retire){
          await page.evaluate(()=>window.controls.retire());
          await page.waitForFunction(async()=>!(await document.modelContext.getTools()).some(t=>t.name==='tint_swatch'),{timeout:5000});
        }
        // External test observer reads the DOM. The app does not supply the verdict.
        if(spec.observe)await page.evaluate(()=>{
          const el=document.querySelector('#swatch');
          window.__obs={changes:0};
          const watcher=new MutationObserver(list=>{window.__obs.changes+=list.length});
          watcher.observe(el,{childList:true,subtree:true,characterData:true});
          window.__obs.stop=()=>{window.__obs.changes+=watcher.takeRecords().length;watcher.disconnect();return {changes:window.__obs.changes,colour:el.textContent};};
        });
        await page.evaluate(()=>window.controls.release());
        const response=await completion;
        assert.equal(response.status,'Completed');
        const payload=typeof response.output==='string'?JSON.parse(response.output):response.output;
        assert.deepEqual(payload,{acknowledged:true});
        const snap=spec.observe?await page.evaluate(()=>window.__obs.stop()):null;
        const windowStatus=snap==null?'unknown':spec.retire
          ?(snap.changes===0&&snap.colour==='ivory'?'passed':'failed')
          :(snap.changes>0&&snap.colour==='blue'?'passed':'failed');
        const invocationSignal=await page.evaluate(()=>window.controls.executionSignal());
        // No pending writes exist after the awaited, single handler in this controlled fixture.
        // The independent observation covers this bounded window only.
        await inspector.observeOutcome('swatch.window_contract',{expectation:spec.retire?'No visible write after retirement before handler settlement':'Visible colour changes before handler settlement',method:'dom',status:windowStatus,evidence:{mode:'native-scripted',present:spec.observe,changeCount:snap?.changes??null,observedColour:snap?.colour??null}});
        if(spec.retire) await page.evaluate(()=>window.controls.repair());
        const final=await page.$eval('#swatch',el=>el.textContent);
        const finalOk=final===(spec.retire?'ivory':'blue');
        await inspector.observeOutcome('swatch.final_view',{expectation:'Fixture ends in its intended visible state',method:'dom',status:finalOk?'passed':'failed',evidence:{actual:final}});
        assert.equal(windowStatus,spec.want);assert.equal(finalOk,true);
        rows.push({id:spec.id,runId,protocol:response.status,acknowledged:payload.acknowledged,unregisteredBeforeRelease:spec.retire,invocationSignalAborted:invocationSignal,windowChanges:snap?.changes??null,windowStatus,finalOk,pageExposesOutputSchema:!!descriptor.nativeSchema,puppeteerExposesOutputSchema:wrapperHasSchema});
      },{runId});
    }finally{await page.close();}
  }
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));await inspector.flush();await inspector.close();}
const files=await readdir(traceDir);
for(const row of rows){
  assert.ok(files.includes(row.runId+'.jsonl'));
  const bundle=join(out,row.runId+'-bundle');
  const run=(args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  const check=run(['check',join(traceDir,row.runId+'.jsonl'),'--required-tool','tint_swatch','--fail-on-observation','failed,unknown,skipped','--evidence-on','always','--evidence-profile','share','--evidence-dir',bundle,'--evidence-format','directory','--json']);
  const checkJson=JSON.parse(check.stdout);
  const failed=(checkJson.findings??[]).filter(f=>f.status==='fail');
  if(row.windowStatus==='passed'){assert.equal(check.status,0);assert.equal(failed.length,0);}
  else{assert.equal(check.status,1);assert.deepEqual(failed.map(f=>f.ruleId),['outcome.status']);const facts=failed.flatMap(f=>f.evidence??[]);assert.equal(facts.length,1);assert.equal(facts[0].runId,row.runId);assert.equal(facts[0].name,'swatch.window_contract');assert.equal(facts[0].status,row.windowStatus);}
  const verify=run(['bundle','verify',bundle]);assert.equal(verify.status,0,verify.stderr);
  const html=await readFile(join(bundle,'evidence.html'),'utf8');
  assert.match(html,/swatch\.window_contract/);
  assert.match(html,/Check status:/);
  assert.doesNotMatch(html,/id="view-outcomes"[\s\S]*?This view will be filled in a later AgentInspect 6\.10 release[\s\S]*?id="view-contracts"/);
  if(row.windowStatus==='passed'){
    assert.match(html,/>pass</);
  }else{
    assert.match(html,/>fail</);
    assert.match(html,/outcome\.status/);
  }
  row.checkExit=check.status;row.bundleVerifyExit=verify.status;
}
const summary={scope:'Public synthetic localhost; native Chrome WebMCP, scripted caller, no natural-language model, no database',browser:version,flags,puppeteer:JSON.parse(await readFile(new URL('./node_modules/puppeteer-core/package.json',import.meta.url),'utf8')).version,agentInspect:JSON.parse(await readFile(new URL('./node_modules/agent-inspect/package.json',import.meta.url),'utf8')).version,rows};
await writeFile(join(out,'results.json'),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary,null,2)); console.error('Local evidence directory: '+out);
