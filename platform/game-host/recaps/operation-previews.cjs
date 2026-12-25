// Build original motion graphics from the same routes and sample results as the previews.
// node operation-previews.cjs <game-slug> <24s instrumental.wav>
// Requires @napi-rs/canvas and FFmpeg (set FFMPEG to its path).
const { createCanvas, GlobalFonts, loadImage } = require("@napi-rs/canvas");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname,"../../public");
const assets = path.join(root,"library-owned");
const slug=process.argv[2];
const brand=path.join(root,"brand");
GlobalFonts.registerFromPath(path.join(brand,"warm-fonts/barlow-condensed.ttf"),"Display");
GlobalFonts.registerFromPath(path.join(brand,"warm-fonts/dm-sans-bold.ttf"),"Body");
const stories = {
  "project-reality-bf2": {
    "bg": "#263e32",
    "line": "#87b580",
    "tone": "#bdef96",
    "tag": "SUPPLY CORRIDOR",
    "beats": [
      [
        "Lost contact",
        "The lead truck missed its check-in.",
        "Fox heads for the last radio fix.",
        "140 : 140",
        "TICKETS"
      ],
      [
        "Across the river",
        "Skye spots Baker at the bridge.",
        "Ace takes Fox along the shallow bank.",
        "96 : 87",
        "TICKETS"
      ],
      [
        "One more revive",
        "The truck is clear. Ace is down.",
        "Skye doubles back before Fox loses a ticket.",
        "19 : 8",
        "TICKETS"
      ],
      [
        "Fox holds the road",
        "The last truck makes the crossing.",
        "Next up — A very short detour",
        "12 : 0",
        "FINAL TICKETS"
      ]
    ]
  },
  "dune-2000": {
    "bg": "#643a27",
    "line": "#eead5a",
    "tone": "#ffd182",
    "tag": "SPICE BASIN",
    "beats": [
      [
        "Two sets of flags",
        "Ace claims the basin at first light.",
        "Skye’s survey crew got there yesterday.",
        "1 v 1",
        "COMMANDERS"
      ],
      [
        "Cut the supply",
        "Skye sends armor through the pass.",
        "Ace calls the harvester back just in time.",
        "04:16",
        "DUEL TIME"
      ],
      [
        "A gap in the line",
        "The ridge is clear. Ace swings wide",
        "and takes out the unguarded refinery.",
        "09:40",
        "DUEL TIME"
      ],
      [
        "Ace wins the field",
        "Skye concedes the first claim.",
        "Next up — Freight charges",
        "1 : 0",
        "DUELS WON"
      ]
    ]
  },
  "no-more-room-in-hell": {
    "bg": "#17394a",
    "line": "#5a9cb1",
    "tone": "#75e5e7",
    "tag": "HARBOR DISTRICT",
    "beats": [
      [
        "A voice on the air",
        "A distress call cuts through the static.",
        "Someone just read out Ace’s address.",
        "4",
        "SURVIVORS"
      ],
      [
        "The street goes dark",
        "Kit finds a path through the alley.",
        "Ace and Skye follow the flashing beacon.",
        "3",
        "STILL MOVING"
      ],
      [
        "Hold the gate",
        "Kit stays behind to cover the crossing.",
        "The pickup is leaving. Run.",
        "2",
        "AT THE PIER"
      ],
      [
        "Two made it out",
        "Ace and Skye reach the boat.",
        "Next up — Please hold",
        "2 / 4",
        "RESCUED"
      ]
    ]
  }
};
const {bg,line,tone,tag,beats}=stories[slug];
const desert=slug==="dune-2000", city=slug==="no-more-room-in-hell";
const W=1280,H=720;
let seed=city?972:desert?619:117;
function rand(){seed=(seed*16807)%2147483647;return seed/2147483647}
const point=(x,y)=>Math.round(x)+","+Math.round(y);
function map(pins){
  let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="'+bg+'"/>';
  function curve(d,ink,width,opacity=1,other=""){
    svg+='<path d="'+d+'" fill="none" stroke="'+ink+'" stroke-width="'+width+'" opacity="'+opacity+'" '+other+'/>';
  }
  function block(x,y,w,h,color,opacity=1){
    svg+='<rect x="'+Math.round(x)+'" y="'+Math.round(y)+'" width="'+Math.round(w)+'" height="'+Math.round(h)+'" fill="'+color+'" opacity="'+opacity+'"/>';
  }
  if(city){
    svg+='<g transform="rotate(-18 640 360)">';
    for(let x=-150;x<1450;x+=121)for(let y=-240;y<970;y+=85){
      if(x>850 && y>300 || x>1050 && y>120)continue;
      block(x,y,110,74,"#0a2331");
      for(let a=0;a<4;a++)for(let b=0;b<2;b++){
        block(x+4+a*26,y+5+b*33,12+rand()*11,16+rand()*14,line,.17+rand()*.35);
        if(rand()>.8)block(x+8+a*26,y+10+b*33,9,3,tone,.6);
      }
    }
    for(let x=75;x<780;x+=220)curve("M"+x+" -250v1300",line,5,.47);
    curve("M-200 255H1500",tone,4,.4);
    curve("M1060 -240V285H931V950","#061a26",185);
    for(let y=376;y<990;y+=60)block(948,y,104,18,line,.65);
    svg+='</g>';
  }else{
    for(let k=0;k<26;k++){
      const x=rand()*1450-60,y=rand()*800-60,r=50+rand()*195,offset=rand()*6;
      for(let j=0;j<12;j++){
        let d="";
        for(let i=0;i<=92;i++){
          const angle=i*Math.PI/46;
          const radius=r*(1-j/13)*(.96+.15*Math.cos(angle*3+offset)+.08*Math.sin(angle*6+offset));
          d+=(i?"L":"M")+point(x+radius*Math.cos(angle)+radius*.45*Math.sin(angle),y+radius*(desert?.38:.72)*Math.sin(angle));
        }
        if(!j)svg+='<path d="'+d+'" fill="'+(k%3?"#0b1420":line)+'" opacity=".13"/>';
        curve(d,line,j%4===0?1.8:1,j%4===0?.31:.2);
      }
    }
    if(!desert){
      const river="M520 -20C364 135 629 209 445 354S542 603 353 753";
      curve(river,line,46,.6);curve(river,"#0b2631",39);curve(river,"#417680",27,.8);
      for(let i=0;i<285;i++){
        const x=rand()*1280,y=rand()*720;
        if(Math.sin(x/115)+Math.cos(y/50)<-.4)svg+='<path d="M'+point(x,y)+'l6 -13 6 13z" fill="#122d26"/>';
      }
    }
    for(const [x,y] of pins){
      svg+='<g transform="rotate(-24 '+x+' '+y+')">';
      for(let i=-3;i<=3;i++)for(let j=-2;j<=2;j++)if(rand()>.36)block(x+35*i,y+32*j,11+rand()*18,8+rand()*15,desert?"#f3bd71":"#b6c9ac",.55);
      curve("M"+point(x-240,y-15)+"h482",line,3,.55);
      curve("M"+point(x-17,y-90)+"v196",line,4,.63);
      svg+="</g>";
    }
  }
  for(let i=0;i<=1280;i+=80)curve("M"+i+" 0v720",tone,1,.16);
  for(let i=0;i<=720;i+=80)curve("M0 "+i+"h1280",tone,1,.16);
  const route="M"+pins.map(p=>point(...p)).join("L");
  curve(route,"#07141d",12,.83);
  curve(route,tone,5,.98,'stroke-dasharray="17 10"');
  for(const [x,y] of pins)for(const r of [46,64])svg+='<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="none" stroke="'+tone+'" stroke-width="2" opacity=".7"/>';
  svg+='<path d="M1196 95l18 -57 18 57 -18 -12z" fill="'+tone+'"/><path d="M1214 38v45l18 12z" fill="#172b30"/>';
  for(let j=0;j<6;j++)block(52+25*j,664,25,7,j%2?"#0a1521":tone);
  return svg+"</svg>";
}

const canvas=createCanvas(W,H), c=canvas.getContext("2d");
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>1-(1-clamp(x))**3;
function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
function text(s,x,y,size,color="#f7faf9",face="Body",align="left",max=W){
  c.font=size+'px "' +face+'"';
  c.textAlign=align;c.fillStyle=color;c.fillText(s,x,y,max);
}
function ring(x,y,r,color,w){
  c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.stroke();
}
function marker(x,y,color,icon,t){
  const p=t%1.8/1.8;
  c.globalAlpha=1-p;ring(x,y,34+55*p,color,3);
  c.globalAlpha=1;ring(x,y,34,color,2);ring(x,y,16,"#08121e",29);
  c.save();c.translate(x,y);c.fillStyle=color;
  if(icon==="truck"){
    rect(-20,-8,22,15,color);rect(5,-6,9,13,color);rect(12,-2,7,9,color);
    for(const i of [-12,11])ring(i,10,3,color,3);
  }else if(icon==="base"){
    c.beginPath();c.moveTo(0,-18);c.lineTo(19,13);c.lineTo(-19,13);c.closePath();c.fill();
    rect(-4,2,8,11,"#08121e");
  }else if(icon==="rescue"){
    rect(-16,-5,32,10,color);rect(-5,-16,10,32,color);
  }else{
    c.rotate(Math.PI/4);rect(-10,-10,20,20,color);rect(-5,-5,10,10,"#08121e");
  }
  c.restore();
}
async function build(){
  const {previewCards,missionMap}=await import("../../public/library-owned/campaignSamples.mjs");
  const card=previewCards.find(p=>p.slug===slug);
  const names=[card.sample,beats[3][2].split(" — ")[1],{ "dune-2000":"Transfer of power","project-reality-bf2":"Last vehicle out","no-more-room-in-hell":"One more stop"}[slug]];
  const pins=missionMap(card,names.map(name=>({name}))).stops.map(s=>[Math.round(s.x*W/100),Math.round(s.y*H/100)]);
  const svg=map(pins);
  fs.writeFileSync(path.join(assets,slug+"-route.svg"),svg);
  const chart=await loadImage(Buffer.from(svg)),logo=await loadImage(path.join(brand,"playbound-arcade-on-dark.svg"));
  const base=path.join(assets,"recaps",card.key);
  const fps=24,duration=24;
  const proc=spawn(process.env.FFMPEG||"ffmpeg",["-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgba","-s","1280x720","-r",String(fps),"-i","pipe:0","-i",process.argv[3],
    "-c:v","libx264","-threads","4","-pix_fmt","yuv420p","-preset","fast","-crf","19","-af","afade=t=in:d=0.15,afade=t=out:st=23:d=1,volume=-2dB","-c:a","aac","-b:a","160k","-movflags","+faststart","-t","24",base+".mp4"],{stdio:["pipe","ignore","inherit"]});
  const done=once(proc,"close");
  const shade=c.createLinearGradient(0,0,1130,0);
  shade.addColorStop(0,"#050d16");shade.addColorStop(.45,"#07121af4");shade.addColorStop(.75,"#07121a24");shade.addColorStop(1,"#07121a17");
  const vignette=c.createLinearGradient(0,0,0,720);
  vignette.addColorStop(0,"#050e19e6");vignette.addColorStop(.27,"#03081200");vignette.addColorStop(.72,"#03081200");vignette.addColorStop(1,"#030812e6");
  for(let n=0;n<fps*duration;n++){
    const t=n/fps, k=Math.floor(t/6), age=t%6,beat=beats[k],progress=clamp((t-3)/16);
    const [x,y]=pins[0],dx=pins[1][0]-x,dy=pins[1][1]-y;
    rect(0,0,W,H,"#060c17");
    c.save();
    c.translate(923,355);c.scale(1.63+t*.009,1.63+t*.009);
    c.translate(-x+16-44*progress,-y-20+52*progress);
    c.drawImage(chart,0,0,W,H);
    c.restore();
    rect(0,0,W,H,shade);rect(0,0,W,H,vignette);
    const ax=923+(16-44*progress)*(1.63+t*.009),ay=355+(-20+52*progress)*(1.63+t*.009);
    c.save();c.translate(ax,ay);c.rotate(t*.45);
    const radar=c.createLinearGradient(0,-125,0,0);radar.addColorStop(0,tone+"00");radar.addColorStop(1,tone+"50");
    c.fillStyle=radar;c.beginPath();c.moveTo(0,0);c.arc(0,0,185,-.72,0);c.closePath();c.fill();
    rect(0,-1,185,2,tone+"90");c.restore();
    ring(ax,ay,185,tone+"65",1);
    for(let i=0;i<72;i++){
      c.save();c.translate(ax,ay);c.rotate(i*Math.PI/36);rect(186,0,i%6?4:13,1.5,tone+"c0");c.restore();
    }
    if(k<3)marker(ax+90-progress*26,ay-128+progress*96,"#ff927c","foe",t+.35);
    marker(ax+dx*.43*(progress-1),ay+dy*.43*(progress-1),tone,city?"rescue":desert?"base":"truck",t);
    c.drawImage(logo,56,31,205,64);
    text("CAMPAIGN RECAP    /    ILLUSTRATED SAMPLE",1218,73,18,tone,"Body","right");
    rect(64,116,1150,1,"#ffffff43");
    text(card.title.toUpperCase()+"     /     01",64,174,25,tone);
    text(card.sample,64,219,32);
    c.save();c.globalAlpha=clamp(age*3)*clamp((6-age)*3);c.translate(0,25*(1-ease(age*2)));
    text(beat[0].toUpperCase(),60,352,85,"#ffffff","Display","left",620);
    text(beat[1],65,410,30,"#e9f1ef","Body","left",625);
    text(beat[2],65,454,30,"#e9f1ef","Body","left",625);
    rect(65,508,6,80,tone);
    text(beat[3],91,573,71,tone,"Display");
    text(beat[4],Math.max(255,119+c.measureText(beat[3]).width),562,20,"#c8d3d6");
    c.restore();
    text(tag,924,612,21,tone,"Body","center");
    for(let i=0;i<4;i++){
      rect(64+i*290,649,280,5,"#ffffff45");
      rect(64+i*290,649,280*clamp(t/6-i),5,tone);
    }
    text(card.game.toUpperCase(),64,690,17,"#baced1");
    text("0"+(k+1)+"    /    04",1214,690,17,tone,"Body","right");
    if(n===72)fs.writeFileSync(base+".jpg",canvas.toBuffer("image/jpeg",92));
    if(!proc.stdin.write(canvas.data()))await once(proc.stdin,"drain");
  }
  proc.stdin.end();
  if((await done)[0])throw Error("Video export failed");
}
build().catch(e=>{console.error(e);process.exitCode=1});
