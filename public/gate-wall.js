/* Builds the wall and sizes it so it actually covers the screen.

   A W x H box rotated by t only covers a viewport if
     W >= vw*cos(t) + vh*sin(t)   and   H >= vw*sin(t) + vh*cos(t)
   which is why a guessed inset and scale left bare corners — five fixed
   columns came to about 1000px and sat centred in a much wider box.
   Columns and tiles-per-column are both derived from that size, so the
   wall fills whatever window it is given.

   Each column holds its tiles twice and travels exactly -50%, which is
   what makes the loop seamless instead of jumping at the end. */
(function(){
  var wall=document.getElementById('tiltWall');
  if(!wall) return;
  if(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var N=13, TILES=[], i;
  for(i=0;i<N;i++) TILES.push('/assets/tiles/t'+(i<10?'0':'')+i+'.jpg?v=2');

  var DEG=16, RAD=DEG*Math.PI/180, GAP=16, RATIO=375/300;

  function build(){
    var gate=wall.parentNode;
    var vw=gate.clientWidth, vh=gate.clientHeight;
    var colW=vw<560?110:(vw<900?140:170);
    wall.style.setProperty('--tw-col', colW+'px');

    var W=Math.ceil(vw*Math.abs(Math.cos(RAD))+vh*Math.abs(Math.sin(RAD)))+80;
    var H=Math.ceil(vw*Math.abs(Math.sin(RAD))+vh*Math.abs(Math.cos(RAD)))+80;
    wall.style.width=W+'px'; wall.style.height=H+'px';

    var cols=Math.ceil(W/(colW+GAP))+1;
    var tileH=colW*RATIO;
    var per=Math.ceil(H/(tileH+GAP))+1;

    var html='', c, t, pass, pick, k;
    for(c=0;c<cols;c++){
      /* Shuffle the full set per column and deal from it, so a column never
         repeats a tile until it has used all thirteen, and no two columns
         run the same order. The arithmetic version of this clustered the
         same three cards together down the wall. */
      var bag=TILES.slice();
      for(k=bag.length-1;k>0;k--){ var j=Math.floor(Math.random()*(k+1)); var tmp=bag[k]; bag[k]=bag[j]; bag[j]=tmp; }
      pick=[];
      for(k=0;k<per;k++) pick.push(bag[k%bag.length]);
      var inner='';
      for(pass=0;pass<2;pass++)
        for(t=0;t<pick.length;t++)
          inner+='<img src="'+pick[t]+'" alt="" loading="lazy" decoding="async" draggable="false">';
      html+='<div class="tw-col" style="animation-delay:'+(-c*6)+'s">'+inner+'</div>';
    }
    wall.innerHTML=html;
  }

  build();
  var t=null, lastW=document.documentElement.clientWidth;
  window.addEventListener('resize',function(){
    // a phone keyboard or address bar changes height only; don't reshuffle the wall for that
    var w=document.documentElement.clientWidth; if(w===lastW) return; lastW=w;
    clearTimeout(t); t=setTimeout(build,220);   // rebuilding is cheap; doing it per resize event is not
  },{passive:true});
})();
