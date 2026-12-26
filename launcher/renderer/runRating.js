// Uses the same scale and explanatory copy as the website compatibility panel.
export function runRatingHtml(rating, label, escape) {
  if (!rating?.scale?.length) return "";
  const { level, scale } = rating;
  const steps = scale.map((item,i) =>
    '<li'+(level===i+1?' aria-current="step"':'')+'><b>'+(i+1)+' · '+escape(item.name)+'</b><span>'+escape(item.meaning)+'</span></li>'
  ).join("");
  const meter = level > 0 ? '<div class="pb-run-meter" aria-hidden="true">'+
    scale.map((_,i)=>i<level?'<i class="lit"></i>':'<i></i>').join("")+'</div>' : "";
  return '<div class="pb-run-rank" data-rank="'+Number(level)+'">'+
    '<div class="pb-run-name"><strong>'+escape(rating.name)+'</strong>'+
    (level?'<b>'+Number(level)+' / '+scale.length+'</b>':'')+'</div>'+meter+
    '<p>'+escape(rating.line)+'</p><div class="pb-run-note">'+escape(label)+'</div>'+
    '<details class="pb-run-scale"><summary>How we rate your PC</summary><ol>'+steps+'</ol>'+
    '<small>Estimated from hardware requirements. Game settings, drivers and mods can change performance.</small></details></div>';
}
