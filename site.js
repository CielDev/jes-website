(function(){
  var root=document.documentElement,burger=document.getElementById("burger");
  function setMenu(o){root.classList.toggle("menu",o);burger.setAttribute("aria-expanded",o)}
  burger.addEventListener("click",function(){setMenu(true)});
  document.getElementById("drClose").addEventListener("click",function(){setMenu(false)});
  document.getElementById("scrim").addEventListener("click",function(){setMenu(false)});
  document.getElementById("drawer").addEventListener("click",function(e){if(e.target.closest("a"))setMenu(false)});
  addEventListener("keydown",function(e){if(e.key==="Escape")setMenu(false)});
  document.querySelectorAll("[data-copy]").forEach(function(b){
    var t=b.textContent;
    b.addEventListener("click",function(){
      navigator.clipboard.writeText(b.dataset.copy).then(function(){
        b.textContent="Copied!";
        setTimeout(function(){b.textContent=t},1800);
      }).catch(function(){});
    });
  });
})();

/* wiki on phones: the page list folds into one "Wiki pages" button */
(function(){
  var side=document.querySelector(".doc aside.side");
  if(!side)return;
  var cur=side.querySelector("a.on"),b=document.createElement("button");
  b.type="button";b.className="side-toggle";b.setAttribute("aria-expanded","false");
  var l=document.createElement("span");l.textContent="Wiki pages";
  var t=document.createElement("b");t.textContent=cur?cur.textContent:"Welcome";
  b.appendChild(l);b.appendChild(t);
  side.parentNode.insertBefore(b,side);side.classList.add("side-c");
  b.addEventListener("click",function(){
    var o=b.getAttribute("aria-expanded")!=="true";
    b.setAttribute("aria-expanded",o);side.classList.toggle("open",o);
  });
})();
