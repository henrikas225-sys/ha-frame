// Home Assistant module. No external dependencies.
const request=(h,cmd,data={})=>h.callWS({type:'panel_frame/'+cmd,...data});
const photo=(h,key)=>request(h,'image',{key});
class Base extends HTMLElement {
  constructor(){super(); this.root=this.attachShadow({mode:'open'})}
  $(q){return this.root.querySelector(q)}
  connectedCallback(){this.connect()}
  disconnectedCallback(){
    this.token=null; this.conn=null; this.unsubscribe?.(); this.unsubscribe=null;
    this.stop?.();
  }
  set hass(h){this.h=h; this.connect(); this.refresh?.()}
  connect(){
    const conn=this.h?.connection;
    if(!this.isConnected||!conn||this.conn===conn)return;
    this.unsubscribe?.(); this.conn=conn;
    const token=this.token={};
    const read=async()=>{
      try{
        const data=await request(this.h,'get');
        if(token===this.token && (!this.data||data.rev>=this.data.rev))this.receive(data);
      }catch(e){if(token===this.token)this.error(e)}
    };
    // Reading the album must never depend on permission to watch HA's event bus.
    let off, poll;
    const ready=()=>read();
    const visible=()=>{if(!document.hidden)read()};
    const fallback=()=>{
      if(token!==this.token)return;
      poll=setInterval(visible,60000);
      document.addEventListener('visibilitychange',visible);
    };
    conn.addEventListener?.('ready',ready);
    this.unsubscribe=()=>{
      clearInterval(poll);
      document.removeEventListener('visibilitychange',visible);
      conn.removeEventListener?.('ready',ready);
      off?.();
    };
    read();
    if(!this.h.user?.is_admin){fallback();return}
    Promise.resolve().then(()=>conn.subscribeEvents(read,'panel_frame_updated')).then(cancel=>{
      if(token!==this.token){cancel();return}
      off=cancel;
    }).catch(fallback);
  }
}
class FrameCard extends Base {
  static getStubConfig(){return {album:'nspanelpro'}}
  getCardSize(){return 6}
  setConfig(config){
    if(config.album && config.album!=='nspanelpro')throw Error('Use album nspanelpro');
  }
  constructor(){
    super();
    this.root.innerHTML=`<style>
    :host{display:block}section{position:relative;overflow:hidden;border-radius:var(--ha-card-border-radius,16px);height:300px;touch-action:pan-y}
    section>*{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
    [hidden]{display:none!important}img{cursor:pointer;user-select:none}small{padding:10px}
    </style><section><small>Frame</small></section>`;
    this.box=this.$('section');
    this.box.onpointerdown=e=>{this.x=e.clientX;this.swiped=false};
    this.box.onpointerup=e=>{
      if(Math.abs(e.clientX-this.x)>40){
        this.swiped=true;this.show(this.pos+(e.clientX<this.x?1:-1));
      }
    };
    this.box.onclick=e=>{
      if(!this.swiped && e.target.tagName==='IMG')this.dispatchEvent(new CustomEvent('hass-more-info',{
        detail:{entityId:this.data.entity},bubbles:true,composed:true}));
    };
    this.visibility=()=>document.hidden?this.pause():this.show(this.pos||0);
  }
  connectedCallback(){super.connectedCallback();document.addEventListener('visibilitychange',this.visibility)}
  error(e){this.$('small').textContent=e.message||'Frame unavailable'}
  pause(){clearTimeout(this.timer);this.seq=(this.seq||0)+1}
  stop(){this.pause();document.removeEventListener('visibilitychange',this.visibility);this.data=null;this.next=null}
  refresh(){
    if(!this.data)return;
    if(this.weather)this.weather.hass=this.h;
    const level=this.h.states['sun.sun']?.state==='below_horizon'?this.data.night:100;
    this.box.style.filter=level===100?'none':'brightness('+level+'%)';
  }
  async receive(d){
    if(this.data?.rev===d.rev && this.weather){this.refresh();return}
    this.pause();this.data=d;this.next=null;this.order=[null];this.pos=0;
    this.box.replaceChildren(this.$('small'));this.$('small').hidden=false;
    this.weather=null;
    const ids=d.items.filter(i=>i.enabled).map(i=>i.id);
    if(d.shuffle)for(let i=ids.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];
    }
    ids.forEach((key,i)=>{if(i&&d.every&&i%d.every===0)this.order.push(null);this.order.push(key)});
    try{
      const helpers=await window.loadCardHelpers();
      if(this.data!==d)return;
      const w=this.weather=helpers.createCardElement({type:'weather-forecast',entity:d.entity,
        show_current:true,show_forecast:true,forecast_type:'daily',forecast_slots:5,tap_action:{action:'more-info'}});
      this.box.append(w);this.refresh();this.$('small').hidden=true;this.show(0);
    }catch(e){this.error(e)}
  }
  async preload(key){
    const img=new Image();img.draggable=false;img.alt='Frame';img.src=await photo(this.h,key);
    if(img.decode)await img.decode();
    return img;
  }
  async show(n){
    if(!this.weather||!this.data||document.hidden)return;
    this.pause();
    const seq=this.seq, d=this.data, size=this.order.length;
    this.pos=(n+size)%size;
    const key=this.order[this.pos];
    const el=key?await (this.next?.key===key?this.next.promise:this.preload(key).catch(()=>null)):this.weather;
    if(seq!==this.seq)return;
    this.next=null;
    if(el){
      const old=this.$('img');
      if(el!==this.weather)this.box.append(el);
      this.weather.hidden=el!==this.weather;
      if(old!==el)old?.remove();
      if(n!==0 && d.effect!=='instant' && el.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        el.animate(d.effect==='fade'?[{opacity:.2},{opacity:1}]:[{transform:'translateX(12%)',opacity:.45},{transform:'none',opacity:1}],{duration:400,easing:'ease-out'});
    }
    if(size===1)return;
    const next=this.order[(this.pos+1)%size];
    if(next)this.next={key:next,promise:this.preload(next).catch(()=>null)};
    this.timer=setTimeout(()=>this.show(this.pos+1),el?1000*(key?d.photo:d.weather):1500);
  }
}
if(!customElements.get('frame-card')){
  customElements.define('frame-card',FrameCard);
  (window.customCards ||= []).push({type:'frame-card',name:'Frame',description:'Weather and your photo album',preview:true});
}
class Gallery extends Base {
  constructor(){
    super();
    this.root.innerHTML=`<style>
    :host{display:block;color:var(--primary-text-color);font:15px/1.45 system-ui;--accent:#ffb455}
    main{max-width:1120px;margin:auto;padding:20px 5% 90px}
    header,nav,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    header{justify-content:space-between}h1{font-size:30px;letter-spacing:-1px;margin:6px 0}
    label,small{font-size:13px}small{opacity:.8}h2{font-size:18px}
    article,details,dialog{background:var(--card-background-color,#233041);color:inherit;border:1px solid #8897ab55;border-radius:20px;overflow:hidden}
    details{padding:16px;margin:20px 0}summary{cursor:pointer;font-weight:600}
    section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));gap:16px}
    img,canvas{display:block;width:100%;aspect-ratio:8/5;object-fit:cover;background:#162334}
    article{max-width:480px}article.off img{opacity:.35}article.active{outline:2px solid var(--accent)}
    button,select,input{font:inherit;color:inherit;background:#8395a426;border:1px solid #8897ab44;border-radius:12px;padding:10px;cursor:pointer;min-height:40px;box-sizing:border-box}
    option{background:var(--card-background-color,#233041)}
    button:hover{border-color:var(--accent)}button:disabled{opacity:.4}
    .primary{background:var(--accent);color:#281c13;font-weight:650}nav{padding:10px;gap:5px}
    nav button:last-child{margin-left:auto;color:#e6736b}input,select{width:100%;display:block}
    form{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));margin:15px 0}
    output{display:block;margin:12px 0;overflow-wrap:anywhere}
    dialog{width:min(480px,84vw);max-height:85vh;overflow:auto;padding:15px;background:var(--primary-background-color,#162334)}
    dialog::backdrop{background:#0009}canvas{touch-action:none;cursor:move;border-radius:12px}
    footer{margin-top:12px}input[type=range]{accent-color:var(--accent)}
    </style><main><header><div><h1>Frame</h1><small>NSPanel Pro &nbsp; / &nbsp; 480 × 300</small></div>
    <nav><button id="pasteList">Paste list</button><button id="import">Import list</button><button class="primary" id="add">＋ Add photos</button></nav></header>
    <input hidden style="display:none" type="file" id="files" accept="image/*" multiple>
    <input hidden style="display:none" type="file" id="list" accept=".json">
    <details><summary>Slideshow settings</summary><form>
    <label>Weather entity<select id="entity"></select></label>
    <label>Photo · seconds<input id="photo" type="number" min="3" max="3600" required></label>
    <label>Weather · seconds<input id="weather" type="number" min="3" max="3600" required></label>
    <label>Weather every N photos<input id="every" type="number" min="0" max="60" required></label>
    <label>Transition<select id="effect"><option>slide</option><option>fade</option><option>instant</option></select></label>
    <label>Night brightness %<input id="night" type="number" min="10" max="100" required></label>
    <label>Sequence<select id="shuffle"><option value="false">Manual</option><option value="true">Shuffle</option></select></label>
    <button class="primary">Save settings</button></form><small>0 shows weather once per album. Night follows sun.sun.</small></details>
    <details id="sources"><summary>Local image paths</summary>
    <p>Paste one /local/ path per line or a JSON array. Use only your own Home Assistant images.</p>
    <textarea rows="7" style="box-sizing:border-box;width:100%;padding:10px;border-radius:12px" aria-label="Local image paths"></textarea>
    <button id="startImport">Preview import</button></details>
    <output role="status">Loading album…</output><h2></h2><section></section>
    <dialog><header><h2 id="count"></h2><button id="stop">Stop</button></header>
    <canvas width="480" height="300"></canvas><label>Zoom<input id="zoom" type="range" min="1" max="4" step=".01"></label>
    <footer><button id="rotate">Rotate ↻</button><button id="skip">Skip</button><button id="all">Auto all</button><button class="primary" id="save">Add</button></footer>
    </dialog></main>`;
    this.grid=this.$('section');
    this.$('#add').onclick=()=>this.$('#files').click();
    this.$('#pasteList').onclick=()=>{
      this.$('#sources').open=true;
      this.$('textarea').focus();
    };
    this.$('#startImport').onclick=()=>this.run(async()=>{
      const field=this.$('textarea');
      await this.upload([field.value.trim()],true);
      field.value='';
      this.$('#sources').open=false;
    });
    this.$('#import').onclick=()=>this.$('#list').click();
    for(const id of ['files','list'])this.$('#'+id).onchange=e=>{
      const files=Array.from(e.target.files);e.target.value='';
      if(files.length)this.run(()=>this.upload(files,id==='list'));
    };
    this.$('form').onsubmit=e=>{
      e.preventDefault();
      const cfg=this.config();
      for(const k of ['photo','weather','night','every'])cfg[k]=+this.$('#'+k).value;
      for(const k of ['entity','effect'])cfg[k]=this.$('#'+k).value;
      cfg.shuffle=this.$('#shuffle').value==='true';
      this.run(()=>this.edit({config:cfg}));
    };
  }
  status(s){this.$('output').textContent=s}
  error(e){this.status(e.message||String(e))}
  receive(d){
    if(this.data && d.rev<=this.data.rev)return;
    this.data=d;
    const sel=this.$('#entity');
    sel.replaceChildren(...Array.from(new Set([d.entity,...Object.keys(this.h.states).filter(k=>k.startsWith('weather.'))])).map(k=>new Option(k,k)));
    for(const k of ['entity','photo','weather','night','effect','every','shuffle'])this.$('#'+k).value=String(d[k]);
    this.render();
    if(!this.busy)this.status('Drag to reorder or use arrows. Album changes save immediately.');
  }
  config(){const {rev,...cfg}=this.data;return {...cfg,items:cfg.items.slice()}}
  async edit(change){
    const d=await request(this.h,'edit',{rev:this.data.rev,...change});
    this.receive(d);
  }
  async run(fn){
    if(this.busy||!this.data)return;
    this.busy=true;
    try{await fn();this.status('Album saved · '+this.data.items.length+' photos')}
    catch(e){this.error(e)}finally{this.busy=false}
  }
  move(a,b){
    const config=this.config(),items=config.items;
    if(a===b||a<0||b<0||a>=items.length||b>=items.length)return;
    items.splice(b,0,items.splice(a,1)[0]);this.run(()=>this.edit({config}));
  }
  render(){
    const items=this.data.items;
    this.$('h2').textContent='Gallery · '+items.length+' / 60';
    const old=new Map(Array.from(this.grid.children).map(el=>[el.dataset.key,el.querySelector('img')]));
    this.grid.replaceChildren();
    items.forEach(({id,enabled},i)=>{
      const tile=document.createElement('article');
      tile.dataset.key=id;tile.draggable=true;tile.classList.toggle('off',!enabled);
      tile.ondragstart=()=>{this.drag=i};
      tile.ondragend=()=>{this.drag=null};
      tile.ondragover=e=>{e.preventDefault();tile.classList.add('active')};
      tile.ondragleave=()=>tile.classList.remove('active');
      tile.ondrop=e=>{e.preventDefault();tile.classList.remove('active');if(Number.isInteger(this.drag))this.move(this.drag,i)};
      const img=old.get(id)||new Image();img.draggable=false;img.alt='Photo '+(i+1);
      if(!old.has(id))photo(this.h,id).then(url=>img.src=url).catch(e=>this.error(e));
      const nav=document.createElement('nav');
      nav.textContent=String(i+1).padStart(2,'0');
      function button(title,fn,disabled=false){
        const el=document.createElement('button');el.textContent=title;el.disabled=disabled;el.onclick=fn;nav.append(el);
      }
      button('←',()=>this.move(i,i-1),!i);button('→',()=>this.move(i,i+1),i===items.length-1);
      button(enabled?'Hide':'Show',()=>{
        const config=this.config();config.items[i]={id,enabled:!enabled};this.run(()=>this.edit({config}));
      });
      button('Delete',()=>{if(confirm('Delete this album copy permanently?'))this.run(()=>this.edit({remove:id}))});
      tile.append(img,nav);this.grid.append(tile);
    });
  }
  async upload(files,list){
    if(list){
      const raw=typeof files[0]==='string'?files[0]:(await files[0].text()).trim();
      files=raw.startsWith('[')?JSON.parse(raw):raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
      if(!Array.isArray(files)||!files.length||files.length>60)throw Error('Use 1 to 60 local paths');
      if(!Array.isArray(files)||files.some(p=>typeof p!=='string'||!/^\/local\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(jpg|jpeg|webp|png)$/i.test(p)))throw Error('Invalid local image list');
    }
    let auto=false,failed=0,last='';
    for(const [index,file] of files.entries()){
      if(!this.isConnected)return;
      if(this.data.items.length>=60)throw Error('Album full');
      let url;
      try{
        const blob=list?await fetch(file,{redirect:'error'}).then(r=>{if(!r.ok)throw Error('Source missing');return r.blob()}):file;
        if(blob.size>35000000)throw Error('File exceeds 35 MB');
        const image=new Image();url=URL.createObjectURL(blob);image.src=url;
        await image.decode().catch(()=>{throw Error('Unsupported image. Try JPEG.')});
        const draw=this.crop(image);
        if(!auto){
          this.$('#count').textContent='Crop · '+(index+1)+' / '+files.length;
          const dlg=this.$('dialog');
          const choice=await new Promise(resolve=>{
            dlg.oncancel=e=>{e.preventDefault();resolve('stop')};
            for(const k of ['save','skip','stop','all'])this.$('#'+k).onclick=()=>resolve(k);
            dlg.showModal();
          });
          dlg.close();
          if(choice==='stop')break;
          if(choice==='skip')continue;
          auto=choice==='all';
        }
        draw();
        const canvas=this.$('canvas');
        let data=canvas.toDataURL('image/webp',.81);
        if(!data.startsWith('data:image/webp')||data.length>220000)data=canvas.toDataURL('image/jpeg',.77);
        this.status('Processing '+(index+1)+' / '+files.length);
        await this.edit({add:data.split(',')[1]});
      }catch(e){if(e.code==='conflict')throw e;failed++;last=e.message||String(e)}
      finally{
        if(url)URL.revokeObjectURL(url);
        this.$('canvas').onpointermove=this.$('canvas').onpointerdown=this.$('#rotate').onclick=this.$('#zoom').oninput=null;
      }
    }
    if(failed)throw Error(failed+' skipped · '+last);
  }
  crop(img){
    const c=this.$('canvas'),ctx=c.getContext('2d'),zoom=this.$('#zoom');
    let x=0,y=0,r=0,point;
    zoom.value='1';
    function draw(){
      const w=r%2?img.height:img.width,h=r%2?img.width:img.height;
      const scale=Math.max(480/w,300/h)*Number(zoom.value);
      const clamp=(v,n)=>Math.max(-n,Math.min(n,v));
      x=clamp(x,Math.max(0,(w*scale-480)/2));y=clamp(y,Math.max(0,(h*scale-300)/2));
      ctx.fillStyle='#182331';ctx.fillRect(0,0,480,300);ctx.save();
      ctx.imageSmoothingQuality='high';ctx.translate(240+x,150+y);ctx.rotate(r*Math.PI/2);
      ctx.scale(scale,scale);ctx.drawImage(img,-img.width/2,-img.height/2);ctx.restore();
    }
    c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);point=e};
    c.onpointermove=e=>{
      if(!point||!c.hasPointerCapture(e.pointerId))return;
      x+=(e.clientX-point.clientX)*480/c.clientWidth;y+=(e.clientY-point.clientY)*300/c.clientHeight;point=e;draw();
    };
    this.$('#rotate').onclick=()=>{r=(r+1)%4;x=y=0;draw()};
    zoom.oninput=draw;draw();return draw;
  }
}
if(!customElements.get('panel-frame-admin'))customElements.define('panel-frame-admin',Gallery);
