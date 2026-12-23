(function(){
  var PER=20, DAY=864e5;
  var kinds={b:"Ban",m:"Mute",w:"Warn",k:"Kick"}, tabs={bans:"b",mutes:"m",warns:"w",kicks:"k"};
  var stat={a:"Active",x:"Expired",r:"Removed"}, filters={active:"a",expired:"x",removed:"r"};
  var all=[], people=[], byUuid={}, hits=[], sel=-1, changed=0;
  // same numbers and titles as wiki/rules, change both together
  var chapters={1:"Cheating",2:"Behavior",3:"Griefing",4:"Naming"};
  var rules={
    "1.1":"Cheat clients and other mods","1.2":"Helping others break the rules","1.3":"Bugs and server exploits",
    "1.4":"Alt accounts and Bedrock accounts","1.5":"Causing lag or harming the server",
    "2.1":"Traps and teleport kills","2.2":"Stealing, raiding and scamming","2.3":"Spam","2.4":"Unwanted behavior",
    "2.5":"Impersonation","2.6":"AFK","2.7":"Personal information","2.8":"Links","2.9":"Advertising and real-money trading",
    "2.10":"Global chat","2.11":"Disrupting gameplay","2.12":"Real-life threats",
    "3":"Griefing","3.1":"Griefing in or around claims","3.2":"Wilderness","3.3":"Town claims","3.4":"Taking blocks",
    "3.5":"Major terraforming","3.6":"Map art","4.1":"Nation names","4.2":"Town names","4.3":"Player accounts"
  };
  // only for reasons without a number, and only when theres no doubt what was meant
  var words=[
    ["1.1",/(^|[^a-z-])(cheat(s|ing|er|ers)?|x[ -]?ray(ing|er)?)\b/i],
    ["2.1",/\b(tp|teleport|portal)[ -]?traps?\b/i],
    ["2.3",/\bspam(s|med|ming|mer)?\b/i],
    ["2.4",/\b(slurs?|n[ -]?words?|hate ?speech)\b/i],
    ["2.9",/\badvertis(e|ed|ing)\b/i],
    ["3",/\b(grief(s|ed|ing|er)?|upside[ -]?down t('?s)?)\b/i]
  ];
  // other ways staff write the title itself, no point showing it twice
  var said={
    "1.1":/^cheat(s|ing| clients?( and other mod\w*)?)$/i,"1.2":/^helping others? break (the )?rules$/i,
    "2.3":/^(chat )?spam(ming)?$/i,"2.9":/^advertising$/i,"3":/^grief(ing)?$/i,"3.1":/^grief(ing)?( (in|around|in or around) claims)?$/i
  };
  // 1.21.4, 67.69 and "1.5 hours" arent rules
  var ruleNo=/(^|[^\d.])([1-4]\.\d{1,2})(?!\d|\.\d|%| ?(?:h|hrs?|hours?|d|days?|m|mins?|minutes?|k)\b)/gi;
  var $=function(id){return document.getElementById(id)};

  // names and reasons are typed by players, so text only, never innerHTML
  function el(tag,cls,txt){
    var e=document.createElement(tag);
    if(cls)e.className=cls;
    if(txt!=null)e.textContent=txt;
    return e;
  }

  function head(pl){
    var box=el("span","hd",pl.name.replace(/^[._]/,"").charAt(0).toUpperCase());
    box.setAttribute("aria-hidden","true");
    // floodgate uuids have no skin on mojang's side, the letter stays for bedrock players
    if(pl.uuid.indexOf("00000000-0000")!==0){
      var img=el("img");
      img.alt="";img.loading="lazy";
      img.onerror=function(){img.remove()};
      img.src="https://mc-heads.net/avatar/"+pl.uuid+"/96";
      box.appendChild(img);
    }
    return box;
  }

  function span(ms){
    var units=[["year",365*DAY],["month",30*DAY],["day",DAY],["hour",36e5],["minute",6e4]];
    for(var u of units){
      // a 60d ban with 59 days left looks odd as "2 months"
      if(u[0]==="month"&&ms<100*DAY)continue;
      var n=Math.round(ms/u[1]*10)/10;
      if(n>=1){n=n>=10||u[0]==="minute"?Math.round(n):Math.floor(n);return n+" "+u[0]+(n===1?"":"s")}
    }
    return "Under a minute";
  }
  function rulesOf(s){
    var got=[], m;
    ruleNo.lastIndex=0;
    while(m=ruleNo.exec(s))if(rules[m[2]]&&got.indexOf(m[2])<0)got.push(m[2]);
    return got.length?got:words.filter(function(w){return w[1].test(s)}).map(function(w){return w[0]});
  }
  // whats left of the reason once the tags already say the number and title
  function note(s,got){
    // litebans puts this one in when staff dont type a reason
    if(!s||/^the ban hammer has spoken\W*$/i.test(s))return "No reason given";
    if(!got.length)return s;
    s=s.replace(ruleNo,function(all,pre,n){return rules[n]?pre+"\n":all}).replace(/^[1-4] (?=\D)/,"");
    if(got.indexOf("2.4")>=0)s=s.replace(/\bunwanted behaviou?r\b/gi,"\n");
    var bits=s.split(/([\n.:;,()\/]+)/), left="";
    for(var i=0;i<bits.length;i+=2){
      var b=bits[i].trim();
      var twice=got.some(function(r){return b.toLowerCase()===rules[r].toLowerCase()||said[r]&&said[r].test(b)});
      if(!twice)left+=bits[i]+(bits[i+1]||"");
    }
    left=left.replace(/\s+/g," ").replace(/^[\s.:;,()\/]+|[\s:;,(\/]+$/g,"");
    return left.indexOf("(")<0?left.replace(")",""):left;
  }
  function date(t){return new Date(t).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"})}
  // the json can be a while old, so time based expiry is decided here
  function state(it){
    if(it.kind==="k")return "";
    return it.st==="a"&&it.until>0&&it.until<=Date.now()?"x":it.st;
  }

  function where(){
    var q=new URLSearchParams(location.search), t=q.get("t"), f=q.get("f"), r=q.get("r");
    return {p:q.get("p"),t:tabs[t]?t:"",f:filters[f]&&t!=="kicks"?f:"",r:rules[r]||chapters[r]||r==="none"?r:"",page:Math.max(1,parseInt(q.get("page"),10)||1)};
  }
  function link(o){
    var q=new URLSearchParams();
    ["p","t","f","r"].forEach(function(k){if(o[k])q.set(k,o[k])});
    if(o.page>1)q.set("page",o.page);
    var s=q.toString();
    return s?"?"+s:"./";
  }
  function go(o){history.pushState(null,"",link(o));draw()}
  // two people can end up with the same old name, those get their uuid in the link
  function linkTo(pl){
    var twin=people.some(function(x){return x!==pl&&x.low===pl.low});
    return {p:twin?pl.uuid:pl.name};
  }
  function lookup(s){
    s=s.trim().toLowerCase();
    var id=s.replace(/-/g,"");
    return people.find(function(x){return x.low===s||x.id===id});
  }

  function row(it,own){
    var li=el("li","row"), st=state(it), who=el("div","who"), t=el("div");
    if(own)t.appendChild(el("b","",kinds[it.kind]));
    else{
      who.appendChild(head(it.pl));
      var a=el("a","",it.pl.name);
      a.href=link(linkTo(it.pl));a.dataset.go="";a.title=it.pl.name;
      t.appendChild(a);
    }
    t.appendChild(el("small","",(own?"":kinds[it.kind]+" ")+"#"+it.id));
    who.appendChild(t);
    var why=el("div","why"), txt=note(it.why,it.rules);
    it.rules.forEach(function(r){
      var tag=el("a","rule");
      tag.href="../wiki/rules/#"+(r.length>1?"r"+r.replace(".","-"):"s"+r);
      tag.append(el("b","",r)," "+rules[r]);
      why.appendChild(tag);
    });
    if(txt)why.appendChild(el("p","",txt));
    li.append(who,why);

    var cell=function(l,v,dim){var c=el("div",dim?"dim":"",v);c.dataset.l=l;li.appendChild(c);return c};
    cell("Date",date(it.time)).title=new Date(it.time).toLocaleString("en-GB");
    var kick=it.kind==="k", perm=it.until<=0;
    cell("Length",kick?"–":perm?"Permanent":span(it.until-it.time),kick);
    var left=st==="a"&&!perm;
    cell("Time left",left?span(it.until-Date.now()):st==="a"?"Forever":"–",!left);
    if(st)li.appendChild(el("div","st "+st,stat[st]));
    else li.classList.add("kick");
    return li;
  }

  function msg(title,txt){
    var m=el("div","msg");
    m.append(el("h2","",title),el("p","",txt));
    return m;
  }

  function list(box,items,w,own){
    var n=Math.max(1,Math.ceil(items.length/PER)), page=Math.min(w.page,n);
    box.replaceChildren();
    if(!items.length){box.appendChild(msg("Nothing here","No punishments match this filter."));return}
    var cols=el("div","cols");
    cols.setAttribute("aria-hidden","true");
    [own?"Type":"Player","Reason","Date","Length","Time left","Status"].forEach(function(c){cols.appendChild(el("span","",c))});
    var ul=el("ul","rows");
    items.slice((page-1)*PER,page*PER).forEach(function(it){ul.appendChild(row(it,own))});
    box.append(cols,ul);
    if(n<2)return;
    var nav=el("div","pager"), prev=el("button","","Previous"), next=el("button","","Next");
    prev.disabled=page===1;next.disabled=page===n;
    var turn=function(d){return function(){
      go(Object.assign({},w,{page:page+d}));
      (own?$("player"):$("bar")).scrollIntoView();
    }};
    prev.onclick=turn(-1);next.onclick=turn(1);
    nav.append(prev,el("span","","Page "+page+" of "+n),next);
    box.appendChild(nav);
  }

  function drawPlayer(w){
    var box=$("player"), pl=lookup(w.p);
    box.replaceChildren();
    var back=el("a","back","← All punishments");
    back.href="./";back.dataset.go="";
    box.appendChild(back);
    if(!pl){
      document.title="Bans | Just an Earth Server";
      box.appendChild(msg("No punishments found",'"'+w.p+'" has a clean record, or the name is spelled differently.'));
      return;
    }
    document.title=pl.name+" | Just an Earth Server";
    var top=el("div","pl"), info=el("div"), share=el("button","quiet","Copy link");
    var live=pl.items.filter(function(i){return state(i)==="a"&&(i.kind==="b"||i.kind==="m")});
    var now=live.some(function(i){return i.kind==="b"})?"Currently banned":live.length?"Currently muted":"Not banned or muted";
    info.append(el("h2","",pl.name),el("p","",now+" · "+pl.items.length+(pl.items.length===1?" punishment":" punishments")),el("p","",pl.uuid));
    share.type="button";
    share.onclick=function(){
      var url=location.origin+location.pathname+link(linkTo(pl));
      // clipboard is missing on http and in some in-app browsers
      (navigator.clipboard?navigator.clipboard.writeText(url):Promise.reject()).then(function(){
        share.textContent="Copied";setTimeout(function(){share.textContent="Copy link"},1500);
      }).catch(function(){prompt("Copy this link",url)});
    };
    top.append(head(pl),info,share);
    var hist=el("div");
    box.append(top,hist);
    list(hist,pl.items,w,true);
  }

  function broke(it,r){
    if(r==="none")return !it.rules.length;
    // a whole chapter covers everything under it
    return it.rules.some(function(x){return x===r||x.charAt(0)===r});
  }

  function draw(){
    var w=where();
    $("home").hidden=!!w.p;$("player").hidden=!w.p;
    if(w.p)return drawPlayer(w);
    document.title="Bans | Just an Earth Server";
    document.querySelectorAll("#tabs a").forEach(function(a){
      var on=a.dataset.t===w.t;
      a.classList.toggle("on",on);
      a.href=link({t:a.dataset.t,f:a.dataset.t==="kicks"?"":w.f,r:w.r});
      if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
    });
    $("filter").value=w.f;$("filter").hidden=w.t==="kicks";$("rule").value=w.r;
    list($("list"),all.filter(function(i){return(!w.t||i.kind===tabs[w.t])&&(!w.f||state(i)===filters[w.f])&&(!w.r||broke(i,w.r))}),w);
  }

  function numbers(){
    var n={bans:0,mutes:0,warns:0,kicks:0};
    all.forEach(function(i){
      if(i.kind==="w")n.warns++;
      else if(i.kind==="k")n.kicks++;
      else if(state(i)==="a")n[i.kind==="b"?"bans":"mutes"]++;
    });
    for(var k in n)$("n-"+k).textContent=n[k].toLocaleString("en-GB");
  }

  function charts(){
    var d=new Date(), months=[], at={};
    for(var i=11;i>=0;i--){
      var m=new Date(d.getFullYear(),d.getMonth()-i,1);
      at[m.getFullYear()+"-"+m.getMonth()]=months.length;
      months.push({d:m,n:0});
    }
    var cnt={}, none=0;
    all.forEach(function(it){
      var t=new Date(it.time), x=at[t.getFullYear()+"-"+t.getMonth()];
      if(x!=null)months[x].n++;
      it.rules.forEach(function(r){cnt[r]=(cnt[r]||0)+1});
      if(!it.rules.length)none++;
    });
    var max=Math.max.apply(null,months.map(function(m){return m.n}))||1, shown=false;
    months.forEach(function(m){
      var li=el("li"), bar=el("i"), s=m.d.toLocaleDateString("en-GB",{month:"short"});
      li.tabIndex=0;
      li.setAttribute("aria-label",m.d.toLocaleDateString("en-GB",{month:"long",year:"numeric"})+": "+m.n);
      if(m.n===max&&!shown){li.className="max";shown=true}
      bar.style.height=m.n/max*138+"px";
      li.append(el("b","",m.n),bar,el("span","",innerWidth<480?s.charAt(0):s));
      $("months").appendChild(li);
    });
    var top=Object.keys(cnt).sort(function(a,b){return cnt[b]-cnt[a]||(a<b?-1:1)}).slice(0,8);
    top.forEach(function(r){
      var li=el("li"), t=el("div"), bar=el("i");
      t.append(el("span","",r+" "+rules[r]),el("span","",cnt[r]));
      bar.style.width=cnt[r]/cnt[top[0]]*100+"%";
      li.append(t,bar);$("common").appendChild(li);
    });
    if(none){
      var last=el("li","none"), line=el("div");
      line.append(el("span","","No rule given"),el("span","",none));
      last.appendChild(line);$("common").appendChild(last);
    }
  }

  var q=$("q"), pop=$("hits");
  function shut(){pop.hidden=true;sel=-1;q.setAttribute("aria-expanded","false");q.removeAttribute("aria-activedescendant")}
  function open(pl){q.value="";shut();q.blur();go(linkTo(pl));scrollTo(0,0)}
  function mark(){
    [].forEach.call(pop.children,function(li,i){
      li.classList.toggle("on",i===sel);
      if(li.id)li.setAttribute("aria-selected",i===sel);
    });
    if(sel>=0){q.setAttribute("aria-activedescendant","hit"+sel);pop.children[sel].scrollIntoView({block:"nearest"})}
  }
  function suggest(){
    var s=q.value.trim().toLowerCase();
    if(!s||!people.length)return shut();
    var id=s.replace(/-/g,""), uuidish=/^[0-9a-f]{6,}$/.test(id);
    var rank=function(x){
      if(x.low===s)return 0;
      // bedrock names start with a _ (or a dot) nobody types
      if(x.low.replace(/^[._]/,"").indexOf(s)===0)return 1;
      return x.low.indexOf(s)>=0?2:uuidish&&x.id.indexOf(id)===0?3:9;
    };
    hits=people.map(function(x){return [rank(x),x]}).filter(function(r){return r[0]<9})
      .sort(function(a,b){return a[0]-b[0]||a[1].low.localeCompare(b[1].low)}).slice(0,8).map(function(r){return r[1]});
    pop.replaceChildren();
    hits.forEach(function(x,i){
      var li=el("li");
      li.id="hit"+i;li.setAttribute("role","option");
      li.append(head(x),el("b","",x.name),el("span","",x.items.length+(x.items.length===1?" punishment":" punishments")));
      // mousedown, the blur would close the list before a click lands
      li.onmousedown=function(e){e.preventDefault()};
      li.onclick=function(){open(x)};
      pop.appendChild(li);
    });
    if(!hits.length)pop.appendChild(el("li","none","No punishments found for this player"));
    sel=hits.length?0:-1;
    pop.hidden=false;q.setAttribute("aria-expanded","true");
    mark();
  }
  q.addEventListener("input",suggest);
  q.addEventListener("focus",suggest);
  q.addEventListener("blur",shut);
  q.addEventListener("keydown",function(e){
    if(e.key==="Escape")return shut();
    if(pop.hidden||!hits.length)return;
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();
      sel=(sel+(e.key==="ArrowDown"?1:hits.length-1))%hits.length;mark();
    }else if(e.key==="Enter"){e.preventDefault();open(hits[sel])}
  });

  document.addEventListener("click",function(e){
    var a=e.target.closest("a[data-go]");
    if(!a||!all.length||e.ctrlKey||e.metaKey||e.shiftKey)return;
    e.preventDefault();
    history.pushState(null,"",a.getAttribute("href"));
    draw();
    if(!a.closest("#tabs,.nums"))scrollTo(0,0);
    else if(a.closest(".nums"))$("bar").scrollIntoView();
  });
  Object.keys(chapters).forEach(function(c){
    var g=el("optgroup");
    g.label=c+" "+chapters[c];
    g.appendChild(new Option("All "+chapters[c].toLowerCase(),c));
    for(var i=1;rules[c+"."+i];i++)g.appendChild(new Option(c+"."+i+" "+rules[c+"."+i],c+"."+i));
    $("rule").appendChild(g);
  });
  $("rule").appendChild(new Option("No rule given","none"));
  $("filter").onchange=$("rule").onchange=function(){go({t:where().t,f:$("filter").value,r:$("rule").value})};
  addEventListener("popstate",function(){if(all.length)draw()});

  function show(id){["wait","fail","view"].forEach(function(x){$(x).hidden=x!==id})}
  function fresh(){
    if(!changed)return;
    // server clock can be a bit ahead of the visitors
    var ms=Math.max(0,Date.now()-changed);
    $("fresh").textContent="Last change "+(ms<6e4?"just now":span(ms)+" ago");
  }
  function start(){
    show("wait");
    fetch("https://legacymap.jes.earth/bans/bans.json",{cache:"no-cache"}).then(function(r){
      if(!r.ok)throw new Error(r.status);
      changed=Date.parse(r.headers.get("Last-Modified"));
      return r.json();
    }).then(function(d){
      people=d.players.map(function(p){return {uuid:p[0],name:p[1],low:p[1].toLowerCase(),id:p[0].replace(/-/g,""),items:[]}});
      all=d.rows.map(function(r){
        var it={kind:r[0],id:r[1],pl:people[r[2]],why:r[3],time:r[4],until:r[5],st:r[6]};
        it.why=(it.why||"").trim();it.rules=rulesOf(it.why);
        it.pl.items.push(it);
        return it;
      });
      $("months").replaceChildren();$("common").replaceChildren();
      show("view");fresh();numbers();charts();draw();
      if(document.activeElement===q)suggest();
    }).catch(function(){show("fail")});
  }
  $("retry").onclick=start;
  setInterval(fresh,6e4);
  start();
})();
