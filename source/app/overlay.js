const drawing=createDrawing(document.getElementById('ink'));
const paintFill=fillLayer(document.getElementById('solutions'));
desk.on((k,m)=>{
 if(k!=='ink')return;
 if(m?.k==='solution'){if(validFill(m))paintFill(m,m.cells);return}
 if(m?.k==='clearSolution')return paintFill(null);
 if(m?.k==='reset')paintFill(null);
 drawing.receive(m)
});
