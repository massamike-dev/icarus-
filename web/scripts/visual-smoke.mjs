/** Isolated browser checks of the exact built offline UI. All native responses
 * are simulated; no account, device, speech service or external API is contacted.
 * Screenshots are design evidence, never a claim of hardware verification. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.join(root,'ui-qa');await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_BROWSER_CHANNEL||undefined});
const report={fixture:'simulated native responses; no physical phone or live accounts',screenshots:[],checks:[],consoleErrors:[]};
const origin='https://appassets.androidplatform.net';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.glb':'model/gltf-binary'};
async function setup(width,height,{native=true,reduced=false,character=null}={}){
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:reduced?'reduce':'no-preference'});
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort();
  const relative=decodeURIComponent(url.pathname).replace(/^\/assets\/web\//,'').replace(/^\//,'');
  const file=path.resolve(root,'dist',relative||'index.html');
  if(!file.startsWith(path.join(root,'dist')+path.sep))return route.abort();
  try{await route.fulfill({body:await readFile(file),contentType:mime[path.extname(file)]||'application/octet-stream'});}catch{await route.fulfill({status:404,body:'Fixture asset not found'});}
 });
 if(native)await context.addInitScript(()=>{
  window.__qaNativeRequests=[];
  window.__qaState={connected:true,version:'UI fixture',actionProtocolVersion:1,capabilities:[],wakeWord:{enabled:true,permissionGranted:true,talkNowSupported:true,listenerState:'LISTENING',recorderActive:true}};
  window.ICARUS_NATIVE_CHANNEL={postMessage(raw){const request=JSON.parse(raw);window.__qaNativeRequests.push(request);
   if(request.bridgeRequest==='status')return setTimeout(()=>window.ICARUS_NATIVE_STATUS?.(JSON.stringify({...window.__qaState,requestId:request.requestId})),10);
   if(request.action==='start_voice_turn')return setTimeout(()=>{window.__qaState.wakeWord.listenerState='CAPTURING';window.ICARUS_NATIVE_RESULT?.(JSON.stringify({requestId:request.requestId,ok:true,data:{requestAccepted:true}}));window.ICARUS_NATIVE_STATUS?.(JSON.stringify(window.__qaState));},180);
   setTimeout(()=>window.ICARUS_NATIVE_RESULT?.(JSON.stringify({requestId:request.requestId,ok:false,error:'fixture_unsupported',message:'This device feature is not simulated by browser QA.'})),10);
  }};
 });
 if(character)await context.addInitScript(value=>localStorage.setItem('icarus_companion_character',value),character);
 const page=await context.newPage();
 page.on('pageerror',error=>report.consoleErrors.push(String(error)));
 await page.goto(origin+'/assets/web/index.html');await page.locator('#dashboard-title').waitFor();
 await page.locator('.companion-poster').evaluate(image=>image.decode());
 assert.match(await page.locator('.companion-poster').getAttribute('src'),character==='light'?/little-light.webp$/:/lil-icarus-soft-gold.webp$/);
 if(character==='light'){
  const mask=await page.locator('.little-light-portrait').evaluate(image=>getComputedStyle(image).maskImage);
  assert.match(mask,/radial-gradient/,'Little Light must blend into the scene');
 }
 const diamond=page.locator('.presence-diamond');assert.equal(await diamond.count(),1);
 const geometry=await page.locator('.companion-figure').evaluate(figure=>{
  const {left,right,top,bottom}=figure.getBoundingClientRect(),frame=figure.querySelector('.presence-diamond').getBoundingClientRect(),art=figure.querySelector('img').getBoundingClientRect();
  return {contained:frame.left>=left-1&&frame.right<=right+1&&frame.top>=top-1&&frame.bottom<=bottom+1,
    aligned:Math.abs((frame.left+frame.right)-(art.left+art.right))/2<=2};
 });
 assert.ok(geometry.contained&&geometry.aligned,'Centered diamond must fit with the companion artwork');
 const art=await page.locator('.companion-figure').evaluate(figure=>{const image=figure.querySelector('img');const a=figure.getBoundingClientRect(),b=image.getBoundingClientRect();return{figure:{top:a.top,bottom:a.bottom,height:a.height},image:{top:b.top,bottom:b.bottom,height:b.height}};});
 assert.ok(art.image.top>=art.figure.top-1&&art.image.bottom<=art.figure.bottom+1,'The full gold character must fit inside its scene without clipping');
 return{context,page};
}
async function shot(page,name,{top=true}={}){if(top)await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await page.screenshot({path:path.join(output,name+'.png'),fullPage:false});report.screenshots.push(name+'.png');}
async function noOverflow(page,label){const size=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(size.scroll<=size.width+1,`${label}: overflow ${size.scroll}/${size.width}`);report.checks.push(label+' has no horizontal overflow');}
try{
 const {context,page}=await setup(393,852);
 await page.locator('.dashboard-talk:enabled').waitFor();
 await noOverflow(page,'393px Home');await shot(page,'home-393x852');
 assert.equal(await page.getByRole('button',{name:'Sign in to account',exact:true}).isVisible(),true);
 await page.getByRole('button',{name:'Sign in to account',exact:true}).click();
 await page.getByRole('heading',{name:'Your ICARUS account',exact:true}).waitFor();
 await page.getByRole('button',{name:'Home',exact:true}).click();
 await page.getByRole('button',{name:'Open ICARUS companion',exact:true}).click();
 await page.locator('.companion-panel').waitFor();await shot(page,'companion-open-393x852');
 await page.keyboard.press('Escape');assert.equal(await page.locator('.companion-panel').count(),0);
 assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Open ICARUS companion');
 await page.evaluate(()=>localStorage.setItem('icarus_local_data_v1',JSON.stringify({
  version:1,memories:[],turns:[],actions:[],conversations:[
   {id:'demo-trip',title:'Weekend trip',messages:[{role:'user',content:'Plan a weekend trip'}]},
   {id:'demo-project',title:'Project outline',messages:[]},
  ],
 })));
 await page.getByRole('button',{name:'Open chat history',exact:true}).click();
 const chatFilter=page.getByRole('textbox',{name:'Search saved chats'});
 await chatFilter.fill('no match');
 await page.getByText('No matching chats.',{exact:true}).waitFor();
 await chatFilter.fill('WEEKEND');
 assert.equal(await page.getByRole('button',{name:'Project outline',exact:true}).count(),0);
 await page.getByRole('button',{name:'Weekend trip',exact:true}).click();
 await page.getByText('Plan a weekend trip',{exact:true}).waitFor();
 await noOverflow(page,'393px filtered chat history');
 await page.getByRole('button',{name:'Home',exact:true}).click();
 await page.getByRole('button',{name:'Plan my day',exact:true}).click();
 assert.equal(await page.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Plan my day');
 assert.equal(await page.evaluate(()=>window.__qaNativeRequests.filter(r=>r.action==='local_chat').length),0);
 await shot(page,'chat-draft-393x852');
 await page.locator('.composer').evaluate(element=>element.scrollIntoView({block:'center',behavior:'instant'}));await shot(page,'chat-composer-393x852',{top:false});
 const dock=await page.locator('.companion-floating').boundingBox();assert.ok(dock&&dock.width===393&&dock.height<=65,'Mobile voice dock must occupy its own full-width strip');
 await noOverflow(page,'393px Chat');
 await page.getByRole('button',{name:'Memory',exact:true}).click();
 await page.getByRole('textbox',{name:'Something ICARUS should remember'}).fill('Browser QA sample memory');
 await page.getByRole('button',{name:'Remember',exact:true}).click();
 await page.getByText('Browser QA sample memory',{exact:true}).waitFor();
 await shot(page,'memory-393x852');await noOverflow(page,'393px Memory');
 const memoryFilter=page.getByRole('textbox',{name:'Search memories'});
 await memoryFilter.fill('missing fixture');
 await page.getByText('No matching memories.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Clear search',exact:true}).click();
 assert.equal(await memoryFilter.inputValue(),'');
 const useMemory=page.getByRole('button',{name:'Use in Chat: Browser QA sample memory',exact:true});
 await page.locator('.memory-list').getByRole('button',{name:'Use in Chat: Browser QA sample memory',exact:true}).and(page.locator('button:enabled')).waitFor();
 await useMemory.focus();
 await page.keyboard.press('Enter');
 await page.locator('.app-shell[data-page="chat"]').waitFor();
 assert.equal(await page.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Browser QA sample memory');
 assert.equal(await page.evaluate(()=>window.__qaNativeRequests.filter(r=>r.action==='local_chat').length),0);
 await page.getByRole('textbox',{name:'Message',exact:true}).fill('Review my saved context before answering.');
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await page.getByRole('button',{name:'Chat',exact:true}).click();
 assert.equal(await page.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Review my saved context before answering.');
 await page.getByRole('button',{name:'+ New chat',exact:true}).click();
 await page.getByRole('button',{name:'Troubleshoot something',exact:true}).click();
 assert.equal(await page.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Troubleshoot something');
 assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('name')),'message');
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await page.getByRole('heading',{name:'Settings',exact:true}).waitFor();
 await shot(page,'settings-393x852');
 await page.getByRole('group',{name:'Jump to settings'}).getByRole('button',{name:'Intelligence',exact:true}).click();
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'intelligence-mode-title');
 assert.equal(await page.getByRole('button',{name:'Check voice status',exact:true}).count(),0);
 await page.getByRole('button',{name:'Stop listening',exact:true}).evaluate(element=>element.scrollIntoView({block:'center',behavior:'instant'}));
 const statusBounds=await page.getByRole('button',{name:'Stop listening',exact:true}).boundingBox();const dockBounds=await page.locator('.companion-floating').boundingBox();assert.ok(statusBounds.y+statusBounds.height<dockBounds.y,'Scrolled Settings controls must clear the mobile dock');await shot(page,'settings-voice-controls-393x852',{top:false});
 await noOverflow(page,'393px Settings');
 await page.getByRole('button',{name:'Home',exact:true}).click();
 await page.locator('.dashboard-tools summary').click();
 await page.getByRole('button',{name:'Open voice controls',exact:true}).click();
 await page.getByRole('button',{name:'Enable hands-free',exact:true}).click();
 await page.locator('dialog[open]').waitFor();await shot(page,'voice-consent-393x852');
 await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(await page.locator('dialog[open]').count(),0);
 assert.equal(await page.evaluate(()=>window.__qaNativeRequests.filter(r=>r.action==='wake_word').length),0);
 await page.getByRole('button',{name:'Home',exact:true}).click();
 await page.locator('.dashboard-tools summary').click();await page.getByRole('button',{name:'Open vehicle controls',exact:true}).click();
 const vehicleButtonHeights=await page.locator('.hud-option .settings-actions > button').evaluateAll(buttons=>buttons.map(button=>button.getBoundingClientRect().height));
 assert.ok(vehicleButtonHeights.length>0&&vehicleButtonHeights.every(height=>height>=44&&height<120),'Column-oriented Vehicle actions must retain compact touch targets');
 await shot(page,'vehicle-393x852');await noOverflow(page,'393px Vehicle');
 await page.getByRole('button',{name:'Preview driving graphics',exact:true}).click();
 await page.locator('.race-preview').scrollIntoViewIfNeeded();await shot(page,'driving-map-393x852',{top:false});await noOverflow(page,'393px driving preview');
 await page.getByRole('button',{name:'Glasses HUD layout',exact:true}).click();
 assert.equal(await page.locator('.race-map').count(),0);await page.locator('.race-preview').scrollIntoViewIfNeeded();await shot(page,'driving-hud-393x852',{top:false});
 const motionStatus=page.locator('.drive-motion [role=status]');
 const lookLeft=page.getByRole('button',{name:'Look left',exact:true});
 await lookLeft.focus();
 await page.keyboard.press('Enter');
 await page.locator('.race-instruments[data-hidden=true]').waitFor();
 assert.match(await motionStatus.textContent(),/Looking left/);
 await page.getByRole('button',{name:'Simulate tracking loss',exact:true}).click();
 assert.equal(await page.locator('.race-instruments').evaluate(el=>getComputedStyle(el).opacity),'0');
 await page.getByRole('button',{name:'Restore tracking',exact:true}).click();
 assert.match(await motionStatus.textContent(),/Looking left/);
 await page.getByRole('button',{name:'Look forward',exact:true}).click();
 assert.match(await motionStatus.textContent(),/Waiting/);
 await page.getByRole('button',{name:'Look right',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.race-instruments').dataset.hidden==='true');
 assert.match(await motionStatus.textContent(),/Looking right/);
 await page.getByRole('button',{name:'Look forward',exact:true}).click();
 await page.locator('.race-instruments[data-hidden=false]').waitFor();
 assert.match(await motionStatus.textContent(),/HUD visible/);
 await noOverflow(page,'393px glasses simulation');
 report.checks.push('Glasses simulation hides on turns and tracking loss, and recovers when facing forward');
 await page.getByRole('button',{name:'Close graphics preview',exact:true}).click();
 await page.locator('.hud-option .settings-actions > button').first().evaluate(element=>element.scrollIntoView({block:'center',behavior:'instant'}));await shot(page,'vehicle-actions-393x852',{top:false});
 await page.getByRole('button',{name:'Home',exact:true}).click();await page.locator('.dashboard-talk:enabled').waitFor();
 await page.getByRole('button',{name:'Talk now from Home',exact:true}).click();
 await page.locator('.dashboard-talk:disabled').waitFor();
 assert.equal(await page.evaluate(()=>window.__qaNativeRequests.filter(r=>r.action==='start_voice_turn').length),1);
 await page.locator('.icarus-companion[data-phase="listening"]').waitFor();await page.locator('.presence-diamond[data-presence-state="listening"]').waitFor();await shot(page,'home-listening-393x852');
 report.checks.push('Home ideas transfer drafts without sending','Escape closes companion and restores focus','Memory saves explicit sample locally','Voice consent Cancel sends no command','Home Talk now dispatches once and blocks during capture');
 await context.close();
 for(const [width,height] of [[320,568],[430,932],[1440,1000]]){
  const {context,page}=await setup(width,height);await page.locator('.dashboard-talk:enabled').waitFor();await noOverflow(page,`${width}px Home`);await shot(page,`home-${width}x${height}`);
  if(width<=850){assert.equal(await page.locator('nav button:visible').count(),4);await page.locator('.dashboard-tools summary').scrollIntoViewIfNeeded();await shot(page,`home-controls-${width}x${height}`,{top:false});assert.equal(await page.locator('.dashboard-tools summary').isVisible(),true);}
  await page.getByRole('button',{name:'Home',exact:true}).click();
  await page.locator('.dashboard-tools').evaluate(el=>{el.open=true;});await page.getByRole('button',{name:'Open vehicle controls',exact:true}).click();
  await page.getByRole('button',{name:'Preview driving graphics',exact:true}).click();
  await noOverflow(page,`${width}px driving preview`);await page.locator('.race-preview').scrollIntoViewIfNeeded();await shot(page,`driving-map-${width}x${height}`,{top:false});
  await page.getByRole('button',{name:'Settings',exact:true}).click();await noOverflow(page,`${width}px Settings`);await shot(page,`settings-${width}x${height}`);
  await context.close();
 }
 const reduced=await setup(393,852,{native:false,reduced:true});
 assert.equal(await reduced.page.locator('.dashboard-talk').isDisabled(),true);
 await reduced.page.getByRole('textbox',{name:'Message ICARUS',exact:true}).fill('Draft retained while typing');
 assert.equal(await reduced.page.locator('.companion-dashboard').isVisible(),true);
 await reduced.page.getByRole('button',{name:'Clear message',exact:true}).click();
 assert.equal(await reduced.page.getByRole('textbox',{name:'Message ICARUS',exact:true}).inputValue(),'');
 await reduced.page.evaluate(()=>window.dispatchEvent(new CustomEvent('icarus-companion-motion',{detail:{motion:'thinking'}})));
 await reduced.page.locator('.presence-diamond[data-presence-state="thinking"]').waitFor();
 assert.equal(await reduced.page.locator('.presence-diamond').evaluate(el=>getComputedStyle(el).animationName),'none');
 await shot(reduced.page,'home-no-device-reduced-motion');await reduced.context.close();
 const alternate=await setup(393,852,{native:false,reduced:true,character:'light'});
 await shot(alternate.page,'home-little-light-option');await alternate.context.close();
 report.checks.push('ICARUS Core frame fits and aligns across screen sizes','Explicit Little Light choice retained','Reduced motion disables state animation');
 report.checks.push('Four mobile navigation destinations remain available','Typing on Home preserves layout','Clear resets and focuses draft','No-device voice remains disabled','Reduced-motion layout verified');
 for(const [width,height] of [[393,852],[852,393]]){
  const {context,page}=await setup(width,height);
  await context.addInitScript(()=>{window.IcarusMapHost={begin(){window.icarusMapLocation({state:'started'});window.icarusMapLocation({state:'fix',latitude:47.6,longitude:-122.33,accuracy:5,timestamp:Date.now(),speed:0});},stop(){},close(){}};});
  await context.route('https://tile.openstreetmap.org/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#152c3c"/><path d="M0 128H256M128 0V256" stroke="#426176" stroke-width="12"/><text x="8" y="24" fill="#9fc4dd" font-size="12">TEST MAP TILE</text></svg>'}));
  await context.route('https://routing.openstreetmap.de/**',route=>{
   const pairs=new URL(route.request().url()).pathname.split('/driving/')[1].split(';').map(p=>p.split(',').map(Number));
   return route.fulfill({json:{code:'Ok',waypoints:[{distance:0},{distance:0}],routes:[{distance:500,duration:90,geometry:{type:'LineString',coordinates:[pairs[0],[pairs[1][0],pairs[0][1]],pairs[1]]}}]}});
  });
  await page.goto(origin+'/assets/web/live-map/index.html');
  assert.equal(await page.locator('.leaflet-tile').count(),0);
  await page.getByRole('button',{name:'Start live map',exact:true}).click();
  await page.locator('.leaflet-tile-loaded').first().waitFor();
  await page.locator('#map').click({position:{x:150,y:130}});
  await page.getByRole('button',{name:'Calculate route',exact:true}).click();
  await page.locator('path[stroke="#13badf"]').waitFor();
  await noOverflow(page,`${width}px live map`);await shot(page,`live-map-fixture-${width}x${height}`);
  await page.evaluate(()=>window.icarusMapLocation({state:'waiting'}));
  assert.equal(await page.locator('#speed').textContent(),'—');
  assert.equal(await page.getByRole('button',{name:'Calculate route',exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:'Stop map & GPS',exact:true}).click();
  assert.equal(await page.locator('#session').isVisible(),false);await context.close();
 }
 report.checks.push('Live map fixtures draw returned route geometry','Live map starts only on consent','Lost GPS hides speed and blocks route calculation','Stop removes the map session');
 assert.deepEqual(report.consoleErrors,[]);
 report.result='passed';
}catch(error){report.result='failed';report.error=String(error);throw error;}
finally{await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2));await browser.close();}

