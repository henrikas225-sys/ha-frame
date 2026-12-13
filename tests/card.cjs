const assert=require('node:assert/strict');
class Element {
  constructor(tag){this.tagName=tag;this.style={};this.children=[];this.isConnected=true}
  attachShadow(){return this}
  set innerHTML(html){this.section=new Element('section');this.small=new Element('small')}
  querySelector(q){return q==='section'?this.section:q==='small'?this.small:this.section.children.find(el=>el.tagName==='IMG')}
  append(el){this.children.push(el);el.parent=this}
  replaceChildren(...elements){this.children=elements}
  remove(){this.parent.children=this.parent.children.filter(c=>c!==this)}
}
const tags={}, calls=[];
global.HTMLElement=Element;global.Image=class extends Element {constructor(){super('IMG')}async decode(){}};
global.customElements={define:(k,v)=>tags[k]=v,get:k=>tags[k]};
global.window={loadCardHelpers:async()=>({createCardElement:opts=>{assert.equal(opts.forecast_slots,5);return new Element('weather')}})};
global.document={addEventListener(){},removeEventListener(){}};
require('../custom_components/panel_frame/frame.js');
const card=new tags['frame-card']();
card.h={states:{'sun.sun':{state:'below_horizon'}},callWS:async m=>{calls.push(m.key);return 'image'}};
const data={rev:0,entity:'weather.forecast_home',night:55,photo:20,weather:20,every:0,items:Array.from({length:12},(_,id)=>({id:String(id),enabled:true}))};
(async()=>{
 await card.receive(data);
 assert.deepEqual(calls,['0']);
 assert.equal(card.box.style.filter,'brightness(55%)');
 assert.equal(card.order.length,13);
 for(let i=1;i<=12;i++){
  await card.show(i);
  assert.equal(card.box.children.filter(c=>c.tagName==='IMG').length,1);
 }
 assert.equal(calls.length,12);
 await card.show(13);assert.equal(card.pos,0);
 await card.receive({...data,rev:1,every:3});
 assert.equal(card.order.length,16);
 await card.receive({...data,rev:2,items:[]});
 assert.deepEqual(card.order,[null]);assert.equal(card.weather.hidden,false);
 console.log('PASS: preload, 12 slides, wrap, cadence, night, empty album');
})().finally(()=>card.stop());

async function accessTest(admin){
 const view=new tags['frame-card']();
 let reads=0,events=0,errors=0;
 view.receive=()=>reads++;
 view.error=()=>errors++;
 view.hass={user:{is_admin:admin},states:{},callWS:async()=>data,
  connection:{subscribeEvents:async()=>{events++;throw new Error('Unauthorized')}}};
 await new Promise(resolve=>setImmediate(resolve));
 view.disconnectedCallback();
 assert.equal(reads,1);
 assert.equal(events,admin?1:0);
 assert.equal(errors,0);
}
Promise.all([accessTest(false),accessTest(true)]).then(()=>console.log('PASS non-admin and rejected event subscription'));
